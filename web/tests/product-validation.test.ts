import { describe, expect, test } from "vitest";
import { parseList, validateProduct, type ProductInput } from "../lib/validation/product";
import { fitWithin, isVendorPhotoPath, photoPaths, publicPhotoUrl, thumbPathFor } from "../lib/photos";

const vendorId = "b0000000-0000-4000-8000-000000000001";
const otherVendor = "b0000000-0000-4000-8000-000000000002";
const photoId = "d0000000-0000-4000-8000-000000000009";
const categoryId = "c0000000-0000-4000-8000-000000000001";

const good: ProductInput = {
  name: "  Navy   Ankara Midi ",
  categoryId,
  description: "  Cotton, fully lined.  ",
  price: "₦24,000",
  sizes: "10, 12 ,14, 12",
  colours: "Navy, navy, Red",
  stock: "3",
  status: "active",
  photoPath: photoPaths(vendorId, photoId).photo,
};

describe("validateProduct", () => {
  test("valid input becomes a database row with integer kobo", () => {
    const result = validateProduct(good, vendorId);
    expect(result).toEqual({
      ok: true,
      value: {
        name: "Navy Ankara Midi",
        category_id: categoryId,
        description: "Cotton, fully lined.",
        price_kobo: 2400000,
        sizes: ["10", "12", "14"],
        colours: ["Navy", "Red"],
        stock: 3,
        status: "active",
        photo_path: `${vendorId}/${photoId}.jpg`,
      },
    });
    if (result.ok) expect(Number.isInteger(result.value.price_kobo)).toBe(true);
  });

  test("empty optional fields are fine; blank description is stored as null", () => {
    const result = validateProduct({ ...good, description: " ", sizes: "", colours: " , " }, vendorId);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.description).toBeNull();
      expect(result.value.sizes).toEqual([]);
      expect(result.value.colours).toEqual([]);
    }
  });

  test("stock 0 is allowed", () => {
    expect(validateProduct({ ...good, stock: "0" }, vendorId).ok).toBe(true);
  });

  test("an empty form lists every required field", () => {
    const result = validateProduct(
      { name: "", categoryId: "", description: "", price: "", sizes: "", colours: "", stock: "", status: "", photoPath: "" },
      vendorId,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(
        ["categoryId", "name", "photoPath", "price", "status", "stock"].sort(),
      );
    }
  });

  test.each([
    ["24k", /in naira/],
    ["0", /more than zero/],
    ["-500", /in naira/],
    ["50000001", /too high/],
    ["24000.123", /in naira/],
  ])("price %j is rejected", (price, message) => {
    const result = validateProduct({ ...good, price }, vendorId);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.price).toMatch(message);
  });

  test("₦50,000,000 is the highest price allowed", () => {
    expect(validateProduct({ ...good, price: "50,000,000" }, vendorId).ok).toBe(true);
  });

  test.each(["1.5", "-1", "abc", "100001", " "])("stock %j is rejected", (stock) => {
    expect(validateProduct({ ...good, stock }, vendorId).ok).toBe(false);
  });

  test("status must be one of the database values", () => {
    expect(validateProduct({ ...good, status: "deleted" }, vendorId).ok).toBe(false);
    for (const status of ["active", "hidden", "sold_out"]) {
      expect(validateProduct({ ...good, status }, vendorId).ok).toBe(true);
    }
  });

  test("the photo must be in this vendor's folder", () => {
    const theirs = photoPaths(otherVendor, photoId).photo;
    const result = validateProduct({ ...good, photoPath: theirs }, vendorId);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.photoPath).toMatch(/not valid/);
  });

  test("category must be an id", () => {
    expect(validateProduct({ ...good, categoryId: "Gowns" }, vendorId).ok).toBe(false);
  });

  test("too many sizes, or a size that is really a sentence, is rejected", () => {
    const many = Array.from({ length: 21 }, (_, i) => String(i)).join(",");
    expect(validateProduct({ ...good, sizes: many }, vendorId).ok).toBe(false);
    expect(validateProduct({ ...good, colours: "x".repeat(31) }, vendorId).ok).toBe(false);
  });
});

describe("parseList", () => {
  test.each([
    ["", []],
    ["S, M, l , m", ["S", "M", "l"]],
    ["  navy  blue , Navy Blue,red,,", ["navy blue", "red"]],
  ])("%j -> %j", (input, expected) => expect(parseList(input)).toEqual(expected));
});

describe("photo helpers", () => {
  test("paths and thumbnail", () => {
    const { photo, thumb } = photoPaths(vendorId, photoId);
    expect(photo).toBe(`${vendorId}/${photoId}.jpg`);
    expect(thumb).toBe(`${vendorId}/${photoId}-thumb.jpg`);
    expect(thumbPathFor(photo)).toBe(thumb);
  });

  test.each([
    [`${vendorId}/${photoId}.jpg`, true],
    [`${otherVendor}/${photoId}.jpg`, false],
    [`${vendorId}/${photoId}-thumb.jpg`, false],
    [`${vendorId}/../${otherVendor}/${photoId}.jpg`, false],
    [`${vendorId}/${photoId}.png`, false],
    [`${vendorId}/x.jpg`, false],
    ["", false],
  ])("isVendorPhotoPath(%j) is %s", (path, expected) => {
    expect(isVendorPhotoPath(path, vendorId)).toBe(expected);
  });

  test("public URL follows Storage's public object format", () => {
    expect(publicPhotoUrl("https://abc.supabase.co/", `${vendorId}/${photoId}.jpg`)).toBe(
      `https://abc.supabase.co/storage/v1/object/public/product-photos/${vendorId}/${photoId}.jpg`,
    );
  });

  test.each([
    [4000, 3000, 1600, { width: 1600, height: 1200 }],
    [3000, 4000, 1600, { width: 1200, height: 1600 }],
    [1200, 800, 1600, { width: 1200, height: 800 }],
    [4032, 3024, 400, { width: 400, height: 300 }],
    [10000, 10, 1600, { width: 1600, height: 2 }],
    [10000, 1, 400, { width: 400, height: 1 }],
  ])("fitWithin(%i, %i, %i)", (w, h, max, expected) => {
    expect(fitWithin(w, h, max)).toEqual(expected);
  });

  test("fitWithin rejects empty images", () => {
    expect(() => fitWithin(0, 100, 1600)).toThrow(RangeError);
  });
});
