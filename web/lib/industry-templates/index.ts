// Industry templates: what a vendor's product form, price wording, AI rules
// and Excel file start from (docs/PRD.md section 5.9). Templates are data: to
// add an industry, add a JSON file, list it here, and add its id to INDUSTRIES
// and to the vendors.industry check in a new migration.
//
// Every template is checked when this module loads, so a mistake in a JSON
// file fails the tests and the build instead of reaching a vendor.

import cars from "./cars.json";
import other from "./other.json";
import property from "./property.json";
import retailFood from "./retail_food.json";

// These lists match the checks in supabase/migrations/007_industry_photos_details.sql.
export const INDUSTRIES = ["retail_food", "cars", "property", "other"] as const;
export type Industry = (typeof INDUSTRIES)[number];

export const PRICE_MODES = ["fixed", "per_period", "on_request"] as const;
export type PriceMode = (typeof PRICE_MODES)[number];

export const PRICE_PERIODS = ["night", "month", "year"] as const;
export type PricePeriod = (typeof PRICE_PERIODS)[number];

export const MAX_PRODUCT_PHOTOS = 10;
export const MAX_PRODUCT_DETAILS = 20;
export const DETAIL_LABEL_MAX = 40;
export const DETAIL_VALUE_MAX = 200;

/** The detail that holds the chosen listing type (For sale, For rent). */
export const LISTING_TYPE_LABEL = "Listing type";

/**
 * Suggested labels that already have their own column on products. The form
 * and the Excel import must save these there, not as product_details rows.
 */
export const LABELS_WITH_PRODUCT_COLUMN: Readonly<Partial<Record<string, "sizes" | "colours">>> = {
  Sizes: "sizes",
  Colours: "colours",
};

/** Excel headings with a fixed meaning. Any other heading is a detail label. */
export const RESERVED_EXCEL_COLUMNS: readonly string[] = [
  "name", "category", "price", "price_mode", "price_period", "negotiable", "stock", "status",
  "description", "sizes", "colours",
  ...Array.from({ length: MAX_PRODUCT_PHOTOS }, (_, i) => `photo_${i + 1}`),
];

/**
 * default_price_period is set exactly when default_price_mode is per_period,
 * and default_negotiable is never true with on_request (as in the database).
 */
type PriceDefault = {
  default_price_mode: PriceMode;
  default_price_period: PricePeriod | null;
  default_negotiable: boolean;
};

export type ListingType = PriceDefault & {
  id: string;
  label: string;
};

export type IndustryTemplate = PriceDefault & {
  id: Industry;
  label: string;
  /** One line shown where the vendor chooses an industry. */
  description: string;
  /** Property only: sale and rent, each with its own price default. */
  listing_types?: ListingType[];
  suggested_detail_labels: string[];
  photo_guidance: { recommended_count: number; shots: string[] };
  ai_rules: string[];
  excel_columns: string[];
};

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return (list as readonly unknown[]).includes(value);
}

/** Check one template's JSON. Throws an Error that names the template and the problem. */
export function parseTemplate(raw: unknown): IndustryTemplate {
  if (!isObject(raw)) throw new Error("Industry template: not an object");
  const fail = (problem: string): never => {
    throw new Error(`Industry template "${String(raw.id)}": ${problem}`);
  };

  const text = (value: unknown, what: string): string =>
    typeof value === "string" && value !== "" && value === value.trim()
      ? value
      : fail(`${what} must be text with no spaces around it`);

  const textList = (value: unknown, what: string): string[] => {
    if (!Array.isArray(value) || value.length === 0) return fail(`${what} must be a list with at least one item`);
    const items = value.map((item) => text(item, `each item in ${what}`));
    if (new Set(items.map((item) => item.toLowerCase())).size !== items.length) fail(`${what} has a repeated item`);
    return items;
  };

  const priceDefault = (source: Json, what: string): PriceDefault => {
    const mode = source.default_price_mode;
    const period = source.default_price_period;
    if (!isOneOf(PRICE_MODES, mode)) return fail(`${what} has an unknown default_price_mode`);
    const negotiable = source.default_negotiable;
    if (typeof negotiable !== "boolean") return fail(`${what} must have default_negotiable true or false`);
    if (negotiable && mode === "on_request") return fail(`${what} cannot be negotiable with no price`);
    if (mode === "per_period") {
      if (!isOneOf(PRICE_PERIODS, period)) return fail(`${what} needs a default_price_period`);
      return { default_price_mode: mode, default_price_period: period, default_negotiable: negotiable };
    }
    if (period !== null) return fail(`${what} must have default_price_period null`);
    return { default_price_mode: mode, default_price_period: null, default_negotiable: negotiable };
  };

  const listingType = (value: unknown): ListingType => {
    if (!isObject(value)) return fail("each listing type must be an object");
    const id = text(value.id, "listing type id");
    return {
      id,
      label: text(value.label, "listing type label"),
      ...priceDefault(value, `listing type ${id}`),
    };
  };

  const id = isOneOf(INDUSTRIES, raw.id) ? raw.id : fail("unknown id");

  const labels = textList(raw.suggested_detail_labels, "suggested_detail_labels");
  if (labels.length > MAX_PRODUCT_DETAILS) fail(`more than ${MAX_PRODUCT_DETAILS} suggested_detail_labels`);
  if (labels.some((label) => label.length > DETAIL_LABEL_MAX)) {
    fail(`a detail label is longer than ${DETAIL_LABEL_MAX} characters`);
  }

  const photos = raw.photo_guidance;
  if (!isObject(photos)) return fail("photo_guidance must be an object");
  const count = photos.recommended_count;
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > MAX_PRODUCT_PHOTOS) {
    return fail(`recommended_count must be a whole number from 1 to ${MAX_PRODUCT_PHOTOS}`);
  }

  // Each suggested label has a column, and no heading is a misspelt label.
  const columns = textList(raw.excel_columns, "excel_columns");
  const labelColumns: string[] = labels.map((label) => LABELS_WITH_PRODUCT_COLUMN[label] ?? label);
  const missing = ["name", "category", "price", "price_mode", "stock", ...labelColumns].find(
    (column) => !columns.includes(column),
  );
  if (missing) fail(`excel_columns is missing "${missing}"`);
  const unknown = columns.find(
    (column) => !RESERVED_EXCEL_COLUMNS.includes(column) && !labelColumns.includes(column),
  );
  if (unknown) fail(`excel_columns has "${unknown}", which is not a suggested label`);

  const template: IndustryTemplate = {
    id,
    label: text(raw.label, "label"),
    description: text(raw.description, "description"),
    ...priceDefault(raw, "the template"),
    suggested_detail_labels: labels,
    photo_guidance: { recommended_count: count, shots: textList(photos.shots, "shots") },
    ai_rules: textList(raw.ai_rules, "ai_rules"),
    excel_columns: columns,
  };

  if (raw.listing_types !== undefined) {
    if (!Array.isArray(raw.listing_types) || raw.listing_types.length === 0) {
      return fail("listing_types must be a list with at least one item");
    }
    const types = raw.listing_types.map(listingType);
    if (new Set(types.map((type) => type.id)).size !== types.length) fail("listing_types has a repeated id");
    if (!labels.includes(LISTING_TYPE_LABEL)) fail(`listing_types needs the detail label "${LISTING_TYPE_LABEL}"`);
    template.listing_types = types;
  }
  return template;
}

/** All templates, in the order onboarding shows them. */
export const INDUSTRY_TEMPLATES: readonly IndustryTemplate[] = [retailFood, cars, property, other].map(parseTemplate);

export function isIndustry(value: unknown): value is Industry {
  return isOneOf(INDUSTRIES, value);
}

/** The template for vendors.industry. */
export function templateFor(industry: Industry): IndustryTemplate {
  const template = INDUSTRY_TEMPLATES.find((t) => t.id === industry);
  if (!template) throw new Error(`No industry template for "${industry}"`);
  return template;
}
