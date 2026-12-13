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
else, so a valid event is acknowledged at once. Storing it is A-03.
Never log payload contents: they hold buyers' messages and phone numbers.
"""

import hashlib
import hmac
import json
import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse, PlainTextResponse, Response

from app.config import Settings, get_settings

logger = logging.getLogger("chat2shop.meta")
AppSettings = Annotated[Settings, Depends(get_settings)]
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
async def receive_event(request: Request, settings: AppSettings) -> Response:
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
    logger.log(level, "meta_event_received", extra={"fields": counts})
    return JSONResponse({"status": "received"}, status_code=200)
