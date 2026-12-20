"""The minimal sales agent (task A-07), from signed webhook to sent reply.

Groq and Meta are mocked with httpx.MockTransport and the database with a
small in-memory stand-in; no real calls. supabase/tests/auto_reply_check.sql
checks the real database side.
"""

import json
import logging
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient

from app.channels.meta_webhook import db_provider, http_provider, signature_for
from app.config import Settings, get_settings
from app.main import app

SECRET = "test-app-secret"
GROQ_KEY = "test-groq-key"
VENDOR = "vendor-1"
ENGLISH_LINE = "A person from Calabar Kitchen will follow up with you on this."
PIDGIN_LINE = "Person from Calabar Kitchen go follow you up for this one."


class Query:
    """The few supabase-py table calls the agent makes."""

    def __init__(self, db: "FakeDb", table: str):
        self.db, self.name, self.tests, self.values, self.max = db, table, [], None, None
        self.sort: tuple[str, bool] | None = None
        self.columns: list[str] | None = None

    def select(self, columns):
        self.columns = columns.split(",")
        return self

    def update(self, values):
        self.values = values
        return self

    def _where(self, test):
        self.tests.append(test)
        return self

    def eq(self, key, value):
        return self._where(lambda r: r.get(key) == value)

    def is_(self, key, value):
        assert value == "null"
        return self._where(lambda r: r.get(key) is None)

    def in_(self, key, values):
        return self._where(lambda r: r.get(key) in values)

    def lte(self, key, value):
        return self._where(lambda r: r[key] <= value)

    def gt(self, key, value):
        return self._where(lambda r: r[key] > value)

    def order(self, key, desc=False):
        self.sort = (key, desc)
        return self

    def limit(self, n):
        self.max = n
        return self

    def execute(self):
        if self.name in self.db.broken:
            raise RuntimeError("private database detail")
        rows = [r for r in self.db.tables[self.name] if all(test(r) for test in self.tests)]
        if self.values is not None:
            for row in rows:
                row.update(self.values)
        if self.sort:
            rows.sort(key=lambda r: r[self.sort[0]], reverse=self.sort[1])
        data = [dict(r) for r in rows[: self.max]]
        if self.columns:  # only what was asked for, so a forgotten column fails
            data = [{k: r[k] for k in self.columns if k in r} for r in data]
        return SimpleNamespace(data=data)


class FakeDb:
    def __init__(self):
        self.broken: set[str] = set()
        self.usage = 0
        self.tables = {
            "vendors": [{"id": VENDOR, "business_name": "Calabar Kitchen", "auto_reply": True}],
            "products": [
                product("Jollof Rice", 1800000),
                product("Afang Soup", 2500000, stock=0),
                product("Secret Stew", 900000, status="hidden"),
                product("Other Shop Cake", 700000, vendor_id="vendor-2"),
            ],
            "promos": [],
            "conversations": [{"id": "conv-1", "vendor_id": VENDOR, "paused_until": None}],
            "messages": [],
        }

    @property
    def conversation(self) -> dict:
        return self.tables["conversations"][0]

    @property
    def sent(self) -> list[dict]:
        return [m for m in self.tables["messages"] if m["direction"] == "out"]

    def table(self, name):
        return Query(self, name)

    def rpc(self, name, params):
        return SimpleNamespace(execute=lambda: SimpleNamespace(data=getattr(self, name)(params)))

    def ingest_incoming_message(self, p):
        messages = self.tables["messages"]
        found = [m for m in messages if m.get("channel_message_id") == p["p_channel_message_id"]]
        outcome = "duplicate" if found else "stored"
        if not found:
            found = [
                {
                    "id": f"in-{len(messages)}",
                    "vendor_id": VENDOR,
                    "conversation_id": "conv-1",
                    "direction": "in",
                    "kind": p["p_kind"],
                    "body": p["p_body"],
                    "status": None,
                    "created_at": p["p_sent_at"],
                    "channel_message_id": p["p_channel_message_id"],
                }
            ]
            messages += found
        ids = {"vendor_id": VENDOR, "conversation_id": "conv-1", "message_id": found[0]["id"]}
        return [{"outcome": outcome} | ids]

    def outgoing_target(self, p):
        return [
            {
                "channel": "whatsapp",
                "account_id": "PNID_1",
                "channel_user_id": "NG.1",
                "phone": "2348031234567",
                "last_inbound_at": max(
                    m["created_at"] for m in self.tables["messages"] if m["direction"] == "in"
                ),
            }
        ]

    def record_outgoing_message(self, p):
        self.usage += p["p_status"] == "sent"
        self.tables["messages"].append(
            {
                "id": f"out-{len(self.tables['messages'])}",
                "vendor_id": p["p_vendor_id"],
                "conversation_id": p["p_conversation_id"],
                "direction": "out",
                "kind": p["p_kind"],
                "body": p["p_body"],
                "status": p["p_status"],
                "created_at": datetime.now(UTC).isoformat(),
                "channel_message_id": p["p_channel_message_id"],
            }
        )
        return self.tables["messages"][-1]["id"]


def product(name, price_kobo, stock=5, status="active", vendor_id=VENDOR, **price):
    return {
        "vendor_id": vendor_id,
        "name": name,
        "description": None,
        "price_kobo": price_kobo,
        "sizes": [],
        "colours": [],
        "stock": stock,
        "status": status,
        "category_id": "cat-1",
        "price_mode": "fixed",
        "price_period": None,
        "negotiable": False,
    } | price


def answer(reply, products=(), handoff=False, language="english"):
    return {"language": language, "reply": reply, "products": list(products), "handoff": handoff}


class FakeNet:
    """Answers as Groq with self.answer, and as Meta with a success."""

    def __init__(self):
        self.answer: object = answer("Hello! What would you like?")
        self.groq_status = 200
        self.meta_status = 200
        self.groq: list[httpx.Request] = []
        self.meta: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.url.host == "api.groq.com":
            self.groq.append(request)
            content = self.answer if isinstance(self.answer, str) else json.dumps(self.answer)
            return httpx.Response(self.groq_status, json={"choices": [{"message": {"content": content}}]})
        assert request.url.host == "graph.facebook.com"
        self.meta.append(request)
        if self.meta_status != 200:
            return httpx.Response(self.meta_status, json={"error": {"code": 190}})
        return httpx.Response(200, json={"messages": [{"id": f"wamid.OUT{len(self.meta)}"}]})

    @property
    def prompt(self) -> list[dict]:
        return json.loads(self.groq[-1].content)["messages"]


@pytest.fixture
def db():
    return FakeDb()


@pytest.fixture
def net():
    return FakeNet()


@pytest.fixture
def client(db, net):
    use_settings(groq_api_key=GROQ_KEY, groq_chat_model="test-model")
    app.dependency_overrides[db_provider] = lambda: lambda: db
    app.dependency_overrides[http_provider] = lambda: lambda: httpx.Client(transport=httpx.MockTransport(net))
    yield TestClient(app)
    app.dependency_overrides.clear()


def use_settings(**extra):
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None, meta_app_secret=SECRET, whatsapp_access_token="test-wa-token", **extra
    )


def buyer_says(client, text, message_id="wamid.IN1", age=timedelta(seconds=5), field="messages", **message):
    sent_at = int((datetime.now(UTC) - age).timestamp())
    body = {"from": "2348031234567", "id": message_id, "timestamp": str(sent_at)}
    body |= message or {"type": "text", "text": {"body": text}}
    value = {"metadata": {"phone_number_id": "PNID_1"}, "messages": [body]}
    payload = {
        "object": "whatsapp_business_account",
        "entry": [{"id": "WABA", "changes": [{"field": field, "value": value}]}],
    }
    raw = json.dumps(payload).encode()
    response = client.post(
        "/webhooks/meta", content=raw, headers={"X-Hub-Signature-256": signature_for(raw, SECRET)}
    )
    assert response.status_code == 200
    return response


# Products are sorted by name: P1 is Afang Soup (sold out), P2 is Jollof Rice.


def test_a_grounded_reply_is_sent_stored_and_counted(client, db, net):
    net.answer = answer("Yes, Jollof Rice is available at {{price:P2}}.", ["P2"])
    buyer_says(client, "How much is jollof rice?")

    expected = "Yes, Jollof Rice is available at ₦18,000."
    assert json.loads(net.meta[0].content)["text"]["body"] == expected
    assert [(m["body"], m["status"], m["channel_message_id"]) for m in db.sent] == [
        (expected, "sent", "wamid.OUT1")
    ]
    assert db.usage == 1
    assert "handoff_at" not in db.conversation


def test_the_prompt_holds_only_this_vendors_visible_products(client, net):
    buyer_says(client, "Wetin una get?")
    system = net.prompt[0]["content"]
    catalogue = json.loads(system.split("CATALOGUE (JSON)\n")[1])
    assert [(p["ref"], p["name"], p["price"], p["available"]) for p in catalogue] == [
        ("P1", "Afang Soup", "₦25,000", False),
        ("P2", "Jollof Rice", "₦18,000", True),
    ]
    assert "Secret Stew" not in system and "Other Shop Cake" not in system
    assert net.prompt[-1] == {"role": "user", "content": "Wetin una get?"}
    assert "2348031234567" not in net.groq[0].content.decode()
    assert net.groq[0].headers["authorization"] == f"Bearer {GROQ_KEY}"


def test_a_pidgin_reply(client, db, net):
    net.answer = answer("Jollof Rice dey. Na {{price:P2}}.", ["P2"], language="pidgin")
    buyer_says(client, "Abeg jollof dey?")
    assert db.sent[0]["body"] == "Jollof Rice dey. Na ₦18,000."


def test_a_running_deal_sets_the_price(client, db, net):
    now = datetime.now(UTC)
    db.tables["promos"] = [
        {
            "vendor_id": VENDOR,
            "category_id": "cat-1",
            "discount_pct": 10,
            "starts_at": (now - timedelta(hours=1)).isoformat(),
            "ends_at": (now + timedelta(hours=1)).isoformat(),
        }
    ]
    net.answer = answer("It is {{price:P2}}.", ["P2"])
    buyer_says(client, "Price of jollof?")
    assert db.sent[0]["body"] == "It is ₦16,200 (deal price, normal price ₦18,000)."


def test_earlier_messages_are_sent_without_our_amounts(client, net):
    net.answer = answer("It is {{price:P2}}.", ["P2"])
    buyer_says(client, "How much is jollof?", age=timedelta(minutes=2))
    buyer_says(client, "And e still dey?", message_id="wamid.IN2", age=timedelta(0))
    contents = [(m["role"], m["content"]) for m in net.prompt[1:]]
    assert sorted(contents[:-1]) == [("assistant", "It is [price]."), ("user", "How much is jollof?")]
    assert contents[-1] == ("user", "And e still dey?")


# --- Unknown products and other things the catalogue does not answer ---


@pytest.mark.parametrize(("language", "line"), [("english", ENGLISH_LINE), ("pidgin", PIDGIN_LINE)])
def test_an_unknown_product_is_handed_to_a_person(client, db, net, language, line):
    net.answer = answer("", handoff=True, language=language)
    buyer_says(client, "Do you have pizza?")
    assert db.sent[0]["body"] == line
    assert db.conversation["handoff_reason"] == "agent_unsure"
    assert db.conversation["handoff_at"]
    assert db.usage == 1


def test_the_part_the_catalogue_answers_is_kept(client, db, net):
    net.answer = answer("Jollof Rice is {{price:P2}}.", ["P2"], handoff=True)
    buyer_says(client, "How much is jollof and do you deliver to Kubwa?")
    assert db.sent[0]["body"] == f"Jollof Rice is ₦18,000. {ENGLISH_LINE}"


@pytest.mark.parametrize("reply", ["Pizza is {{price:P9}}.", "We have pizza!"])
def test_a_product_that_does_not_exist_is_never_sent(client, db, net, reply):
    net.answer = answer(reply, ["P9"])
    buyer_says(client, "Pizza?")
    assert db.sent[0]["body"] == ENGLISH_LINE
    assert db.conversation["handoff_reason"] == "unknown_product"


def test_an_amount_the_model_wrote_is_never_sent(client, db, net):
    net.answer = answer("Jollof Rice is ₦18,000.", ["P2"])  # right amount, but not from a slot
    buyer_says(client, "How much?")
    assert db.sent[0]["body"] == f"Let me confirm the price for you. {ENGLISH_LINE}"
    assert db.conversation["handoff_reason"] == "unslotted_price"


# --- Prices only the vendor can give (migration 007) ---

VENDOR_PRICE_LINE = "The vendor will confirm the price for you."
RENTAL = product("Wuse Flat", 350000000, price_mode="per_period", price_period="year", negotiable=True)
ON_REQUEST = product("Wuse Flat", None, price_mode="on_request")


@pytest.fixture(params=[RENTAL, ON_REQUEST], ids=["per_period", "on_request"])
def flat(request, db):
    """A flat, P3 in the catalogue, while a deal runs on its category."""
    db.tables["products"].append(dict(request.param))
    now = datetime.now(UTC)
    db.tables["promos"] = [
        {
            "vendor_id": VENDOR,
            "category_id": "cat-1",
            "discount_pct": 10,
            "starts_at": (now - timedelta(hours=1)).isoformat(),
            "ends_at": (now + timedelta(hours=1)).isoformat(),
        }
    ]


def test_the_model_never_sees_a_vendor_price(client, net, flat):
    buyer_says(client, "Hi")
    system = net.prompt[0]["content"]
    entry = json.loads(system.split("CATALOGUE (JSON)\n")[1])[2]
    assert (entry["ref"], entry["name"], entry["price"]) == ("P3", "Wuse Flat", None)
    for amount in ("3,500,000", "3,150,000", "350000000"):
        assert amount not in system


@pytest.mark.parametrize("handoff", [True, False])  # handed over even if the model forgets
def test_a_vendor_price_is_handed_over(client, db, net, flat, handoff):
    net.answer = answer("Yes, the Wuse Flat is available.", ["P3"], handoff=handoff)
    buyer_says(client, "How much is the flat in Wuse?")
    assert db.sent[0]["body"] == f"Yes, the Wuse Flat is available. {VENDOR_PRICE_LINE} {ENGLISH_LINE}"
    assert db.conversation["handoff_reason"] == "price_needs_vendor"
    assert db.conversation["handoff_at"]


@pytest.mark.parametrize(
    ("language", "line"),
    [
        ("english", f"{VENDOR_PRICE_LINE} {ENGLISH_LINE}"),
        ("pidgin", f"The vendor go confirm the price for you. {PIDGIN_LINE}"),
    ],
)
def test_a_slot_for_a_vendor_price_is_never_filled(client, db, net, flat, language, line):
    net.answer = answer("The flat is {{price:P3}}, jollof is {{price:P2}}.", ["P3", "P2"], language=language)
    buyer_says(client, "Tell me about the flat")
    assert db.sent[0]["body"] == line
    assert db.conversation["handoff_reason"] == "price_needs_vendor"


def test_an_amount_the_model_wrote_for_a_vendor_price_is_blocked(client, db, net, flat):
    net.answer = answer("The flat is 3.5 million naira a year.", ["P3"])
    buyer_says(client, "How much is the flat?")
    assert db.sent[0]["body"] == f"Let me confirm the price for you. {ENGLISH_LINE}"
    assert db.conversation["handoff_reason"] == "unslotted_price"


def test_other_questions_about_a_vendor_priced_product_are_answered(client, db, net, flat):
    net.answer = answer("Yes, the Wuse Flat is available.", ["P3"])
    buyer_says(client, "Is the flat still available?")
    assert db.sent[0]["body"] == "Yes, the Wuse Flat is available."
    assert "handoff_at" not in db.conversation


def test_fixed_products_beside_a_vendor_priced_one_keep_their_price(client, db, net):
    db.tables["products"].append(dict(ON_REQUEST))
    net.answer = answer("Jollof Rice is {{price:P2}}.", ["P2"])
    buyer_says(client, "How much is jollof?")
    assert db.sent[0]["body"] == "Jollof Rice is ₦18,000."


def test_a_negotiable_fixed_price_is_quoted_as_stored(client, db, net):
    db.tables["products"].append(product("Toyota Corolla", 850000000, negotiable=True))
    net.answer = answer("The Corolla is {{price:P3}}.", ["P3"])
    buyer_says(client, "How much is the Corolla?")
    assert db.sent[0]["body"] == "The Corolla is ₦8,500,000."
    assert "handoff_at" not in db.conversation


# --- The model fails ---


@pytest.mark.parametrize(
    ("status", "content", "reason"),
    [
        (429, "", "llm_http_429"),
        (200, "not json", "llm_bad_answer"),
        (200, "[]", "llm_bad_answer"),
        (200, {"reply": "Hi"}, "llm_bad_answer"),
    ],
)
def test_a_model_failure_still_answers_the_buyer(client, db, net, status, content, reason):
    net.groq_status, net.answer = status, content
    buyer_says(client, "Abeg wetin dey?")
    assert db.sent[0]["body"] == PIDGIN_LINE
    assert db.conversation["handoff_reason"] == reason


def test_a_catalogue_error_still_answers_the_buyer(client, db, net):
    db.broken.add("products")
    buyer_says(client, "What do you sell?")
    assert db.sent[0]["body"] == ENGLISH_LINE
    assert net.groq == []


# --- One reply per message ---


def test_a_duplicate_webhook_sends_nothing_more(client, db, net):
    for _ in range(3):
        buyer_says(client, "Hi")
    assert len(net.groq) == len(net.meta) == len(db.sent) == db.usage == 1


def test_a_failed_send_is_not_retried_by_a_duplicate(client, db, net):
    net.meta_status = 400
    buyer_says(client, "Hi")
    buyer_says(client, "Hi")
    assert len(net.meta) == 1
    assert db.usage == 0
    assert db.conversation["handoff_reason"] == "reply_not_sent"


def test_a_retry_answers_a_message_that_was_stored_but_not_claimed(client, db, net):
    db.broken.add("vendors")
    buyer_says(client, "Hi")
    assert net.meta == []
    db.broken.clear()
    buyer_says(client, "Hi")
    assert len(net.meta) == 1


# --- When the agent stays silent ---


def assert_silent(db, net):
    assert net.groq == [] and net.meta == [] and db.sent == [] and db.usage == 0


@pytest.mark.parametrize("flag", [False, None])
def test_flag_off_means_no_reply_but_the_message_is_stored(client, db, net, flag):
    db.tables["vendors"][0]["auto_reply"] = flag
    buyer_says(client, "Hi")
    assert_silent(db, net)
    assert len(db.tables["messages"]) == 1


def test_no_reply_outside_24_hours(client, db, net):
    buyer_says(client, "Hi", age=timedelta(hours=24, seconds=5))
    assert_silent(db, net)


def test_a_reply_just_inside_24_hours(client, net):
    buyer_says(client, "Hi", age=timedelta(hours=23, minutes=59))
    assert len(net.meta) == 1


def test_no_reply_while_the_conversation_is_paused(client, db, net):
    db.conversation["paused_until"] = (datetime.now(UTC) + timedelta(minutes=10)).isoformat()
    buyer_says(client, "Hi")
    assert_silent(db, net)


def test_no_reply_without_the_groq_key(client, db, net):
    use_settings(groq_api_key="", groq_chat_model="test-model")
    buyer_says(client, "Hi")
    assert_silent(db, net)


@pytest.mark.parametrize(
    ("setting", "used"),
    [
        ({}, "openai/gpt-oss-120b"),
        ({"groq_chat_model": " "}, "openai/gpt-oss-120b"),
        ({"groq_chat_model": "another/model"}, "another/model"),
    ],
)
def test_the_model_has_a_default(client, net, monkeypatch, setting, used):
    monkeypatch.delenv("GROQ_CHAT_MODEL", raising=False)
    use_settings(groq_api_key=GROQ_KEY, **setting)
    buyer_says(client, "Hi")
    assert json.loads(net.groq[0].content)["model"] == used
    assert len(net.meta) == 1


def test_our_own_messages_are_never_answered(client, db, net):
    buyer_says(client, "Hello from the shop", field="smb_message_echoes")
    assert_silent(db, net)


def test_only_texts_are_answered(client, db, net):
    buyer_says(client, "", type="audio", audio={"id": "MEDIA_1", "mime_type": "audio/ogg"})
    assert_silent(db, net)


def test_logs_never_hold_the_key_or_message_text(client, db, net, caplog):
    with caplog.at_level(logging.DEBUG):
        net.answer = answer("Jollof Rice is ₦18,000.", ["P2"])
        buyer_says(client, "Private buyer question")
        db.broken.add("vendors")
        buyer_says(client, "Private buyer question", message_id="wamid.IN2")
    text = " ".join(f"{r.getMessage()} {getattr(r, 'fields', '')} {r.exc_info or ''}" for r in caplog.records)
    assert "agent_reply_blocked" in text and "auto_reply_failed" in text
    for private in (GROQ_KEY, "Private buyer question", "Jollof", "2348031234567", "private database"):
        assert private not in text
