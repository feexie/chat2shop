"""Fills price slots from the database and blocks every other amount.

The money rule (CLAUDE.md, docs/AGENT_SPEC.md section 3) is enforced here, in
code: the model's text is checked before the slots are filled, so any amount
found in it was written by the model.
"""

import re
import unicodedata
from collections.abc import Sequence

from app.agent.catalogue import Product

SLOT = re.compile(r"\{\{\s*price\s*:\s*(P\d+)\s*\}\}")

NUMBER_WORD = (
    r"(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|"
    r"twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)"
)
MONEY = re.compile(
    rf"""
      [₦$£€]                                     # any currency sign
    | \b(?:ngn|naira|kobo|bucks)\b
    | \bn\s?\d                                   # N15,000
    | (?:\d|\b{NUMBER_WORD})\s?k\b               # 15k, fifteen k
    | \b(?:hundred|thousand|million|grand)s?\b   # fifteen thousand
    | \d{{1,3}}(?:[,.\s]\d{{3}})+(?!\d)          # 15,000 or 15.000 or 15 000
    | (?!100\s?%)\b\d+\s?(?:%|percent\b)         # a discount; "100% cotton" is fine
    """,
    re.IGNORECASE | re.VERBOSE,
)
LONG_NUMBER = re.compile(r"\d{3,}")


class Blocked(Exception):
    """The reply may not be sent. code is safe to log."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


def find_money(text: str, products: Sequence[Product] = ()) -> bool:
    """True if the text holds anything that could be an amount of money.

    Short numbers (sizes, quantities) pass. Longer ones pass only when a
    product's name or sizes hold the same number, such as "Malt 330ml".
    """
    text = unicodedata.normalize("NFKC", text)
    if MONEY.search(text):
        return True
    known = {n for p in products for part in (p.name, *p.sizes) for n in LONG_NUMBER.findall(part)}
    long_numbers = LONG_NUMBER.findall(re.sub(r"\b100\s?%", "", text))
    return any(n not in known for n in long_numbers)


def compose(template: str, products: Sequence[Product]) -> str:
    """The final text for the buyer, or raises Blocked."""
    prices = {p.ref: p.price_text for p in products}
    slots = SLOT.findall(template)
    if any(ref not in prices for ref in slots):
        raise Blocked("unknown_product")
    if any(prices[ref] is None for ref in slots):
        raise Blocked("price_needs_vendor")
    bare = SLOT.sub(" ", template)
    if "{{" in bare or "}}" in bare:
        raise Blocked("bad_slot")
    if find_money(bare, products):
        raise Blocked("unslotted_price")
    return SLOT.sub(lambda m: prices[m.group(1)], template).strip()
