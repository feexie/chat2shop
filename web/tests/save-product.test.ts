import { beforeEach, describe, expect, test, vi } from "vitest";

// Fake Supabase client: one stored product, and a record of what was called.
const { rpc, remove, filters, stored } = vi.hoisted(() => ({
  rpc: vi.fn(),
  remove: vi.fn(async () => ({ error: null })),
  filters: [] as unknown[][],
  stored: { row: null as unknown },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`);
  }),
}));
vi.mock("@/lib/auth", () => ({ requireVendor: vi.fn(async () => ({ id: VENDOR, industry: "cars" })) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => ({
      select: () => ({
        eq: (...args: unknown[]) => {
          filters.push(args);
          return { maybeSingle: async () => ({ data: stored.row, error: null }) };
        },
      }),
    }),
    storage: { from: () => ({ remove }) },
    rpc,
  }),
}));

import { saveProduct } from "../app/dashboard/products/save-product";

const VENDOR = "b0000000-0000-4000-8000-000000000001";
const ID = "d0000000-0000-4000-8000-000000000001";
const CAT = "c0000000-0000-4000-8000-000000000001";
const photo = (n: number) => `${VENDOR}/a0000000-0000-4000-8000-${String(n).padStart(12, "0")}.jpg`;
const thumb = (n: number) => photo(n).replace(".jpg", "-thumb.jpg");

function form(fields: Record<string, string | string[]> = {}): FormData {
  const data = new FormData();
  const all = {
    name: "Toyota Corolla", categoryId: CAT, priceMode: "fixed", price: "8,500,000", negotiable: "on",
    stock: "1", status: "active", photo: [photo(1)], ...fields,
  };
  for (const [key, value] of Object.entries(all)) for (const item of [value].flat()) data.append(key, item);
  return data;
}
const save = (fields?: Record<string, string | string[]>) => saveProduct({ errors: {} }, form(fields));
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

beforeEach(() => {
  vi.clearAllMocks();
  filters.length = 0;
  rpc.mockResolvedValue({ data: ID, error: null });
  stored.row = null;
});

describe("a new product", () => {
  test("a car with 6 photos and 5 details goes to save_product in one call", async () => {
    const photos = range(6).map(photo);
    await expect(
      save({
        photo: photos,
        detailLabel: ["Year", "Make", "Model", "Mileage", "Warranty"],
        detailValue: ["2015", "Toyota", "Corolla", "82,000 km", "None"],
      }),
    ).rejects.toThrow(`redirect /dashboard/products/new?added=${ID}`);
    expect(rpc).toHaveBeenCalledTimes(1);
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe("save_product");
    expect(args.p_id).toBeNull();
    expect(args.p_photos).toEqual(photos);
    expect(args.p_details).toHaveLength(5);
    expect(args.p_details[3]).toEqual({ label: "Mileage", value: "82,000 km" });
    expect(args.p_product).toMatchObject({ price_kobo: 850000000, price_mode: "fixed", negotiable: true });
    // The database function sets these itself.
    expect(args.p_product).not.toHaveProperty("vendor_id");
    expect(args.p_product).not.toHaveProperty("photo_path");
  });

  test("a rental per year, an on_request item and a plain retail item", async () => {
    await expect(save({ priceMode: "per_period", pricePeriod: "year", price: "3,500,000" })).rejects.toThrow("redirect");
    await expect(save({ priceMode: "on_request", price: "" })).rejects.toThrow("redirect");
    await expect(save({ negotiable: "", price: "24000" })).rejects.toThrow("redirect");
    expect(rpc.mock.calls.map(([, { p_product: p }]) => [p.price_mode, p.price_period, p.price_kobo, p.negotiable])).toEqual([
      ["per_period", "year", 350000000, true],
      ["on_request", null, null, false],
      ["fixed", null, 2400000, false],
    ]);
    expect(rpc.mock.calls[2][1].p_details).toEqual([]);
  });

  test("11 photos or 21 details are refused before the database", async () => {
    expect((await save({ photo: range(11).map(photo) })).errors.photos).toMatch(/at most 10 photos/);
    const labels = range(21).map((i) => `Label ${i}`);
    expect((await save({ detailLabel: labels, detailValue: labels })).errors.details).toMatch(/at most 20 details/);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("a deleted category and a failed save are explained, and nothing typed is lost", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "23503" } });
    const result = await save();
    expect(result.errors.categoryId).toMatch(/no longer exists/);
    expect(result.values?.name).toBe("Toyota Corolla");
    rpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
    expect((await save()).formError).toMatch(/could not save/);
  });
});

describe("editing", () => {
  const saved = () => {
    stored.row = { photo_path: photo(1), product_photos: range(3).map((n) => ({ path: photo(n), sort_order: n - 1 })) };
  };

  test("reordering sends the new order and deletes no files", async () => {
    saved();
    await expect(save({ productId: ID, photo: [photo(3), photo(1), photo(2)] })).rejects.toThrow(
      `redirect /dashboard/products/${ID}?saved=1`,
    );
    expect(filters).toEqual([["id", ID]]);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_id: ID, p_photos: [photo(3), photo(1), photo(2)] });
    expect(remove).not.toHaveBeenCalled();
  });

  test("removed photos lose their files, but only after the save worked", async () => {
    saved();
    rpc.mockResolvedValueOnce({ data: null, error: { code: "57014" } });
    await save({ productId: ID, photo: [photo(2)] });
    expect(remove).not.toHaveBeenCalled();
    await expect(save({ productId: ID, photo: [photo(2)] })).rejects.toThrow("redirect");
    expect(remove).toHaveBeenCalledWith([photo(1), thumb(1), photo(3), thumb(3)]);
  });

  test("a product with only photo_path keeps it: the photo is sent, so its row is created", async () => {
    stored.row = { photo_path: photo(7), product_photos: [] };
    await expect(save({ productId: ID, photo: [photo(7)] })).rejects.toThrow("redirect");
    expect(rpc.mock.calls[0][1].p_photos).toEqual([photo(7)]);
  });

  test("the last photo cannot be removed, but a product that never had one can be saved", async () => {
    saved();
    expect((await save({ productId: ID, photo: [] })).errors.photos).toBe("Add a photo of the product.");
    stored.row = { photo_path: null, product_photos: [] };
    await expect(save({ productId: ID, photo: [] })).rejects.toThrow("redirect");
  });

  test("a photo deleted in another tab is not brought back; a new upload is fine", async () => {
    saved();
    expect((await save({ productId: ID, photo: [photo(1), photo(9)] })).formError).toMatch(/changed somewhere else/);
    expect(rpc).not.toHaveBeenCalled();
    await expect(save({ productId: ID, photo: [photo(1), photo(9)], newPhoto: [photo(9)] })).rejects.toThrow("redirect");
  });

  test("someone else's product, a missing one or a bad id says it no longer exists", async () => {
    expect((await save({ productId: ID })).formError).toMatch(/no longer exists/); // RLS returns no row
    expect((await save({ productId: "1 or 1=1" })).formError).toMatch(/no longer exists/);
    saved();
    rpc.mockResolvedValueOnce({ data: null, error: null });
    expect((await save({ productId: ID })).formError).toMatch(/no longer exists/);
  });
});
