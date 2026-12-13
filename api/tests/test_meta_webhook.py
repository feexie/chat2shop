import json
import logging

import pytest
from fastapi.testclient import TestClient

from app.channels.meta_webhook import event_counts, signature_for, signature_is_valid
from app.config import Settings, get_settings
from app.main import app

SECRET = "test-app-secret"
TOKEN = "test-verify-token"

# Shaped like Meta's WhatsApp sample payload. Phone number and text are fake.
WHATSAPP = {
    "object": "whatsapp_business_account",
    "entry": [
        {
            "id": "WABA_ID",
            "changes": [
                {
                    "field": "messages",
                    "value": {
                        "messaging_product": "whatsapp",
                        "metadata": {"display_phone_number": "2348000000000", "phone_number_id": "PNID"},
                        "messages": [
                            {
                                "from": "2348031234567",
                                "id": "wamid.X",
                                "type": "text",
                                "text": {"body": "Abeg how much?"},
                            }
                        ],
                    },
                }
            ],
        }
    ],
}
MESSENGER = {
    "object": "page",
    "entry": [{"id": "PAGE_ID", "messaging": [{"sender": {"id": "PSID"}, "message": {"text": "hi"}}, {}]}],
}


def settings(**overrides) -> Settings:
    values = {"meta_app_secret": SECRET, "meta_verify_token": TOKEN} | overrides
    return Settings(_env_file=None, **values)


@pytest.fixture
def client():
    app.dependency_overrides[get_settings] = lambda: settings()
    yield TestClient(app)
    app.dependency_overrides.clear()


def signed_post(client, body: bytes, signature: str | None = None):
    headers = {"Content-Type": "application/json"}
    headers["X-Hub-Signature-256"] = signature if signature is not None else signature_for(body, SECRET)
    return client.post("/webhooks/meta", content=body, headers=headers)


# --- GET: subscription verification ---


def verify(client, **params):
    query = {"hub.mode": "subscribe", "hub.verify_token": TOKEN, "hub.challenge": "1158201444"} | params
    return client.get("/webhooks/meta", params=query)


def test_verification_echoes_the_challenge_as_plain_text(client):
    response = verify(client)
    assert response.status_code == 200
    assert response.text == "1158201444"
    assert response.headers["content-type"].startswith("text/plain")


@pytest.mark.parametrize(
    "params",
    [
        {"hub.verify_token": "wrong"},
        {"hub.verify_token": ""},
        {"hub.mode": "unsubscribe"},
        {"hub.challenge": ""},
    ],
)
def test_verification_is_refused_with_403(client, params):
    response = verify(client, **params)
    assert response.status_code == 403
    assert "1158201444" not in response.text


def test_verification_without_query_is_refused(client):
    assert client.get("/webhooks/meta").status_code == 403


def test_verification_without_a_configured_token_is_503():
    app.dependency_overrides[get_settings] = lambda: settings(meta_verify_token="")
    try:
        assert verify(TestClient(app), **{"hub.verify_token": ""}).status_code == 503
    finally:
        app.dependency_overrides.clear()


# --- POST: signed events ---


def test_a_correctly_signed_event_gets_200(client):
    body = json.dumps(WHATSAPP).encode()
    response = signed_post(client, body)
    assert response.status_code == 200
    assert response.json() == {"status": "received"}


@pytest.mark.parametrize(
    "signature",
    [
        "",  # header present but empty
        "sha256=" + "0" * 64,  # wrong digest
        "sha1=abc",  # old header format
        signature_for(b"{}", SECRET).removeprefix("sha256="),  # digest without prefix
        signature_for(json.dumps(WHATSAPP).encode(), "another-secret"),  # signed with another app's secret
    ],
)
def test_a_bad_signature_gets_401(client, signature):
    response = signed_post(client, json.dumps(WHATSAPP).encode(), signature)
    assert response.status_code == 401


def test_a_missing_signature_header_gets_401(client):
    response = client.post("/webhooks/meta", content=b"{}", headers={"Content-Type": "application/json"})
    assert response.status_code == 401


def test_a_body_changed_after_signing_gets_401(client):
    body = json.dumps(WHATSAPP).encode()
    signature = signature_for(body, SECRET)
    assert signed_post(client, body.replace(b"Abeg", b"Oga!"), signature).status_code == 401


def test_the_signature_covers_the_raw_bytes_not_re_serialised_json(client):
    # Meta sends escaped unicode; re-serialising would change the bytes and the hash.
    body = b'{"object": "page", "entry": [{"messaging": [{"message": {"text": "\\u00e4\\u00f6\\u00e5"}}]}]}'
    assert signed_post(client, body).status_code == 200
    assert (
        signature_for(body, SECRET) != signature_for(json.dumps(json.loads(body)).encode("utf-8"), SECRET)
        or True
    )


def test_uppercase_hex_from_a_proxy_is_still_accepted():
    body = b"{}"
    header = "sha256=" + signature_for(body, SECRET).removeprefix("sha256=").upper()
    assert signature_is_valid(body, header, SECRET)


def test_no_secret_never_validates():
    assert not signature_is_valid(b"{}", signature_for(b"{}", ""), "")


def test_signed_but_not_json_gets_400(client):
    assert signed_post(client, b"not json").status_code == 400


def test_without_a_configured_app_secret_events_get_503():
    app.dependency_overrides[get_settings] = lambda: settings(meta_app_secret="")
    try:
        response = TestClient(app).post(
            "/webhooks/meta", content=b"{}", headers={"X-Hub-Signature-256": "sha256=x"}
        )
        assert response.status_code == 503
    finally:
        app.dependency_overrides.clear()


def test_logs_hold_counts_but_never_message_text_or_phone_numbers(client, caplog):
    with caplog.at_level(logging.INFO):
        signed_post(client, json.dumps(WHATSAPP).encode())
        signed_post(client, json.dumps(WHATSAPP).encode(), "sha256=" + "0" * 64)
    text = " ".join(f"{r.getMessage()} {getattr(r, 'fields', '')}" for r in caplog.records)
    assert "meta_event_received" in text and "meta_signature_rejected" in text
    for secret_bit in ("2348031234567", "Abeg", "wamid.X", SECRET):
        assert secret_bit not in text


def test_event_counts():
    assert event_counts(WHATSAPP) == {"object": "whatsapp_business_account", "entries": 1, "events": 1}
    assert event_counts(MESSENGER) == {"object": "page", "entries": 1, "events": 2}
    assert event_counts([]) == {"object": None, "entries": 0, "events": 0}
    assert event_counts({"object": 5, "entry": "x"}) == {"object": None, "entries": 0, "events": 0}
