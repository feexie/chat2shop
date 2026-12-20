"""Answer one incoming WhatsApp text from the vendor's catalogue (minimal A-07).

Order matters:
  1. Cheap checks: flag on, conversation not paused, 24-hour window open.
  2. Claim the message. Only one request can, so a webhook retry never sends
     twice. A crash after the claim means no reply rather than two.
  3. Ask the model, check its answer, send through the A-04 adapter, which
     stores the message and counts it in usage_counters.
Whatever goes wrong with the model, the buyer is told that a person will
follow up, and the conversation is marked for hand-over.

Logs hold ids and short codes only, never message text (NDPA 2023).
"""

import logging
import re
from dataclasses import dataclass
from datetime import UTC, datetime

import httpx
from supabase import Client

from app.agent.catalogue import load_catalogue
from app.agent.guard import Blocked, compose
from app.agent.llm import LlmError, complete_json
from app.agent.prompts import (
    CONFIRM_PRICE,
    FOLLOW_UP,
    PRICE_QUESTION,
    VENDOR_PRICE,
    guess_language,
    system_prompt,
)
from app.channels.send import Text, load_target, send_to_conversation, window_open
from app.config import Settings

logger = logging.getLogger("chat2shop.agent")

HISTORY_MESSAGES = 10
MAX_MESSAGE_CHARS = 1000
AMOUNT = re.compile(r"₦[\d,.]*\d")


@dataclass(frozen=True)
class Incoming:
    """The stored message to answer. Ids are ours."""

    vendor_id: str
    conversation_id: str
    message_id: str
    text: str


@dataclass(frozen=True)
class Draft:
    text: str
    handoff_reason: str | None = None  # short code, safe to store and log


def reply_to_message(
    db: Client, http: httpx.Client, settings: Settings, incoming: Incoming, now: datetime | None = None
) -> str:
    """Returns what happened, as a short code."""
    outcome = _reply(db, http, settings, incoming, now or datetime.now(UTC))
    logger.info(
        "auto_reply",
        extra={
            "fields": {
                "vendor_id": incoming.vendor_id,
                "conversation_id": incoming.conversation_id,
                "message_id": incoming.message_id,
                "outcome": outcome,
            }
        },
    )
    return outcome


def _reply(db: Client, http: httpx.Client, settings: Settings, incoming: Incoming, now: datetime) -> str:
    vendor_id, conversation_id = incoming.vendor_id, incoming.conversation_id
    vendors = db.table("vendors").select("business_name,auto_reply").eq("id", vendor_id).execute().data
    if not vendors or vendors[0].get("auto_reply") is not True:
        return "flag_off"
    if not settings.agent_configured:
        logger.error("agent_not_configured")  # GROQ_API_KEY is missing
        return "not_configured"
    if _paused(db, incoming, now):
        return "paused"
    target = load_target(db, vendor_id, conversation_id)
    if target is None or not window_open(target.last_inbound_at, now):
        return "outside_24h_window"
    if not _claim(db, incoming, now):
        return "already_claimed"

    business = vendors[0]["business_name"]
    try:
        draft = _draft(db, http, settings, incoming, business, now)
    except Exception as error:  # the message is claimed: the buyer must still get an answer
        logger.error("agent_draft_failed", extra={"fields": {"error_type": type(error).__name__}})
        draft = _follow_up(business, guess_language(incoming.text), "agent_error")

    if draft.handoff_reason:
        _mark_handoff(db, incoming, draft.handoff_reason, now)
    result = send_to_conversation(db, http, settings, vendor_id, conversation_id, Text(draft.text), now)
    if result.status != "sent":
        _mark_handoff(db, incoming, "reply_not_sent", now)
        return "send_failed"
    return f"sent_{draft.handoff_reason}" if draft.handoff_reason else "sent"


def _paused(db: Client, incoming: Incoming, now: datetime) -> bool:
    rows = (
        db.table("conversations")
        .select("paused_until")
        .eq("vendor_id", incoming.vendor_id)
        .eq("id", incoming.conversation_id)
        .execute()
        .data
    )
    until = rows[0].get("paused_until") if rows else None
    return until is not None and datetime.fromisoformat(until) > now


def _claim(db: Client, incoming: Incoming, now: datetime) -> bool:
    """One UPDATE with the condition in it, so Postgres lets only one request win."""
    rows = (
        db.table("messages")
        .update({"auto_reply_claimed_at": now.isoformat()})
        .eq("vendor_id", incoming.vendor_id)
        .eq("id", incoming.message_id)
        .eq("direction", "in")
        .is_("auto_reply_claimed_at", "null")
        .execute()
        .data
    )
    return bool(rows)


def _mark_handoff(db: Client, incoming: Incoming, reason: str, now: datetime) -> None:
    (
        db.table("conversations")
        .update({"handoff_at": now.isoformat(), "handoff_reason": reason})
        .eq("vendor_id", incoming.vendor_id)
        .eq("id", incoming.conversation_id)
        .execute()
    )


def _history(db: Client, incoming: Incoming) -> list[dict[str, str]]:
    """Earlier texts, oldest first. Amounts we sent are removed so the model cannot copy them."""
    rows = (
        db.table("messages")
        .select("id,direction,body,status")
        .eq("vendor_id", incoming.vendor_id)
        .eq("conversation_id", incoming.conversation_id)
        .eq("kind", "text")
        .order("created_at", desc=True)
        .limit(HISTORY_MESSAGES + 1)
        .execute()
        .data
    )
    history = []
    for row in reversed(rows):
        if row["id"] == incoming.message_id or not row.get("body"):
            continue
        body = row["body"][:MAX_MESSAGE_CHARS]
        if row["direction"] == "in":
            history.append({"role": "user", "content": body})
        elif row.get("status") == "sent":
            history.append({"role": "assistant", "content": AMOUNT.sub("[price]", body)})
    return history


def _follow_up(business: str, language: str, reason: str, before: str = "") -> Draft:
    line = FOLLOW_UP[language].format(business=business)
    return Draft(f"{before} {line}".strip(), reason)


def _draft(
    db: Client, http: httpx.Client, settings: Settings, incoming: Incoming, business: str, now: datetime
) -> Draft:
    products = load_catalogue(db, incoming.vendor_id, now)
    messages = [
        {"role": "system", "content": system_prompt(business, products)},
        *_history(db, incoming),
        {"role": "user", "content": incoming.text[:MAX_MESSAGE_CHARS]},
    ]
    try:
        answer = complete_json(http, settings, messages)
    except LlmError as error:
        logger.warning("agent_llm_failed", extra={"fields": {"error": error.code}})
        return _follow_up(business, guess_language(incoming.text), error.code)

    language = answer.get("language")
    if language not in ("english", "pidgin"):
        language = guess_language(incoming.text)
    template, named, handoff = answer.get("reply"), answer.get("products"), answer.get("handoff")
    if not isinstance(template, str) or not isinstance(handoff, bool) or not isinstance(named, list):
        return _follow_up(business, language, "llm_bad_answer")
    try:
        refs = [p.ref for p in products]
        if any(ref not in refs for ref in named):
            raise Blocked("unknown_product")
        reply = compose(template, products)
    except Blocked as blocked:
        logger.warning("agent_reply_blocked", extra={"fields": {"reason": blocked.code}})
        before = ""
        if blocked.code == "price_needs_vendor":
            before = VENDOR_PRICE[language]
        elif blocked.code in ("unslotted_price", "bad_slot"):
            before = CONFIRM_PRICE[language]
        return _follow_up(business, language, blocked.code, before)
    # Decided in code as well, in case the model does not ask for the hand-over.
    if PRICE_QUESTION.search(incoming.text) and any(
        p.ref in named and p.price_text is None for p in products
    ):
        before = f"{reply} {VENDOR_PRICE[language]}".strip()
        return _follow_up(business, language, "price_needs_vendor", before)
    if handoff or not reply:
        return _follow_up(business, language, "agent_unsure", reply)
    return Draft(reply)
