// Checks a grid from read-file.ts and says what each row would become. Pure:
// it reads nothing and saves nothing. The product rules are the product form's
// own (validateProduct), so an imported product can never break them.

import {
  DETAIL_LABEL_MAX,
  LISTING_TYPE_LABEL,
  MAX_PRODUCT_DETAILS,
  PRICE_MODES,
  PRICE_PERIODS,
  templateFor,
  type Industry,
  type IndustryTemplate,
} from "@/lib/industry-templates";
import { koboToNairaInput, parseShorthandNairaToKobo } from "@/lib/money";
import { priceLabel } from "@/lib/price";
import { validateCategoryName } from "@/lib/validation/category";
import { validateProduct, type Detail, type ProductField, type ProductRow } from "@/lib/validation/product";
import {
  EXAMPLE_PREFIX,
  IMPORT_MAX_ROWS,
  REQUIRED_COLUMNS,
  columnLetter,
  defaultStock,
  detailLabels,
  readHeading,
  type CoreColumn,
  type Heading,
} from "./columns";
import type { Cell, Grid } from "./read-file";

export type RowStatus = "ok" | "warning" | "error" | "skipped";

/** `cell` is where to look in the file, such as "C7 (price)"; null when it is the whole row. */
export type RowNote = { cell: string | null; message: string };

/** What saving needs, except the category's id and the photos. */
export type ImportProduct = {
  product: Omit<ProductRow, "category_id">;
  details: Detail[];
};

export type PreviewRow = {
  /** Row number in the spreadsheet. */
  row: number;
  status: RowStatus;
  name: string;
  category: string;
  isNewCategory: boolean;
  /** From priceLabel: the amount, with its period, or "Price on request". Null if it could not be read. */
  price: string | null;
  /** What the vendor typed, when it was a short form such as 15k. */
  priceTyped: string | null;
  /** The photo file names on the row, main photo first. */
  photoNames: string[];
  /** Why it is an error, a warning or skipped. */
  notes: RowNote[];
  /** Null for an error or an example row. A row already in the catalogue keeps it. */
  value: ImportProduct | null;
};

export type ExistingCatalogue = {
  categories: readonly string[];
  products: readonly { name: string; category: string }[];
};

export type Preview = {
  rows: PreviewRow[];
  counts: Record<RowStatus, number>;
  /** Categories that the rows to be saved need and the vendor does not have yet. */
  newCategories: string[];
  /** The vendor's own headings, saved as details. */
  ownDetails: string[];
};

export type PreviewResult = { ok: true; preview: Preview } | { ok: false; error: string };

// validateProduct checks a category id, but the category may not exist yet. A
// placeholder stands in and is removed from the result.
const PLACEHOLDER_ID = "00000000-0000-0000-0000-000000000000";

const EXCEL_ERROR = /^#(REF!|N\/A|VALUE!|DIV\/0!|NAME\?|NULL!|NUM!)$/;
const PHOTO_NAME = /^[^\\/:*?"<>|]+\.(jpe?g|png|webp)$/i;
const LINK = /:\/\/|^www\.|\.(com|net|org|ng|gl|app|me|co)\b/i;
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** For comparing names: trimmed, single spaces, any case. */
const keyOf = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
const productKey = (name: string, category: string) => `${keyOf(name)}\n${keyOf(category)}`;
/** "Per period" and "per-period" are per_period. */
const asChoice = (text: string) => text.toLowerCase().replace(/[ -]+/g, "_");
const short = (text: string) => (text.length > 30 ? `${text.slice(0, 30)}…` : text);

function dateText(date: Date): string {
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

function priceProblem(text: string): string {
  // A minus or an opening bracket before the digits, with at most the naira sign or an N around it.
  if (/^[^\da-mo-z]*[-−(][^\da-mo-z]*\d/i.test(text)) {
    return `"${short(text)}" is less than zero. Write the price without a minus sign.`;
  }
  if (/\.\d{3,}$/.test(text)) {
    return `"${short(text)}" has more than 2 digits after the point. For thousands, write 15,000 or 15000.`;
  }
  return `We could not read "${short(text)}" as a price. Write it like 15000 or 15,000.`;
}

function photoProblem(text: string): string | null {
  if (PHOTO_NAME.test(text)) return null;
  if (LINK.test(text)) return "Use the photo's file name from your ZIP, not a link";
  if (/[\\/]/.test(text)) return "Write only the photo's file name, such as gown.jpg, without the folder.";
  return `"${short(text)}" is not a photo file name. It must end in .jpg, .jpeg, .png or .webp.`;
}

type Column = Heading & { index: number; text: string };

function readColumns(headings: Cell[], template: IndustryTemplate): { columns: Column[] } | { error: string } {
  const columns: Column[] = [];
  const seen = new Set<string>();
  for (const [index, cell] of headings.entries()) {
    if (cell === null) {
      columns.push({ kind: "ignored", reason: "This column has no heading", index, text: "" });
      continue;
    }
    const text = cell instanceof Date ? dateText(cell) : cell;
    const heading = readHeading(text, template);
    const id =
      heading.kind === "core" ? heading.column : heading.kind === "photo" ? `photo_${heading.number}` : keyOf(text);
    if (seen.has(id)) {
      return { error: `The heading "${short(text)}" is there twice. Rename or delete one, then upload the file again.` };
    }
    seen.add(id);
    if (heading.kind === "detail" && heading.label.length > DETAIL_LABEL_MAX) {
      const reason = `The heading is longer than ${DETAIL_LABEL_MAX} characters`;
      columns.push({ kind: "ignored", reason, index, text: short(text) });
    } else {
      columns.push({ ...heading, index, text });
    }
  }
  const missing = REQUIRED_COLUMNS.filter((column) => !seen.has(column)).map((column) => `"${column}"`);
  if (missing.length > 0) {
    return {
      error: `We could not find the ${missing.length === 1 ? "heading" : "headings"} ${missing.join(", ")}. The first row must have the headings from our template.`,
    };
  }
  return { columns };
}

type Notes = { errors: RowNote[]; warnings: RowNote[] };

/** The cells of one row by meaning: trimmed text, with dates and Excel errors already dealt with. */
type RowCells = {
  core: Partial<Record<CoreColumn, string>>;
  /** Core columns that already have an error, so it is not reported twice. */
  failed: Set<CoreColumn>;
  details: { label: string; value: string; cell: string }[];
  photoNames: string[];
};

function readCells(cells: Cell[], columns: Column[], at: (column: Column) => string, notes: Notes): RowCells {
  const { errors, warnings } = notes;
  const core: RowCells["core"] = {};
  const failed: RowCells["failed"] = new Set();
  const details: RowCells["details"] = [];
  const photos: { number: number; name: string }[] = [];

  for (const column of columns) {
    const raw = cells[column.index] ?? null;
    if (raw === null) continue;
    const cell = at(column);

    if (column.kind === "ignored") {
      warnings.push({ cell, message: `${column.reason}, so this cell will not be saved.` });
    } else if (typeof raw === "string" && EXCEL_ERROR.test(raw)) {
      errors.push({ cell, message: `This cell shows the Excel error ${raw}. Type the value instead.` });
      if (column.kind === "core") failed.add(column.column);
    } else if (column.kind === "detail") {
      const value = raw instanceof Date ? dateText(raw) : raw;
      if (raw instanceof Date) {
        warnings.push({ cell, message: `Read as the date ${value}. If it is not a date, type an apostrophe first, such as '10-12` });
      }
      details.push({ label: column.label, value, cell });
    } else if (raw instanceof Date) {
      errors.push({ cell, message: "Excel turned this into a date. Type it again with an apostrophe first, such as '10-12" });
      if (column.kind === "core") failed.add(column.column);
    } else if (column.kind === "core") {
      core[column.column] = raw;
    } else {
      const problem = photoProblem(raw);
      if (problem) errors.push({ cell, message: problem });
      else if (photos.some(({ name }) => name.toLowerCase() === raw.toLowerCase())) {
        warnings.push({ cell, message: "This photo is already on the row, so it is used once." });
      } else photos.push({ number: column.number, name: raw });
    }
  }
  const photoNames = photos.sort((a, b) => a.number - b.number).map(({ name }) => name);
  return { core, failed, details, photoNames };
}

type RowContext = {
  template: IndustryTemplate;
  columns: Column[];
  source: Grid["source"];
  /** The vendor's categories: keyOf(name) to name. */
  categories: Map<string, string>;
};

function checkRow(cells: Cell[], row: number, { template, columns, source, categories }: RowContext): PreviewRow {
  const notes: Notes = { errors: [], warnings: [] };
  const at = (column: Column) => `${columnLetter(column.index)}${row}${column.text ? ` (${column.text})` : ""}`;
  const { core, failed, details, photoNames } = readCells(cells, columns, at, notes);

  const cellOf = (name: CoreColumn) => {
    const column = columns.find((c) => c.kind === "core" && c.column === name);
    return column ? at(column) : null;
  };
  const error = (name: CoreColumn, message: string) => {
    if (failed.has(name)) return;
    failed.add(name);
    notes.errors.push({ cell: cellOf(name), message });
  };
  const warn = (name: CoreColumn, message: string) => notes.warnings.push({ cell: cellOf(name), message });

  // A price such as 15,000 without quote marks splits into two CSV cells and
  // moves everything after it, so nothing on the row can be trusted.
  if (source === "csv" && cells.length > columns.length) {
    notes.errors.unshift({
      cell: null,
      message: 'This row has more cells than there are headings. A cell with a comma needs quote marks, such as "15,000". Saving as .xlsx avoids this.',
    });
  }

  // Details: the template's own first, as in the product form, then the vendor's.
  const order = detailLabels(template);
  const rank = (label: string) => (order.includes(label) ? order.indexOf(label) : order.length);
  details.sort((a, b) => rank(a.label) - rank(b.label));
  for (const { cell } of details.splice(MAX_PRODUCT_DETAILS)) {
    notes.warnings.push({ cell, message: `A product can have at most ${MAX_PRODUCT_DETAILS} details, so this one will not be saved.` });
  }
  const listing = details.find((detail) => detail.label === LISTING_TYPE_LABEL);
  const listingType = template.listing_types?.find(
    (type) => listing && [keyOf(type.label), type.id].includes(keyOf(listing.value)),
  );
  if (listing && listingType) listing.value = listingType.label;

  const categoryName = validateCategoryName(core.category ?? "");
  if (!categoryName.ok) error("category", categoryName.error);
  const existing = categoryName.ok ? categories.get(keyOf(categoryName.name)) : undefined;

  // The price mode, the period and the amount must agree. Nothing is guessed:
  // a mode that was left empty is named in a warning unless it is the plain one.
  const typedPrice = core.price ?? "";
  let period = asChoice(core.price_period ?? "");
  let mode = PRICE_MODES.find((m) => m === asChoice(core.price_mode ?? "")) ?? null;
  if (core.price_mode && !mode) {
    error("price_mode", `"${short(core.price_mode)}" is not a price mode. Write fixed, per_period or on_request.`);
  } else if (!mode && !failed.has("price_mode")) {
    const usual = listingType ?? template;
    mode = period ? "per_period" : usual.default_price_mode;
    if (mode === "per_period") period ||= usual.default_price_period ?? "";
    if (typedPrice && mode === "per_period") warn("price_mode", `Empty, so this is saved as a price per ${period}.`);
    else if (typedPrice && template.listing_types) warn("price_mode", "Empty, so this is saved as one price, not a price per month or year.");
  } else if (listingType && mode && mode !== "on_request" && mode !== listingType.default_price_mode) {
    warn("price_mode", `${LISTING_TYPE_LABEL} is "${listingType.label}", but this is ${mode === "fixed" ? "one price" : "a price per period"}. Check that it is right.`);
  }

  const pricePeriod = PRICE_PERIODS.find((p) => p === period) ?? null;
  if (period && !pricePeriod) {
    error("price_period", `"${short(period)}" is not a period. Write night, month or year.`);
  } else if (mode === "per_period" && !period) {
    error("price_period", "Write night, month or year, because price_mode is per_period.");
  } else if (mode && mode !== "per_period" && period) {
    error("price_period", `This says ${period}, but price_mode is ${mode}. Write per_period in price_mode, or empty this cell.`);
  }

  let kobo: number | null = null;
  if (mode === "on_request") {
    if (typedPrice) error("price", "Empty this cell, because price_mode is on_request. Or write fixed in price_mode.");
  } else if (typedPrice) {
    kobo = parseShorthandNairaToKobo(typedPrice);
    if (kobo === null) error("price", priceProblem(typedPrice));
  } else if (mode) {
    error("price", "Enter the price. If buyers should ask you for it, write on_request in price_mode.");
  }

  // Empty follows the industry, as in the product form; without a price it can only be no.
  const usuallyNegotiable = (listingType ?? template).default_negotiable && mode !== "on_request";
  const yesNo = (core.negotiable ?? (usuallyNegotiable ? "yes" : "no")).toLowerCase();
  const negotiable = ["yes", "y", "true"].includes(yesNo);
  if (!negotiable && !["no", "n", "false"].includes(yesNo)) error("negotiable", `Write yes or no, not "${short(yesNo)}".`);
  if (negotiable && mode === "on_request") warn("negotiable", "There is no price, so it is not marked negotiable.");

  const status = (core.status ?? "active").toLowerCase();
  if (status !== "active" && status !== "hidden") {
    error("status", `Write active or hidden, not "${short(status)}". For something sold out, write 0 in stock.`);
  }

  let stock = core.stock ?? "";
  const usualStock = defaultStock(template);
  if (!stock && usualStock !== null && !failed.has("stock")) {
    stock = String(usualStock);
    warn("stock", `Empty, so stock set to ${stock}.`);
  }

  // The same rules as the product form. A problem explained above is not repeated.
  const checked = validateProduct(
    {
      name: core.name ?? "",
      categoryId: PLACEHOLDER_ID,
      description: core.description ?? "",
      priceMode: mode ?? "fixed",
      price: kobo === null ? "" : koboToNairaInput(kobo),
      pricePeriod: period,
      negotiable,
      sizes: core.sizes ?? "",
      colours: core.colours ?? "",
      stock,
      status,
      details: details.map(({ label, value }) => ({ label, value })),
      photos: [],
    },
    { vendorId: PLACEHOLDER_ID, industry: template.id, photoRequired: false },
  );
  if (!checked.ok) {
    for (const [field, message] of Object.entries(checked.errors) as [ProductField, string][]) {
      if (field === "details") {
        const cell = details.find(({ label }) => message.includes(`"${label}"`))?.cell ?? null;
        notes.errors.push({ cell, message });
      } else if (field === "price" && mode === null && kobo === null) {
        continue; // whether a price is needed depends on the mode, which has its own error
      } else {
        error(field === "pricePeriod" ? "price_period" : (field as CoreColumn), message);
      }
    }
  }

  if (photoNames.length === 0 && notes.errors.length === 0) {
    notes.warnings.push({ cell: null, message: "No photos: you can add them later." });
  }

  let price: string | null = null;
  if (mode === "on_request" && !typedPrice) price = priceLabel(null, null);
  else if (kobo !== null && mode && !failed.has("price_period")) price = priceLabel(kobo, pricePeriod);

  let value: ImportProduct | null = null;
  if (notes.errors.length === 0 && checked.ok) {
    const { category_id, ...product } = checked.value.product;
    void category_id; // the placeholder
    value = { product, details: checked.value.details };
  }
  return {
    row,
    status: notes.errors.length > 0 ? "error" : notes.warnings.length > 0 ? "warning" : "ok",
    name: core.name ?? "",
    category: existing ?? (categoryName.ok ? categoryName.name : ""),
    isNewCategory: categoryName.ok && existing === undefined,
    price,
    priceTyped: price !== null && /[km]$/i.test(typedPrice) ? typedPrice : null,
    photoNames,
    notes: [...notes.errors, ...notes.warnings],
    value,
  };
}

function skip(row: PreviewRow, message: string): PreviewRow {
  return { ...row, status: "skipped", isNewCategory: false, notes: [{ cell: null, message }] };
}

export function buildPreview(grid: Grid, industry: Industry, existing: ExistingCatalogue): PreviewResult {
  const template = templateFor(industry);
  const filled = grid.cells
    .map((cells, i) => ({ cells, row: i + 1 }))
    .filter(({ cells }) => cells.some((cell) => cell !== null));
  const [heading, ...lines] = filled;
  if (!heading) return { ok: false, error: "This file is empty." };
  const read = readColumns(heading.cells, template);
  if ("error" in read) return { ok: false, error: read.error };
  const { columns } = read;

  const nameIndex = columns.findIndex((c) => c.kind === "core" && c.column === "name");
  const isExample = (cells: Cell[]) =>
    String(cells[nameIndex] ?? "").toLowerCase().startsWith(EXAMPLE_PREFIX.trim().toLowerCase());
  const total = lines.filter(({ cells }) => !isExample(cells)).length;
  if (total === 0) {
    return { ok: false, error: "There are no products in this file yet. Write one on each row, under the headings." };
  }
  if (total > IMPORT_MAX_ROWS) {
    return {
      ok: false,
      error: `This file has ${total} products. One file can have up to ${IMPORT_MAX_ROWS}, so split it into smaller files.`,
    };
  }

  const categories = new Map(existing.categories.map((name) => [keyOf(name), name]));
  const inCatalogue = new Set(existing.products.map(({ name, category }) => productKey(name, category)));
  const firstRows = new Map<string, number>();
  const newCategories = new Map<string, string>();

  const rows = lines.map(({ cells, row }): PreviewRow => {
    const checked = checkRow(cells, row, { template, columns, source: grid.source, categories });
    if (isExample(cells)) return { ...skip(checked, "Example row from the template."), value: null };
    if (!checked.name || !checked.category) return checked;

    const key = productKey(checked.name, checked.category);
    const first = firstRows.get(key);
    if (first !== undefined) {
      const message = `Same name and category as row ${first}. Delete one of them, or change the name.`;
      return { ...checked, status: "error", value: null, notes: [{ cell: null, message }, ...(checked.status === "error" ? checked.notes : [])] };
    }
    firstRows.set(key, row);
    if (inCatalogue.has(key)) return skip(checked, "Already in your catalogue. It stays as it is.");

    if (checked.isNewCategory && checked.value) {
      // Two spellings of one new category are one category: the first wins.
      const category = newCategories.get(keyOf(checked.category)) ?? checked.category;
      newCategories.set(keyOf(category), category);
      return { ...checked, category };
    }
    return checked;
  });

  const counts: Record<RowStatus, number> = { ok: 0, warning: 0, error: 0, skipped: 0 };
  for (const { status } of rows) counts[status]++;
  const templateLabels = detailLabels(template);
  return {
    ok: true,
    preview: {
      rows,
      counts,
      newCategories: [...newCategories.values()],
      ownDetails: columns.flatMap((c) => (c.kind === "detail" && !templateLabels.includes(c.label) ? [c.label] : [])),
    },
  };
}
