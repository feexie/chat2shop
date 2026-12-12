import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// A fake Supabase client: records each query's table, operation and filters,
// and answers from `responses` (keyed "table.operation").
type Call = { table: string; op: string; payload?: unknown; filters: [string, ...unknown[]][] };
const { calls, responses } = vi.hoisted(() => ({
  calls: [] as Call[],
  responses: {} as Record<string, { data?: unknown; error?: { code: string } | null }[]>,
}));

function builder(table: string) {
  const call: Call = { table, op: "select", filters: [] };
  calls.push(call);
  const self: Record<string, unknown> = {};
  for (const op of ["select", "insert", "update", "delete"]) {
    // .select() after a write only asks for the changed rows back.
    self[op] = (payload?: unknown) => {
      if (op !== "select") {
        call.op = op;
        call.payload = payload;
      }
      return self;
    };
  }
  for (const f of ["eq", "lt", "gt", "gte", "lte", "limit", "order"]) {
    self[f] = (...args: unknown[]) => {
      call.filters.push([f, ...args]);
      return self;
    };
  }
  self.then = (resolve: (v: unknown) => void) => {
    const queue = responses[`${table}.${call.op}`] ?? [];
    resolve(queue.shift() ?? { data: [], error: null });
  };
  return self;
}

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireVendor: vi.fn(async () => ({ id: "v1" })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ from: builder })) }));

import { createPromo, stopPromo } from "../app/dashboard/promos/actions";

const CAT = "c0000000-0000-4000-8000-000000000001";
const ID = "e0000000-0000-4000-8000-000000000001";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) data.set(k, v);
  return data;
}
const valid = { categoryId: CAT, discount: "15", startsAt: "2026-12-13T09:00", endsAt: "2026-12-14T21:00" };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-12T11:00:00Z"));
  calls.length = 0;
  for (const key of Object.keys(responses)) delete responses[key];
  responses["categories.select"] = [{ data: [{ id: CAT, name: "Gowns" }], error: null }];
});
afterEach(() => vi.useRealTimers());

describe("createPromo", () => {
  test("saves a valid promo with UTC times for the vendor", async () => {
    expect(await createPromo({}, form(valid))).toEqual({ ok: true });
    const insert = calls.find((c) => c.op === "insert");
    expect(insert?.payload).toEqual({
      vendor_id: "v1",
      category_id: CAT,
      discount_pct: 15,
      starts_at: "2026-12-13T08:00:00.000Z",
      ends_at: "2026-12-14T20:00:00.000Z",
    });
  });

  test("checks overlap in the same category with the half-open range", async () => {
    await createPromo({}, form(valid));
    const check = calls.find((c) => c.table === "promos" && c.op === "select");
    expect(check?.filters).toEqual([
      ["eq", "category_id", CAT],
      ["lt", "starts_at", "2026-12-14T20:00:00.000Z"],
      ["gt", "ends_at", "2026-12-13T08:00:00.000Z"],
      ["limit", 1],
    ]);
  });

  test("an overlapping promo is refused with its dates, and nothing is inserted", async () => {
    responses["promos.select"] = [
      { data: [{ starts_at: "2026-12-12T09:00:00Z", ends_at: "2026-12-13T21:00:00Z" }], error: null },
    ];
    const result = await createPromo({}, form(valid));
    expect(result.errors?.startsAt).toBe(
      "Gowns already has a promo from Sat 12 Dec, 10:00 to Sun 13 Dec, 22:00. Change the dates, or end that promo first.",
    );
    expect(result.values).toEqual(valid);
    expect(calls.some((c) => c.op === "insert")).toBe(false);
  });

  test("the database's no-overlap rule (23P01) is shown as the same kind of message", async () => {
    responses["promos.insert"] = [{ data: null, error: { code: "23P01" } }];
    const result = await createPromo({}, form(valid));
    expect(result.errors?.startsAt).toContain("Gowns already has a promo during part of that time");
  });

  test("invalid input never reaches the promos table", async () => {
    const result = await createPromo({}, form({ ...valid, discount: "95" }));
    expect(result.errors?.discount).toContain("1 to 90");
    expect(calls.some((c) => c.table === "promos")).toBe(false);
  });
});

describe("stopPromo", () => {
  test("a running promo ends now", async () => {
    responses["promos.update"] = [{ data: [{ id: ID }], error: null }];
    expect(await stopPromo({}, form({ id: ID }))).toEqual({});
    const update = calls.find((c) => c.op === "update");
    expect(update?.payload).toEqual({ ends_at: "2026-12-12T11:00:00.000Z" });
    expect(calls.some((c) => c.op === "delete")).toBe(false);
  });
  test("a scheduled promo is deleted", async () => {
    responses["promos.delete"] = [{ data: [{ id: ID }], error: null }];
    expect(await stopPromo({}, form({ id: ID }))).toEqual({});
    expect(calls.find((c) => c.op === "delete")?.filters).toContainEqual(["gte", "starts_at", "2026-12-12T11:00:00.000Z"]);
  });
  test("an ended or missing promo says so", async () => {
    expect((await stopPromo({}, form({ id: ID }))).error).toContain("already ended");
    expect((await stopPromo({}, form({ id: "nope" }))).error).toContain("already ended");
  });
});
