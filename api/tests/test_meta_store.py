"""Signed Meta events are normalised and stored before the 200 (task A-03).

A fake database stands in for Supabase. It behaves like
ingest_incoming_message: unknown accounts are refused, and a channel message
id already stored for the vendor is a duplicate. The SQL function itself is
checked by supabase/tests/ingest_check.sql.
"""

import json
import logging
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.channels.meta_webhook import db_provider, signature_for
from app.channels.store import store_messages
from app.config import Settings, get_settings
from app.db import SupabaseNotConfigured
from app.main import app

SECRET = "test-app-secret"
FIXTURES = Path(__file__).parent / "fixtures" / "meta"
ACCOUNTS = {
    ("whatsapp", "PNID_1"): "vendor-1",
    ("messenger", "PAGE_1"): "vendor-1",
    ("instagram", "IG_1"): "vendor-2",
}


class FakeDb:
    def __init__(self, fail_on_call: int | None = None):
        self.calls: list[dict] = []
        self.stored: dict[tuple[str, str], dict] = {}
        self.fail_on_call = fail_on_call

    def rpc(self, name: str, params: dict):
        assert name == "ingest_incoming_message"
        self.calls.append(params)
        if self.fail_on_call == len(self.calls):
            raise RuntimeError("database unavailable")
        vendor = ACCOUNTS.get((params["p_channel"], params["p_account_id"]))
        if vendor is None:
            row = {
                "outcome": "unknown_account",
                "vendor_id": None,
                "conversation_id": None,
                "message_id": None,
            }
        elif (vendor, params["p_channel_message_id"]) in self.stored:
            row = {"outcome": "duplicate", "vendor_id": vendor, "conversation_id": "c", "message_id": "m"}
        else:
            self.stored[(vendor, params["p_channel_message_id"])] = params
            row = {"outcome": "stored", "vendor_id": vendor, "conversation_id": "c", "message_id": "m"}
        return SimpleNamespace(execute=lambda: SimpleNamespace(data=[row]))


@pytest.fixture
def db():
    return FakeDb()


@pytest.fixture
def client(db):
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None, meta_app_secret=SECRET, meta_verify_token="t"
    )
    app.dependency_overrides[db_provider] = lambda: lambda: db
    yield TestClient(app)
    app.dependency_overrides.clear()


def post_fixture(client, name: str, body: bytes | None = None):
    body = body if body is not None else (FIXTURES / name).read_bytes()
    return client.post(
        "/webhooks/meta",
        content=body,
        headers={"Content-Type": "application/json", "X-Hub-Signature-256": signature_for(body, SECRET)},
    )


@pytest.mark.parametrize(
    ("fixture", "stored"),
    [("whatsapp.json", 9), ("messenger.json", 6), ("instagram.json", 5)],
)
def test_each_channel_is_stored_before_the_200(client, db, fixture, stored):
    response = post_fixture(client, fixture)
    assert response.status_code == 200
    assert response.json() == {"status": "received"}
    assert len(db.stored) == stored


def test_the_database_gets_the_normalised_fields(client, db):
    post_fixture(client, "whatsapp.json")
    assert db.calls[0] == {
        "p_channel": "whatsapp",
        "p_account_id": "PNID_1",
        "p_channel_user_id": "NG.1001",
        "p_channel_message_id": "wamid.TEXT",
        "p_sent_at": "2026-12-13T13:53:20+00:00",
        "p_kind": "text",
        "p_body": "Abeg how much for the blue gown?",
        "p_media_id": None,
        "p_media_mime": None,
        "p_display_name": "Ada",
        "p_phone": "2348031234567",
    }


def test_a_repeated_delivery_stores_nothing_new(client, db, caplog):
    assert post_fixture(client, "messenger.json").status_code == 200
    first = dict(db.stored)
    with caplog.at_level(logging.INFO):
        assert post_fixture(client, "messenger.json").status_code == 200
    assert db.stored == first
    stored_logs = [r for r in caplog.records if r.getMessage() == "meta_messages_stored"]
    assert stored_logs[-1].fields == {"duplicate": 6}


def test_a_message_for_an_unconnected_account_is_acknowledged_but_not_stored(client, db, caplog):
    payload = json.loads((FIXTURES / "messenger.json").read_text(encoding="utf-8"))
    for event in payload["entry"][0]["messaging"]:
        event["recipient"] = {"id": "PAGE_UNKNOWN"}
    with caplog.at_level(logging.INFO):
        response = post_fixture(client, "", json.dumps(payload).encode())
    assert response.status_code == 200  # Meta would only retry it forever
    assert db.stored == {}
    assert any(r.getMessage() == "message_for_unknown_account" for r in caplog.records)


def test_a_storage_error_gets_500_so_meta_retries_and_the_retry_completes(client, db):
    db.fail_on_call = 3
    assert post_fixture(client, "instagram.json").status_code == 500
    assert len(db.stored) == 2
    db.fail_on_call = None
    assert post_fixture(client, "instagram.json").status_code == 200
    assert len(db.stored) == 5


def test_without_supabase_settings_a_message_gets_503(client):
    def not_configured():
        raise SupabaseNotConfigured("no settings")

    app.dependency_overrides[db_provider] = lambda: not_configured
    assert post_fixture(client, "whatsapp.json").status_code == 503


def test_statuses_and_echoes_never_touch_the_database(client, db):
    payload = json.loads((FIXTURES / "whatsapp.json").read_text(encoding="utf-8"))
    payload["entry"][0]["changes"] = payload["entry"][0]["changes"][1:]  # statuses only
    assert post_fixture(client, "", json.dumps(payload).encode()).status_code == 200
    assert db.calls == []


def test_a_bad_signature_never_touches_the_database(client, db):
    body = (FIXTURES / "whatsapp.json").read_bytes()
    response = client.post(
        "/webhooks/meta", content=body, headers={"X-Hub-Signature-256": "sha256=" + "0" * 64}
    )
    assert response.status_code == 401
    assert db.calls == []


def test_logs_never_hold_message_text_names_or_numbers(client, db, caplog):
    db.fail_on_call = 2
    with caplog.at_level(logging.DEBUG):
        post_fixture(client, "whatsapp.json")
        db.fail_on_call = None
        post_fixture(client, "whatsapp.json")
        post_fixture(client, "messenger.json")
    text = " ".join(f"{r.getMessage()} {getattr(r, 'fields', '')} {r.exc_info or ''}" for r in caplog.records)
    assert "message_stored" in text and "meta_store_failed" in text
    for private in (
        "2348031234567",
        "Abeg",
        "Ada",
        "Tunde",
        "NG.1001",
        "PSID_1",
        "red shoe",
        "cdn.example.com",
    ):
        assert private not in text


def test_store_messages_rejects_an_unexpected_database_answer():
    class OddDb:
        def rpc(self, name, params):
            return SimpleNamespace(execute=lambda: SimpleNamespace(data=[]))

    from app.channels.normalise import parse_meta_payload

    messages = parse_meta_payload(json.loads((FIXTURES / "messenger.json").read_text(encoding="utf-8")))
    with pytest.raises(RuntimeError):
        store_messages(OddDb(), messages)  # type: ignore[arg-type]
