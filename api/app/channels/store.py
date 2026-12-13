"""Store normalised incoming messages (task A-03).

Each message is one call to the database function ingest_incoming_message
(supabase/migrations/004_ingest_messages.sql). In one transaction it finds the
vendor from the channel account, upserts the buyer and conversation, and
inserts the message, ignoring one whose channel message id is already stored.
So Meta's retries are safe, and nothing here filters by vendor by hand: the
vendor comes only from the channel account the message was sent to.

Docs: https://supabase.com/docs/reference/python/rpc
"""

import logging
from collections import Counter
from typing import Literal

from supabase import Client

from app.channels.normalise import IncomingMessage

logger = logging.getLogger("chat2shop.store")

Outcome = Literal["stored", "duplicate", "unknown_account"]


def store_message(db: Client, message: IncomingMessage) -> Outcome:
    response = db.rpc(
        "ingest_incoming_message",
        {
            "p_channel": message.channel,
            "p_account_id": message.account_id,
            "p_channel_user_id": message.channel_user_id,
            "p_channel_message_id": message.channel_message_id,
            "p_sent_at": message.sent_at.isoformat(),
            "p_kind": message.kind,
            "p_body": message.body,
            "p_media_id": message.media_id,
            "p_media_mime": message.media_mime,
            "p_display_name": message.display_name,
            "p_phone": message.phone,
        },
    ).execute()
    rows = response.data if isinstance(response.data, list) else [response.data]
    outcome = rows[0].get("outcome") if rows and isinstance(rows[0], dict) else None
    if outcome not in ("stored", "duplicate", "unknown_account"):
        raise RuntimeError(f"ingest_incoming_message returned an unexpected result: {outcome!r}")
    if outcome == "stored":
        # Ids only: never message text, names or numbers (NDPA 2023).
        logger.info(
            "message_stored",
            extra={
                "fields": {
                    "channel": message.channel,
                    "kind": message.kind,
                    "vendor_id": rows[0].get("vendor_id"),
                    "conversation_id": rows[0].get("conversation_id"),
                    "message_id": rows[0].get("message_id"),
                }
            },
        )
    return outcome


def store_messages(db: Client, messages: list[IncomingMessage]) -> dict[str, int]:
    """Stores each message in order; returns how many had each outcome.

    An error stops the batch and is raised, so the webhook answers 500 and
    Meta retries the whole delivery; messages already stored come back as
    duplicates then.
    """
    outcomes: Counter[str] = Counter()
    for message in messages:
        outcome = store_message(db, message)
        outcomes[outcome] += 1
        if outcome == "unknown_account":
            # The account id is ours (phone number id, Page id or IG account id), not the buyer's.
            logger.warning(
                "message_for_unknown_account",
                extra={"fields": {"channel": message.channel, "account_id": message.account_id}},
            )
    return dict(outcomes)
