"""Send adapters (task A-04). Meta is mocked with httpx.MockTransport; no real calls.

A fake database stands in for outgoing_target and record_outgoing_message
(supabase/migrations/005_send_messages.sql), which supabase/tests/send_check.sql
checks for real, including the usage_counters count.
"""

import json
import logging
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import httpx
import pytest
from pydantic import SecretStr

from app.channels.send import Image, Text, send_to_conversation
from app.config import Settings

NOW = datetime(2026, 12, 13, 12, 0, tzinfo=UTC)
VENDOR = "vendor-1"
TARGETS = {
    "conv-wa": {
        "channel": "whatsapp",
        "account_id": "PNID_1",
        "channel_user_id": "NG.555",
        "phone": "2348031234567",
        "last_inbound_at": (NOW - timedelta(hours=1)).isoformat(),
    },
    "conv-wa-bsuid": {
        "channel": "whatsapp",
        "account_id": "PNID_1",
        "channel_user_id": "NG.777",
        "phone": None,
        "last_inbound_at": (NOW - timedelta(hours=1)).isoformat(),
    },
    "conv-fb": {
        "channel": "messenger",
        "account_id": "PAGE_1",
        "channel_user_id": "PSID_1",
        "phone": None,
        "last_inbound_at": (NOW - timedelta(minutes=5)).isoformat(),
    },
    "conv-ig": {
        "channel": "instagram",
        "account_id": "IG_1",
        "channel_user_id": "IGSID_1",
        "phone": None,
        "last_inbound_at": (NOW - timedelta(minutes=5)).isoformat(),
    },
    "conv-old": {
        "channel": "whatsapp",
        "account_id": "PNID_1",
        "channel_user_id": "NG.888",
        "phone": "2348030000000",
        "last_inbound_at": (NOW - timedelta(hours=24, seconds=1)).isoformat(),
    },
    "conv-no-account": {
        "channel": "messenger",
        "account_id": None,
        "channel_user_id": "PSID_2",
        "phone": None,
        "last_inbound_at": (NOW - timedelta(minutes=5)).isoformat(),
    },
}


class FakeDb:
    """outgoing_target returns rows only for VENDOR; record_outgoing_message counts sends."""

    def __init__(self):
        self.recorded: list[dict] = []
        self.usage: dict[str, int] = {}

    def rpc(self, name: str, params: dict):
        if name == "outgoing_target":
            row = TARGETS.get(params["p_conversation_id"]) if params["p_vendor_id"] == VENDOR else None
            data = [row] if row else []
        elif name == "record_outgoing_message":
            self.recorded.append(params)
            if params["p_status"] == "sent":
                channel = TARGETS[params["p_conversation_id"]]["channel"]
                self.usage[channel] = self.usage.get(channel, 0) + 1
            data = f"msg-{len(self.recorded)}"
        else:
            raise AssertionError(name)
        return SimpleNamespace(execute=lambda: SimpleNamespace(data=data))


class FakeMeta:
    """Records requests and answers like Meta's success samples, or with a set error."""

    def __init__(self, status: int = 200, error_code: int | None = None, raise_exc: Exception | None = None):
        self.requests: list[httpx.Request] = []
        self.status, self.error_code, self.raise_exc = status, error_code, raise_exc

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.raise_exc:
            raise self.raise_exc
        if self.status != 200:
            return httpx.Response(
                self.status,
                json={
                    "error": {
                        "message": "(#x) secret detail",
                        "type": "OAuthException",
                        "code": self.error_code,
                        "fbtrace_id": "T",
                    }
                },
            )
        if request.url.host == "graph.facebook.com" and "PNID" in request.url.path:
            return httpx.Response(
                200,
                json={
                    "messaging_product": "whatsapp",
                    "contacts": [{"input": "x", "wa_id": "x"}],
                    "messages": [{"id": "wamid.OUT1"}],
                },
            )
        return httpx.Response(200, json={"recipient_id": "x", "message_id": "mid.OUT1"})

    @property
    def body(self) -> dict:
        return json.loads(self.requests[-1].content)


def settings(**overrides) -> Settings:
    values = {
        "whatsapp_access_token": SecretStr("wa-token"),
        "meta_page_access_token": SecretStr("page-token"),
        "instagram_access_token": SecretStr("ig-token"),
        "meta_graph_api_version": "v27.0",
    } | overrides
    return Settings(_env_file=None, **values)


def send(conversation: str, content, meta: FakeMeta | None = None, db: FakeDb | None = None, **overrides):
    meta = meta or FakeMeta()
    db = db or FakeDb()
    with httpx.Client(transport=httpx.MockTransport(meta)) as http:
        result = send_to_conversation(db, http, settings(**overrides), VENDOR, conversation, content, now=NOW)
    return result, meta, db


# --- WhatsApp -------------------------------------------------------------------------------------


def test_whatsapp_text_goes_to_phone_with_bearer_token():
    result, meta, db = send("conv-wa", Text("Hello"))
    request = meta.requests[0]
    assert str(request.url) == "https://graph.facebook.com/v27.0/PNID_1/messages"
    assert request.headers["Authorization"] == "Bearer wa-token"
    assert meta.body == {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": "2348031234567",
        "type": "text",
        "text": {"body": "Hello"},
    }
    assert result.status == "sent" and result.channel_message_id == "wamid.OUT1"
    assert db.recorded[0] | {} == {
        "p_vendor_id": VENDOR,
        "p_conversation_id": "conv-wa",
        "p_kind": "text",
        "p_body": "Hello",
        "p_media_url": None,
        "p_status": "sent",
        "p_channel_message_id": "wamid.OUT1",
        "p_send_error": None,
    }
    assert db.usage == {"whatsapp": 1}


def test_whatsapp_without_phone_sends_to_bsuid():
    _, meta, _ = send("conv-wa-bsuid", Text("Hello"))
    assert meta.body["recipient"] == "NG.777"
    assert "to" not in meta.body


def test_whatsapp_image_with_caption_as_product_card():
    content = Image("https://cdn.example.com/a.jpg", caption="Ankara dress", kind="product_card")
    result, meta, db = send("conv-wa", content)
    assert meta.body["type"] == "image"
    assert meta.body["image"] == {"link": "https://cdn.example.com/a.jpg", "caption": "Ankara dress"}
    assert db.recorded[0]["p_kind"] == "product_card"
    assert db.recorded[0]["p_media_url"] == "https://cdn.example.com/a.jpg"
    assert result.status == "sent"


# --- Messenger and Instagram ---------------------------------------------------------------------


def test_messenger_text_and_image():
    _, meta, db = send("conv-fb", Text("Hi"))
    assert str(meta.requests[0].url) == "https://graph.facebook.com/v27.0/PAGE_1/messages"
    assert meta.requests[0].headers["Authorization"] == "Bearer page-token"
    assert meta.body == {
        "recipient": {"id": "PSID_1"},
        "messaging_type": "RESPONSE",
        "message": {"text": "Hi"},
    }
    assert db.recorded[0]["p_channel_message_id"] == "mid.OUT1"

    _, meta, _ = send("conv-fb", Image("https://cdn.example.com/a.jpg"))
    assert meta.body["message"] == {
        "attachment": {"type": "image", "payload": {"url": "https://cdn.example.com/a.jpg"}}
    }


def test_instagram_text_and_image():
    result, meta, db = send("conv-ig", Text("Hi"))
    assert str(meta.requests[0].url) == "https://graph.instagram.com/v27.0/IG_1/messages"
    assert meta.requests[0].headers["Authorization"] == "Bearer ig-token"
    assert meta.body == {"recipient": {"id": "IGSID_1"}, "message": {"text": "Hi"}}
    assert result.status == "sent" and db.usage == {"instagram": 1}

    _, meta, _ = send("conv-ig", Image("https://cdn.example.com/a.jpg"))
    assert meta.body["message"] == {
        "attachments": {"type": "image", "payload": {"url": "https://cdn.example.com/a.jpg"}}
    }


def test_instagram_text_over_1000_bytes_is_refused_before_meta():
    result, meta, db = send("conv-ig", Text("é" * 501))  # 1002 bytes
    assert result.error == "text_too_long" and meta.requests == []
    assert db.usage == {}


# --- The 24-hour rule and failures ---------------------------------------------------------------


def test_outside_24_hours_is_recorded_failed_without_calling_meta():
    result, meta, db = send("conv-old", Text("Hello"))
    assert meta.requests == []
    assert result.status == "failed" and result.error == "outside_24h_window"
    assert db.recorded[0]["p_status"] == "failed"
    assert db.recorded[0]["p_send_error"] == "outside_24h_window"
    assert db.usage == {}


def test_meta_131047_is_recorded_with_its_code():
    result, _, db = send("conv-wa", Text("Hello"), meta=FakeMeta(status=400, error_code=131047))
    assert result.error == "meta_131047"
    assert db.recorded[0]["p_send_error"] == "meta_131047" and db.usage == {}


def test_expired_token_is_recorded():
    result, _, _ = send("conv-fb", Text("Hello"), meta=FakeMeta(status=401, error_code=190))
    assert result.status == "failed" and result.error == "meta_190"


def test_timeout_and_network_errors_fail_without_retry():
    meta = FakeMeta(raise_exc=httpx.ReadTimeout("slow"))
    result, meta, _ = send("conv-wa", Text("Hello"), meta=meta)
    assert result.error == "timeout" and len(meta.requests) == 1
    result, _, _ = send("conv-wa", Text("Hello"), meta=FakeMeta(raise_exc=httpx.ConnectError("down")))
    assert result.error == "network_error"


def test_missing_token_is_recorded_not_sent():
    result, meta, _ = send("conv-wa", Text("Hello"), whatsapp_access_token=SecretStr(""))
    assert result.error == "no_token" and meta.requests == []


def test_no_connected_account_and_bad_content():
    assert send("conv-no-account", Text("Hi"))[0].error == "no_connected_account"
    assert send("conv-fb", Text("   "))[0].error == "empty_text"
    assert send("conv-fb", Image("http://insecure.example.com/a.jpg"))[0].error == "image_url_not_https"
    assert send("conv-wa", Text("x" * 4097))[0].error == "text_too_long"


def test_other_vendors_conversation_is_not_found_and_nothing_recorded():
    db = FakeDb()
    with httpx.Client(transport=httpx.MockTransport(FakeMeta())) as http, pytest.raises(LookupError):
        send_to_conversation(db, http, settings(), "vendor-2", "conv-wa", Text("Hi"), now=NOW)
    assert db.recorded == []


def test_logs_hold_no_text_numbers_tokens_or_buyer_ids(caplog):
    caplog.set_level(logging.DEBUG)
    send("conv-wa", Text("Secret buyer text"))
    send("conv-fb", Text("Secret buyer text"), meta=FakeMeta(status=400, error_code=100))
    logged = " ".join(f"{r.getMessage()} {getattr(r, 'fields', '')}" for r in caplog.records)
    assert "message_sent" in logged and "message_send_failed" in logged
    for private in (
        "Secret buyer text",
        "2348031234567",
        "NG.555",
        "PSID_1",
        "wa-token",
        "page-token",
        "secret detail",
    ):
        assert private not in logged
