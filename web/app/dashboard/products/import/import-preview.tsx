import { useState } from "react";
import type { Preview, PreviewRow, RowStatus } from "@/lib/import/preview";

const FIRST_ROWS = 50;

// Each status has a word and a sign, never only a colour.
const STATUS: Record<RowStatus, { count: string; label: string; sign: string; style: string }> = {
  ok: { count: "Ready", label: "OK", sign: "✓", style: "border-accent/30 bg-[#E6F4F1] text-accent" },
  warning: { count: "Warnings", label: "Warning", sign: "!", style: "border-amber-300 bg-amber-50 text-amber-900" },
  error: { count: "Errors", label: "Error", sign: "✕", style: "border-red-200 bg-red-50 text-red-800" },
  skipped: { count: "Skipped", label: "Skipped", sign: "–", style: "border-line bg-gray-100 text-gray-700" },
};
const ORDER: RowStatus[] = ["ok", "warning", "error", "skipped"];

export function ImportPreview({ preview }: { preview: Preview }) {
  const [all, setAll] = useState(false);
  const { rows, counts, newCategories, ownDetails } = preview;
  const shown = all ? rows : rows.slice(0, FIRST_ROWS);

  return (
    <section aria-labelledby="import-preview" className="flex flex-col gap-4">
      <h2 id="import-preview" className="text-lg font-bold">
        3. Check your products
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

      <ul className="flex flex-col gap-3">
        {shown.map((row) => (
          <RowCard key={row.row} row={row} />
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
        <button
          type="button"
          disabled
          aria-describedby="import-soon"
          className="w-full rounded-xl bg-brand px-4 py-3 font-semibold text-white opacity-50"
        >
          Continue
        </button>
        <p id="import-soon" className="text-sm text-gray-700">
          Saving is coming in the next update. Nothing has been saved, and this preview goes away when you leave or
          reload the page.
        </p>
      </div>
    </section>
  );
}

/** "Sizes 10, 12 · Colours Blue · Year 2015 · 2 photos" */
function extras({ product, details, photoNames }: NonNullable<PreviewRow["value"]>): string {
  return [
    product.sizes.length > 0 && `Sizes ${product.sizes.join(", ")}`,
    product.colours.length > 0 && `Colours ${product.colours.join(", ")}`,
    ...details.map(({ label, value }) => `${label}: ${value}`),
    photoNames.length === 0 ? "No photos" : photoNames.length === 1 ? "1 photo" : `${photoNames.length} photos`,
  ]
    .filter(Boolean)
    .join(" · ");
}

function RowCard({ row }: { row: PreviewRow }) {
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
          <p className="line-clamp-3 text-sm break-words text-gray-600">{extras(row.value)}</p>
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
