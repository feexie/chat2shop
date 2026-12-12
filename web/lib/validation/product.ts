// Product form rules. Used in the browser (before uploading the photo) and
// again in the server action, which is the source of truth.

import { parseNairaToKobo } from "@/lib/money";
import { isVendorPhotoPath } from "@/lib/photos";

export const PRODUCT_STATUSES = ["active", "hidden", "sold_out"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const STATUS_LABELS: Record<ProductStatus, string> = {
  active: "Active (buyers can see it)",
  hidden: "Hidden (not offered to buyers)",
  sold_out: "Sold out",
};

export const PRODUCT_LIMITS = {
  nameMax: 80,
  descriptionMax: 1000,
  listItems: 20,
  listItemMax: 30,
  stockMax: 100000,
  /** 50 million naira, in kobo. Anything above is almost certainly a typo. */
  priceMaxKobo: 5_000_000_000,
} as const;

export type ProductInput = {
  name: string;
  categoryId: string;
  description: string;
  price: string;
  sizes: string;
  colours: string;
  stock: string;
  status: string;
  photoPath: string;
};

export type ProductField = keyof ProductInput;

export type ProductRow = {
  name: string;
  category_id: string;
  description: string | null;
  price_kobo: number;
  sizes: string[];
  colours: string[];
  stock: number;
  status: ProductStatus;
  photo_path: string;
};

export type ProductResult =
  | { ok: true; value: ProductRow }
  | { ok: false; errors: Partial<Record<ProductField, string>> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function collapse(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/**
 * "S, M, l , m" -> ["S", "M", "l"]: split on commas, trim, drop blanks and
 * case-insensitive repeats (the first spelling wins).
 */
export function parseList(input: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const raw of input.split(",")) {
    const item = collapse(raw);
    const key = item.toLowerCase();
    if (item && !seen.has(key)) {
      seen.add(key);
      items.push(item);
    }
  }
  return items;
}

function listError(items: string[], what: string): string | undefined {
  if (items.length > PRODUCT_LIMITS.listItems) {
    return `Add at most ${PRODUCT_LIMITS.listItems} ${what}.`;
  }
  if (items.some((item) => item.length > PRODUCT_LIMITS.listItemMax)) {
    return `Keep each of the ${what} under ${PRODUCT_LIMITS.listItemMax} characters, separated by commas.`;
  }
  return undefined;
}

/** A typed price: integer kobo, above zero, at most PRODUCT_LIMITS.priceMaxKobo. */
export function checkPrice(text: string): { ok: true; kobo: number } | { ok: false; error: string } {
  if (text.trim() === "") return { ok: false, error: "Enter the price." };
  const kobo = parseNairaToKobo(text);
  if (kobo === null) {
    return { ok: false, error: "Enter the price in naira, for example 24000 or 24,000." };
  }
  if (kobo <= 0) return { ok: false, error: "The price must be more than zero." };
  if (kobo > PRODUCT_LIMITS.priceMaxKobo) {
    return { ok: false, error: "That price looks too high. Check the number of zeros." };
  }
  return { ok: true, kobo };
}

/** A typed stock count: a whole number from 0 to PRODUCT_LIMITS.stockMax. */
export function checkStock(text: string): { ok: true; stock: number } | { ok: false; error: string } {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: "Enter how many you have, as a whole number (0 or more)." };
  }
  const stock = Number(trimmed);
  if (stock > PRODUCT_LIMITS.stockMax) {
    return { ok: false, error: "Stock can be at most 100,000." }; // PRODUCT_LIMITS.stockMax
  }
  return { ok: true, stock };
}

/** vendorId: the signed-in vendor; the photo must be in their folder. */
export function validateProduct(input: ProductInput, vendorId: string): ProductResult {
  const errors: Partial<Record<ProductField, string>> = {};

  const name = collapse(input.name);
  if (!name) errors.name = "Enter the product name.";
  else if (name.length > PRODUCT_LIMITS.nameMax)
    errors.name = `Keep the name under ${PRODUCT_LIMITS.nameMax} characters.`;

  if (!UUID.test(input.categoryId)) errors.categoryId = "Choose a category.";

  const description = input.description.trim();
  if (description.length > PRODUCT_LIMITS.descriptionMax)
    errors.description = `Keep the description under ${PRODUCT_LIMITS.descriptionMax} characters.`;

  const price = checkPrice(input.price);
  if (!price.ok) errors.price = price.error;
  const priceKobo = price.ok ? price.kobo : null;

  const sizes = parseList(input.sizes);
  const sizesError = listError(sizes, "sizes");
  if (sizesError) errors.sizes = sizesError;

  const colours = parseList(input.colours);
  const coloursError = listError(colours, "colours");
  if (coloursError) errors.colours = coloursError;

  const stockCheck = checkStock(input.stock);
  if (!stockCheck.ok) errors.stock = stockCheck.error;
  const stock = stockCheck.ok ? stockCheck.stock : 0;

  if (!(PRODUCT_STATUSES as readonly string[]).includes(input.status))
    errors.status = "Choose a status.";

  if (!input.photoPath) errors.photoPath = "Add a photo of the product.";
  else if (!isVendorPhotoPath(input.photoPath, vendorId))
    errors.photoPath = "That photo upload is not valid. Choose the photo again.";

  if (Object.keys(errors).length > 0 || priceKobo === null) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name,
      category_id: input.categoryId,
      description: description || null,
      price_kobo: priceKobo,
      sizes,
      colours,
      stock,
      status: input.status as ProductStatus,
      photo_path: input.photoPath,
    },
  };
}

/** Read the product form fields (same names in the form and the action). */
export function readProductForm(formData: FormData): ProductInput {
  const text = (key: string) => String(formData.get(key) ?? "");
  return {
    name: text("name"),
    categoryId: text("categoryId"),
    description: text("description"),
    price: text("price"),
    sizes: text("sizes"),
    colours: text("colours"),
    stock: text("stock"),
    status: text("status"),
    photoPath: text("photoPath"),
  };
}

/** The fields to put back in the form after an error (the photo stays in the browser). */
export function formValues(input: ProductInput): Omit<ProductInput, "photoPath"> {
  return {
    name: input.name,
    categoryId: input.categoryId,
    description: input.description,
    price: input.price,
    sizes: input.sizes,
    colours: input.colours,
    stock: input.stock,
    status: input.status,
  };
}
