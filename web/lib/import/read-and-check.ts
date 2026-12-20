// A chosen file to a preview: read it, then check every row.

import type { Industry } from "@/lib/industry-templates";
import { buildPreview, type ExistingCatalogue, type PreviewResult } from "./preview";
import { readImportFile } from "./read-file";

export type ImportRequest = { file: File; industry: Industry; existing: ExistingCatalogue };

export async function readAndCheck({ file, industry, existing }: ImportRequest): Promise<PreviewResult> {
  const read = await readImportFile(file);
  return read.ok ? buildPreview(read.grid, industry, existing) : read;
}
