"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireVendor } from "@/lib/auth";
import { PHOTO_BUCKET, productPhotoPaths, thumbPathFor } from "@/lib/photos";
import { createClient } from "@/lib/supabase/server";
import {
  formValues,
  readProductForm,
  validateProduct,
  type ProductField,
  type ProductFormValues,
} from "@/lib/validation/product";

export type ProductFormState = {
  errors: Partial<Record<ProductField, string>>;
  formError?: string;
  values?: ProductFormValues;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GONE = "That product no longer exists. Go back to your products.";
const FAILED = "We could not save the product. Please try again.";

// Creates a product, or updates the one in the productId field. New photos are
// already in Storage (uploaded by the browser into this vendor's folder); this
// checks everything again, then calls save_product (migration 008), which
// writes the product, its photos and its details in one transaction, with
// photo_path equal to the main photo. Every call runs as the signed-in vendor,
// so row-level security limits it to their own rows.
export async function saveProduct(_prev: ProductFormState, formData: FormData): Promise<ProductFormState> {
  const vendor = await requireVendor();
  const input = readProductForm(formData);
  const values = formValues(input);
  const productId = String(formData.get("productId") ?? "");
  const fail = (formError: string): ProductFormState => ({ errors: {}, formError, values });

  const supabase = await createClient();
  let before: string[] = [];
  if (productId) {
    if (!UUID.test(productId)) return fail(GONE);
    const { data, error } = await supabase
      .from("products")
      .select("photo_path, product_photos(path, sort_order)")
      .eq("id", productId)
      .maybeSingle();
    if (error) {
      console.error("product photos load failed", { code: error.code });
      return fail(FAILED);
    }
    if (!data) return fail(GONE);
    before = productPhotoPaths(data.product_photos, data.photo_path);

    // A photo that is neither stored nor just uploaded was deleted in another tab.
    const uploaded = new Set(formData.getAll("newPhoto").map(String));
    if (input.photos.some((path) => !before.includes(path) && !uploaded.has(path))) {
      return fail("This product's photos changed somewhere else. Refresh the page and make your changes again.");
    }
  }

  const result = validateProduct(input, {
    vendorId: vendor.id,
    industry: vendor.industry,
    photoRequired: !productId || before.length > 0,
  });
  if (!result.ok) return { errors: result.errors, values };

  const { product, photos, details } = result.value;
  // Docs: https://supabase.com/docs/reference/javascript/rpc
  const { data: savedId, error } = await supabase.rpc("save_product", {
    p_id: productId || null,
    p_product: product,
    p_photos: photos,
    p_details: details,
  });
  if (error) {
    if (error.code === "23503") {
      return { errors: { categoryId: "That category no longer exists. Choose another." }, values };
    }
    console.error("save_product failed", { code: error.code });
    return fail(FAILED);
  }
  if (!savedId) return fail(GONE);

  // Saved, so the files of removed photos can go. If this fails, only unused files stay.
  const removed = before.filter((path) => !photos.includes(path));
  if (removed.length > 0) {
    const { error: removeError } = await supabase.storage
      .from(PHOTO_BUCKET)
      .remove(removed.flatMap((path) => [path, thumbPathFor(path)]));
    if (removeError) console.error("removed photo files not deleted", { count: removed.length });
  }

  revalidatePath("/dashboard", "layout");
  redirect(productId ? `/dashboard/products/${savedId}?saved=1` : `/dashboard/products/new?added=${savedId}`);
}
