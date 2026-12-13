"""Turn Meta webhook payloads (WhatsApp, Instagram, Messenger) into one shape.

parse_meta_payload(payload) returns the buyer messages in it as
IncomingMessage objects. Everything else in a payload is skipped:
WhatsApp delivery statuses, reactions, echoes of the business's own
messages (hand-off is A-09), deletes, edits and read receipts.

Docs (checked 13 Dec 2026):
  WhatsApp messages webhook and the per-type pages (text, audio, image,
  interactive, button, sticker, reaction, location, video, document, unsupported):
    https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages
  Messenger:
    https://developers.facebook.com/docs/messenger-platform/reference/webhook-events/messages
    https://developers.facebook.com/docs/messenger-platform/reference/webhook-events/message-echoes
    https://developers.facebook.com/docs/messenger-platform/reference/webhook-events/messaging_postbacks
  Instagram:
    https://developers.facebook.com/docs/instagram-platform/webhooks/examples
    https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api

WhatsApp buyers are keyed by their business-scoped user id (BSUID,
messages[].from_user_id). Meta's docs say to identify users by BSUID because
`from` (the phone number) is left out for buyers who use a username. The
number is kept separately when Meta sends it.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Literal

Channel = Literal["whatsapp", "instagram", "messenger"]
Kind = Literal["text", "audio", "image", "other"]

OBJECT_CHANNEL: dict[str, Channel] = {
    "whatsapp_business_account": "whatsapp",
    "page": "messenger",
    "instagram": "instagram",
}
# Messenger and Instagram attachment types we can use; the rest are 'other'.
ATTACHMENT_KIND: dict[str, Kind] = {"audio": "audio", "image": "image"}
# Dashboard test events and some products send Messenger-style events as
# entry[].changes[] with these fields instead of entry[].messaging[].
MESSAGING_FIELDS = {"messages", "messaging_postbacks"}


@dataclass(frozen=True)
class IncomingMessage:
    channel: Channel
    account_id: str  # our side: phone number id, Page id or Instagram account id
    channel_user_id: str  # the buyer: BSUID (or number), PSID or IGSID
    channel_message_id: str  # wamid or mid; duplicates are ignored by this id
    sent_at: datetime
    kind: Kind
    body: str | None = None  # text, button title, or media caption
    media_id: str | None = None  # WhatsApp media id, or the attachment URL
    media_mime: str | None = None
    display_name: str | None = None
    phone: str | None = None  # WhatsApp only, when Meta sends it


def parse_meta_payload(payload: Any) -> list[IncomingMessage]:
    if not isinstance(payload, dict):
        return []
    channel = OBJECT_CHANNEL.get(payload.get("object"))  # type: ignore[arg-type]
    if channel is None:
        return []
    found: list[IncomingMessage] = []
    for entry in _dicts(payload.get("entry")):
        if channel == "whatsapp":
            for change in _dicts(entry.get("changes")):
                if change.get("field") == "messages":
                    found.extend(_whatsapp_value(_dict(change.get("value"))))
        else:
            events = list(_dicts(entry.get("messaging")))
            events += [
                _dict(change.get("value"))
                for change in _dicts(entry.get("changes"))
                if change.get("field") in MESSAGING_FIELDS
            ]
            for event in events:
                message = _messaging_event(channel, _str(entry.get("id")), event)
                if message:
                    found.append(message)
    return _unique(found)


# --- WhatsApp ---


def _whatsapp_value(value: dict[str, Any]) -> list[IncomingMessage]:
    account_id = _str(_dict(value.get("metadata")).get("phone_number_id"))
    if not account_id:
        return []
    contacts = list(_dicts(value.get("contacts")))
    found = []
    for message in _dicts(value.get("messages")):
        phone = _str(message.get("from"))
        user_id = _str(message.get("from_user_id")) or phone
        message_id = _str(message.get("id"))
        sent_at = _timestamp(message.get("timestamp"))
        if not (user_id and message_id and sent_at):
            continue
        content = _whatsapp_content(message)
        if content is None:
            continue
        kind, body, media_id, media_mime = content
        contact = _whatsapp_contact(contacts, user_id, phone)
        number = phone or _str(contact.get("wa_id"))
        found.append(
            IncomingMessage(
                channel="whatsapp",
                account_id=account_id,
                channel_user_id=user_id,
                channel_message_id=message_id,
                sent_at=sent_at,
                kind=kind,
                body=body,
                media_id=media_id,
                media_mime=media_mime,
                display_name=_str(_dict(contact.get("profile")).get("name")),
                phone=number if _is_phone(number) else None,
            )
        )
    return found


def _whatsapp_content(message: dict[str, Any]) -> tuple[Kind, str | None, str | None, str | None] | None:
    """(kind, body, media id, mime type), or None for messages we skip."""
    kind = message.get("type")
    part = _dict(message.get(kind)) if isinstance(kind, str) else {}
    if kind == "text":
        body = _str(part.get("body"))
        return ("text", body, None, None) if body else None
    if kind == "interactive":  # the buyer tapped a reply button or a list row
        reply = _dict(part.get("button_reply")) or _dict(part.get("list_reply"))
        title = _str(reply.get("title"))
        return ("text", title, None, None) if title else ("other", None, None, None)
    if kind == "button":  # quick-reply button on a template message
        text = _str(part.get("text")) or _str(part.get("payload"))
        return ("text", text, None, None) if text else None
    if kind in ("audio", "image"):
        media_id = _str(part.get("id"))
        if not media_id:
            return ("other", None, None, None)
        caption = _str(part.get("caption")) if kind == "image" else None
        return (kind, caption, media_id, _str(part.get("mime_type")))
    if kind == "reaction":
        return None  # an emoji on one of the shop's messages, not something said
    # video, document, sticker, location, contacts, order, unsupported, ...
    return ("other", _str(part.get("caption")), None, None)


def _whatsapp_contact(contacts: list[dict[str, Any]], user_id: str, phone: str | None) -> dict[str, Any]:
    for contact in contacts:
        if contact.get("user_id") == user_id or (phone and contact.get("wa_id") == phone):
            return contact
    return contacts[0] if len(contacts) == 1 else {}


# --- Messenger and Instagram ---


def _messaging_event(channel: Channel, entry_id: str | None, event: dict[str, Any]) -> IncomingMessage | None:
    sender = _str(_dict(event.get("sender")).get("id"))
    account_id = _str(_dict(event.get("recipient")).get("id")) or entry_id
    sent_at = _timestamp(event.get("timestamp"))
    if not (sender and account_id and sent_at):
        return None  # e.g. a postback from a plugin user (user_ref, no PSID)

    message = _dict(event.get("message"))
    postback = _dict(event.get("postback"))
    if message:
        if any(message.get(flag) for flag in ("is_echo", "is_deleted", "is_self")):
            return None
        message_id = _str(message.get("mid"))
        content = _messaging_content(message)
    elif postback:  # the buyer tapped a button we sent; the title is what they "said"
        message_id = _str(postback.get("mid"))
        title = _str(postback.get("title"))
        content = ("text", title, None) if title else None
    else:
        return None  # reactions, reads, edits, referrals, hand-off notices
    if not message_id or content is None:
        return None
    kind, body, media_url = content
    return IncomingMessage(
        channel=channel,
        account_id=account_id,
        channel_user_id=sender,
        channel_message_id=message_id,
        sent_at=sent_at,
        kind=kind,
        body=body,
        media_id=media_url,
    )


def _messaging_content(message: dict[str, Any]) -> tuple[Kind, str | None, str | None] | None:
    text = _str(message.get("text"))
    attachments = list(_dicts(message.get("attachments")))
    if message.get("is_unsupported"):
        return ("other", text, None)
    if not attachments:
        return ("text", text, None) if text else None
    # One stored message per webhook message: the first attachment decides
    # the kind. A buyer sending several photos at once is rare in a DM.
    first = attachments[0]
    kind = ATTACHMENT_KIND.get(first.get("type"), "other")  # type: ignore[arg-type]
    url = _str(_dict(first.get("payload")).get("url")) if kind != "other" else None
    if kind != "other" and not url:
        kind = "other"
    return (kind, text, url)


# --- helpers ---


def _unique(messages: list[IncomingMessage]) -> list[IncomingMessage]:
    """Meta can repeat a message inside one batch; keep the first."""
    seen: set[tuple[str, str, str]] = set()
    unique = []
    for m in messages:
        key = (m.channel, m.account_id, m.channel_message_id)
        if key not in seen:
            seen.add(key)
            unique.append(m)
    return unique


def _timestamp(value: Any) -> datetime | None:
    """WhatsApp sends Unix seconds as a string; Messenger and Instagram milliseconds."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    if number <= 0:
        return None
    if number > 1e11:  # milliseconds (1e11 seconds is the year 5138)
        number /= 1000
    return datetime.fromtimestamp(number, UTC)


def _is_phone(value: Any) -> bool:
    return isinstance(value, str) and value.isdigit() and 6 <= len(value) <= 15


def _str(value: Any) -> str | None:
    if isinstance(value, int) and not isinstance(value, bool):
        value = str(value)
    if not isinstance(value, str):
        return None
    value = value.strip()
    return value or None


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _dicts(value: Any):
    if isinstance(value, list):
        yield from (item for item in value if isinstance(item, dict))
