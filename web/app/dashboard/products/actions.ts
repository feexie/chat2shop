"use server";

import { revalidatePath } from "next/cache";
import { requireVendor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { checkPrice, checkStock, priceMaxKobo } from "@/lib/validation/product";

export type QuickEditState = {
  ok?: boolean;
  errors?: { price?: string; stock?: string };
  formError?: string;
  values?: { price: string; stock: string };
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Quick edit from the catalogue grid: price and stock, or stock alone when the form
// has no price field (price on request). Same rules as the
// product form; the update runs through row-level security (products_own),
// so a vendor can only change their own products.
export async function updatePriceAndStock(
  _prev: QuickEditState,
  formData: FormData,
): Promise<QuickEditState> {
  const vendor = await requireVendor();
  const id = String(formData.get("id") ?? "");
  const values = { price: String(formData.get("price") ?? ""), stock: String(formData.get("stock") ?? "") };

  const price = formData.has("price") ? checkPrice(values.price, priceMaxKobo(vendor.industry)) : null;
  const stock = checkStock(values.stock);
  if (!UUID.test(id)) return { formError: "That product no longer exists. Refresh the page.", values };
  if ((price && !price.ok) || !stock.ok) {
    return {
      errors: { price: price && !price.ok ? price.error : undefined, stock: stock.ok ? undefined : stock.error },
      values,
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .update(price ? { price_kobo: price.kobo, stock: stock.stock } : { stock: stock.stock })
    .eq("id", id)
    .select("id");
  if (error) {
    console.error("quick edit failed", { code: error.code });
    return { formError: "We could not save. Please try again.", values };
  }
  if (!data || data.length === 0) {
    return { formError: "That product no longer exists. Refresh the page.", values };
  }

  revalidatePath("/dashboard/products", "layout");
  return { ok: true };
}
