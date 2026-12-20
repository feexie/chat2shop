// The import file's columns, limits and wording (roadmap X-02). Pure data and
// text: safe anywhere. Reading is in read-file.ts, checking in preview.ts.

import {
  LABELS_WITH_PRODUCT_COLUMN,
  LISTING_TYPE_LABEL,
  MAX_PRODUCT_PHOTOS,
  type Industry,
  type IndustryTemplate,
} from "@/lib/industry-templates";
import { formatNaira } from "@/lib/money";

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 200;

export const PRODUCTS_SHEET = "Products";
export const INSTRUCTIONS_SHEET = "Instructions";
/** Rows whose name starts with this come from the template and are never imported. */
export const EXAMPLE_PREFIX = "EXAMPLE: ";

const CORE_COLUMNS = [
  "name", "category", "price", "price_mode", "price_period", "negotiable",
  "stock", "status", "description", "sizes", "colours",
] as const;
export type CoreColumn = (typeof CORE_COLUMNS)[number];

/** Without these headings the file cannot be read at all. */
export const REQUIRED_COLUMNS: readonly CoreColumn[] = ["name", "category", "price", "stock"];

/** The template's details that get their own column (Sizes and Colours already have one). */
export function detailLabels(template: IndustryTemplate): string[] {
  return template.suggested_detail_labels.filter((label) => !(label in LABELS_WITH_PRODUCT_COLUMN));
}

/**
 * Every heading of the downloaded file, in order. Sizes and colours only where
 * the template has them (excel_columns), as in the product form; the other
 * core columns are the same for every industry.
 */
export function importColumns(template: IndustryTemplate): string[] {
  return [
    ...CORE_COLUMNS.filter(
      (column) => (column !== "sizes" && column !== "colours") || template.excel_columns.includes(column),
    ),
    ...detailLabels(template),
    ...Array.from({ length: MAX_PRODUCT_PHOTOS }, (_, i) => `photo_${i + 1}`),
  ];
}

/** Cars and property are usually single items, so an empty stock cell means 1. Others must say. */
export function defaultStock(template: IndustryTemplate): number | null {
  return template.id === "cars" || template.id === "property" ? 1 : null;
}

export type Heading =
  | { kind: "core"; column: CoreColumn }
  | { kind: "photo"; number: number }
  | { kind: "detail"; label: string }
  | { kind: "ignored"; reason: string };

/**
 * What a heading means. "Price mode" and "PRICE_MODE" are price_mode; the
 * template's own labels keep their spelling; anything else is the vendor's
 * own detail.
 */
export function readHeading(text: string, template: IndustryTemplate): Heading {
  const label = text.trim().replace(/\s+/g, " ");
  const key = label.toLowerCase().replace(/[ -]/g, "_");
  const core = CORE_COLUMNS.find((column) => column === key);
  if (core) return { kind: "core", column: core };
  const photo = /^photo_?(\d+)$/.exec(key);
  if (photo) {
    const number = Number(photo[1]);
    return number >= 1 && number <= MAX_PRODUCT_PHOTOS
      ? { kind: "photo", number }
      : { kind: "ignored", reason: `A product can have at most ${MAX_PRODUCT_PHOTOS} photos` };
  }
  const own = detailLabels(template).find((item) => item.toLowerCase() === label.toLowerCase());
  return { kind: "detail", label: own ?? label };
}

/** 0 -> "A", 25 -> "Z", 26 -> "AA". */
export function columnLetter(index: number): string {
  const last = String.fromCharCode(65 + (index % 26));
  return index < 26 ? last : columnLetter(Math.floor(index / 26) - 1) + last;
}

type ExampleRow = Readonly<Record<string, string | number>>;

// Made-up products. A number is written to the file as a number.
const EXAMPLES: Record<Industry, readonly [ExampleRow, ExampleRow]> = {
  retail_food: [
    {
      name: "Ankara maxi gown", category: "Gowns", price: 24000, price_mode: "fixed", negotiable: "no",
      stock: 5, status: "active", description: "Lined, with side pockets", sizes: "10, 12, 14",
      colours: "Blue, Red", photo_1: "ankara-gown.jpg",
    },
    {
      name: "Jollof rice tray", category: "Meals", price: 15000, price_mode: "fixed", negotiable: "no",
      stock: 10, status: "active", description: "Serves 8 people", photo_1: "jollof-tray.jpg",
    },
  ],
  cars: [
    {
      name: "Toyota Corolla 2015", category: "Cars", price: 8500000, price_mode: "fixed", negotiable: "yes",
      stock: 1, status: "active", description: "Cold AC, clean seats", Year: 2015, Make: "Toyota",
      Model: "Corolla", Mileage: "82,000 km", Transmission: "Automatic", Fuel: "Petrol",
      Condition: "Foreign used", Colour: "Silver", photo_1: "corolla-front.jpg", photo_2: "corolla-back.jpg",
    },
    {
      name: "Mercedes GLE 2022", category: "Cars", price_mode: "on_request", stock: 1, status: "active",
      Year: 2022, Make: "Mercedes", Model: "GLE 350", Condition: "Foreign used", photo_1: "gle-front.jpg",
    },
  ],
  property: [
    {
      name: "2 bedroom flat in Gwarinpa", category: "Flats", price: 3500000, price_mode: "per_period",
      price_period: "year", negotiable: "yes", stock: 1, status: "active", description: "First floor",
      "Listing type": "For rent", Bedrooms: 2, Bathrooms: 2, Toilets: 3, Gate: "Yes",
      Location: "Gwarinpa, Abuja", "Extra charges": "Agency and caution fees",
      photo_1: "flat-front.jpg", photo_2: "flat-kitchen.jpg",
    },
    {
      name: "4 bedroom duplex in Lokogoma", category: "Houses", price: 95000000, price_mode: "fixed",
      negotiable: "yes", stock: 1, status: "active", "Listing type": "For sale", Bedrooms: 4, Bathrooms: 4,
      Toilets: 5, "Title document": "C of O", Location: "Lokogoma, Abuja", photo_1: "duplex-front.jpg",
    },
  ],
  other: [
    {
      name: "Office chair", category: "Furniture", price: 45000, price_mode: "fixed", negotiable: "yes",
      stock: 4, status: "active", description: "Adjustable height", colours: "Black", Brand: "Comfy",
      Condition: "New", photo_1: "chair.jpg",
    },
    {
      name: "Event canopy", category: "Rentals", price: 20000, price_mode: "per_period", price_period: "night",
      negotiable: "no", stock: 6, status: "active", description: "Seats 50 people", Condition: "Used",
      photo_1: "canopy.jpg",
    },
  ],
};

/** The Products sheet: the headings, then two example rows. */
export function productsSheet(template: IndustryTemplate): (string | number | null)[][] {
  const columns = importColumns(template);
  return [
    columns,
    ...EXAMPLES[template.id].map((row) =>
      columns.map((column) => (column === "name" ? EXAMPLE_PREFIX + row.name : (row[column] ?? null))),
    ),
  ];
}

/** The Instructions sheet: a step or column name, then what to do or write. */
export function instructionsSheet(template: IndustryTemplate): [string, string][] {
  const stock = defaultStock(template);
  const rows: [string, string][] = [
    ["How to fill this file", ""],
    ["1", `Use the "${PRODUCTS_SHEET}" sheet. Write one product on each row, under the headings.`],
    ["2", `Rows that start with "${EXAMPLE_PREFIX.trim()}" are examples. They are never imported, so you can delete them or leave them.`],
    ["3", `One file can hold up to ${IMPORT_MAX_ROWS} products and be up to 5 MB.`],
    ["4", "Save the file, then choose it on the Import page. You see a preview first."],
    ["5", "Put all your photos in one ZIP file (up to 50 MB) and choose it on the same page."],
    ["Column", "What to write"],
    ["name", "Needed. The product name, up to 80 characters."],
    ["category", "Needed. A category you already have, or a new one."],
    ["price", `Needed, unless price_mode is on_request (then leave it empty). Examples: 15000, 15,000, ${formatNaira(1_500_000)}, 15k or 1.5m.`],
    ["price_mode", "fixed = one price. per_period = a price per night, month or year. on_request = no price, buyers ask you. If you leave it empty, we use the usual one for your shop. Check it in the preview."],
    ["price_period", "Only for per_period: night, month or year. Leave it empty for the others."],
    ["negotiable", `yes if you are open to offers, or no. Empty means ${template.default_negotiable ? "yes" : "no"}. A product with no price is never negotiable.`],
    ["stock", `${stock === null ? "Needed. " : ""}How many you have, as a whole number.${stock === null ? "" : ` Empty means ${stock}.`}`],
    ["status", "active = buyers can see it. hidden = not offered to buyers. Empty means active."],
    ["description", "Optional. What makes it special, up to 1,000 characters."],
  ];
  if (importColumns(template).includes("sizes")) {
    rows.push(
      ["sizes", "Optional. Separate them with commas: 10, 12, 14. If Excel turns a size such as 10-12 into a date, type an apostrophe first: '10-12"],
      ["colours", "Optional. Separate them with commas: Blue, Red."],
    );
  }
  const labels = detailLabels(template);
  if (labels.length > 0) {
    rows.push([labels.join(", "), "Optional details. Fill in what you know and leave the rest empty. Only write what is true: buyers may rely on it."]);
  }
  if (template.listing_types) {
    rows.push([LISTING_TYPE_LABEL, `Write ${template.listing_types.map((type) => type.label).join(" or ")}.`]);
  }
  rows.push(
    ["photo_1 to photo_10", "Optional. The photo's file name, such as gown.jpg. photo_1 is the main photo. Use JPG, PNG or WebP, and give each photo a different name. Do not paste a link."],
    ["Your own columns", "Optional. Add a column with your own heading, such as Warranty, and it is saved as a detail. A heading can have up to 40 characters, and a product up to 20 details."],
  );
  return rows;
}
