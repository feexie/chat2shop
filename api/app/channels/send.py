"""Send text and images to buyers on WhatsApp, Messenger and Instagram (task A-04).

send_to_conversation() looks up the buyer for one conversation of one vendor,
sends one message through Meta, then records it as 'sent' or 'failed'. A sent
message is counted in usage_counters in the same database call
(record_outgoing_message, supabase/migrations/005_send_messages.sql).

THE 24-HOUR RULE (all three channels)
  A business may send a free-form message (text, image) only within 24 hours
  of the buyer's last message to it. Every new buyer message restarts the 24
  hours. After that:
    - WhatsApp allows only pre-approved template messages; Meta answers
      error 131047 to anything else.
    - Messenger and Instagram allow only tagged messages (for example the
      Human Agent tag, up to 7 days, for a real person replying).
  We check the window before calling Meta and record 'outside_24h_window'
  without sending. Templates and tags are not built yet: a reply that would
  break the rule goes to the vendor instead (A-08, A-09).
  Docs: https://developers.facebook.com/docs/whatsapp/pricing (customer service window)
        https://developers.facebook.com/docs/messenger-platform/policy/policy-overview
        https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api

Endpoints and bodies (checked 13 Dec 2026, Graph API v27.0):
  WhatsApp: POST graph.facebook.com/{v}/{phone_number_id}/messages, Bearer token.
    https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages
    https://developers.facebook.com/docs/whatsapp/cloud-api/messages/text-messages
    https://developers.facebook.com/docs/whatsapp/cloud-api/messages/image-messages
    Buyers are keyed by BSUID (A-03). We send to the phone number ("to") when
    Meta gave us one, else to the BSUID ("recipient"):
    https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages
  Messenger: POST graph.facebook.com/{v}/{page_id}/messages with a Page access token.
    https://developers.facebook.com/docs/messenger-platform/send-messages/
  Instagram (Instagram API with Instagram Login):
    POST graph.instagram.com/{v}/{ig_id}/messages with an Instagram User token.
    https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api
    The single-image sample on that page uses the key "attachments" with one
    object; we follow it exactly. Check on the first live image send.
  Errors: https://developers.facebook.com/docs/graph-api/guides/error-handling
          https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes

No automatic retry: a timeout may still have been delivered, and a buyer must
never get the same message twice. Logs hold ids and error codes only, never
message text, numbers or buyer ids (NDPA 2023).
"""

import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import httpx
from supabase import Client

from app.config import Settings

logger = logging.getLogger("chat2shop.send")

Channel = Literal["whatsapp", "instagram", "messenger"]
CUSTOMER_SERVICE_WINDOW = timedelta(hours=24)
TIMEOUT_SECONDS = 10.0
FACEBOOK_GRAPH = "https://graph.facebook.com"
INSTAGRAM_GRAPH = "https://graph.instagram.com"

# Limits from the docs above.
WHATSAPP_TEXT_MAX_CHARS = 4096
WHATSAPP_CAPTION_MAX_CHARS = 1024
INSTAGRAM_TEXT_MAX_BYTES = 1000


@dataclass(frozen=True)
class Text:
    body: str


@dataclass(frozen=True)
class Image:
    url: str  # public https URL Meta can fetch (JPEG or PNG)
    caption: str | None = None  # WhatsApp only; Messenger and Instagram have no captions
    kind: Literal["image", "product_card"] = "image"


Content = Text | Image


@dataclass(frozen=True)
class Target:
    channel: Channel
    account_id: str | None
    channel_user_id: str
    phone: str | None
    last_inbound_at: datetime | None


@dataclass(frozen=True)
class SendResult:
    status: Literal["sent", "failed"]
    message_id: str | None  # our messages.id
    channel_message_id: str | None = None
    error: str | None = None  # short code, safe to log


class SendRefused(Exception):
    """Not sent, for a reason we know before calling Meta. code is safe to log."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def window_open(last_inbound_at: datetime | None, now: datetime) -> bool:
    return last_inbound_at is not None and now - last_inbound_at < CUSTOMER_SERVICE_WINDOW


def token_for(channel: Channel, settings: Settings) -> str:
    token = {
        "whatsapp": settings.whatsapp_access_token,
        "messenger": settings.meta_page_access_token,
        "instagram": settings.instagram_access_token,
    }[channel].get_secret_value()
    if not token:
        raise SendRefused("no_token")
    return token


def _whatsapp_recipient(target: Target) -> dict[str, str]:
    if target.phone:
        return {"to": target.phone}
    if target.channel_user_id.isdigit():  # stored before BSUIDs, or Meta sent no BSUID
        return {"to": target.channel_user_id}
    return {"recipient": target.channel_user_id}  # BSUID


def build_request(target: Target, content: Content, version: str) -> tuple[str, dict[str, Any]]:
    """The URL and JSON body for one send. Raises SendRefused for content a channel won't take."""
    if not target.account_id:
        raise SendRefused("no_connected_account")
    if isinstance(content, Text) and not content.body.strip():
        raise SendRefused("empty_text")
    if isinstance(content, Image) and not content.url.startswith("https://"):
        raise SendRefused("image_url_not_https")

    if target.channel == "whatsapp":
        body: dict[str, Any] = {"messaging_product": "whatsapp", "recipient_type": "individual"}
        body |= _whatsapp_recipient(target)
        if isinstance(content, Text):
            if len(content.body) > WHATSAPP_TEXT_MAX_CHARS:
                raise SendRefused("text_too_long")
            body |= {"type": "text", "text": {"body": content.body}}
        else:
            image: dict[str, str] = {"link": content.url}
            if content.caption:
                if len(content.caption) > WHATSAPP_CAPTION_MAX_CHARS:
                    raise SendRefused("caption_too_long")
                image["caption"] = content.caption
            body |= {"type": "image", "image": image}
        return f"{FACEBOOK_GRAPH}/{version}/{target.account_id}/messages", body

    recipient = {"id": target.channel_user_id}
    if target.channel == "messenger":
        if isinstance(content, Text):
            message: dict[str, Any] = {"text": content.body}
        else:
            message = {"attachment": {"type": "image", "payload": {"url": content.url}}}
        body = {"recipient": recipient, "messaging_type": "RESPONSE", "message": message}
        return f"{FACEBOOK_GRAPH}/{version}/{target.account_id}/messages", body

    # Instagram
    if isinstance(content, Text):
        if len(content.body.encode("utf-8")) > INSTAGRAM_TEXT_MAX_BYTES:
            raise SendRefused("text_too_long")
        message = {"text": content.body}
    else:
        message = {"attachments": {"type": "image", "payload": {"url": content.url}}}
    return f"{INSTAGRAM_GRAPH}/{version}/{target.account_id}/messages", {
        "recipient": recipient,
        "message": message,
    }


def _meta_message_id(channel: Channel, data: Any) -> str | None:
    if not isinstance(data, dict):
        return None
    if channel == "whatsapp":
        messages = data.get("messages")
        if isinstance(messages, list) and messages and isinstance(messages[0], dict):
            value = messages[0].get("id")
            return value if isinstance(value, str) else None
        return None
    value = data.get("message_id")
    return value if isinstance(value, str) else None


def _meta_error_code(response: httpx.Response) -> str:
    """Meta's numeric error code (for example 131047 or 190), else the HTTP status."""
    try:
        error = response.json().get("error")
    except (ValueError, AttributeError):
        error = None
    if isinstance(error, dict) and isinstance(error.get("code"), int):
        return f"meta_{error['code']}"
    return f"http_{response.status_code}"


def post_to_meta(http: httpx.Client, channel: Channel, token: str, url: str, body: dict[str, Any]) -> str:
    """Sends one request; returns Meta's message id or raises SendRefused with a short code."""
    try:
        response = http.post(
            url, json=body, headers={"Authorization": f"Bearer {token}"}, timeout=TIMEOUT_SECONDS
        )
    except httpx.TimeoutException:
        raise SendRefused("timeout") from None
    except httpx.HTTPError:
        raise SendRefused("network_error") from None
    if response.status_code != 200:
        raise SendRefused(_meta_error_code(response))
    try:
        message_id = _meta_message_id(channel, response.json())
    except ValueError:
        message_id = None
    if not message_id:
        raise SendRefused("no_message_id")
    return message_id


def load_target(db: Client, vendor_id: str, conversation_id: str) -> Target | None:
    rows = (
        db.rpc("outgoing_target", {"p_vendor_id": vendor_id, "p_conversation_id": conversation_id})
        .execute()
        .data
    )
    row = rows[0] if isinstance(rows, list) and rows else None
    if not isinstance(row, dict):
        return None
    last = row.get("last_inbound_at")
    return Target(
        channel=row["channel"],
        account_id=row.get("account_id"),
        channel_user_id=row["channel_user_id"],
        phone=row.get("phone"),
        last_inbound_at=datetime.fromisoformat(last) if isinstance(last, str) else last,
    )


def record(
    db: Client,
    vendor_id: str,
    conversation_id: str,
    content: Content,
    status: Literal["sent", "failed"],
    channel_message_id: str | None,
    error: str | None,
) -> str:
    is_text = isinstance(content, Text)
    message_id = (
        db.rpc(
            "record_outgoing_message",
            {
                "p_vendor_id": vendor_id,
                "p_conversation_id": conversation_id,
                "p_kind": "text" if is_text else content.kind,
                "p_body": content.body if is_text else content.caption,
                "p_media_url": None if is_text else content.url,
                "p_status": status,
                "p_channel_message_id": channel_message_id,
                "p_send_error": error,
            },
        )
        .execute()
        .data
    )
    return message_id if isinstance(message_id, str) else str(message_id)


def send_to_conversation(
    db: Client,
    http: httpx.Client,
    settings: Settings,
    vendor_id: str,
    conversation_id: str,
    content: Content,
    now: datetime | None = None,
) -> SendResult:
    """Sends one message to the buyer in this vendor's conversation and records the outcome.

    Raises LookupError if the conversation is not this vendor's (nothing is
    recorded then). Every other outcome is recorded and returned.
    """
    target = load_target(db, vendor_id, conversation_id)
    if target is None:
        raise LookupError("conversation not found for this vendor")
    now = now or datetime.now(UTC)
    channel_message_id: str | None = None
    try:
        if not window_open(target.last_inbound_at, now):
            raise SendRefused("outside_24h_window")
        url, body = build_request(target, content, settings.meta_graph_api_version)
        channel_message_id = post_to_meta(
            http, target.channel, token_for(target.channel, settings), url, body
        )
    except SendRefused as refused:
        message_id = record(db, vendor_id, conversation_id, content, "failed", None, refused.code)
        logger.warning(
            "message_send_failed",
            extra={
                "fields": {
                    "channel": target.channel,
                    "vendor_id": vendor_id,
                    "conversation_id": conversation_id,
                    "message_id": message_id,
                    "error": refused.code,
                }
            },
        )
        return SendResult("failed", message_id, error=refused.code)

    message_id = record(db, vendor_id, conversation_id, content, "sent", channel_message_id, None)
    logger.info(
        "message_sent",
        extra={
            "fields": {
                "channel": target.channel,
                "vendor_id": vendor_id,
                "conversation_id": conversation_id,
                "message_id": message_id,
            }
        },
    )
    return SendResult("sent", message_id, channel_message_id)
