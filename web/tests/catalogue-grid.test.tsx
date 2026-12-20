import { afterEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const { updatePriceAndStock } = vi.hoisted(() => ({
  updatePriceAndStock: vi.fn(async (...args: [unknown, FormData]) => ({ ok: args.length > 0 })),
}));
vi.mock("../app/dashboard/products/actions", () => ({ updatePriceAndStock }));

import { CatalogueGrid, ProductCard } from "../app/dashboard/products/product-card";
import type { CatalogueProduct } from "../lib/catalogue";

afterEach(() => {
  cleanup();
  updatePriceAndStock.mockClear();
});

const URL_BASE = "https://abc.supabase.co";
const VENDOR = "b0000000-0000-4000-8000-000000000001";

function product(overrides: Partial<CatalogueProduct> = {}): CatalogueProduct {
  return {
    id: "d0000000-0000-4000-8000-000000000001",
    name: "Navy Ankara Midi",
    categoryId: "c1",
    categoryName: "Ankara Sets",
    priceKobo: 2400000,
    priceMode: "fixed",
    pricePeriod: null,
    negotiable: false,
    stock: 3,
    status: "active",
    shown: "active",
    photoPath: `${VENDOR}/d0000000-0000-4000-8000-000000000009.jpg`,
    photoCount: 1,
    deal: null,
    ...overrides,
  };
}

describe("ProductCard", () => {
  test("shows photo thumbnail, name, category, price and stock", () => {
    render(<ProductCard product={product()} supabaseUrl={URL_BASE} />);
    expect(screen.getByText("Navy Ankara Midi")).toBeDefined();
    expect(screen.getByText("Ankara Sets")).toBeDefined();
    expect(screen.getByText("₦24,000")).toBeDefined();
    expect(screen.getByText("3 in stock")).toBeDefined();
    const img = document.querySelector("img")!;
    expect(img.getAttribute("src")).toMatch(/-thumb\.jpg$/);
    expect(img.getAttribute("loading")).toBe("lazy");
  });

  test("stock 0 shows Sold out", () => {
    render(<ProductCard product={product({ stock: 0, shown: "sold_out" })} supabaseUrl={URL_BASE} />);
    expect(screen.getByText("Sold out")).toBeDefined();
    expect(screen.getByText("0 in stock")).toBeDefined();
  });

  test("hidden products are marked", () => {
    render(<ProductCard product={product({ status: "hidden", shown: "hidden" })} supabaseUrl={URL_BASE} />);
    expect(screen.getByText("Hidden")).toBeDefined();
  });

  test("an active promo shows the deal price and the original struck through", () => {
    render(
      <ProductCard product={product({ deal: { pct: 15, priceKobo: 2040000 } })} supabaseUrl={URL_BASE} />,
    );
    expect(screen.getByText("−15%")).toBeDefined();
    expect(screen.getByText("₦20,400")).toBeDefined();
    expect(screen.getByText("₦24,000").className).toMatch(/line-through/);
  });

  test("a price per year shows its period, also in quick edit", () => {
    const rent = product({ priceKobo: 350000000, priceMode: "per_period", pricePeriod: "year" });
    render(<ProductCard product={rent} supabaseUrl={URL_BASE} />);
    expect(screen.getByText("₦3,500,000 a year")).toBeDefined();
    expect(screen.queryByText("Negotiable")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Edit price and stock/ }));
    fireEvent.change(screen.getByLabelText("Price"), { target: { value: "4,000,000" } });
    expect(screen.getByText("Shown as ₦4,000,000 a year")).toBeDefined();
  });

  test("more photos are counted on the main photo, and the name opens the product", () => {
    const { rerender } = render(<ProductCard product={product()} supabaseUrl={URL_BASE} />);
    expect(screen.queryByText(/photos?$/)).toBeNull();
    rerender(<ProductCard product={product({ photoCount: 2 })} supabaseUrl={URL_BASE} />);
    expect(screen.getByText("+1 photo")).toBeDefined();
    rerender(<ProductCard product={product({ photoCount: 6 })} supabaseUrl={URL_BASE} />);
    expect(screen.getByText("+5 photos")).toBeDefined();
    expect(screen.getByRole("link", { name: "Navy Ankara Midi" }).getAttribute("href")).toBe(
      "/dashboard/products/d0000000-0000-4000-8000-000000000001",
    );
  });

  test("a negotiable price is marked", () => {
    render(<ProductCard product={product({ negotiable: true })} supabaseUrl={URL_BASE} />);
    expect(screen.getByText("₦24,000")).toBeDefined();
    expect(screen.getByText("Negotiable")).toBeDefined();
  });

  test("no price shows Price on request, and quick edit sends only the stock", async () => {
    render(<ProductCard product={product({ priceMode: "on_request", priceKobo: null })} supabaseUrl={URL_BASE} />);
    expect(screen.getByText("Price on request")).toBeDefined();
    expect(document.body.textContent).not.toContain("₦");
    fireEvent.click(screen.getByRole("button", { name: /Edit stock of Navy Ankara Midi/ }));
    expect(screen.queryByLabelText("Price")).toBeNull();
    await act(async () => {
      fireEvent.submit(screen.getByLabelText("Stock").closest("form")!);
    });
    const sent = updatePriceAndStock.mock.calls[0][1];
    expect(sent.has("price")).toBe(false);
    expect(sent.get("stock")).toBe("3");
  });

  test("quick edit is pre-filled and sends price and stock", async () => {
    render(<ProductCard product={product({ priceKobo: 2400050 })} supabaseUrl={URL_BASE} />);
    fireEvent.click(screen.getByRole("button", { name: /Edit price and stock of Navy Ankara Midi/ }));
    const price = screen.getByLabelText("Price") as HTMLInputElement;
    const stock = screen.getByLabelText("Stock") as HTMLInputElement;
    expect(price.value).toBe("24000.50");
    expect(stock.value).toBe("3");
    fireEvent.change(price, { target: { value: "25,000" } });
    expect(screen.getByText("Buyers see ₦25,000")).toBeDefined();
    fireEvent.change(stock, { target: { value: "0" } });
    await act(async () => {
      fireEvent.submit(price.closest("form")!);
    });
    expect(updatePriceAndStock).toHaveBeenCalledTimes(1);
    const sent = updatePriceAndStock.mock.calls[0][1];
    expect(sent.get("price")).toBe("25,000");
    expect(sent.get("stock")).toBe("0");
    // Saved: the form closes again.
    expect(screen.queryByLabelText("Price")).toBeNull();
  });
});

test("the grid renders 50 products quickly, all with lazy thumbnails", () => {
  const products = Array.from({ length: 50 }, (_, i) =>
    product({ id: `d0000000-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `Product ${i + 1}` }),
  );
  const started = performance.now();
  render(<CatalogueGrid products={products} supabaseUrl={URL_BASE} />);
  const elapsed = performance.now() - started;
  const list = screen.getByRole("list");
  expect(within(list).getAllByRole("listitem")).toHaveLength(50);
  expect([...document.querySelectorAll("img")].every((img) => img.getAttribute("loading") === "lazy")).toBe(true);
  // Generous bound for slow CI machines; catches accidental heavy work per card.
  expect(elapsed).toBeLessThan(1500);
});
