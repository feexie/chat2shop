"use client";

import { useActionState, useState } from "react";
import { FormMessage, SubmitButton, inputClass } from "@/components/form";
import {
  CATEGORY_NAME_MAX,
  productCountLabel,
} from "@/lib/validation/category";
import type { CategoryRow } from "@/lib/categories";
import {
  createCategory,
  deleteCategory,
  renameCategory,
  type CategoryActionState,
} from "./actions";

const smallButton =
  "min-h-11 rounded-xl border border-line bg-white px-3.5 text-sm font-semibold hover:bg-cream disabled:cursor-not-allowed disabled:opacity-50";

export function AddCategoryForm() {
  const [state, formAction] = useActionState<CategoryActionState, FormData>(createCategory, {});
  return (
    <form action={formAction} className="flex flex-col gap-2" noValidate>
      <label htmlFor="new-category" className="text-sm font-semibold">
        New category
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="new-category"
          name="name"
          required
          maxLength={CATEGORY_NAME_MAX}
          defaultValue={state.error ? state.name : ""}
          placeholder="e.g. Gowns, Shoes, Bags"
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "new-category-error" : undefined}
          className={inputClass}
        />
        <div className="sm:w-40 sm:shrink-0">
          <SubmitButton pending="Adding…">Add</SubmitButton>
        </div>
      </div>
      {state.error && (
        <p id="new-category-error" role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
    </form>
  );
}

export function CategoryList({ categories }: { categories: CategoryRow[] }) {
  if (categories.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-white px-5 py-8 text-center">
        <p className="font-semibold">No categories yet</p>
        <p className="mt-1 text-sm text-gray-600">
          Categories group your products, for example Gowns, Ankara Sets or Shoes. Add your
          first one above.
        </p>
      </div>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-white">
      {categories.map((category) => (
        <CategoryItem key={category.id} category={category} />
      ))}
    </ul>
  );
}

type Mode = "view" | "rename" | "confirm-delete";

function CategoryItem({ category }: { category: CategoryRow }) {
  const [mode, setMode] = useState<Mode>("view");

  const [renameState, renameAction] = useActionState<CategoryActionState, FormData>(
    async (prev, formData) => {
      const result = await renameCategory(prev, formData);
      if (result.ok) setMode("view");
      return result;
    },
    {},
  );
  const [deleteState, deleteAction] = useActionState<CategoryActionState, FormData>(
    async (prev, formData) => {
      const result = await deleteCategory(prev, formData);
      if (!result.ok) setMode("view");
      return result;
    },
    {},
  );

  const hasProducts = category.productCount > 0;
  const inputId = `rename-${category.id}`;

  return (
    <li className="flex flex-col gap-3 px-4 py-3.5">
      {mode === "rename" ? (
        <form action={renameAction} className="flex flex-col gap-2" noValidate>
          <input type="hidden" name="id" value={category.id} />
          <label htmlFor={inputId} className="sr-only">
            New name for {category.name}
          </label>
          <input
            id={inputId}
            name="name"
            required
            autoFocus
            maxLength={CATEGORY_NAME_MAX}
            defaultValue={renameState.error ? renameState.name : category.name}
            aria-invalid={renameState.error ? true : undefined}
            aria-describedby={renameState.error ? `${inputId}-error` : undefined}
            className={inputClass}
          />
          {renameState.error && (
            <p id={`${inputId}-error`} role="alert" className="text-sm text-red-700">
              {renameState.error}
            </p>
          )}
          <div className="flex gap-2">
            <div className="flex-1 sm:flex-none sm:w-32">
              <SubmitButton pending="Saving…">Save</SubmitButton>
            </div>
            <button type="button" className={smallButton} onClick={() => setMode("view")}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate font-semibold">{category.name}</p>
            <p className="text-sm text-gray-500">{productCountLabel(category.productCount)}</p>
          </div>
          {mode === "view" && (
            <div className="flex gap-2">
              <button type="button" className={smallButton} onClick={() => setMode("rename")}>
                Rename
              </button>
              <button
                type="button"
                className={smallButton}
                disabled={hasProducts}
                aria-describedby={hasProducts ? `delete-hint-${category.id}` : undefined}
                onClick={() => setMode("confirm-delete")}
              >
                Delete
              </button>
            </div>
          )}
        </div>
      )}

      {mode === "view" && hasProducts && (
        <p id={`delete-hint-${category.id}`} className="text-xs text-gray-500">
          To delete this category, move or delete its products first.
        </p>
      )}

      {mode === "confirm-delete" && (
        <form action={deleteAction} className="flex flex-col gap-2 rounded-xl bg-red-50 p-3">
          <input type="hidden" name="id" value={category.id} />
          <input type="hidden" name="name" value={category.name} />
          <p className="text-sm text-red-900">Delete &quot;{category.name}&quot;? This cannot be undone.</p>
          <div className="flex gap-2">
            <DeleteButton />
            <button type="button" className={smallButton} onClick={() => setMode("view")}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {mode === "view" && deleteState.error && (
        <FormMessage tone="error">{deleteState.error}</FormMessage>
      )}
    </li>
  );
}

function DeleteButton() {
  return (
    <button
      type="submit"
      className="min-h-11 rounded-xl bg-red-700 px-3.5 text-sm font-semibold text-white hover:bg-red-800"
    >
      Yes, delete
    </button>
  );
}
