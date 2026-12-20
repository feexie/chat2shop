"use server";

import { revalidatePath } from "next/cache";
import { requireVendor } from "@/lib/auth";
import { BATCH_SIZE, type BatchItem, type BatchResult } from "@/lib/import/save-import";
import { koboToNairaInput } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { validateCategoryName } from "@/lib/validation/category";
import { validateProduct } from "@/lib/validation/product";

const FAILED = "We could not save this group of products. Choose the same file again to retry.";

// The category may not exist yet: import_products finds or creates it.
const PLACEHOLDER_ID = "00000000-0000-0000-0000-000000000000";

/**
 * Saves up to 10 imported products, all or none. Photos are already in Storage.
 * Everything is checked again with the product form's rules, then
 * import_products (migration 009) creates missing categories and skips
 * products that already exist. It runs as the signed-in vendor, so row-level
 * security limits it to their own rows.
 */
export async function saveBatch(items: BatchItem[]): Promise<BatchResult> {
  const vendor = await requireVendor();
  const batch: object[] = [];
  try {
    if (items.length < 1 || items.length > BATCH_SIZE) throw new RangeError("batch size");
    for (const { category, product, details, photos } of items) {
      const name = validateCategoryName(String(category));
      const checked = validateProduct(
        {
          name: String(product.name),
          categoryId: PLACEHOLDER_ID,
          description: String(product.description ?? ""),
          priceMode: String(product.price_mode),
          price: product.price_kobo === null ? "" : koboToNairaInput(product.price_kobo),
          pricePeriod: String(product.price_period ?? ""),
          negotiable: product.negotiable === true,
          sizes: product.sizes.join(","),
          colours: product.colours.join(","),
          stock: String(product.stock),
          status: String(product.status),
          details: details.map(({ label, value }) => ({ label: String(label), value: String(value) })),
          photos: photos.map(String),
        },
        { vendorId: vendor.id, industry: vendor.industry, photoRequired: false },
      );
      if (!name.ok) return { ok: false, error: name.error };
      if (!checked.ok) return { ok: false, error: Object.values(checked.errors)[0] ?? FAILED };
      const { category_id, ...row } = checked.value.product;
      void category_id; // the placeholder
      batch.push({ category: name.name, product: row, photos: checked.value.photos, details: checked.value.details });
    }
  } catch {
    return { ok: false, error: FAILED }; // not the shape our own page sends
  }

  // Docs: https://supabase.com/docs/reference/javascript/rpc
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_products", { p_items: batch });
  if (error || !Array.isArray(data) || data.length !== batch.length) {
    console.error("import_products failed", { code: error?.code, count: batch.length });
    return { ok: false, error: FAILED };
  }
  revalidatePath("/dashboard", "layout");
  return { ok: true, results: data.map(({ status }) => (status === "created" ? "created" : "exists")) };
}
