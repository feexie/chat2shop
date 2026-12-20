"""One vendor's catalogue, as the agent sees it (minimal A-07).

The whole catalogue goes into the prompt, which is fine for a small shop.
Search (A-06) replaces this when catalogues grow.
"""

import logging
from dataclasses import dataclass
from datetime import datetime

from supabase import Client

from app.money import deal_price_kobo, format_naira

logger = logging.getLogger("chat2shop.agent")

MAX_PRODUCTS = 80


@dataclass(frozen=True)
class Product:
    ref: str  # short id used in the prompt and in slots: P1, P2, ...
    name: str
    description: str | None
    price_kobo: int | None  # None only for on_request; use price_text for buyers
    available: bool
    sizes: tuple[str, ...] = ()
    colours: tuple[str, ...] = ()
    discount_pct: int = 0
    price_mode: str = "fixed"

    @property
    def price_text(self) -> str | None:
        """The price a buyer pays now; a running deal also shows the normal price.

        None when only the vendor may give the price: any mode but fixed (the
        wording for the others is task X-03), or no stored price.
        """
        if self.price_mode != "fixed" or self.price_kobo is None:
            return None
        normal = format_naira(self.price_kobo)
        if not self.discount_pct:
            return normal
        deal = format_naira(deal_price_kobo(self.price_kobo, self.discount_pct))
        return f"{deal} (deal price, normal price {normal})"


def load_catalogue(db: Client, vendor_id: str, now: datetime) -> list[Product]:
    """Products buyers may hear about: active and sold out, never hidden ones."""
    rows = (
        db.table("products")
        .select("name,description,price_kobo,price_mode,sizes,colours,stock,status,category_id")
        .eq("vendor_id", vendor_id)
        .in_("status", ["active", "sold_out"])
        .order("name")
        .limit(MAX_PRODUCTS + 1)
        .execute()
        .data
    )
    if len(rows) > MAX_PRODUCTS:
        logger.warning("catalogue_cut_short", extra={"fields": {"vendor_id": vendor_id, "max": MAX_PRODUCTS}})
        rows = rows[:MAX_PRODUCTS]
    promos = (
        db.table("promos")
        .select("category_id,discount_pct")
        .eq("vendor_id", vendor_id)
        .lte("starts_at", now.isoformat())
        .gt("ends_at", now.isoformat())
        .execute()
        .data
    )
    discounts = {p["category_id"]: p["discount_pct"] for p in promos}
    return [
        Product(
            ref=f"P{i}",
            name=row["name"],
            description=row.get("description"),
            price_kobo=row["price_kobo"],
            available=row["status"] == "active" and row["stock"] > 0,
            sizes=tuple(row.get("sizes") or ()),
            colours=tuple(row.get("colours") or ()),
            discount_pct=discounts.get(row.get("category_id"), 0),
            price_mode=row["price_mode"],
        )
        for i, row in enumerate(rows, start=1)
    ]
