"use server";

import { revalidatePath } from "next/cache";
import { requireVendor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { readSettingsForm, validateSettings, type SettingsErrors, type SettingsValues } from "@/lib/settings";

export type SettingsState = { ok?: boolean; errors?: SettingsErrors; formError?: string; values?: SettingsValues };

// Saves the six settings columns (business name and industry included) on the signed-in vendor's own row; RLS
// (vendors_update_own) blocks any other row. Values always come back, so the
// form shows what was typed (on errors) or saved (on success) after React
// resets it.
export async function updateSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const vendor = await requireVendor();
  const values = readSettingsForm(formData);
  const result = validateSettings(values);
  if (!result.ok) return { errors: result.errors, values };

  const supabase = await createClient();
  const { data, error } = await supabase.from("vendors").update(result.update).eq("id", vendor.id).select("id");
  if (error || !data?.length) {
    console.error("settings update failed", { code: error?.code ?? "no_row" });
    return { formError: "We could not save your settings. Please try again.", values };
  }

  // The whole dashboard: the welcome line shows the business name.
  revalidatePath("/dashboard", "layout");
  return { ok: true, values };
}
