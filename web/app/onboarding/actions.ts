"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserId } from "@/lib/auth";
import { CONSENT_VERSION } from "@/lib/consent";
import { validateOnboarding, type OnboardingField } from "@/lib/validation/onboarding";

export type OnboardingState = {
  errors: Partial<Record<OnboardingField, string>>;
  formError?: string;
  values: { businessName: string; whatsapp: string; city: string; industry: string; consent: boolean };
};

// Creates the vendor's row. Row-level security only allows a row for the
// signed-in user (vendors_insert_own), once (auth_user_id is unique).
export async function completeOnboarding(
  _prev: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const values = {
    businessName: String(formData.get("businessName") ?? ""),
    whatsapp: String(formData.get("whatsapp") ?? ""),
    city: String(formData.get("city") ?? ""),
    industry: String(formData.get("industry") ?? ""),
    consent: formData.get("consent") === "on",
  };

  const userId = await getUserId();
  if (!userId) redirect("/login?next=/onboarding");

  const result = validateOnboarding(values);
  if (!result.ok) return { errors: result.errors, values };

  const supabase = await createClient();
  const { error } = await supabase.from("vendors").insert({
    auth_user_id: userId,
    ...result.value,
    // NDPA 2023: when the vendor agreed to the data notice (server clock).
    consent_at: new Date().toISOString(),
    consent_version: CONSENT_VERSION,
  });

  if (error) {
    // 23505: unique violation, so this user already has a vendor row.
    if (error.code === "23505") redirect("/dashboard");
    console.error("vendor insert failed", { code: error.code });
    return {
      errors: {},
      formError: "We could not save your details. Please try again.",
      values,
    };
  }

  redirect("/dashboard");
}
