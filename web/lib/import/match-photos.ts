// Puts the photos of a ZIP next to the rows that name them. Pure.

import type { Preview, PreviewRow, RowStatus } from "./preview";
import { photoKey, type PhotoZip } from "./photo-zip";

export type MatchedRow = PreviewRow & {
  /** Names of this row's photos that are in the ZIP and can be used, main photo first. */
  found: string[];
};

export type MatchedPreview = Omit<Preview, "rows"> & {
  rows: MatchedRow[];
  /** Photos in the ZIP that no row names. */
  unused: string[];
};

/** Rows that will be saved. */
export function isSavable(row: PreviewRow): boolean {
  return row.status === "ok" || row.status === "warning";
}

export function matchPhotos(preview: Preview, zip: PhotoZip | null): MatchedPreview {
  const used = new Set<string>();
  const rows = preview.rows.map((row): MatchedRow => {
    for (const name of row.photoNames) used.add(photoKey(name));
    if (!isSavable(row) || row.photoNames.length === 0) return { ...row, found: [] };

    if (!zip) {
      const message = "Choose your photos ZIP in step 3, or the product will be saved without its photos.";
      return { ...row, found: [], status: "warning", notes: [...row.notes, { cell: null, message }] };
    }
    const found: string[] = [];
    const notes = [...row.notes];
    for (const name of row.photoNames) {
      const photo = zip.get(photoKey(name));
      if (photo && !photo.problem) found.push(name);
      else {
        const why = photo ? photo.problem : `${name} not found in the ZIP`;
        notes.push({ cell: null, message: `${why}; the product will be saved without it.` });
      }
    }
    return { ...row, found, notes, status: notes.length > 0 ? "warning" : "ok" };
  });

  const counts: Record<RowStatus, number> = { ok: 0, warning: 0, error: 0, skipped: 0 };
  for (const { status } of rows) counts[status]++;
  const unused = [...(zip ?? [])].filter(([key]) => !used.has(key)).map(([, photo]) => photo.name);
  return { ...preview, rows, counts, unused };
}
