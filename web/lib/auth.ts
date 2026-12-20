import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { Industry } from "@/lib/industry-templates";
import { createClient } from "@/lib/supabase/server";

// Data Access Layer: the one place pages ask "who is signed in?".
// Row-level security in Supabase is the real protection; these checks decide
// which page to show.

export type Vendor = {
  id: string;
  business_name: string;
  city: string;
  whatsapp_phone: string;
  /** Which template new products start from. */
  industry: Industry;
};

/** The signed-in user's id, or null. Verified with getClaims (Supabase docs). */
export const getUserId = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
});

export async function requireUserId(): Promise<string> {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  return userId;
}

/** The signed-in user's vendor row, or null if onboarding is not finished. */
export const getVendor = cache(async (): Promise<Vendor | null> => {
  const userId = await getUserId();
  if (!userId) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vendors")
    .select("id, business_name, city, whatsapp_phone, industry")
    .eq("auth_user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not load vendor: ${error.message}`);
  return data;
});

/** Signed in and onboarded, or redirect to the right step. */
export async function requireVendor(): Promise<Vendor> {
  await requireUserId();
  const vendor = await getVendor();
  if (!vendor) redirect("/onboarding");
  return vendor;
}
