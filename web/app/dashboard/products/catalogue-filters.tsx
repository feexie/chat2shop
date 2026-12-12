"use client";

import { useRef } from "react";
import { inputClass } from "@/components/form";
import { SEARCH_MAX, STATUS_FILTERS, type CatalogueFilters } from "@/lib/catalogue";

// A plain GET form: filters live in the URL (?q=&category=&status=), so they
// survive a reload and the server does the filtering. Changing a dropdown
// submits straight away; search submits on Enter or the button.
export function CatalogueFilterBar({
  filters,
  categories,
}: {
  filters: CatalogueFilters;
  categories: { id: string; name: string }[];
}) {
  const form = useRef<HTMLFormElement>(null);
  const submit = () => form.current?.requestSubmit();
  return (
    <form
      ref={form}
      role="search"
      method="get"
      action="/dashboard/products"
      className="flex flex-col gap-2 sm:flex-row"
    >
      <label htmlFor="q" className="sr-only">
        Search by name
      </label>
      <input
        id="q"
        name="q"
        type="search"
        defaultValue={filters.q}
        maxLength={SEARCH_MAX}
        placeholder="Search by name"
        className={`${inputClass} sm:flex-1`}
      />
      <div className="flex gap-2">
        <label htmlFor="category" className="sr-only">
          Category
        </label>
        <select
          id="category"
          name="category"
          defaultValue={filters.category}
          onChange={submit}
          className={`${inputClass} min-w-0 flex-1 sm:w-44`}
        >
          <option value="">All categories</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <label htmlFor="status" className="sr-only">
          Status
        </label>
        <select
          id="status"
          name="status"
          defaultValue={filters.status}
          onChange={submit}
          className={`${inputClass} min-w-0 flex-1 sm:w-44`}
        >
          {STATUS_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      <button
        type="submit"
        className="min-h-11 rounded-xl bg-brand px-4 font-semibold text-white hover:bg-brand-dark"
      >
        Search
      </button>
    </form>
  );
}
