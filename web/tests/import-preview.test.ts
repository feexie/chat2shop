import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { importColumns, instructionsSheet, productsSheet, readHeading, EXAMPLE_PREFIX } from "@/lib/import/columns";
import { decodeCsv, parseCsv } from "@/lib/import/csv";
import { buildPreview, type ExistingCatalogue, type Preview } from "@/lib/import/preview";
import { cleanNumber, readImportFile, type Cell } from "@/lib/import/read-file";
import { buildTemplateFile, templateFileName } from "@/lib/import/template-file";
import { INDUSTRIES, INDUSTRY_TEMPLATES, templateFor, type Industry } from "@/lib/industry-templates";
import { parseShorthandNairaToKobo } from "@/lib/money";

// Files in fixtures/import use made-up data. The .xlsx ones were saved by
// Microsoft Excel from the downloaded templates.

const NOTHING: ExistingCatalogue = { categories: [], products: [] };

const fixture = (name: string) => new File([readFileSync(join(__dirname, "fixtures/import", name))], name);

async function open(file: File, industry: Industry, existing = NOTHING): Promise<Preview> {
  const read = await readImportFile(file);
  if (!read.ok) throw new Error(read.error);
  const result = buildPreview(read.grid, industry, existing);
  if (!result.ok) throw new Error(result.error);
  return result.preview;
}

async function refusal(file: File, industry: Industry = "retail_food"): Promise<string> {
  const read = await readImportFile(file);
  if (!read.ok) return read.error;
  const result = buildPreview(read.grid, industry, NOTHING);
  return result.ok ? "accepted" : result.error;
}

/** "3 error C3 (price): ..." for each row, to compare a whole file at once. */
const lines = (preview: Preview) =>
  preview.rows.map((row) => [row.row, row.status, row.price, row.notes.map((n) => `${n.cell ?? "row"}: ${n.message}`).join(" | ")]);

const NO_PHOTOS = "row: No photos: you can add them later.";

const csv = (text: string, name = "products.csv") => new File([text], name);

// --- Prices ---

test.each([
  ["15000", 1_500_000],
  ["15,000", 1_500_000],
  ["₦15,000", 1_500_000],
  ["N15,000", 1_500_000],
  ["₦ 15,000.50", 1_500_050],
  ["15k", 1_500_000],
  ["15 K", 1_500_000],
  ["₦1.5m", 150_000_000],
  ["1,500k", 150_000_000],
  ["0.5k", 50_000],
  ["1.29k", 129_000],
  ["1.23456k", 123_456],
  ["1.234567k", null],
  ["-15k", null],
  ["k", null],
  ["1,50k", null],
  ["15kk", null],
  ["15b", null],
  ["99999999999999m", null],
])("short price %s", (text, kobo) => {
  expect(parseShorthandNairaToKobo(text)).toBe(kobo);
});

test.each([
  ["-500", /less than zero/],
  ["₦-500", /less than zero/],
  ["(500)", /less than zero/],
  ["1500.125", /more than 2 digits after the point/],
  ["15.000", /more than 2 digits after the point/],
  ["call me", /could not read "call me" as a price/],
  ["10000-15000", /could not read/],
  ["15,00", /could not read/],
  ["1e5", /could not read/],
  ["0", /more than zero/],
  ["60000000", /too high/],
])("price %s is an error that names the cell", async (text, message) => {
  const preview = await open(csv(`name,category,price,stock\nGown,Gowns,"${text}",1`), "retail_food");
  expect(preview.rows[0]).toMatchObject({ status: "error", value: null });
  expect(preview.rows[0].notes).toHaveLength(1);
  expect(preview.rows[0].notes[0].cell).toBe("C2 (price)");
  expect(preview.rows[0].notes[0].message).toMatch(message);
});

test("numbers from Excel keep the digits the vendor sees", () => {
  expect(cleanNumber("15000")).toBe("15000");
  expect(cleanNumber("15000.0")).toBe("15000");
  expect(cleanNumber("1.5E7")).toBe("15000000");
  expect(cleanNumber("1234.5599999999999")).toBe("1234.56");
  expect(cleanNumber("1234.567")).toBe("1234.567");
});

// --- Template ---

test.each(INDUSTRIES)("the %s template has every column, and its examples are valid products", async (industry) => {
  const template = templateFor(industry);
  const blob = await buildTemplateFile(industry, { worker: false });
  expect(templateFileName(industry)).toMatch(/^chat2shop-products-[a-z-]+\.xlsx$/);

  // As downloaded: nothing but examples, so nothing to import.
  const file = new File([blob], "template.xlsx");
  expect(await refusal(file, industry)).toMatch(/no products in this file yet/);
  const read = await readImportFile(file);
  if (!read.ok) throw new Error(read.error);
  expect(read.grid.cells[0]).toEqual(importColumns(template));
  expect(read.grid.cells[0]).toEqual(
    expect.arrayContaining(["price_period", "negotiable", "status", "photo_1", "photo_10"]),
  );
  const sized = industry === "retail_food" || industry === "other";
  expect(read.grid.cells[0].includes("sizes")).toBe(sized);
  expect(read.grid.cells[0].includes("colours")).toBe(sized);
  expect(read.grid.cells[0].includes("Colour")).toBe(industry === "cars");

  // The examples follow the rules they teach.
  const cells = productsSheet(template).map((row) =>
    row.map((value): Cell => (value === null ? null : String(value).replace(EXAMPLE_PREFIX, ""))),
  );
  const result = buildPreview({ cells, source: "xlsx" }, industry, NOTHING);
  expect(result.ok && result.preview.counts).toEqual({ ok: 2, warning: 0, error: 0, skipped: 0 });
});

test("headings can be written a little differently, and the template's labels keep their spelling", () => {
  const cars = templateFor("cars");
  expect(readHeading(" Price Mode ", cars)).toEqual({ kind: "core", column: "price_mode" });
  expect(readHeading("Photo 2", cars)).toEqual({ kind: "photo", number: 2 });
  expect(readHeading("mileage", cars)).toEqual({ kind: "detail", label: "Mileage" });
  expect(readHeading("Colour", cars)).toEqual({ kind: "detail", label: "Colour" });
  expect(readHeading("Warranty", cars)).toEqual({ kind: "detail", label: "Warranty" });
  for (const template of INDUSTRY_TEMPLATES) {
    expect(new Set(importColumns(template)).size).toBe(importColumns(template).length);
  }
});

// --- Files saved by Excel ---

test("valid retail file", async () => {
  const preview = await open(fixture("valid-retail-food.xlsx"), "retail_food", { categories: ["Shoes"], products: [] });
  expect(preview.counts).toEqual({ ok: 2, warning: 1, error: 0, skipped: 2 }); // 1 without photos, 2 example rows
  expect(preview.newCategories).toEqual(["Shirts", "Food"]);
  expect(preview.rows.map((row) => row.price).slice(2)).toEqual(["₦15,000", "₦12,500", "₦2,500.50"]);
  expect(preview.rows[2].value).toEqual({
    product: {
      name: "Adire shirt", description: null, price_kobo: 1_500_000, price_mode: "fixed", price_period: null,
      negotiable: false, sizes: ["M", "L", "XL"], colours: ["Blue", "White"], stock: 4, status: "active",
    },
    details: [],
  });
  expect(preview.rows[2].photoNames).toEqual(["adire.jpg"]);
  expect(preview.rows[3]).toMatchObject({ category: "Shoes", isNewCategory: false }); // typed "shoes"
  expect(preview.rows[3].photoNames).toEqual(["sandals.png", "sandals-side.webp"]);
});

test("valid cars file", async () => {
  const preview = await open(fixture("valid-cars.xlsx"), "cars");
  expect(preview.counts).toEqual({ ok: 2, warning: 0, error: 0, skipped: 2 });
  expect(preview.rows[2]).toMatchObject({ price: "₦9,500,000", priceTyped: "9.5m" });
  expect(preview.rows[2].value?.product.negotiable).toBe(true);
  expect(preview.rows[2].value?.details).toEqual([
    { label: "Year", value: "2016" }, { label: "Make", value: "Honda" }, { label: "Model", value: "Accord" },
    { label: "Mileage", value: "61,000 km" }, { label: "Transmission", value: "Automatic" },
  ]);
  expect(preview.rows[3].price).toBe("Price on request");
  expect(preview.rows[3].value?.product.price_kobo).toBeNull();
});

test("valid property file", async () => {
  const preview = await open(fixture("valid-property.xlsx"), "property");
  expect(preview.counts).toEqual({ ok: 1, warning: 2, error: 0, skipped: 2 }); // 2 without photos
  expect(preview.rows.slice(2).map((row) => row.price)).toEqual(["₦6,000,000 a year", "₦18,000,000", "₦45,000 a night"]);
  expect(preview.rows[3].value?.product.status).toBe("hidden");
  expect(preview.rows[3].value?.details[0]).toEqual({ label: "Listing type", value: "For sale" }); // typed "for sale"
});

test("valid file for other shops", async () => {
  const preview = await open(fixture("valid-other.xlsx"), "other");
  expect(preview.counts).toEqual({ ok: 0, warning: 2, error: 0, skipped: 2 });
  expect(preview.rows[2].value?.product).toMatchObject({ price_mode: "fixed", status: "active", negotiable: false });
});

test("values that Excel changed are never guessed", async () => {
  const preview = await open(fixture("excel-surprises.xlsx"), "retail_food");
  expect(lines(preview)).toEqual([
    [2, "error", "₦1,234.56", expect.stringMatching(/^E2 \(sizes\): Excel turned this into a date.*F2 \(Ready on\): Read as the date 12 January 2027/)],
    [3, "warning", "₦1,234.56", NO_PHOTOS],
    [4, "error", null, expect.stringMatching(/^C4 \(price\): Enter the price/)], // the library reads #DIV/0! as empty
    [5, "error", null, expect.stringMatching(/^C5 \(price\): Excel turned this into a date/)],
  ]);
});

// --- Messy files ---

test("messy retail file: other column order, blank rows, quotes, an extra column", async () => {
  const preview = await open(fixture("messy-retail-food.csv"), "retail_food", {
    categories: ["Gowns"],
    products: [{ name: "OLD favourite ", category: "gowns" }],
  });
  expect(lines(preview)).toEqual([
    [3, "ok", "₦15,000", ""],
    [4, "warning", "₦15,000", NO_PHOTOS],
    [5, "error", null, expect.stringMatching(/^D5 \(price\): "-500" is less than zero/)],
    [6, "error", null, expect.stringMatching(/^D6 \(price\): "1500.125" has more than 2 digits/)],
    [7, "error", null, expect.stringMatching(/^D7 \(price\): We could not read "call me"/)],
    [9, "error", "₦20,000", "row: Same name and category as row 3. Delete one of them, or change the name."],
    [10, "error", null, expect.stringMatching(/^D10 \(price\): Enter the price/)],
    [11, "error", "₦4,000", "K11 (photo_1): Use the photo's file name from your ZIP, not a link"],
    [12, "warning", "₦1,500,000", "L12 (photo_2): This photo is already on the row, so it is used once."],
    [13, "error", null, expect.stringMatching(/^row: This row has more cells than there are headings/)],
    [14, "error", "₦4,000", expect.stringMatching(/F14 \(negotiable\): Write yes or no.*G14 \(status\): Write active or hidden.*A14 \(stock\)/)],
    [15, "skipped", "₦9,000", "row: Already in your catalogue. It stays as it is."],
  ]);
  expect(preview.counts).toEqual({ ok: 1, warning: 2, error: 8, skipped: 1 });
  expect(preview.ownDetails).toEqual(["Fabric"]);
  expect(preview.newCategories).toEqual(["new Arrivals"]); // the row with the link is not saved
  expect(preview.rows[0].value?.product.description).toBe('Soft, with "party" sleeves');
  expect(preview.rows[0].value?.details).toEqual([{ label: "Fabric", value: "Cotton" }]);
});

test("messy cars file: price modes that do not agree", async () => {
  const preview = await open(fixture("messy-cars.csv"), "cars", { categories: ["Cars"], products: [] });
  expect(lines(preview)).toEqual([
    [2, "error", null, expect.stringMatching(/^C2 \(price\): Empty this cell, because price_mode is on_request/)],
    [3, "warning", "Price on request", expect.stringMatching(/^F3 \(negotiable\): There is no price/)],
    [4, "error", null, "E4 (price_period): Write night, month or year, because price_mode is per_period."],
    [5, "error", null, 'E5 (price_period): "week" is not a period. Write night, month or year.'],
    [6, "error", null, expect.stringMatching(/^E6 \(price_period\): This says year, but price_mode is fixed/)],
    [7, "error", "₦19,500,000", expect.stringMatching(/^K7 \(photo_1\): Write only the photo's file name.*L7 \(photo_11\): A product can have at most 10 photos/)],
    [8, "error", "₦12,500,000", expect.stringMatching(/^K8 \(photo_1\): "benz" is not a photo file name/)],
    [9, "error", "₦5,000,000", "A9 (name): Enter the product name."],
    [10, "error", null, expect.stringMatching(/^C10 \(price\)/)],
  ]);
  expect(preview.ownDetails).toEqual(["Accident history"]);
});

test("messy property file: semicolons, and rent that could be read as a sale", async () => {
  const preview = await open(fixture("messy-property.csv"), "property", { categories: ["Flats", "Houses"], products: [] });
  expect(lines(preview)).toEqual([
    [2, "warning", "₦3,500,000 a year", `D2 (price_mode): Empty, so this is saved as a price per year. | ${NO_PHOTOS}`],
    [3, "warning", "₦3,500,000", expect.stringMatching(/Listing type is "For rent", but this is one price/)],
    [4, "warning", "₦3,500,000", expect.stringMatching(/saved as one price/)],
    [5, "warning", "₦50,000 a night", `D5 (price_mode): Empty, so this is saved as a price per night. | ${NO_PHOTOS}`],
    [6, "warning", "₦95,000,000", NO_PHOTOS],
    [7, "error", null, 'D7 (price_mode): "negotiable" is not a price mode. Write fixed, per_period or on_request.'],
  ]);
});

test("messy file for other shops: headings that cannot be used", async () => {
  const preview = await open(fixture("messy-other.csv"), "other");
  expect(lines(preview)).toEqual([
    [2, "skipped", "₦45,000", "row: Example row from the template."],
    [3, "warning", "₦60,000.50", expect.stringMatching(/^F3 .*longer than 40 characters.*G3: This column has no heading/)],
    [4, "error", "₦60,000", "B4 (category): Enter a category name."],
    [5, "error", "₦100", "A5 (name): Keep the name under 80 characters."],
    [6, "error", "₦0", "C6 (price): The price must be more than zero."],
  ]);
  expect(preview.rows[1].value?.details).toEqual([]);
});

// --- Empty cells ---

test.each([
  ["cars", 1, true],
  ["property", 1, true],
  ["retail_food", null, false],
  ["other", null, false],
] as const)("%s: what empty stock and negotiable mean", async (industry, stock, negotiable) => {
  const preview = await open(csv("name,category,price,stock,negotiable,photo_1\nA,B,5000,,,a.jpg\nC,B,5000,3,,c.jpg\nD,B,5000,3,no,d.jpg"), industry);
  const price = industry === "property" ? 1 : 0; // its empty price_mode has a warning of its own
  if (stock === null) {
    expect(preview.rows[0]).toMatchObject({ status: "error", notes: [{ cell: "D2 (stock)" }] });
  } else {
    expect(preview.rows[0].status).toBe("warning");
    expect(preview.rows[0].notes[price]).toEqual({ cell: "D2 (stock)", message: "Empty, so stock set to 1." });
    expect(preview.rows[0].value?.product.stock).toBe(1);
  }
  expect(preview.rows[1].value?.product.negotiable).toBe(negotiable);
  expect(preview.rows[2].value?.product.negotiable).toBe(false);
  const guide = instructionsSheet(templateFor(industry));
  expect(guide.find(([name]) => name === "negotiable")?.[1]).toContain(`Empty means ${negotiable ? "yes" : "no"}.`);
  expect(guide.find(([name]) => name === "stock")?.[1]).toContain(stock === null ? "Needed." : "Empty means 1.");
});

test("a product with no price is not negotiable, and that needs no warning when the cell is empty", async () => {
  const preview = await open(csv("name,category,price,price_mode,stock,photo_1\nA,B,,on_request,1,a.jpg"), "cars");
  expect(preview.rows[0]).toMatchObject({ status: "ok", value: { product: { negotiable: false } } });
});

// --- Whole-file rules ---

test("200 products are accepted, 201 are not", async () => {
  const file = (n: number) =>
    csv("name,category,price,stock\nEXAMPLE: x,Gowns,1,1\n" + Array.from({ length: n }, (_, i) => `Gown ${i},Gowns,15000,1`).join("\n"));
  expect((await open(file(200), "retail_food")).counts.warning).toBe(200);
  expect(await refusal(file(201))).toBe("This file has 201 products. One file can have up to 200, so split it into smaller files.");
});

test.each([
  ["a photo", new File(["x"], "gown.jpg"), /file type does not work/],
  ["no extension", new File(["x"], "gown"), /file type does not work/],
  ["an old Excel file", new File(["x"], "old.XLS"), /old Excel file/],
  ["an empty file", new File([], "a.csv"), /is empty/],
  ["only blank lines", new File(["\r\n,,\r\n"], "a.csv"), /is empty/],
  ["only headings", new File(["name,category,price,stock"], "a.csv"), /no products in this file yet/],
  ["text named .xlsx", new File(["name,category"], "a.xlsx"), /could not open this as an Excel file/],
  ["a broken .xlsx", new File(["PK\x03\x04 not really"], "a.xlsx"), /may be damaged/],
  ["an .xlsx named .csv", new File(["PK\x03\x04\0"], "a.csv"), /not a real CSV/],
  ["missing headings", new File(["name,cost\nGown,5"], "a.csv"), /headings "category", "price", "stock"/],
  ["a heading twice", new File(["name,category,price,Price,stock\nGown,Gowns,5,6,1"], "a.csv"), /"Price" is there twice/],
  ["over 5 MB", new File([new Uint8Array(5 * 1024 * 1024 + 1)], "a.xlsx"), /over 5 MB/],
])("%s is refused with a reason", async (_name, file, message) => {
  expect(await refusal(file)).toMatch(message);
});

test("a row keeps 20 details, the template's own first", async () => {
  const own = Array.from({ length: 20 }, (_, i) => `Extra ${i + 1}`);
  const preview = await open(
    csv(`${own.join(",")},name,category,price,stock,Brand\n${own.map(() => "x").join(",")},Desk,Furniture,5000,1,Comfy`),
    "other",
  );
  expect(preview.rows[0].status).toBe("warning");
  expect(preview.rows[0].value?.details).toHaveLength(20);
  expect(preview.rows[0].value?.details[0]).toEqual({ label: "Brand", value: "Comfy" });
  expect(preview.rows[0].notes[0]).toEqual({ cell: "T2 (Extra 20)", message: "A product can have at most 20 details, so this one will not be saved." });
});

test("the same name in another category is not a duplicate", async () => {
  const preview = await open(csv("name,category,price,stock\nClassic,Gowns,5000,1\nClassic,Shoes,5000,1"), "retail_food", {
    categories: ["Bags"], products: [{ name: "Classic", category: "Bags" }],
  });
  expect(preview.counts).toEqual({ ok: 0, warning: 2, error: 0, skipped: 0 });
});

// --- CSV details ---

test("an Excel error saved to a CSV is not a value", async () => {
  const preview = await open(csv("name,category,price,stock\n#REF!,Gowns,#N/A,1"), "retail_food");
  expect(preview.rows[0].notes.map(({ cell }) => cell)).toEqual(["A2 (name)", "C2 (price)"]);
  expect(preview.rows[0].notes[1].message).toBe("This cell shows the Excel error #N/A. Type the value instead.");
});

test("CSV: Windows line endings, quoted commas, quotes and line breaks, tabs", () => {
  expect(parseCsv('a,b\r\n"1,5","say ""hi""\r\nthere"\r\n\r\n15" wheel,\r\n')).toEqual([
    ["a", "b"], ["1,5", 'say "hi"\r\nthere'], [""], ['15" wheel', ""],
  ]);
  expect(parseCsv("a\tb,c\td\n1\t2\t3")).toEqual([["a", "b,c", "d"], ["1", "2", "3"]]);
  expect(parseCsv("")).toEqual([]);
});

test("CSV text encodings", () => {
  const utf8 = new TextEncoder().encode("\ufeff₦5");
  expect(decodeCsv(utf8)).toBe("₦5");
  expect(decodeCsv(new Uint8Array([0xff, 0xfe, 0x41, 0x00]))).toBe("A");
  expect(decodeCsv(new Uint8Array([0x43, 0x61, 0x66, 0xe9]))).toBe("Café");
});
