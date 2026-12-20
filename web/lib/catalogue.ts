// Catalogue rules shared by the server query, the page and the tests.
// No server-only imports: safe in the browser too.

import type { PriceMode, PricePeriod } from "@/lib/industry-templates";
import { dealPriceKobo } from "@/lib/money";
import type { ProductStatus } from "@/lib/validation/product";

/** What a buyer sees: hidden wins, then sold out (by status or zero stock). */
export type ShownStatus = "active" | "hidden" | "sold_out";

export function shownStatus(status: ProductStatus, stock: number): ShownStatus {
  if (status === "hidden") return "hidden";
  if (status === "sold_out" || stock <= 0) return "sold_out";
  return "active";
}

export const STATUS_FILTERS = [
  { value: "", label: "All statuses" },
  { value: "active", label: "Active, in stock" },
  { value: "sold_out", label: "Sold out" },
  { value: "hidden", label: "Hidden" },
] as const;

export type StatusFilter = "" | ShownStatus;

export type CatalogueFilters = { q: string; category: string; status: StatusFilter };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SEARCH_MAX = 80;

type Params = Record<string, string | string[] | undefined>;

/** Read ?q=&category=&status= safely; anything unexpected is ignored. */
export function parseCatalogueFilters(params: Params): CatalogueFilters {
  const first = (value: string | string[] | undefined) =>
    (Array.isArray(value) ? value[0] : value) ?? "";
  const q = first(params.q).trim().replace(/\s+/g, " ").slice(0, SEARCH_MAX);
  const category = UUID.test(first(params.category)) ? first(params.category) : "";
  const rawStatus = first(params.status);
  const status = (["active", "sold_out", "hidden"] as const).find((s) => s === rawStatus) ?? "";
  return { q, category, status };
}

/** Escape a search term for a Postgres ILIKE pattern (backslash is the escape). */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`);
}

export type Promo = { category_id: string; discount_pct: number; starts_at: string; ends_at: string };

/**
 * Discount per category for promos running at `now`: starts_at <= now < ends_at,
 * the same half-open range the database uses to stop overlaps.
 */
export function activeDiscounts(promos: Promo[], now: Date): Map<string, number> {
  const at = now.getTime();
  const discounts = new Map<string, number>();
  for (const promo of promos) {
    if (Date.parse(promo.starts_at) <= at && at < Date.parse(promo.ends_at)) {
      discounts.set(promo.category_id, promo.discount_pct);
    }
  }
  return discounts;
}

export type CatalogueProduct = {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  priceMode: PriceMode;
  /** Null only when the price is on request. Show it with priceLabel. */
  priceKobo: number | null;
  /** Set only for a price per night, month or year. */
  pricePeriod: PricePeriod | null;
  negotiable: boolean;
  stock: number;
  status: ProductStatus;
  shown: ShownStatus;
  /** The main photo. */
  photoPath: string | null;
  photoCount: number;
  /** Set only while a promo runs on the category of a fixed-price product. */
  deal: { pct: number; priceKobo: number } | null;
};

/** Promos lower fixed prices only: never a price per period, never "on request". */
export function withDeal(
  product: Omit<CatalogueProduct, "deal" | "shown">,
  discounts: Map<string, number>,
): CatalogueProduct {
  const pct = discounts.get(product.categoryId);
  return {
    ...product,
    shown: shownStatus(product.status, product.stock),
    deal:
      pct && product.priceMode === "fixed" && product.priceKobo !== null
        ? { pct, priceKobo: dealPriceKobo(product.priceKobo, pct) }
        : null,
  };
}
