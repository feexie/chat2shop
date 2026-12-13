"""Fixture payloads for all three channels parse into one shape (task A-03).

Fixtures in tests/fixtures/meta/ follow the shapes in Meta's docs (URLs in
app/channels/normalise.py). Ids, names and numbers are fake.
"""

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from app.channels.normalise import IncomingMessage, parse_meta_payload

FIXTURES = Path(__file__).parent / "fixtures" / "meta"


def load(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def by_id(messages: list[IncomingMessage]) -> dict[str, IncomingMessage]:
    return {m.channel_message_id: m for m in messages}


# --- WhatsApp ---


def test_whatsapp_messages_parse_in_order_and_skip_reactions_and_statuses():
    messages = parse_meta_payload(load("whatsapp.json"))
    assert [m.channel_message_id for m in messages] == [
        "wamid.TEXT",  # once, though the batch repeats it
        "wamid.VOICE",
        "wamid.IMAGE",
        "wamid.BUTTON",
        "wamid.LIST",
        "wamid.TEMPLATE_BTN",
        "wamid.STICKER",
        "wamid.LOCATION",
        "wamid.UNSUPPORTED",
    ]
    assert all(m.channel == "whatsapp" and m.account_id == "PNID_1" for m in messages)


def test_whatsapp_text_keys_the_buyer_by_bsuid_and_keeps_name_and_number():
    text = by_id(parse_meta_payload(load("whatsapp.json")))["wamid.TEXT"]
    assert text == IncomingMessage(
        channel="whatsapp",
        account_id="PNID_1",
        channel_user_id="NG.1001",
        channel_message_id="wamid.TEXT",
        sent_at=datetime.fromtimestamp(1797170000, UTC),
        kind="text",
        body="Abeg how much for the blue gown?",
        display_name="Ada",
        phone="2348031234567",
    )


def test_whatsapp_buyer_with_a_username_and_no_number():
    image = by_id(parse_meta_payload(load("whatsapp.json")))["wamid.IMAGE"]
    assert image.channel_user_id == "NG.1002"
    assert image.phone is None
    assert image.display_name == "Tunde"


def test_whatsapp_voice_note_and_photo_keep_media_for_later():
    messages = by_id(parse_meta_payload(load("whatsapp.json")))
    voice, image = messages["wamid.VOICE"], messages["wamid.IMAGE"]
    assert (voice.kind, voice.body, voice.media_id, voice.media_mime) == (
        "audio",
        None,
        "MEDIA_AUDIO",
        "audio/ogg; codecs=opus",
    )
    assert (image.kind, image.body, image.media_id, image.media_mime) == (
        "image",
        "You get this one?",
        "MEDIA_IMAGE",
        "image/jpeg",
    )


def test_whatsapp_button_and_list_replies_become_text():
    messages = by_id(parse_meta_payload(load("whatsapp.json")))
    assert (messages["wamid.BUTTON"].kind, messages["wamid.BUTTON"].body) == ("text", "Size 42")
    assert (messages["wamid.LIST"].kind, messages["wamid.LIST"].body) == ("text", "Navy")
    assert (messages["wamid.TEMPLATE_BTN"].kind, messages["wamid.TEMPLATE_BTN"].body) == ("text", "Yes")


@pytest.mark.parametrize("message_id", ["wamid.STICKER", "wamid.LOCATION", "wamid.UNSUPPORTED"])
def test_whatsapp_types_the_agent_cannot_read_are_other(message_id):
    message = by_id(parse_meta_payload(load("whatsapp.json")))[message_id]
    assert message.kind == "other"
    assert message.media_id is None


def test_whatsapp_status_only_payload_has_no_messages():
    payload = load("whatsapp.json")
    payload["entry"][0]["changes"] = payload["entry"][0]["changes"][1:]
    assert parse_meta_payload(payload) == []


def test_whatsapp_without_bsuid_falls_back_to_the_number():
    payload = load("whatsapp.json")
    first = payload["entry"][0]["changes"][0]["value"]["messages"][0]
    del first["from_user_id"]
    text = parse_meta_payload(payload)[0]
    assert text.channel_user_id == "2348031234567"
    assert text.phone == "2348031234567"


# --- Messenger ---


def test_messenger_messages_parse_and_skip_echoes_reads_and_plugin_users():
    messages = parse_meta_payload(load("messenger.json"))
    assert [m.channel_message_id for m in messages] == [
        "m_TEXT",
        "m_QUICK",
        "m_AUDIO",
        "m_IMAGE",
        "m_VIDEO",
        "m_POSTBACK",
    ]
    assert all(
        m.channel == "messenger" and m.account_id == "PAGE_1" and m.channel_user_id == "PSID_1"
        for m in messages
    )


def test_messenger_kinds_bodies_and_media():
    messages = by_id(parse_meta_payload(load("messenger.json")))
    summary = {mid: (m.kind, m.body, m.media_id) for mid, m in messages.items()}
    assert summary == {
        "m_TEXT": ("text", "Good evening, una still get the red shoe?", None),
        "m_QUICK": ("text", "Size 40", None),
        "m_AUDIO": ("audio", None, "https://cdn.example.com/audio.mp4"),
        "m_IMAGE": ("image", "this one", "https://cdn.example.com/photo.jpg"),
        "m_VIDEO": ("other", None, None),
        "m_POSTBACK": ("text", "Buy now", None),
    }


def test_messenger_timestamps_are_milliseconds():
    text = by_id(parse_meta_payload(load("messenger.json")))["m_TEXT"]
    assert text.sent_at == datetime.fromtimestamp(1797170000, UTC)
    assert text.display_name is None and text.phone is None


# --- Instagram ---


def test_instagram_messages_parse_and_skip_echoes_deletes_and_self_tests():
    messages = parse_meta_payload(load("instagram.json"))
    summary = [(m.channel_message_id, m.channel_user_id, m.kind) for m in messages]
    assert summary == [
        ("aWdf_TEXT", "IGSID_1", "text"),
        ("aWdf_AUDIO", "IGSID_1", "audio"),
        ("aWdf_REEL", "IGSID_1", "other"),
        ("aWdf_UNSUPPORTED", "IGSID_1", "other"),
        ("aWdf_CHANGES", "IGSID_2", "text"),  # the changes[] form; comments are skipped
    ]
    assert all(m.channel == "instagram" and m.account_id == "IG_1" for m in messages)
    assert messages[1].media_id == "https://cdn.example.com/ig-audio.mp4"
    assert messages[4].sent_at == datetime.fromtimestamp(1797170010, UTC)


# --- Anything else ---


@pytest.mark.parametrize(
    "payload",
    [
        None,
        [],
        "text",
        {},
        {"object": "user", "entry": [{"changes": [{"field": "name", "value": {}}]}]},
        {"object": "page", "entry": "not a list"},
        {"object": "page", "entry": [{"messaging": [{}, None, {"sender": {"id": "P"}}]}]},
        {
            "object": "whatsapp_business_account",
            "entry": [{"changes": [{"field": "messages", "value": None}]}],
        },
        {
            "object": "whatsapp_business_account",
            "entry": [
                {"changes": [{"field": "messages", "value": {"metadata": {}, "messages": [{"id": "w"}]}}]}
            ],
        },
    ],
)
def test_odd_payloads_give_no_messages_and_no_error(payload):
    assert parse_meta_payload(payload) == []


def test_a_message_without_a_timestamp_is_skipped():
    payload = load("messenger.json")
    del payload["entry"][0]["messaging"][0]["timestamp"]
    assert "m_TEXT" not in by_id(parse_meta_payload(payload))
