import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const { tables, completeOnboarding } = vi.hoisted(() => ({
  tables: {} as Record<string, { data: unknown; error: null }>,
  completeOnboarding: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("../app/onboarding/actions", () => ({ completeOnboarding }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (table: string) => {
      const self: Record<string, unknown> = {
        then: (resolve: (v: unknown) => void) => resolve(tables[table]),
      };
      for (const f of ["select", "eq", "lte", "gt", "order", "limit", "maybeSingle"]) self[f] = () => self;
      return self;
    },
  }),
}));

import { ProductView } from "../app/dashboard/products/product-view";
import { OnboardingForm } from "../app/onboarding/onboarding-form";
import { INDUSTRY_TEMPLATES } from "../lib/industry-templates";
import { listCatalogue, loadProduct } from "../lib/products";

const VENDOR = "b0000000-0000-4000-8000-000000000001";
const ID = "d0000000-0000-4000-8000-000000000001";
const path = (n: number) => `${VENDOR}/a0000000-0000-4000-8000-00000000000${n}.jpg`;
const row = (overrides: object = {}) => ({
  id: ID, name: "2 bed flat", category_id: "c1", categories: { name: "Flats" },
  price_kobo: 350000000, price_mode: "per_period", price_period: "year", negotiable: true,
  stock: 1, status: "active", photo_path: path(1),
  product_photos: [{ path: path(2), sort_order: 1 }, { path: path(1), sort_order: 0 }, { path: path(3), sort_order: 2 }],
  description: null, sizes: [], colours: [],
  product_details: [{ label: "Toilets", value: "3", sort_order: 1 }, { label: "Bedrooms", value: "2", sort_order: 0 }],
  ...overrides,
});

beforeEach(() => {
  // A promo is running on the category of every product below.
  tables.promos = {
    data: [{ category_id: "c1", discount_pct: 10, starts_at: "2000-01-01T00:00:00Z", ends_at: "2100-01-01T00:00:00Z" }],
    error: null,
  };
});
afterEach(cleanup);

async function view(overrides?: object) {
  tables.products = { data: row(overrides), error: null };
  const product = await loadProduct(ID);
  render(<ProductView product={product!} supabaseUrl="https://abc.supabase.co" />);
  return product!;
}

describe("the product page", () => {
  test("a rental: every photo in order, the period, the mark, details in order, and no promo", async () => {
    await view();
    expect(screen.getByText("₦3,500,000 a year")).toBeDefined();
    expect(screen.getByText("Negotiable")).toBeDefined();
    expect(screen.queryByText("−10%")).toBeNull();
    const srcs = screen.getAllByRole("img").map((img) => img.getAttribute("src")!);
    expect(srcs).toHaveLength(3);
    expect(srcs[0]).toContain(path(1));
    expect(screen.getAllByRole("term").map((dt) => dt.textContent)).toEqual(["Bedrooms", "Toilets"]);
    expect(screen.getByRole("link", { name: "Edit product" }).getAttribute("href")).toBe(`/dashboard/products/${ID}/edit`);
  });

  test("on request: no amount anywhere, even while a promo runs", async () => {
    await view({ price_mode: "on_request", price_kobo: null, price_period: null, negotiable: false });
    expect(screen.getByText("Price on request")).toBeDefined();
    expect(document.body.textContent).not.toContain("₦");
  });

  test("a fixed price gets the promo; a retail item with one photo and no details is fine", async () => {
    await view({
      price_mode: "fixed", price_kobo: 2400000, price_period: null, negotiable: false,
      product_photos: [], product_details: [],
    });
    expect(screen.getByText("₦21,600")).toBeDefined();
    expect(screen.getByText("₦24,000").className).toMatch(/line-through/);
    expect(screen.getByRole("img").getAttribute("src")).toContain(path(1)); // photo_path as fallback
    expect(screen.queryByRole("term")).toBeNull();
  });

  test("a missing product or a bad id is null", async () => {
    tables.products = { data: null, error: null };
    expect(await loadProduct(ID)).toBeNull();
    expect(await loadProduct("new")).toBeNull();
  });
});

test("the catalogue discounts only the fixed price, and takes the main photo from product_photos", async () => {
  tables.products = {
    data: [
      row({ photo_path: path(9) }),
      row({ price_mode: "on_request", price_kobo: null, price_period: null }),
      row({ price_mode: "fixed", price_period: null, price_kobo: 2400000, product_photos: [] }),
    ],
    error: null,
  };
  const { products } = await listCatalogue({ q: "", category: "", status: "" });
  expect(products.map((p) => p.deal?.priceKobo ?? null)).toEqual([null, null, 2160000]);
  expect(products.map((p) => [p.photoPath, p.photoCount])).toEqual([[path(1), 3], [path(1), 3], [path(1), 1]]);
});

describe("the onboarding industry step", () => {
  test("shows every template with one line, chooses none for you, and keeps the choice after an error", async () => {
    completeOnboarding.mockImplementation(async (_prev: unknown, data: FormData) => ({
      errors: { city: "Enter the city you sell from." },
      values: { businessName: "", whatsapp: "", city: "", industry: String(data.get("industry")), consent: false },
    }));
    render(<OnboardingForm />);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios.map((radio) => radio.value)).toEqual(INDUSTRY_TEMPLATES.map((t) => t.id));
    expect(radios.some((radio) => radio.checked)).toBe(false);
    for (const { label, description } of INDUSTRY_TEMPLATES) {
      expect(screen.getByText(label)).toBeDefined();
      expect(screen.getByText(description)).toBeDefined();
    }
    fireEvent.click(radios[1]);
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(screen.getByText("Enter the city you sell from.")).toBeDefined();
    expect((screen.getAllByRole("radio")[1] as HTMLInputElement).checked).toBe(true);
  });
});
