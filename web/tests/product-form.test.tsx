import { afterEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const { upload, createProduct } = vi.hoisted(() => ({
  upload: vi.fn(),
  createProduct: vi.fn(async () => ({ errors: {} })),
}));
vi.mock("../lib/supabase/client", () => ({
  createClient: () => ({ storage: { from: () => ({ upload, remove: vi.fn() }) } }),
}));
vi.mock("../app/dashboard/products/new/actions", () => ({ createProduct }));
vi.mock("../lib/image-resize", () => ({ resizeToJpeg: vi.fn() }));

import { ProductForm } from "../app/dashboard/products/new/product-form";

afterEach(cleanup);

const categories = [{ id: "c0000000-0000-4000-8000-000000000001", name: "Gowns" }];

describe("ProductForm", () => {
  test("an incomplete form shows clear errors and uploads nothing", async () => {
    const { container } = render(
      <ProductForm vendorId="b0000000-0000-4000-8000-000000000001" categories={categories} />,
    );
    const form = container.querySelector("form")!;
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(await screen.findByText("Add a photo of the product.")).toBeDefined();
    expect(screen.getByText("Enter the product name.")).toBeDefined();
    expect(screen.getByText("Enter the price.")).toBeDefined();
    expect(upload).not.toHaveBeenCalled();
    expect(createProduct).not.toHaveBeenCalled();
  });

  test("shows the price buyers will see, formatted from kobo", () => {
    render(<ProductForm vendorId="b0000000-0000-4000-8000-000000000001" categories={categories} />);
    fireEvent.change(screen.getByLabelText("Price"), { target: { value: "24000" } });
    expect(screen.getByText("Buyers see ₦24,000")).toBeDefined();
  });

  test("a single category is chosen for you", () => {
    render(<ProductForm vendorId="b0000000-0000-4000-8000-000000000001" categories={categories} />);
    expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe(categories[0].id);
  });

  test("a non-image file is refused with a message", async () => {
    render(<ProductForm vendorId="b0000000-0000-4000-8000-000000000001" categories={categories} />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["%PDF"], "invoice.pdf", { type: "application/pdf" });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    expect(screen.getByText(/not a photo/)).toBeDefined();
  });
});
