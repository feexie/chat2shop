import { describe, expect, test } from "vitest";
import {
  activeDiscounts,
  escapeLike,
  parseCatalogueFilters,
  shownStatus,
  withDeal,
} from "../lib/catalogue";
import { dealPriceKobo } from "../lib/money";
import { priceLabel } from "../lib/price";
import { checkPrice, checkStock } from "../lib/validation/product";

const CAT = "c0000000-0000-4000-8000-000000000001";
const CAT2 = "c0000000-0000-4000-8000-000000000002";

describe("shownStatus", () => {
  test.each([
    ["active", 3, "active"],
    ["active", 0, "sold_out"],
    ["sold_out", 5, "sold_out"],
    ["hidden", 0, "hidden"],
    ["hidden", 5, "hidden"],
  ] as const)("%s with stock %i shows as %s", (status, stock, expected) => {
    expect(shownStatus(status, stock)).toBe(expected);
  });
});

describe("parseCatalogueFilters", () => {
  test("keeps valid values, trims and collapses search", () => {
    expect(parseCatalogueFilters({ q: "  navy   midi ", category: CAT, status: "sold_out" })).toEqual({
      q: "navy midi",
      category: CAT,
      status: "sold_out",
    });
  });
  test("ignores junk and takes the first of repeated params", () => {
    expect(parseCatalogueFilters({ q: ["a", "b"], category: "Gowns", status: "deleted" })).toEqual({
      q: "a",
      category: "",
      status: "",
    });
  });
  test("limits search length", () => {
    expect(parseCatalogueFilters({ q: "x".repeat(200) }).q).toHaveLength(80);
  });
  test("empty when nothing is given", () => {
    expect(parseCatalogueFilters({})).toEqual({ q: "", category: "", status: "" });
  });
});

test.each([
  ["navy", "navy"],
  ["50% off", "50\\% off"],
  ["size_42", "size\\_42"],
  ["back\\slash", "back\\\\slash"],
])("escapeLike(%j) -> %j", (input, expected) => expect(escapeLike(input)).toBe(expected));

describe("activeDiscounts", () => {
  const promo = { category_id: CAT, discount_pct: 15, starts_at: "2026-12-12T10:00:00Z", ends_at: "2026-12-12T18:00:00Z" };
  test.each([
    ["2026-12-12T09:59:59Z", false, "before start"],
    ["2026-12-12T10:00:00Z", true, "exactly at start"],
    ["2026-12-12T17:59:59Z", true, "just before end"],
    ["2026-12-12T18:00:00Z", false, "exactly at end (expired)"],
  ])("at %s: active %s (%s)", (now, active) => {
    expect(activeDiscounts([promo], new Date(now)).get(CAT)).toBe(active ? 15 : undefined);
  });
  test("only the running promo's category gets a discount", () => {
    const later = { ...promo, category_id: CAT2, starts_at: "2026-12-13T00:00:00Z", ends_at: "2026-12-14T00:00:00Z" };
    const discounts = activeDiscounts([promo, later], new Date("2026-12-12T12:00:00Z"));
    expect([...discounts]).toEqual([[CAT, 15]]);
  });
});

describe("withDeal", () => {
  const base = {
    id: "p1",
    name: "Gown",
    categoryId: CAT,
    categoryName: "Gowns",
    priceKobo: 1234500,
    priceMode: "fixed" as const,
    pricePeriod: null,
    negotiable: false,
    stock: 2,
    status: "active" as const,
    photoPath: null,
    photoCount: 0,
  };
  test("deal price comes from dealPriceKobo", () => {
    const product = withDeal(base, new Map([[CAT, 10]]));
    expect(product.deal).toEqual({ pct: 10, priceKobo: dealPriceKobo(1234500, 10) });
    expect(product.deal?.priceKobo).toBe(1110000);
  });
  test("no price, no deal, even while a promo runs", () => {
    expect(withDeal({ ...base, priceMode: "on_request", priceKobo: null }, new Map([[CAT, 10]])).deal).toBeNull();
  });
  test("a price per period is never discounted; a negotiable fixed price is", () => {
    const discounts = new Map([[CAT, 10]]);
    expect(withDeal({ ...base, priceMode: "per_period", pricePeriod: "year" }, discounts).deal).toBeNull();
    expect(withDeal({ ...base, negotiable: true }, discounts).deal?.priceKobo).toBe(1110000);
  });
  test("no promo, no deal", () => {
    expect(withDeal(base, new Map([[CAT2, 10]])).deal).toBeNull();
  });
  test("stock 0 shows as sold out", () => {
    expect(withDeal({ ...base, stock: 0 }, new Map()).shown).toBe("sold_out");
  });
});

test.each([
  [2400000, null, "₦24,000"],
  [350000000, "year", "₦3,500,000 a year"],
  [4500000, "night", "₦45,000 a night"],
  [null, null, "Price on request"],
] as const)("priceLabel(%j, %j) -> %s", (kobo, period, expected) => {
  expect(priceLabel(kobo, period)).toBe(expected);
});

describe("quick edit rules", () => {
  test.each([
    ["24,000", 2400000],
    ["₦18500", 1850000],
  ])("price %j -> %i kobo", (text, kobo) => expect(checkPrice(text)).toEqual({ ok: true, kobo }));
  test.each(["", "24k", "0", "60,000,000"])("price %j is rejected", (text) => {
    expect(checkPrice(text).ok).toBe(false);
  });
  test.each([["0", 0], [" 12 ", 12]])("stock %j -> %i", (text, stock) => {
    expect(checkStock(text)).toEqual({ ok: true, stock });
  });
  test.each(["", "-1", "2.5", "100001"])("stock %j is rejected", (text) => {
    expect(checkStock(text).ok).toBe(false);
  });
});
