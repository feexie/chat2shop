// The downloadable .xlsx for one industry, made in the browser.
// Library docs: https://gitlab.com/catamphetamine/write-excel-file

import { templateFor, type Industry } from "@/lib/industry-templates";
import { INSTRUCTIONS_SHEET, PRODUCTS_SHEET, instructionsSheet, productsSheet } from "./columns";

export function templateFileName(industry: Industry): string {
  return `chat2shop-products-${industry.replace("_", "-")}.xlsx`;
}

const WIDTHS: Record<string, number> = { name: 36, description: 30 };

/** `worker: false` is for tests, where there are no web workers. */
export async function buildTemplateFile(industry: Industry, { worker = true } = {}): Promise<Blob> {
  const { default: writeExcelFile } = await import("write-excel-file/browser"); // loaded on the first download
  const template = templateFor(industry);
  const [headings, ...examples] = productsSheet(template);

  return writeExcelFile(
    [
      {
        sheet: PRODUCTS_SHEET,
        stickyRowsCount: 1,
        columns: headings.map((heading) => ({ width: WIDTHS[String(heading)] ?? 16 })),
        data: [
          headings.map((value) => ({ value: String(value), fontWeight: "bold" as const, backgroundColor: "#F5E6DF" })),
          ...examples.map((row) =>
            row.map((value) => (value === null ? null : { value, textColor: "#6B7280", fontStyle: "italic" as const })),
          ),
        ],
      },
      {
        sheet: INSTRUCTIONS_SHEET,
        columns: [{ width: 26 }, { width: 90 }],
        data: instructionsSheet(template).map(([left, right]) => [
          { value: left, fontWeight: "bold" as const, wrap: true, alignVertical: "top" as const },
          { value: right, wrap: true, alignVertical: "top" as const },
        ]),
      },
    ],
    { worker },
  ).toBlob();
}
