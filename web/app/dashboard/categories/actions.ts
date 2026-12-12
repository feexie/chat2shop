"use server";

import { revalidatePath } from "next/cache";
import { requireVendor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { categoryErrorMessage, validateCategoryName } from "@/lib/validation/category";

// Category create, rename and delete. All writes go through the signed-in
// user's client, so row-level security (categories_own) applies: a vendor
// can only touch their own categories. The database also blocks deleting a
// category that still has products (foreign key, error 23503).

export type CategoryActionState = { error?: string; ok?: boolean; name?: string };

const PATH = "/dashboard/categories";

export async function createCategory(
  _prev: CategoryActionState,
  formData: FormData,
): Promise<CategoryActionState> {
  const vendor = await requireVendor();
  const raw = String(formData.get("name") ?? "");
  const result = validateCategoryName(raw);
  if (!result.ok) return { error: result.error, name: raw };

  const supabase = await createClient();
  const { error } = await supabase
    .from("categories")
    .insert({ vendor_id: vendor.id, name: result.name });
  if (error) return { error: categoryErrorMessage(error.code, result.name), name: raw };

  revalidatePath(PATH);
  return { ok: true };
}

export async function renameCategory(
  _prev: CategoryActionState,
  formData: FormData,
): Promise<CategoryActionState> {
  await requireVendor();
  const id = String(formData.get("id") ?? "");
  const raw = String(formData.get("name") ?? "");
  const result = validateCategoryName(raw);
  if (!result.ok) return { error: result.error, name: raw };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .update({ name: result.name })
    .eq("id", id)
    .select("id");
  if (error) return { error: categoryErrorMessage(error.code, result.name), name: raw };
  if (!data || data.length === 0) {
    return { error: "That category no longer exists. Refresh the page.", name: raw };
  }

  revalidatePath(PATH);
  return { ok: true };
}

export async function deleteCategory(
  _prev: CategoryActionState,
  formData: FormData,
): Promise<CategoryActionState> {
  await requireVendor();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "this category");

  const supabase = await createClient();
  const { data, error } = await supabase.from("categories").delete().eq("id", id).select("id");
  if (error) return { error: categoryErrorMessage(error.code, name) };
  if (!data || data.length === 0) {
    return { error: "That category no longer exists. Refresh the page." };
  }

  revalidatePath(PATH);
  return { ok: true };
}
