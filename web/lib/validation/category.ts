// Category name rules, shared by the server actions and the form.

export const CATEGORY_NAME_MAX = 40;

/** Trim and collapse inner spaces, so "  Ankara   Sets " is stored as "Ankara Sets". */
export function normalizeCategoryName(input: string): string {
  return input.trim().replace(/\s+/g, " ");
}

export type CategoryNameResult = { ok: true; name: string } | { ok: false; error: string };

export function validateCategoryName(input: string): CategoryNameResult {
  const name = normalizeCategoryName(input);
  if (name.length === 0) return { ok: false, error: "Enter a category name." };
  if (name.length > CATEGORY_NAME_MAX) {
    return { ok: false, error: `Keep the name under ${CATEGORY_NAME_MAX} characters.` };
  }
  return { ok: true, name };
}

/**
 * Plain-English message for a database error on categories.
 * 23505: the per-vendor, case-insensitive unique name index.
 * 23503: a product still points at the category (delete is blocked).
 */
export function categoryErrorMessage(code: string | undefined, name: string): string {
  if (code === "23505") return `You already have a category called "${name}".`;
  if (code === "23503") {
    return `"${name}" still has products. Move them to another category or delete them first.`;
  }
  return "Something went wrong. Please try again.";
}

/** "1 product", "3 products". */
export function productCountLabel(count: number): string {
  return `${count} ${count === 1 ? "product" : "products"}`;
}
