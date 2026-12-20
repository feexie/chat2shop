import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";

// Fake Supabase client: records inserts and updates, answers from `reply`.
const { calls, reply } = vi.hoisted(() => ({
  calls: [] as { table: string; op: string; payload: unknown; filters: unknown[][] }[],
  reply: { data: [{ id: "v1" }] as unknown, error: null as { code: string } | null },
}));
function builder(table: string) {
  const call = { table, op: "select", payload: undefined as unknown, filters: [] as unknown[][] };
  calls.push(call);
  const self: Record<string, unknown> = {
    insert: (payload: unknown) => ((call.op = "insert"), (call.payload = payload), self),
    update: (payload: unknown) => ((call.op = "update"), (call.payload = payload), self),
    select: () => self,
    eq: (...args: unknown[]) => (call.filters.push(["eq", ...args]), self),
    then: (resolve: (v: unknown) => void) => resolve({ data: reply.data, error: reply.error }),
  };
  return self;
}
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`);
  }),
}));
vi.mock("@/lib/auth", () => ({ requireVendor: vi.fn(async () => ({ id: "v1" })), getUserId: vi.fn(async () => "u1") }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ from: builder })) }));

import { updateSettings } from "../app/dashboard/settings/actions";
import { completeOnboarding } from "../app/onboarding/actions";
import { DAYS } from "../lib/settings";

function settingsForm(overrides: Record<string, string> = {}) {
  const data = new FormData();
  const values: Record<string, string> = { business_name: " Calabar Kitchen ", industry: "retail_food", reply_mode: "auto", delivery_note: "Abuja 1 to 2 days.", low_stock: "4" };
  for (const day of DAYS) {
    values[`open_${day}`] = "on";
    values[`from_${day}`] = "08:00";
    values[`to_${day}`] = "17:30";
  }
  for (const [k, v] of Object.entries({ ...values, ...overrides })) data.set(k, v);
  return data;
}

beforeEach(() => {
  calls.length = 0;
  reply.data = [{ id: "v1" }];
  reply.error = null;
});

test("saving writes only the six settings columns, on the vendor's own row", async () => {
  const result = await updateSettings({}, settingsForm());
  expect(result.ok).toBe(true);
  expect(result.values?.replyMode).toBe("auto");
  expect(calls).toHaveLength(1);
  expect(calls[0].table).toBe("vendors");
  expect(calls[0].op).toBe("update");
  expect(Object.keys(calls[0].payload as object).sort()).toEqual([
    "business_hours",
    "business_name",
    "delivery_note",
    "industry",
    "low_stock_threshold",
    "reply_mode",
  ]);
  expect(calls[0].filters).toEqual([["eq", "id", "v1"]]);
  expect((calls[0].payload as { business_name: string }).business_name).toBe("Calabar Kitchen");
});

test("an invalid business name is not saved and what was typed comes back", async () => {
  for (const business_name of ["", " C ", "x".repeat(81)]) {
    const result = await updateSettings({}, settingsForm({ business_name }));
    expect(result.errors?.businessName).toBeDefined();
    expect(result.values?.businessName).toBe(business_name);
  }
  expect(calls).toHaveLength(0);
});

test("the vendors update policy limits every update to the signed-in user's own row", () => {
  const sql = readFileSync(join(__dirname, "..", "..", "supabase", "migrations", "001_init.sql"), "utf8");
  expect(sql).toMatch(/alter table public\.vendors\s+enable row level security/);
  expect(sql).toMatch(
    /create policy vendors_update_own on public\.vendors\s+for update to authenticated\s+using \(auth_user_id = \(select auth\.uid\(\)\)\)\s+with check \(auth_user_id = \(select auth\.uid\(\)\)\);/,
  );
});

test("invalid settings are not saved and the typed values come back", async () => {
  const result = await updateSettings({}, settingsForm({ low_stock: "lots" }));
  expect(result.errors?.lowStock).toContain("0 to 1000");
  expect(result.values?.lowStock).toBe("lots");
  expect(calls).toHaveLength(0);
});

test("a failed or empty update says so", async () => {
  reply.error = { code: "42501" };
  expect((await updateSettings({}, settingsForm())).formError).toContain("could not save");
  reply.error = null;
  reply.data = [];
  expect((await updateSettings({}, settingsForm())).formError).toContain("could not save");
});

test("onboarding never sets reply_mode, so new vendors get the database default 'draft'", async () => {
  const data = new FormData();
  data.set("businessName", "Test Shop");
  data.set("whatsapp", "08031234567");
  data.set("city", "Kano");
  data.set("industry", "cars");
  data.set("consent", "on");
  await expect(completeOnboarding({ errors: {}, values: { businessName: "", whatsapp: "", city: "", industry: "", consent: false } }, data)).rejects.toThrow(
    "redirect /dashboard",
  );
  const insert = calls.find((c) => c.op === "insert");
  expect(insert?.table).toBe("vendors");
  expect(insert?.payload).not.toHaveProperty("reply_mode");
  expect(insert?.payload).toHaveProperty("industry", "cars");
});

test("changing the industry touches only the vendors row, never products", async () => {
  await updateSettings({}, settingsForm({ industry: "property" }));
  expect(calls.map((c) => c.table)).toEqual(["vendors"]);
  expect(calls[0].payload).toHaveProperty("industry", "property");
});

test("an unknown industry is not saved", async () => {
  expect((await updateSettings({}, settingsForm({ industry: "pharmacy" }))).errors?.industry).toBe("Choose what you sell.");
  expect(calls).toHaveLength(0);
});
