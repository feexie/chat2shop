"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireVendor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import {
  formValues,
  readProductForm,
  validateProduct,
  type ProductField,
  type ProductInput,
} from "@/lib/validation/product";

export type ProductFormState = {
  errors: Partial<Record<ProductField, string>>;
  formError?: string;
  values?: Omit<ProductInput, "photoPath">;
};

// Saves a product. The photo is already in Storage (uploaded by the browser
// into this vendor's folder); this checks everything again, then inserts
// through row-level security (products_own). The composite foreign key
// makes sure the category belongs to the same vendor.
export async function createProduct(
  _prev: ProductFormState,
  formData: FormData,
): Promise<ProductFormState> {
  const vendor = await requireVendor();
  const input = readProductForm(formData);
  const values = formValues(input);

  const result = validateProduct(input, vendor.id);
  if (!result.ok) return { errors: result.errors, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .insert({ vendor_id: vendor.id, ...result.value })
    .select("id")
    .single();

  if (error || !data) {
    if (error?.code === "23503") {
      return { errors: { categoryId: "That category no longer exists. Choose another." }, values };
    }
    console.error("product insert failed", { code: error?.code });
    return { errors: {}, formError: "We could not save the product. Please try again.", values };
  }

  revalidatePath("/dashboard");
  redirect(`/dashboard/products/new?added=${data.id}`);
}
