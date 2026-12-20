import { beforeEach, expect, test, vi } from "vitest";

const { update } = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireVendor: vi.fn(async () => ({ id: "v1" })) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      update: (values: unknown) => {
        update(values);
        return { eq: () => ({ select: async () => ({ data: [{ id: "p1" }], error: null }) }) };
      },
    }),
  }),
}));

import { updatePriceAndStock } from "../app/dashboard/products/actions";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  data.set("id", "d0000000-0000-4000-8000-000000000001");
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => update.mockClear());

test("saves price and stock", async () => {
  expect(await updatePriceAndStock({}, form({ price: "25,000", stock: "2" }))).toEqual({ ok: true });
  expect(update).toHaveBeenCalledWith({ price_kobo: 2500000, stock: 2 });
});

test("without a price field, saves only the stock and leaves the price alone", async () => {
  expect(await updatePriceAndStock({}, form({ stock: "2" }))).toEqual({ ok: true });
  expect(update).toHaveBeenCalledWith({ stock: 2 });
});

test("an empty price field is still an error", async () => {
  expect((await updatePriceAndStock({}, form({ price: "", stock: "2" }))).errors?.price).toBeTruthy();
  expect(update).not.toHaveBeenCalled();
});
