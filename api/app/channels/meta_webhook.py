"""Meta webhook for WhatsApp, Instagram and Messenger (one Meta app, one URL).

GET  /webhooks/meta: subscription check. Meta sends hub.mode=subscribe,
     hub.verify_token and hub.challenge; we answer with the challenge.
POST /webhooks/meta: event notifications, signed with the app secret in
     X-Hub-Signature-256 ("sha256=" + HMAC-SHA256 hex of the payload).

Docs (checked 13 Dec 2026, Graph API v27.0):
  https://developers.facebook.com/docs/graph-api/webhooks/getting-started
  https://developers.facebook.com/docs/messenger-platform/webhooks
  https://developers.facebook.com/docs/whatsapp/cloud-api/guides/set-up-webhooks
  https://developers.facebook.com/docs/instagram-platform/webhooks

The signature covers the body exactly as sent (Meta signs the escaped-unicode
form it transmits), so we hash the raw bytes and never re-serialised JSON.
Meta wants a 200 quickly (Messenger: within 5 seconds) and retries anything
else. Vercel's Python runtime may stop work left after the response
(docs/ARCHITECTURE.md), so buyer messages are normalised and stored before we
answer: one database call per message. If storing fails we answer 500 and Meta
retries; messages already stored are then ignored as duplicates.
The sales agent (A-07) then answers WhatsApp texts in the same request, for
vendors with auto_reply on. If Meta stops waiting and retries, the retry finds
the message claimed and sends nothing. An agent error never changes the 200:
the message is stored, and a retry could not help.
Never log payload contents: they hold buyers' messages and phone numbers.
"""

import hashlib
import hmac
import json
import logging
from collections.abc import Callable
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, PlainTextResponse, Response
from supabase import Client

from app.agent.reply import Incoming, reply_to_message
from app.channels.normalise import parse_meta_payload
from app.channels.store import Stored, count_outcomes, store_messages
from app.config import Settings, get_settings
from app.db import SupabaseNotConfigured, get_db

logger = logging.getLogger("chat2shop.meta")
AppSettings = Annotated[Settings, Depends(get_settings)]


def db_provider() -> Callable[[], Client]:
    """Returns get_db itself, so the client is only built after the signature check."""
    return get_db


DbProvider = Annotated[Callable[[], Client], Depends(db_provider)]


def http_provider() -> Callable[[], httpx.Client]:
    """Makes the client for Groq and Meta calls; tests replace it."""
    return httpx.Client


HttpProvider = Annotated[Callable[[], httpx.Client], Depends(http_provider)]
router = APIRouter()

SIGNATURE_HEADER = "X-Hub-Signature-256"
SIGNATURE_PREFIX = "sha256="
# Meta's object values: WhatsApp, Messenger (Facebook Page), Instagram.
KNOWN_OBJECTS = {"whatsapp_business_account", "page", "instagram"}


def signature_for(body: bytes, app_secret: str) -> str:
    """The X-Hub-Signature-256 value Meta sends for this body."""
    digest = hmac.new(app_secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return SIGNATURE_PREFIX + digest


def signature_is_valid(body: bytes, header: str | None, app_secret: str) -> bool:
    if not app_secret or not header or not header.startswith(SIGNATURE_PREFIX):
        return False
    # Constant-time compare; Meta's hex digits are lowercase.
    return hmac.compare_digest(header.strip().lower(), signature_for(body, app_secret))


def event_counts(payload: object) -> dict[str, object]:
    """Counts only, safe to log: which product and how many entries and events."""
    if not isinstance(payload, dict):
        return {"object": None, "entries": 0, "events": 0}
    entries = payload.get("entry") if isinstance(payload.get("entry"), list) else []
    events = 0
    for entry in entries:
        if isinstance(entry, dict):
            for key in ("changes", "messaging"):  # WhatsApp/Instagram use changes, Messenger messaging
                if isinstance(entry.get(key), list):
                    events += len(entry[key])
    obj = payload.get("object")
    return {"object": obj if isinstance(obj, str) else None, "entries": len(entries), "events": events}


def answer_texts(
    db: Client, make_http: Callable[[], httpx.Client], settings: Settings, stored: list[Stored]
) -> None:
    """Runs the agent on each WhatsApp text.

    Duplicates go through too: if an earlier delivery stored the message but
    failed before answering, this one answers it; otherwise the claim stops it.
    """
    with make_http() as http:
        for s in stored:
            if s.message.channel != "whatsapp" or s.message.kind != "text" or not s.message.body:
                continue
            if not (s.vendor_id and s.conversation_id and s.message_id):
                continue
            incoming = Incoming(s.vendor_id, s.conversation_id, s.message_id, s.message.body)
            try:
                reply_to_message(db, http, settings, incoming)
            except Exception as error:
                # Type and code only, as for storage errors.
                logger.error(
                    "auto_reply_failed",
                    extra={
                        "fields": {
                            "message_id": s.message_id,
                            "error_type": type(error).__name__,
                            "code": getattr(error, "code", None),
                        }
                    },
                )


@router.get("/webhooks/meta")
def verify_subscription(request: Request, settings: AppSettings) -> Response:
    expected = settings.meta_verify_token.get_secret_value()
    if not expected:
        logger.error("meta_verify_token_missing")
        return PlainTextResponse("Webhook not configured", status_code=503)
    params = request.query_params
    mode = params.get("hub.mode")
    token = params.get("hub.verify_token") or ""
    challenge = params.get("hub.challenge") or ""
    if mode == "subscribe" and challenge and hmac.compare_digest(token.encode(), expected.encode()):
        logger.info("meta_subscription_verified")
        # Plain text so the echoed value is never rendered as HTML.
        return PlainTextResponse(challenge, status_code=200)
    logger.warning("meta_subscription_rejected", extra={"fields": {"mode_ok": mode == "subscribe"}})
    return PlainTextResponse("Forbidden", status_code=403)


@router.post("/webhooks/meta")
async def receive_event(
    request: Request, settings: AppSettings, db: DbProvider, http: HttpProvider
) -> Response:
    secret = settings.meta_app_secret.get_secret_value()
    if not secret:
        logger.error("meta_app_secret_missing")
        return JSONResponse({"error": "not_configured"}, status_code=503)

    body = await request.body()
    if not signature_is_valid(body, request.headers.get(SIGNATURE_HEADER), secret):
        logger.warning(
            "meta_signature_rejected",
            extra={"fields": {"has_header": SIGNATURE_HEADER.lower() in request.headers, "bytes": len(body)}},
        )
        return JSONResponse({"error": "invalid_signature"}, status_code=401)

    try:
        payload = json.loads(body)
    except ValueError:
        logger.warning("meta_payload_not_json", extra={"fields": {"bytes": len(body)}})
        return JSONResponse({"error": "invalid_json"}, status_code=400)

    counts = event_counts(payload)
    level = logging.INFO if counts["object"] in KNOWN_OBJECTS else logging.WARNING
    messages = parse_meta_payload(payload)
    logger.log(level, "meta_event_received", extra={"fields": counts | {"messages": len(messages)}})
    if not messages:
        return JSONResponse({"status": "received"}, status_code=200)

    try:
        # supabase-py is synchronous: keep it off the event loop.
        stored = await run_in_threadpool(store_messages, db(), messages)
    except SupabaseNotConfigured:
        logger.error("meta_store_not_configured")
        return JSONResponse({"error": "not_configured"}, status_code=503)
    except Exception as error:
        # Type and Postgres code only: a database error message can quote the
        # row it refused, buyer text included.
        logger.error(
            "meta_store_failed",
            extra={"fields": {"error_type": type(error).__name__, "code": getattr(error, "code", None)}},
        )
        return JSONResponse({"error": "store_failed"}, status_code=500)
    logger.info("meta_messages_stored", extra={"fields": count_outcomes(stored)})
    await run_in_threadpool(answer_texts, db(), http, settings, stored)
    return JSONResponse({"status": "received"}, status_code=200)
