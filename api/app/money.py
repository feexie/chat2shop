"""Shared money helpers for api/. Every amount a buyer sees goes through format_naira.

Money is integer kobo. Integer maths only, so results match web/lib/money.ts
exactly; docs/money_cases.json is the contract both sides are tested against.
The deal price rounding rule is explained in web/lib/money.ts.
"""

MAX_DISCOUNT_PCT = 90
MAX_KOBO = 2**53 - 1  # the same safe range as the TypeScript helper


def _check_kobo(value: int, name: str) -> None:
    if not isinstance(value, int) or isinstance(value, bool) or abs(value) > MAX_KOBO:
        raise ValueError(f"{name} must be a whole number of kobo")


def format_naira(kobo: int) -> str:
    """2400000 -> "₦24,000"; kobo are shown only when there are some."""
    _check_kobo(kobo, "kobo")
    naira, rest = divmod(abs(kobo), 100)
    return f"{'-' if kobo < 0 else ''}₦{naira:,}" + (f".{rest:02d}" if rest else "")


def deal_price_kobo(price_kobo: int, discount_pct: int) -> int:
    """Price after a discount, rounded down to ₦50 (then ₦1, then 1 kobo), never free."""
    _check_kobo(price_kobo, "price_kobo")
    if price_kobo < 0:
        raise ValueError("price_kobo must not be negative")
    if (
        not isinstance(discount_pct, int)
        or isinstance(discount_pct, bool)
        or not 0 <= discount_pct <= MAX_DISCOUNT_PCT
    ):
        raise ValueError(f"discount_pct must be a whole number from 0 to {MAX_DISCOUNT_PCT}")
    if discount_pct == 0 or price_kobo == 0:
        return price_kobo
    for step in (5000, 100, 1):
        rounded = price_kobo * (100 - discount_pct) // (100 * step) * step
        if rounded > 0:
            return rounded
    return 1
