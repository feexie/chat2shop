"use client";

import { inputClass } from "@/components/form";
import {
  DETAIL_LABEL_MAX,
  DETAIL_VALUE_MAX,
  LABELS_WITH_PRODUCT_COLUMN,
  LISTING_TYPE_LABEL,
  MAX_PRODUCT_DETAILS,
  type IndustryTemplate,
  type ListingType,
} from "@/lib/industry-templates";
import type { Detail } from "@/lib/validation/product";

/** One row of the form. A suggested row keeps its label and may stay empty. */
export type DetailRow = Detail & { key: string; suggested: boolean };

/** The template's labels first (with any saved values), then the product's other details. */
export function detailRows(template: IndustryTemplate, saved: readonly Detail[]): DetailRow[] {
  const rest = [...saved];
  const suggested = template.suggested_detail_labels
    .filter((label) => !(label in LABELS_WITH_PRODUCT_COLUMN))
    .map((label) => {
      const at = rest.findIndex((detail) => detail.label.toLowerCase() === label.toLowerCase());
      const value = at < 0 ? "" : rest.splice(at, 1)[0].value;
      return { key: `suggested-${label}`, label, value, suggested: true };
    });
  return [...suggested, ...rest.map((detail, i) => ({ ...detail, key: `saved-${i}`, suggested: false }))];
}

/** The rows to save: a suggested detail left empty is not one. */
export function filledRows(rows: readonly DetailRow[]): DetailRow[] {
  return rows.filter((row) => !row.suggested || row.value.trim() !== "");
}

const button =
  "min-h-11 rounded-xl border border-line bg-white px-3.5 text-sm font-semibold hover:bg-cream";

export function DetailFields({
  rows,
  listingTypes,
  error,
  onChange,
  onListingType,
}: {
  rows: DetailRow[];
  listingTypes?: ListingType[];
  error?: string;
  onChange: (rows: DetailRow[]) => void;
  onListingType: (type: ListingType) => void;
}) {
  const full = filledRows(rows).length >= MAX_PRODUCT_DETAILS;
  const set = (key: string, change: Partial<Detail>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));

  function suggestedRow(row: DetailRow, id: string) {
    const types = row.label === LISTING_TYPE_LABEL ? listingTypes : undefined;
    return (
      <div key={row.key} className="flex flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-semibold">
          {row.label}
        </label>
        {types ? (
          <select
            id={id}
            value={row.value}
            onChange={(event) => {
              set(row.key, { value: event.target.value });
              const type = types.find((t) => t.label === event.target.value);
              if (type) onListingType(type);
            }}
            className={inputClass}
          >
            <option value="">Choose</option>
            {types.map((type) => (
              <option key={type.id} value={type.label}>
                {type.label}
              </option>
            ))}
            {/* A value saved before, in other words. */}
            {row.value && !types.some((type) => type.label === row.value) && (
              <option value={row.value}>{row.value}</option>
            )}
          </select>
        ) : (
          <input
            id={id}
            value={row.value}
            maxLength={DETAIL_VALUE_MAX}
            onChange={(event) => set(row.key, { value: event.target.value })}
            className={inputClass}
          />
        )}
      </div>
    );
  }

  function ownRow(row: DetailRow, id: string) {
    const name = row.label.trim();
    return (
      <div key={row.key} className="flex flex-col gap-2 rounded-xl border border-line p-3">
        <label htmlFor={`${id}-label`} className="text-sm font-semibold">
          Detail name
        </label>
        <input
          id={`${id}-label`}
          value={row.label}
          maxLength={DETAIL_LABEL_MAX}
          placeholder="Warranty"
          onChange={(event) => set(row.key, { label: event.target.value })}
          className={inputClass}
        />
        <label htmlFor={id} className="text-sm font-semibold">
          What buyers should know
        </label>
        <input
          id={id}
          value={row.value}
          maxLength={DETAIL_VALUE_MAX}
          placeholder="6 months"
          onChange={(event) => set(row.key, { value: event.target.value })}
          className={inputClass}
        />
        <button
          type="button"
          className={button}
          onClick={() => onChange(rows.filter((other) => other.key !== row.key))}
          aria-label={name ? `Remove ${name}` : "Remove this detail"}
        >
          Remove
        </button>
      </div>
    );
  }

  return (
    <fieldset
      className="flex min-w-0 flex-col gap-3"
      aria-describedby={error ? "details-error" : "details-hint"}
    >
      <legend className="mb-1 text-sm font-semibold">Details (optional)</legend>
      <p id="details-hint" className="text-sm text-gray-500">
        Fill in what you know and leave the rest empty. Only write what is true: buyers may rely on it.
      </p>

      {rows.map((row) => (row.suggested ? suggestedRow : ownRow)(row, `detail-${row.key}`))}

      {full ? (
        <p role="status" className="text-sm text-gray-500">
          That is the most a product can have: {MAX_PRODUCT_DETAILS} details.
        </p>
      ) : (
        <button
          type="button"
          className={button}
          onClick={() =>
            onChange([...rows, { key: crypto.randomUUID(), label: "", value: "", suggested: false }])
          }
        >
          Add your own detail
        </button>
      )}
      {error && (
        <p id="details-error" role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}
