import { useState } from "react";
import { isSavable, type MatchedPreview, type MatchedRow } from "@/lib/import/match-photos";
import type { RowStatus } from "@/lib/import/preview";
import type { ImportProgress } from "@/lib/import/save-import";

const FIRST_ROWS = 50;
const UNUSED_SHOWN = 20;

// Each status has a word and a sign, never only a colour.
const STATUS: Record<RowStatus, { count: string; label: string; sign: string; style: string }> = {
  ok: { count: "Ready", label: "OK", sign: "✓", style: "border-accent/30 bg-[#E6F4F1] text-accent" },
  warning: { count: "Warnings", label: "Warning", sign: "!", style: "border-amber-300 bg-amber-50 text-amber-900" },
  error: { count: "Errors", label: "Error", sign: "✕", style: "border-red-200 bg-red-50 text-red-800" },
  skipped: { count: "Skipped", label: "Skipped", sign: "–", style: "border-line bg-gray-100 text-gray-700" },
};
const ORDER: RowStatus[] = ["ok", "warning", "error", "skipped"];

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function ImportPreview({
  preview,
  hasZip,
  loading,
  progress,
  onSave,
}: {
  preview: MatchedPreview;
  hasZip: boolean;
  /** The ZIP is still being read, so photos may still be matched. */
  loading: boolean;
  /** Set while saving. */
  progress: ImportProgress | null;
  onSave: () => void;
}) {
  const [all, setAll] = useState(false);
  const { rows, counts, newCategories, ownDetails, unused } = preview;
  const ready = rows.filter(isSavable);
  const products = ready.length;
  const photos = ready.reduce((sum, row) => sum + row.found.length, 0);
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);

  return (
    <section aria-labelledby="import-preview" className="flex flex-col gap-4">
      <h2 id="import-preview" className="text-lg font-bold">
        4. Check your products
      </h2>

      <dl className="grid grid-cols-4 gap-2">
        {ORDER.map((status) => (
          <div key={status} className={`flex flex-col-reverse rounded-xl border px-1 py-2 text-center ${STATUS[status].style}`}>
            <dt className="text-xs font-semibold">{STATUS[status].count}</dt>
            <dd className="text-xl font-bold">{counts[status]}</dd>
          </div>
        ))}
      </dl>
      {counts.error > 0 && (
        <p className="text-sm text-gray-700">
          Rows with an error cannot be saved. Fix them in your file and choose it again. They do not stop the others.
        </p>
      )}
      {newCategories.length > 0 && (
        <p className="text-sm break-words text-gray-700">
          <strong>New categories that will be created:</strong> {newCategories.join(", ")}. If one is a spelling mistake,
          fix it in your file.
        </p>
      )}
      {ownDetails.length > 0 && (
        <p className="text-sm break-words text-gray-700">
          <strong>Your own columns, saved as details:</strong> {ownDetails.join(", ")}.
        </p>
      )}

      {unused.length > 0 && (
        <p className="text-sm break-words text-gray-700">
          <strong>In the ZIP, but not named in your file:</strong> {unused.slice(0, UNUSED_SHOWN).join(", ")}
          {unused.length > UNUSED_SHOWN && ` and ${unused.length - UNUSED_SHOWN} more`}. They are not used.
        </p>
      )}

      <ul className="flex flex-col gap-3">
        {shown.map((row) => (
          <RowCard key={row.row} row={row} hasZip={hasZip} />
        ))}
      </ul>
      {rows.length > FIRST_ROWS && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="min-h-11 rounded-xl border border-line bg-white px-4 font-semibold hover:bg-cream"
        >
          {all ? `Show only the first ${FIRST_ROWS}` : `Show all ${rows.length} rows (now the first ${FIRST_ROWS})`}
        </button>
      )}

      <div className="flex flex-col gap-2">
        {products > 0 ? (
          <p id="import-confirm" className="text-sm text-gray-700">
            <strong>
              {plural(products, "product", "products")}, {plural(newCategories.length, "new category", "new categories")},{" "}
              {plural(photos, "photo", "photos")}.
            </strong>{" "}
            Rows with errors and skipped rows are not saved.
          </p>
        ) : (
          <p id="import-confirm" className="text-sm text-gray-700">
            There is nothing to save in this file.
          </p>
        )}
        <button
          type="button"
          onClick={onSave}
          disabled={products === 0 || loading || progress !== null}
          aria-describedby="import-confirm"
          className="w-full rounded-xl bg-brand px-4 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
        >
          {progress ? "Saving…" : loading ? "Reading your photos…" : `Save ${plural(products, "product", "products")}`}
        </button>
        {progress && (
          <>
            <progress value={progress.saved} max={progress.total} aria-label="Products saved" className="w-full accent-accent" />
            <p role="status" className="text-sm font-semibold">
              Saved {progress.saved} of {progress.total}
            </p>
            <p className="text-sm text-gray-600">
              {progress.photosTotal > 0 && `Photos: ${progress.photosDone} of ${progress.photosTotal}. `}
              Keep this page open until it finishes.
            </p>
          </>
        )}
      </div>
    </section>
  );
}

/** "Sizes 10, 12 · Colours Blue · Year: 2015" */
function extras({ product, details }: NonNullable<MatchedRow["value"]>): string {
  return [
    product.sizes.length > 0 && `Sizes ${product.sizes.join(", ")}`,
    product.colours.length > 0 && `Colours ${product.colours.join(", ")}`,
    ...details.map(({ label, value }) => `${label}: ${value}`),
  ]
    .filter(Boolean)
    .join(" · ");
}

function RowCard({ row, hasZip }: { row: MatchedRow; hasZip: boolean }) {
  const named = row.photoNames.length;
  const { label, sign, style } = STATUS[row.status];
  return (
    <li className="flex flex-col gap-1.5 rounded-2xl border border-line bg-white p-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-gray-600">Row {row.row}</span>
        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${style}`}>
          <span aria-hidden="true">{sign} </span>
          {label}
        </span>
      </div>
      <p className="font-semibold break-words">{row.name || "No name"}</p>
      {row.category && (
        <p className="text-sm break-words text-gray-600">
          {row.category}
          {row.isNewCategory && row.value && " (new category)"}
        </p>
      )}
      {row.price && (
        <p className="font-semibold">
          {row.price}
          {row.value?.product.negotiable && <span className="text-sm font-normal text-gray-600"> · Negotiable</span>}
          {row.priceTyped && <span className="text-sm font-normal text-gray-600"> · you wrote {row.priceTyped}</span>}
        </p>
      )}
      {row.value && (
        <>
          <p className="text-sm text-gray-600">
            {row.value.product.stock} in stock{row.value.product.status === "hidden" && " · Hidden"}
          </p>
          <p className="line-clamp-3 text-sm break-words text-gray-600 empty:hidden">{extras(row.value)}</p>
          {named > 0 && isSavable(row) && (
            <p className="text-sm text-gray-600">
              {hasZip ? `${row.found.length} of ${plural(named, "photo", "photos")} found` : `${plural(named, "photo", "photos")} named`}
            </p>
          )}
        </>
      )}
      {row.notes.length > 0 && (
        <ul className={`flex flex-col gap-1 rounded-xl border px-3 py-2 text-sm ${style}`}>
          {row.notes.map(({ cell, message }, i) => (
            <li key={i} className="break-words">
              {cell && <strong>{cell}: </strong>}
              {message}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
