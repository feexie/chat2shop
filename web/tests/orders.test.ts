import { describe, expect, test } from "vitest";
import {
  dateFrom,
  orderBadge,
  orderItemLabel,
  orderRef,
  ordersHref,
  parseOrderFilters,
} from "../lib/orders";

// Sat 12 Dec 2026, 12:00 in Nigeria.
const NOW = new Date("2026-12-12T11:00:00Z");

describe("parseOrderFilters", () => {
  test("keeps valid values", () => {
    expect(parseOrderFilters({ status: "flagged", date: "7d", channel: "instagram" })).toEqual({
      status: "flagged",
      date: "7d",
      channel: "instagram",
    });
  });
  test("ignores junk and repeated params", () => {
    expect(parseOrderFilters({ status: "paid'--", date: ["today", "7d"], channel: "telegram" })).toEqual({
      status: "",
      date: "today",
      channel: "",
    });
  });
});

test("ordersHref changes one filter and drops empty ones", () => {
  const filters = { status: "paid", date: "7d", channel: "" } as const;
  expect(ordersHref(filters, { status: "" })).toBe("/dashboard/orders?date=7d");
  expect(ordersHref(filters, { channel: "messenger" })).toBe("/dashboard/orders?status=paid&date=7d&channel=messenger");
  expect(ordersHref({ status: "", date: "", channel: "" }, {})).toBe("/dashboard/orders");
});

test.each([
  ["", null],
  ["today", "2026-12-11T23:00:00.000Z"],
  ["7d", "2026-12-05T23:00:00.000Z"],
  ["30d", "2026-11-12T23:00:00.000Z"],
] as const)("dateFrom(%j) counts Nigeria days", (filter, iso) => {
  expect(dateFrom(filter, NOW)?.toISOString() ?? null).toBe(iso);
});

describe("orderBadge", () => {
  const base = { status: "held" as const, gateway: null, hold_expires_at: null, flagged: false };
  test.each([
    [{ status: "paid", gateway: "opay" }, "Verified by OPay", "ok"],
    [{ status: "paid", gateway: "opay", flagged: true }, "Verified by OPay", "ok"],
    [{ status: "awaiting_payment" }, "Awaiting payment", "warn"],
    [{ status: "awaiting_payment", flagged: true }, "Claimed, not paid", "bad"],
    [{ status: "held", hold_expires_at: "2026-12-12T11:21:30Z" }, "Held · 22 min", "warn"],
    [{ status: "held", hold_expires_at: "2026-12-12T10:59:00Z" }, "Held · ending", "warn"],
    [{ status: "held" }, "Held", "warn"],
    [{ status: "cancelled" }, "Cancelled", "gray"],
    [{ status: "expired", flagged: true }, "Hold expired", "gray"],
  ] as const)("%j -> %s", (overrides, label, tone) => {
    expect(orderBadge({ ...base, ...overrides }, NOW)).toEqual({ label, tone });
  });
});

test.each([
  [{ qty: 4, productName: "Classic Loafer", size: "43", colour: null }, "4 × Classic Loafer (43)"],
  [{ qty: 1, productName: "Navy Ankara Midi", size: "12", colour: "navy" }, "Navy Ankara Midi (12, navy)"],
  [{ qty: 1, productName: "Kaftan", size: " ", colour: null }, "Kaftan"],
])("orderItemLabel %j", (order, label) => expect(orderItemLabel(order)).toBe(label));

test("orderRef is the last 6 hex characters, upper case", () => {
  expect(orderRef("e2000000-0000-4000-8000-0000003f9a2c")).toBe("#3F9A2C");
});
