import { describe, expect, test } from "vitest";
import { parseList, validateProduct as validate, type ProductInput } from "../lib/validation/product";
import { fitWithin, isVendorPhotoPath, moveItem, photoPaths, productPhotoPaths, publicPhotoUrl, thumbPathFor } from "../lib/photos";

const vendorId = "b0000000-0000-4000-8000-000000000001";
const otherVendor = "b0000000-0000-4000-8000-000000000002";
const photoId = "d0000000-0000-4000-8000-000000000009";
const categoryId = "c0000000-0000-4000-8000-000000000001";

const rules = { vendorId, industry: "other", photoRequired: true } as const;
const validateProduct = (input: ProductInput, vendor: string) => validate(input, { ...rules, vendorId: vendor });

const good: ProductInput = {
  name: "  Navy   Ankara Midi ",
  categoryId,
  description: "  Cotton, fully lined.  ",
  priceMode: "fixed",
  price: "₦24,000",
  pricePeriod: "",
  negotiable: false,
  sizes: "10, 12 ,14, 12",
  colours: "Navy, navy, Red",
  stock: "3",
  status: "active",
  details: [],
  photos: [photoPaths(vendorId, photoId).photo],
};

describe("validateProduct", () => {
  test("valid input becomes a database row with integer kobo", () => {
    const result = validateProduct(good, vendorId);
    expect(result).toEqual({
      ok: true,
      value: {
        product: {
          name: "Navy Ankara Midi",
          category_id: categoryId,
          description: "Cotton, fully lined.",
          price_kobo: 2400000,
          price_mode: "fixed",
          price_period: null,
          negotiable: false,
          sizes: ["10", "12", "14"],
          colours: ["Navy", "Red"],
          stock: 3,
          status: "active",
        },
        photos: [`${vendorId}/${photoId}.jpg`],
        details: [],
      },
    });
    if (result.ok) expect(Number.isInteger(result.value.product.price_kobo)).toBe(true);
  });

  test("empty optional fields are fine; blank description is stored as null", () => {
    const result = validateProduct({ ...good, description: " ", sizes: "", colours: " , " }, vendorId);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.product.description).toBeNull();
      expect(result.value.product.sizes).toEqual([]);
      expect(result.value.product.colours).toEqual([]);
    }
  });

  test("stock 0 is allowed", () => {
    expect(validateProduct({ ...good, stock: "0" }, vendorId).ok).toBe(true);
  });

  test("an empty form lists every required field", () => {
    const result = validateProduct(
      { name: "", categoryId: "", description: "", priceMode: "", price: "", pricePeriod: "", negotiable: false, sizes: "", colours: "", stock: "", status: "", details: [], photos: [] },
      vendorId,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(
        ["categoryId", "name", "photos", "price", "priceMode", "status", "stock"].sort(),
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
    const result = validateProduct({ ...good, photos: [theirs] }, vendorId);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.photos).toMatch(/not valid/);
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

describe("price modes", () => {
  const product = (input: Partial<ProductInput>) => {
    const result = validateProduct({ ...good, ...input }, vendorId);
    return result.ok ? result.value.product : result.errors;
  };
  test("per period keeps its period and the negotiable mark", () => {
    expect(product({ priceMode: "per_period", pricePeriod: "year", price: "3,500,000", negotiable: true })).toMatchObject({
      price_mode: "per_period", price_period: "year", price_kobo: 350000000, negotiable: true,
    });
  });
  test("per period needs a period", () => {
    for (const pricePeriod of ["", "week"]) {
      expect(product({ priceMode: "per_period", pricePeriod })).toEqual({ pricePeriod: "Choose night, month or year." });
    }
  });
  test("on request stores no price, no period and no negotiable mark, whatever else was sent", () => {
    expect(product({ priceMode: "on_request", price: "24000", pricePeriod: "year", negotiable: true })).toMatchObject({
      price_mode: "on_request", price_kobo: null, price_period: null, negotiable: false,
    });
  });
  test("a fixed price never keeps a period", () => {
    expect(product({ pricePeriod: "year", negotiable: true })).toMatchObject({ price_period: null, negotiable: true });
  });
  test.each(["fixed", "per_period"])("%s needs a price", (priceMode) => {
    expect(product({ priceMode, pricePeriod: "year", price: "" })).toEqual({ price: "Enter the price." });
  });
  test.each([["cars", true], ["property", true], ["retail_food", false], ["other", false]] as const)(
    "₦150,000,000 in %s: allowed %s",
    (industry, allowed) => {
      expect(validate({ ...good, price: "150,000,000" }, { ...rules, industry }).ok).toBe(allowed);
    },
  );
});

describe("details", () => {
  const check = (details: ProductInput["details"]) => {
    const result = validateProduct({ ...good, details }, vendorId);
    return result.ok ? result.value.details : result.errors.details;
  };
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `Label ${i}`, value: "x" }));
  test("are trimmed, kept in order, and empty rows are dropped", () => {
    expect(check([{ label: " Year ", value: " 2015 " }, { label: "", value: " " }, { label: "Fuel  type", value: "Petrol" }])).toEqual([
      { label: "Year", value: "2015" },
      { label: "Fuel type", value: "Petrol" },
    ]);
  });
  test("20 are allowed, 21 get a clear message", () => {
    expect(check(rows(20))).toHaveLength(20);
    expect(check(rows(21))).toBe("A product can have at most 20 details. Remove 1.");
  });
  test("40 and 200 characters are allowed, one more is not", () => {
    expect(check([{ label: "l".repeat(40), value: "v".repeat(200) }])).toHaveLength(1);
    expect(check([{ label: "l".repeat(41), value: "v" }])).toMatch(/under 40 characters/);
    expect(check([{ label: "Year", value: "v".repeat(201) }])).toMatch(/"Year" under 200 characters/);
  });
  test("a missing name, a missing value and a repeat are named", () => {
    expect(check([{ label: "", value: "6 months" }])).toMatch(/Give "6 months" a name/);
    expect(check([{ label: "Warranty", value: "" }])).toBe('Fill in "Warranty", or remove it.');
    expect(check([{ label: "Year", value: "2015" }, { label: "year", value: "2016" }])).toBe('"year" is listed twice. Remove one.');
  });
});

describe("photos", () => {
  const path = (i: number) => photoPaths(vendorId, `d0000000-0000-4000-8000-${String(i).padStart(12, "0")}`).photo;
  const check = (photos: string[], photoRequired = true) => {
    const result = validate({ ...good, photos }, { ...rules, photoRequired });
    return result.ok ? result.value.photos : result.errors.photos;
  };
  test("10 are allowed in the order given, 11 get a clear message", () => {
    const ten = Array.from({ length: 10 }, (_, i) => path(10 - i));
    expect(check(ten)).toEqual(ten);
    expect(check([...ten, path(11)])).toBe("A product can have at most 10 photos. Remove 1.");
  });
  test("the same photo twice is refused", () => {
    expect(check([path(1), path(1)])).toMatch(/not valid/);
  });
  test("no photo is allowed only when the product never had one", () => {
    expect(check([])).toBe("Add a photo of the product.");
    expect(check([], false)).toEqual([]);
  });
  test("product_photos decide the order; photo_path is only the fallback", () => {
    const stored = [{ path: path(2), sort_order: 1 }, { path: path(1), sort_order: 0 }];
    expect(productPhotoPaths(stored, path(9))).toEqual([path(1), path(2)]);
    expect(productPhotoPaths([], path(9))).toEqual([path(9)]);
    expect(productPhotoPaths(null, null)).toEqual([]);
  });
  test("moveItem", () => {
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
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
