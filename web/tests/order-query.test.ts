import { beforeEach, expect, test, vi } from "vitest";

// Records the select string and filters listOrders sends to Supabase.
const { calls, reply } = vi.hoisted(() => ({
  calls: [] as { select: string; filters: unknown[][] }[],
  reply: { data: [] as unknown[] },
}));
function builder() {
  const call = { select: "", filters: [] as unknown[][] };
  calls.push(call);
  const self: Record<string, unknown> = {
    select: (columns: string) => ((call.select = columns), self),
    then: (resolve: (v: unknown) => void) =>
      resolve({ data: reply.data, error: null }),
  };
  for (const f of ["eq", "in", "gte", "order", "limit"]) {
    self[f] = (...args: unknown[]) => (call.filters.push([f, ...args]), self);
  }
  return self;
}
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ from: builder })),
}));

import { listOrders } from "../lib/order-list";

const NOW = new Date("2026-12-12T11:00:00Z");
const filtersOf = () =>
  calls[0].filters.filter(([f]) => f !== "order" && f !== "limit");
beforeEach(() => {
  calls.length = 0;
  reply.data = [];
});

test("no filters: plain embeds, newest first, limit + 1 to detect more", async () => {
  await listOrders({ status: "", date: "", channel: "" }, NOW);
  expect(calls[0].select).toContain("buyers(display_name, channel)");
  expect(calls[0].select).toContain("alerts(kind)");
  expect(calls[0].filters).toEqual([
    ["order", "created_at", { ascending: false }],
    ["limit", 201],
  ]);
});

test.each([
  ["paid", [["eq", "status", "paid"]]],
  ["awaiting", [["in", "status", ["held", "awaiting_payment"]]]],
  ["closed", [["in", "status", ["cancelled", "expired"]]]],
  [
    "flagged",
    [
      ["in", "status", ["held", "awaiting_payment"]],
      ["eq", "alerts.kind", "unconfirmed_claim"],
    ],
  ],
] as const)("status %s", async (status, expected) => {
  await listOrders({ status, date: "", channel: "" }, NOW);
  expect(filtersOf()).toEqual(expected);
  expect(calls[0].select.includes("alerts!inner(kind)")).toBe(
    status === "flagged",
  );
});

test("channel uses an inner join on buyers; date counts from Nigeria midnight", async () => {
  await listOrders({ status: "", date: "today", channel: "instagram" }, NOW);
  expect(calls[0].select).toContain("buyers!inner(display_name, channel)");
  expect(filtersOf()).toEqual([
    ["eq", "buyers.channel", "instagram"],
    ["gte", "created_at", "2026-12-11T23:00:00.000Z"],
  ]);
});

test("rows: flagged from an unconfirmed_claim alert; safe names when data is missing", async () => {
  const row = {
    id: "o1",
    created_at: "x",
    status: "awaiting_payment",
    qty: 1,
    size: null,
    colour: null,
    amount_kobo: 2400000,
    gateway: "opay",
    hold_expires_at: null,
  };
  reply.data = [
    {
      ...row,
      products: { name: "Kaftan" },
      buyers: { display_name: " Emeka ", channel: "messenger" },
      alerts: [{ kind: "low_stock" }, { kind: "unconfirmed_claim" }],
    },
    {
      ...row,
      id: "o2",
      products: null,
      buyers: { display_name: null, channel: "instagram" },
      alerts: [],
    },
  ];
  const { orders, truncated } = await listOrders(
    { status: "", date: "", channel: "" },
    NOW,
  );
  expect(truncated).toBe(false);
  expect(
    orders.map(({ productName, buyerName, channel, flagged }) => ({
      productName,
      buyerName,
      channel,
      flagged,
    })),
  ).toEqual([
    {
      productName: "Kaftan",
      buyerName: "Emeka",
      channel: "messenger",
      flagged: true,
    },
    {
      productName: "Removed product",
      buyerName: "Buyer",
      channel: "instagram",
      flagged: false,
    },
  ]);
});
