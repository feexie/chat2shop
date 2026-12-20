// Product form rules. Used in the browser (before uploading the photo) and
// again in the server action, which is the source of truth.

import {
  DETAIL_LABEL_MAX,
  DETAIL_VALUE_MAX,
  MAX_PRODUCT_DETAILS,
  MAX_PRODUCT_PHOTOS,
  PRICE_MODES,
  PRICE_PERIODS,
  type Industry,
  type PriceMode,
  type PricePeriod,
} from "@/lib/industry-templates";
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
  /** 10 billion naira, in kobo, for cars and property. */
  priceMaxBigKobo: 1_000_000_000_000,
} as const;

/** The highest price a vendor in this industry may enter: houses and cars pass 50 million naira. */
export function priceMaxKobo(industry: Industry): number {
  return industry === "cars" || industry === "property"
    ? PRODUCT_LIMITS.priceMaxBigKobo
    : PRODUCT_LIMITS.priceMaxKobo;
}

export type Detail = { label: string; value: string };

export type ProductInput = {
  name: string;
  categoryId: string;
  description: string;
  priceMode: string;
  price: string;
  pricePeriod: string;
  negotiable: boolean;
  sizes: string;
  colours: string;
  stock: string;
  status: string;
  details: Detail[];
  /** Every photo of the product, main photo first. */
  photos: string[];
};

export type ProductField = keyof ProductInput;

export type ProductRow = {
  name: string;
  category_id: string;
  description: string | null;
  price_kobo: number | null;
  price_mode: PriceMode;
  price_period: PricePeriod | null;
  negotiable: boolean;
  sizes: string[];
  colours: string[];
  stock: number;
  status: ProductStatus;
};

export type ValidProduct = { product: ProductRow; photos: string[]; details: Detail[] };

export type ProductResult =
  | { ok: true; value: ValidProduct }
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

/** A typed price: integer kobo, above zero, at most maxKobo (see priceMaxKobo). */
export function checkPrice(
  text: string,
  maxKobo: number = PRODUCT_LIMITS.priceMaxKobo,
): { ok: true; kobo: number } | { ok: false; error: string } {
  if (text.trim() === "") return { ok: false, error: "Enter the price." };
  const kobo = parseNairaToKobo(text);
  if (kobo === null) {
    return { ok: false, error: "Enter the price in naira, for example 24000 or 24,000." };
  }
  if (kobo <= 0) return { ok: false, error: "The price must be more than zero." };
  if (kobo > maxKobo) {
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

function isOneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}

/** Trim, drop empty rows, and check the rest. The form leaves out suggested details with no value. */
function checkDetails(rows: Detail[]): { details: Detail[]; error?: string } {
  const details = rows
    .map(({ label, value }) => ({ label: collapse(label), value: value.trim() }))
    .filter(({ label, value }) => label !== "" || value !== "");
  const seen = new Set<string>();
  for (const { label, value } of details) {
    if (label === "") return { details, error: `Give "${value.slice(0, 40)}" a name, such as Warranty.` };
    if (label.length > DETAIL_LABEL_MAX) {
      return { details, error: `Keep the name "${label.slice(0, 20)}…" under ${DETAIL_LABEL_MAX} characters.` };
    }
    if (value === "") return { details, error: `Fill in "${label}", or remove it.` };
    if (value.length > DETAIL_VALUE_MAX) {
      return { details, error: `Keep "${label}" under ${DETAIL_VALUE_MAX} characters (now ${value.length}).` };
    }
    if (seen.has(label.toLowerCase())) return { details, error: `"${label}" is listed twice. Remove one.` };
    seen.add(label.toLowerCase());
  }
  if (details.length > MAX_PRODUCT_DETAILS) {
    return {
      details,
      error: `A product can have at most ${MAX_PRODUCT_DETAILS} details. Remove ${details.length - MAX_PRODUCT_DETAILS}.`,
    };
  }
  return { details };
}

function photosError(photos: string[], vendorId: string, required: boolean): string | undefined {
  if (photos.length === 0) return required ? "Add a photo of the product." : undefined;
  if (photos.length > MAX_PRODUCT_PHOTOS) {
    return `A product can have at most ${MAX_PRODUCT_PHOTOS} photos. Remove ${photos.length - MAX_PRODUCT_PHOTOS}.`;
  }
  if (new Set(photos).size !== photos.length || !photos.every((path) => isVendorPhotoPath(path, vendorId))) {
    return "A photo upload is not valid. Remove it and choose the photo again.";
  }
  return undefined;
}

export type ProductRules = {
  /** The signed-in vendor; every photo must be in their folder. */
  vendorId: string;
  industry: Industry;
  /** False only when editing a product that never had a photo. */
  photoRequired: boolean;
};

export function validateProduct(
  input: ProductInput,
  { vendorId, industry, photoRequired }: ProductRules,
): ProductResult {
  const errors: Partial<Record<ProductField, string>> = {};

  const name = collapse(input.name);
  if (!name) errors.name = "Enter the product name.";
  else if (name.length > PRODUCT_LIMITS.nameMax)
    errors.name = `Keep the name under ${PRODUCT_LIMITS.nameMax} characters.`;

  if (!UUID.test(input.categoryId)) errors.categoryId = "Choose a category.";

  const description = input.description.trim();
  if (description.length > PRODUCT_LIMITS.descriptionMax)
    errors.description = `Keep the description under ${PRODUCT_LIMITS.descriptionMax} characters.`;

  // The same rules as the database checks in migration 007: no price exactly
  // when on request, a period exactly when per period, never negotiable without a price.
  const priceMode = isOneOf(PRICE_MODES, input.priceMode) ? input.priceMode : null;
  if (!priceMode) errors.priceMode = "Choose how it is priced.";
  let priceKobo: number | null = null;
  if (priceMode !== "on_request") {
    const price = checkPrice(input.price, priceMaxKobo(industry));
    if (price.ok) priceKobo = price.kobo;
    else errors.price = price.error;
  }
  let pricePeriod: PricePeriod | null = null;
  if (priceMode === "per_period") {
    if (isOneOf(PRICE_PERIODS, input.pricePeriod)) pricePeriod = input.pricePeriod;
    else errors.pricePeriod = "Choose night, month or year.";
  }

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

  const { details, error: detailsError } = checkDetails(input.details);
  if (detailsError) errors.details = detailsError;

  const photoProblem = photosError(input.photos, vendorId, photoRequired);
  if (photoProblem) errors.photos = photoProblem;

  if (Object.keys(errors).length > 0 || !priceMode) return { ok: false, errors };
  return {
    ok: true,
    value: {
      product: {
        name,
        category_id: input.categoryId,
        description: description || null,
        price_kobo: priceKobo,
        price_mode: priceMode,
        price_period: pricePeriod,
        negotiable: priceMode !== "on_request" && input.negotiable,
        sizes,
        colours,
        stock,
        status: input.status as ProductStatus,
      },
      photos: input.photos,
      details,
    },
  };
}

/**
 * Read the product form fields (same names in the form and the action).
 * Details are repeated detailLabel and detailValue fields, in pairs; photos
 * are repeated photo fields, main photo first.
 */
export function readProductForm(formData: FormData): ProductInput {
  const text = (key: string) => String(formData.get(key) ?? "");
  const all = (key: string) => formData.getAll(key).map(String);
  const values = all("detailValue");
  return {
    name: text("name"),
    categoryId: text("categoryId"),
    description: text("description"),
    priceMode: text("priceMode"),
    price: text("price"),
    pricePeriod: text("pricePeriod"),
    negotiable: formData.get("negotiable") === "on",
    sizes: text("sizes"),
    colours: text("colours"),
    stock: text("stock"),
    status: text("status"),
    details: all("detailLabel").map((label, i) => ({ label, value: values[i] ?? "" })),
    photos: all("photo"),
  };
}

/** The plain fields, to put back in the form after an error (the form itself keeps the rest). */
export type ProductFormValues = Pick<
  ProductInput,
  "name" | "categoryId" | "description" | "sizes" | "colours" | "stock" | "status"
>;

export function formValues(input: ProductInput): ProductFormValues {
  const { name, categoryId, description, sizes, colours, stock, status } = input;
  return { name, categoryId, description, sizes, colours, stock, status };
}
