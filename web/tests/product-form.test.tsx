import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Industry } from "../lib/industry-templates";
import type { ProductDetails } from "../lib/products";

const { upload, saveProduct, resizeToJpeg } = vi.hoisted(() => ({
  upload: vi.fn(),
  saveProduct: vi.fn(),
  resizeToJpeg: vi.fn(),
}));
vi.mock("../lib/supabase/client", () => ({
  createClient: () => ({ storage: { from: () => ({ upload, remove: vi.fn() }) } }),
}));
vi.mock("../app/dashboard/products/save-product", () => ({ saveProduct }));
vi.mock("../lib/image-resize", () => ({ resizeToJpeg }));

import { ProductForm } from "../app/dashboard/products/product-form";

const VENDOR = "b0000000-0000-4000-8000-000000000001";
const categories = [{ id: "c0000000-0000-4000-8000-000000000001", name: "Gowns" }];
const stored = (n: number) => `${VENDOR}/a0000000-0000-4000-8000-${String(n).padStart(12, "0")}.jpg`;

beforeEach(() => {
  upload.mockReset().mockResolvedValue({ error: null });
  saveProduct.mockReset().mockResolvedValue({ errors: {} });
  resizeToJpeg.mockReset().mockImplementation(async () => new Blob(["jpeg"], { type: "image/jpeg" }));
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

function show(industry: Industry = "retail_food", product?: ProductDetails, list = categories) {
  return render(
    <ProductForm vendorId={VENDOR} industry={industry} categories={list} supabaseUrl="https://abc.supabase.co" product={product} />,
  );
}
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const images = (n: number) =>
  Array.from({ length: n }, (_, i) => new File(["x"], `IMG_${i + 1}.jpg`, { type: "image/jpeg" }));
async function choose(files: File[], label = "Choose photos") {
  await act(async () => {
    fireEvent.change(field(label), { target: { files } });
  });
}
async function submit() {
  await act(async () => {
    fireEvent.submit(document.querySelector("form")!);
  });
}
const sent = () => saveProduct.mock.calls.at(-1)![1] as FormData;
const sources = () => [...document.querySelectorAll("li img")].map((img) => img.getAttribute("src"));

const car: ProductDetails = {
  id: "d0000000-0000-4000-8000-000000000001",
  name: "Toyota Corolla",
  categoryId: categories[0].id,
  categoryName: "Gowns",
  priceKobo: 850000000,
  priceMode: "fixed",
  pricePeriod: null,
  negotiable: true,
  stock: 1,
  status: "active",
  shown: "active",
  photoPath: stored(1),
  photoCount: 3,
  deal: null,
  description: "",
  sizes: [],
  colours: [],
  photos: [stored(1), stored(2), stored(3)],
  details: [{ label: "Warranty", value: "None" }, { label: "Year", value: "2015" }],
};

describe("a new product", () => {
  test("an incomplete form shows clear errors and uploads nothing", async () => {
    show();
    await submit();
    expect(await screen.findByText("Add a photo of the product.")).toBeDefined();
    expect(screen.getByText("Enter the product name.")).toBeDefined();
    expect(screen.getByText("Enter the price.")).toBeDefined();
    expect(screen.getByText("Some parts need fixing. See the messages above.")).toBeDefined();
    expect(upload).not.toHaveBeenCalled();
    expect(saveProduct).not.toHaveBeenCalled();
  });

  test("retail: one price, sizes and colours, no suggested details, saves with one photo", async () => {
    show();
    expect(field("How is it priced?").value).toBe("fixed");
    expect(field("Negotiable (you are open to offers)").checked).toBe(false);
    expect(field("Sizes (optional)")).toBeDefined();
    expect(screen.queryByLabelText("Mileage")).toBeNull();
    expect(field("Category").value).toBe(categories[0].id); // the only one is chosen for you
    type("Name", "Navy gown");
    type("Price", "24000");
    expect(screen.getByText("Buyers see ₦24,000")).toBeDefined();
    await choose(images(1));
    await submit();
    expect(upload).toHaveBeenCalledTimes(2); // photo and thumbnail
    expect(sent().getAll("photo")).toHaveLength(1);
    expect(sent().getAll("detailLabel")).toEqual([]);
    expect(sent().has("negotiable")).toBe(false);
  });

  test("a car: negotiable, its details, 6 photos at once, and a detail of your own", async () => {
    show("cars");
    expect(field("Negotiable (you are open to offers)").checked).toBe(true);
    expect(screen.queryByLabelText("Sizes (optional)")).toBeNull();
    type("Name", "Toyota Corolla");
    type("Price", "8,500,000");
    type("Year", "2015");
    type("Mileage", "82,000 km");
    click("Add your own detail");
    type("Detail name", "Warranty");
    type("What buyers should know", "None");
    await choose(images(6));
    expect(screen.getByText("Photos (6 of 10)")).toBeDefined();
    await submit();
    expect(upload).toHaveBeenCalledTimes(12);
    expect(sent().getAll("photo")).toHaveLength(6);
    expect(sent().getAll("newPhoto")).toEqual(sent().getAll("photo"));
    expect(sent().getAll("detailLabel")).toEqual(["Year", "Mileage", "Warranty"]);
    expect(sent().getAll("detailValue")).toEqual(["2015", "82,000 km", "None"]);
  });

  test("property: choosing For rent sets a price per year, negotiable", async () => {
    show("property");
    fireEvent.click(field("Negotiable (you are open to offers)"));
    type("Listing type", "For rent");
    expect(field("How is it priced?").value).toBe("per_period");
    expect(field("For each").value).toBe("year");
    expect(field("Negotiable (you are open to offers)").checked).toBe(true);
    type("Price", "3,500,000");
    expect(screen.getByText("Shown as ₦3,500,000 a year")).toBeDefined();
    type("Listing type", "For sale");
    expect(screen.queryByLabelText("For each")).toBeNull();
  });

  test("on request hides the price and the negotiable mark, and saves without them", async () => {
    show("cars");
    type("Name", "Plot");
    type("Price", "500");
    type("How is it priced?", "on_request");
    expect(screen.queryByLabelText("Price")).toBeNull();
    expect(screen.queryByLabelText("Negotiable (you are open to offers)")).toBeNull();
    await choose(images(1));
    await submit();
    expect(sent().get("priceMode")).toBe("on_request");
    expect(sent().has("price")).toBe(false);
  });

  test("after an error, everything chosen and typed stays (React resets forms after an action)", async () => {
    const three = ["10kva Inverter", "2kva", "5kva Inverter"].map((name, i) => ({
      id: `c0000000-0000-4000-8000-00000000000${i + 1}`,
      name,
    }));
    show("property", undefined, three);
    type("Category", three[1].id);
    type("Status", "hidden");
    type("Name", "2 bed flat");
    type("Listing type", "For rent");
    type("For each", "month");
    type("Bedrooms", "2");
    type("Price", "24k");
    await choose(images(2));
    await submit();
    expect(await screen.findByText(/Enter the price in naira/)).toBeDefined();
    expect(field("Category").value).toBe(three[1].id);
    expect(field("Status").value).toBe("hidden");
    expect(field("Price").value).toBe("24k");
    expect(field("How is it priced?").value).toBe("per_period");
    expect(field("For each").value).toBe("month");
    expect(field("Listing type").value).toBe("For rent");
    expect(field("Bedrooms").value).toBe("2");
    expect(screen.getByText("Photos (2 of 10)")).toBeDefined();
    expect(upload).not.toHaveBeenCalled();
  });
});

describe("photos", () => {
  test("make main, move and remove change the order that is saved", async () => {
    show("cars", car);
    const [one, two, three] = sources();
    click("Make photo 3 the main photo");
    expect(sources()).toEqual([three, one, two]);
    click("Move photo 2 down");
    expect(sources()).toEqual([three, two, one]);
    click("Move photo 2 up");
    expect(sources()).toEqual([two, three, one]);
    click("Remove photo 2");
    expect(sources()).toEqual([two, one]);
    await submit();
    expect(sent().getAll("photo")).toEqual([stored(2), stored(1)]);
    expect(sent().getAll("newPhoto")).toEqual([]);
    expect(upload).not.toHaveBeenCalled();
  });

  test("12 photos: the first 10 are added, with a message, and no more can be chosen", async () => {
    show("cars");
    await choose(images(12));
    expect(screen.getByText("Photos (10 of 10)")).toBeDefined();
    expect(screen.getByText(/at most 10 photos, so 2 of these 12 were not added/)).toBeDefined();
    expect(field("Choose photos").disabled).toBe(true);
    expect(field("Take a photo").disabled).toBe(true);
  });

  test("a wrong file is named and the good ones are still added", async () => {
    show();
    await choose([new File(["%PDF"], "invoice.pdf", { type: "application/pdf" }), ...images(1)]);
    expect(screen.getByText("invoice.pdf is not a JPG, PNG or WebP photo.")).toBeDefined();
    expect(screen.getByText("Photos (1 of 10)")).toBeDefined();
  });

  test("a photo still over 5 MB after shrinking, or unreadable, is refused", async () => {
    show();
    resizeToJpeg.mockResolvedValueOnce({ size: 5 * 1024 * 1024 + 1 });
    await choose(images(1));
    expect(screen.getByText(/over 5 MB/)).toBeDefined();
    resizeToJpeg.mockRejectedValueOnce(new Error("decode"));
    await choose(images(1), "Take a photo");
    expect(screen.getByText(/could not read IMG_1.jpg/)).toBeDefined();
    expect(screen.getByText("Photos (0 of 10)")).toBeDefined();
  });

  test("if the connection drops, saving again sends only what is missing", async () => {
    show();
    type("Name", "Gown");
    type("Price", "24000");
    await choose(images(2));
    upload.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: null });
    upload.mockResolvedValueOnce({ error: null }).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await submit();
    expect(screen.getByText(/could not send your photos/)).toBeDefined();
    expect(saveProduct).not.toHaveBeenCalled();
    upload.mockClear();
    upload.mockResolvedValueOnce({ error: { statusCode: "409" } }); // it had arrived after all
    await submit();
    expect(upload).toHaveBeenCalledTimes(1);
    expect(saveProduct).toHaveBeenCalledTimes(1);
  });
});

describe("editing", () => {
  test("is filled in from the product; its own details come after the suggested ones", async () => {
    show("cars", { ...car, description: "Clean" });
    expect(field("Name").value).toBe("Toyota Corolla");
    expect(field("Price").value).toBe("8500000");
    expect(field("Year").value).toBe("2015");
    expect(field("Detail name").value).toBe("Warranty");
    type("Year", "");
    await submit();
    expect(sent().get("productId")).toBe(car.id);
    expect(sent().getAll("detailLabel")).toEqual(["Warranty"]);
  });

  test("a change of industry does not change the product: price mode, details and sizes stay", async () => {
    show("property", { ...car, negotiable: false, sizes: ["10", "12"] });
    expect(field("How is it priced?").value).toBe("fixed");
    expect(field("Negotiable (you are open to offers)").checked).toBe(false);
    expect(field("Sizes (optional)").value).toBe("10, 12");
    await submit();
    expect(sent().getAll("detailLabel").sort()).toEqual(["Warranty", "Year"]);
  });

  test("at 20 details no more can be added", () => {
    const details = Array.from({ length: 20 }, (_, i) => ({ label: `Label ${i}`, value: "x" }));
    show("cars", { ...car, details });
    expect(screen.getByText("That is the most a product can have: 20 details.")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Add your own detail" })).toBeNull();
  });

  test("a lost connection while saving says so and keeps the form", async () => {
    show("cars", car);
    type("Name", "Corolla 2015");
    saveProduct.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await submit();
    expect(screen.getByText(/connection dropped while saving/)).toBeDefined();
    expect(field("Name").value).toBe("Corolla 2015");
  });
});
