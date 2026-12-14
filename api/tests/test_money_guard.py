"""Money helpers against the shared cases, and the guard on unslotted prices."""

import json
from pathlib import Path

import pytest

from app.agent.catalogue import Product
from app.agent.guard import Blocked, compose, find_money
from app.money import deal_price_kobo, format_naira

CASES = json.loads(
    (Path(__file__).resolve().parents[2] / "docs" / "money_cases.json").read_text(encoding="utf-8")
)
MALT = Product("P1", "Malt 330ml", None, 80000, True)


@pytest.mark.parametrize("case", CASES["format_naira"])
def test_format_naira(case):
    assert format_naira(case["kobo"]) == case["expected"]


@pytest.mark.parametrize("case", CASES["format_naira_invalid"])
def test_format_naira_refuses(case):
    with pytest.raises(ValueError):
        format_naira(case["kobo"])


@pytest.mark.parametrize("case", CASES["deal_price_kobo"])
def test_deal_price(case):
    assert deal_price_kobo(case["price_kobo"], case["discount_pct"]) == case["expected"]


@pytest.mark.parametrize("pct", [-1, 91, 1.5, True])
def test_deal_price_refuses_a_bad_discount(pct):
    with pytest.raises(ValueError):
        deal_price_kobo(100000, pct)


@pytest.mark.parametrize(
    "text",
    [
        "15k",
        "15 K",
        "fifteen k",
        "N15,000",
        "n15000",
        "₦15000",
        "₦ 5",
        "NGN 20",
        "15000",
        "15,000",
        "15.000",
        "15 000",
        "１５０００",
        "fifteen thousand naira",
        "two hundred",
        "only 500 for you",
        "10% off",
        "10 percent",
        "$20",
    ],
)
def test_an_amount_is_found(text):
    assert find_money(f"E be {text} o", [MALT])


@pytest.mark.parametrize(
    "text",
    ["Size 14 and 42 dey", "2 plates", "sizes 38, 39, 40", "Malt 330ml dey", "100% cotton", "k, e dey"],
)
def test_sizes_and_quantities_pass(text):
    assert not find_money(text, [MALT])


@pytest.mark.parametrize(
    ("template", "code"),
    [
        ("{{price:P2}}", "unknown_product"),
        ("{{total:P1}}", "bad_slot"),
        ("{{price:P1}} or 700", "unslotted_price"),
    ],
)
def test_compose_blocks(template, code):
    with pytest.raises(Blocked) as blocked:
        compose(template, [MALT])
    assert blocked.value.code == code


def test_compose_fills_slots():
    assert compose(" Malt 330ml na {{ price:P1 }} ", [MALT]) == "Malt 330ml na ₦800"
