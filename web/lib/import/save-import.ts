// Saves the rows of a preview in batches of 10: each product's photos first,
// then the batch. Sending and saving are passed in, so this file is only the
// order of work and what happens when a step fails.

import { thumbPathFor } from "@/lib/photos";
import type { ImportProduct } from "./preview";
import { isSavable, type MatchedRow } from "./match-photos";

export const BATCH_SIZE = 10;

/** One product for the server: photos are paths already in Storage, main photo first. */
export type BatchItem = {
  category: string;
  product: ImportProduct["product"];
  details: ImportProduct["details"];
  photos: string[];
};

/** "created" or "exists" for each item, in order; or why nothing in the batch was saved. */
export type BatchResult = { ok: true; results: ("created" | "exists")[] } | { ok: false; error: string };

export type PreparedPhoto = { path: string; send: () => Promise<boolean> };

export type ImportSteps = {
  /** Unpack and shrink one photo. A text is the reason it cannot be used. */
  preparePhoto: (name: string) => Promise<PreparedPhoto | string>;
  saveBatch: (items: BatchItem[]) => Promise<BatchResult>;
  onProgress: (progress: ImportProgress) => void;
};

export type ImportProgress = { saved: number; total: number; photosDone: number; photosTotal: number };

type RowRef = { row: number; name: string };
export type ImportReport = {
  saved: RowRef[];
  /** The server found the same name and category: added after the preview was made. */
  skipped: RowRef[];
  failed: (RowRef & { reason: string })[];
  /** Products saved without one of their photos. */
  photoProblems: (RowRef & { reason: string })[];
  /** Files sent to Storage for products that were not saved. */
  leftoverFiles: string[];
};

export function inBatches<T>(items: readonly T[], size = BATCH_SIZE): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

export async function saveImport(rows: readonly MatchedRow[], steps: ImportSteps): Promise<ImportReport> {
  const report: ImportReport = { saved: [], skipped: [], failed: [], photoProblems: [], leftoverFiles: [] };
  const ready = rows.filter(isSavable);
  const photosTotal = ready.reduce((sum, row) => sum + row.found.length, 0);
  let photosDone = 0;
  const progress = () => steps.onProgress({ saved: report.saved.length, total: ready.length, photosDone, photosTotal });
  const leaveFiles = (paths: string[]) =>
    report.leftoverFiles.push(...paths.flatMap((path) => [path, thumbPathFor(path)]));
  progress();

  for (const batch of inBatches(ready)) {
    const sent: { ref: RowRef; item: BatchItem; problems: string[] }[] = [];

    // One photo at a time, and none kept after it is sent: a phone has little memory.
    for (const { row, name, category, value, found } of batch) {
      if (!value) continue;
      const ref = { row, name };
      const photos: string[] = [];
      const problems: string[] = [];
      let connected = true;
      for (const [i, photoName] of found.entries()) {
        const photo = await steps.preparePhoto(photoName).catch(() => `We could not read ${photoName}.`);
        if (typeof photo === "string") problems.push(photo);
        else {
          // Counted before the answer: a file may have arrived even if the answer was lost.
          photos.push(photo.path);
          connected = await photo.send().catch(() => false);
        }
        photosDone += connected ? 1 : found.length - i;
        progress();
        if (!connected) break;
      }
      if (connected) sent.push({ ref, problems, item: { category, product: value.product, details: value.details, photos } });
      else {
        leaveFiles(photos);
        report.failed.push({ ...ref, reason: "Its photos could not be sent. Check your connection." });
      }
    }
    if (sent.length === 0) continue;

    const result = await steps.saveBatch(sent.map(({ item }) => item)).catch(
      (): BatchResult => ({ ok: false, error: "The connection dropped while saving. It may be saved already." }),
    );
    sent.forEach(({ ref, item, problems }, i) => {
      if (!result.ok) {
        leaveFiles(item.photos);
        report.failed.push({ ...ref, reason: result.error });
      } else if (result.results[i] === "exists") {
        leaveFiles(item.photos);
        report.skipped.push(ref);
      } else {
        report.saved.push(ref);
        report.photoProblems.push(...problems.map((reason) => ({ ...ref, reason })));
      }
    });
    progress();
  }
  return report;
}
