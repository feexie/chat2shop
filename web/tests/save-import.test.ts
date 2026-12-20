import { beforeEach, describe, expect, test, vi } from "vitest";
import type { MatchedRow } from "@/lib/import/match-photos";
import { inBatches, saveImport, type BatchItem, type BatchResult, type ImportSteps } from "@/lib/import/save-import";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireVendor: vi.fn(async () => ({ id: VENDOR, industry: "retail_food" })) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));

import { saveBatch } from "../app/dashboard/products/import/save-batch";

const VENDOR = "b0000000-0000-4000-8000-000000000001";
const path = (n: number) => `${VENDOR}/a0000000-0000-4000-8000-${String(n).padStart(12, "0")}.jpg`;
const product = (name: string): BatchItem["product"] => ({
  name, description: null, price_kobo: 1_500_000, price_mode: "fixed", price_period: null,
  negotiable: false, sizes: ["10", "12"], colours: [], stock: 2, status: "active",
});

const row = (n: number, more: Partial<MatchedRow> = {}): MatchedRow => ({
  row: n + 1, status: "ok", name: `Gown ${n}`, category: "Gowns", isNewCategory: false, price: "", priceTyped: null,
  photoNames: [], found: [], notes: [], value: { product: product(`Gown ${n}`), details: [] }, ...more,
});
const rows = (count: number) => Array.from({ length: count }, (_, i) => row(i + 1));

/** A pretend database that skips names it has, like import_products. */
function fakeServer() {
  const stored = new Set<string>();
  const batches: string[][] = [];
  return {
    stored,
    batches,
    saveBatch: async (items: BatchItem[]): Promise<BatchResult> => {
      batches.push(items.map(({ product }) => product.name));
      return {
        ok: true,
        results: items.map(({ product, category }) => {
          const key = `${product.name}|${category}`;
          if (stored.has(key)) return "exists";
          stored.add(key);
          return "created";
        }),
      };
    },
  };
}
let photoCount = 0;
const steps = (more: Partial<ImportSteps>): ImportSteps => ({
  preparePhoto: async () => ({ path: path(++photoCount), send: async () => true }),
  saveBatch: fakeServer().saveBatch,
  onProgress: () => {},
  ...more,
});

beforeEach(() => {
  photoCount = 0;
  rpc.mockReset();
});

describe("order and batches", () => {
  test("batches of 10", () => {
    expect(inBatches(Array.from({ length: 23 }, (_, i) => i)).map((b) => b.length)).toEqual([10, 10, 3]);
    expect(inBatches([])).toEqual([]);
  });

  test("all good: only ready and warning rows are saved, with progress", async () => {
    const server = fakeServer();
    const progress: string[] = [];
    const all = [...rows(12), row(13, { status: "warning" }), row(14, { status: "error", value: null }), row(15, { status: "skipped" })];
    const report = await saveImport(all, steps({
      saveBatch: server.saveBatch,
      onProgress: ({ saved, total }) => progress.push(`${saved}/${total}`),
    }));
    expect(server.batches.map((b) => b.length)).toEqual([10, 3]);
    expect(report).toMatchObject({ skipped: [], failed: [], photoProblems: [], leftoverFiles: [] });
    expect(report.saved).toHaveLength(13);
    expect(progress).toEqual(["0/13", "10/13", "13/13"]);
  });

  test("the same file again creates nothing", async () => {
    const server = fakeServer();
    await saveImport(rows(12), steps({ saveBatch: server.saveBatch }));
    const again = await saveImport(rows(12), steps({ saveBatch: server.saveBatch }));
    expect(again.saved).toEqual([]);
    expect(again.skipped).toHaveLength(12);
    expect(server.stored.size).toBe(12);
  });

  test("one failed batch is listed and does not stop the others", async () => {
    const server = fakeServer();
    let call = 0;
    const report = await saveImport(
      [...rows(25).slice(0, 10), row(11, { found: ["a.jpg", "b.jpg"] }), ...rows(25).slice(11)],
      steps({ saveBatch: async (items) => (++call === 2 ? { ok: false, error: "No luck." } : server.saveBatch(items)) }),
    );
    expect(report.saved).toHaveLength(15);
    expect(report.failed).toHaveLength(10);
    expect(report.failed[0]).toEqual({ row: 12, name: "Gown 11", reason: "No luck." });
    const thumb = (n: number) => path(n).replace(".jpg", "-thumb.jpg");
    expect(report.leftoverFiles).toEqual([path(1), thumb(1), path(2), thumb(2)]);
  });

  test("a dropped connection fails that batch only", async () => {
    const server = fakeServer();
    let call = 0;
    const report = await saveImport(rows(20), steps({
      saveBatch: async (items) => {
        if (++call === 1) throw new TypeError("Failed to fetch");
        return server.saveBatch(items);
      },
    }));
    expect(report.failed[0].reason).toMatch(/connection dropped while saving\. It may be saved already/);
    expect([report.failed.length, report.saved.length]).toEqual([10, 10]);
  });
});

describe("photos", () => {
  test("a product's photos are sent before its batch, one at a time and in order", async () => {
    const events: string[] = [];
    let items: BatchItem[] = [];
    await saveImport([row(1, { found: ["main.jpg", "back.jpg"] })], steps({
      preparePhoto: async (name) => {
        events.push(`prepare ${name}`);
        return { path: path(++photoCount), send: async () => Boolean(events.push(`send ${name}`)) };
      },
      saveBatch: async (batch) => {
        events.push("save");
        items = batch;
        return { ok: true, results: ["created"] };
      },
    }));
    expect(events).toEqual(["prepare main.jpg", "send main.jpg", "prepare back.jpg", "send back.jpg", "save"]);
    expect(items[0].photos).toEqual([path(1), path(2)]);
  });

  test("a photo that cannot be read is left out, and the product is saved", async () => {
    const report = await saveImport([row(1, { found: ["bad.jpg", "crash.jpg", "good.jpg"] })], steps({
      preparePhoto: async (name) => {
        if (name === "crash.jpg") throw new Error("no memory");
        return name === "bad.jpg" ? "bad.jpg is too large (over 5 MB after shrinking)." : { path: path(1), send: async () => true };
      },
    }));
    expect(report.saved).toHaveLength(1);
    expect(report.photoProblems.map(({ reason }) => reason)).toEqual([
      "bad.jpg is too large (over 5 MB after shrinking).", "We could not read crash.jpg.",
    ]);
  });

  test("if photos cannot be sent, that product fails and the rest of its batch is saved", async () => {
    const report = await saveImport([row(1, { found: ["a.jpg", "b.jpg"] }), row(2)], steps({
      preparePhoto: async (name) => ({ path: path(++photoCount), send: async () => name === "a.jpg" }),
    }));
    expect(report.saved).toEqual([{ row: 3, name: "Gown 2" }]);
    expect(report.failed[0].reason).toMatch(/photos could not be sent/);
    expect(report.leftoverFiles).toHaveLength(4); // b.jpg too: it may have arrived
  });
});

describe("the server action", () => {
  const item = (more: Partial<BatchItem> = {}): BatchItem => ({
    category: " Gowns ", product: product("Gown"), details: [{ label: "Fabric", value: "Cotton" }], photos: [path(1)], ...more,
  });

  test("checks and sends one call, with no vendor or category id from the browser", async () => {
    rpc.mockResolvedValue({ data: [{ status: "created", id: "x" }, { status: "exists", id: "y" }], error: null });
    expect(await saveBatch([item(), item()])).toEqual({ ok: true, results: ["created", "exists"] });
    expect(rpc).toHaveBeenCalledTimes(1);
    const [name, { p_items }] = rpc.mock.calls[0];
    expect(name).toBe("import_products");
    expect(p_items[0]).toEqual({
      category: "Gowns", product: product("Gown"), details: [{ label: "Fabric", value: "Cotton" }], photos: [path(1)],
    });
  });

  test.each([
    ["no price", { product: { ...product("A"), price_kobo: null } }, /Enter the price/],
    ["half a kobo", { product: { ...product("A"), price_kobo: 1.5 } }, /could not save/],
    ["another vendor's photo", { photos: [path(1).replace(VENDOR, "b0000000-0000-4000-8000-000000000002")] }, /photo/],
    ["11 photos", { photos: Array.from({ length: 11 }, (_, i) => path(i)) }, /at most 10 photos/],
    ["21 details", { details: Array.from({ length: 21 }, (_, i) => ({ label: `L${i}`, value: "v" })) }, /at most 20 details/],
    ["no category", { category: " " }, /Enter a category name/],
  ])("refuses %s without calling the database", async (_name, more, message) => {
    const result = await saveBatch([item(), item(more)]);
    expect(result).toMatchObject({ ok: false, error: expect.stringMatching(message) });
    expect(rpc).not.toHaveBeenCalled();
  });

  test("refuses empty, too big and odd batches", async () => {
    expect((await saveBatch([])).ok).toBe(false);
    expect((await saveBatch(Array.from({ length: 11 }, () => item()))).ok).toBe(false);
    expect((await saveBatch([null as unknown as BatchItem])).ok).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  test("a database error is a plain message, and the log has no product data", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: { code: "23514", message: "secret" } });
    expect(await saveBatch([item()])).toMatchObject({ ok: false, error: expect.stringMatching(/could not save this group/) });
    expect(log.mock.calls).toEqual([["import_products failed", { code: "23514", count: 1 }]]);
    log.mockRestore();
  });
});
