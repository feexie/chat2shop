// A chosen .xlsx or .csv file to a grid of cells, in the browser. Nothing is
// uploaded. Library docs: https://gitlab.com/catamphetamine/read-excel-file

import { IMPORT_MAX_BYTES, PRODUCTS_SHEET } from "./columns";
import { decodeCsv, parseCsv } from "./csv";

/** Trimmed text, a date (Excel stores those specially), or null for an empty cell. */
export type Cell = string | Date | null;
export type Grid = { cells: Cell[][]; source: "xlsx" | "csv" };
export type ReadResult = { ok: true; grid: Grid } | { ok: false; error: string };

const fail = (error: string): ReadResult => ({ ok: false, error });

const textCell = (value: string): Cell => value.trim() || null;

/**
 * A number in the file, as the plain digits the vendor sees. Excel works with
 * 15 significant digits and may store 1234.56 as 1234.5599999999999, so round
 * to 15. The text then goes to lib/money.ts; no money maths happens here.
 */
export function cleanNumber(text: string): string {
  const value = Number(text);
  return Number.isFinite(value) ? String(Number(value.toPrecision(15))) : text;
}

async function readXlsx(file: Blob): Promise<Cell[][]> {
  // Loaded only when an .xlsx is read. This build starts no worker of its own:
  // import.worker.ts already runs in one.
  const { default: readExcelFile } = await import("read-excel-file/web-worker");
  const sheets = await readExcelFile(file, { parseNumber: cleanNumber });
  const sheet = sheets.find(({ sheet }) => sheet.trim().toLowerCase() === PRODUCTS_SHEET.toLowerCase()) ?? sheets[0];
  return ((sheet?.data ?? []) as unknown[][]).map((row) =>
    row.map((value) => {
      if (value === null || value === undefined) return null;
      return value instanceof Date ? value : textCell(String(value));
    }),
  );
}

export async function readImportFile(file: File): Promise<ReadResult> {
  const extension = /\.([^.]+)$/.exec(file.name)?.[1].toLowerCase() ?? "";
  if (extension === "xls") {
    return fail("This is an old Excel file (.xls). Open it, choose Save as, pick Excel Workbook (.xlsx), then upload that one.");
  }
  if (extension !== "xlsx" && extension !== "csv") {
    return fail("This file type does not work here. Choose an Excel file (.xlsx) or a CSV file (.csv).");
  }
  if (file.size === 0) return fail("This file is empty.");
  if (file.size > IMPORT_MAX_BYTES) {
    return fail("This file is over 5 MB. Remove any pictures from it, or split it into smaller files.");
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const zipped = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK": every .xlsx is a zip file
    if (extension === "xlsx") {
      if (!zipped) {
        return fail("We could not open this as an Excel file. If it has a password, remove it. Then save it again as .xlsx.");
      }
      return { ok: true, grid: { cells: await readXlsx(new Blob([bytes])), source: "xlsx" } };
    }
    const text = decodeCsv(bytes);
    if (zipped || text.includes("\0")) {
      return fail("This is not a real CSV file. Open it in Excel or Google Sheets and save it again as .csv.");
    }
    return { ok: true, grid: { cells: parseCsv(text).map((row) => row.map(textCell)), source: "csv" } };
  } catch {
    return fail("We could not open this file. It may be damaged. Save it again in Excel or Google Sheets, then try once more.");
  }
}
