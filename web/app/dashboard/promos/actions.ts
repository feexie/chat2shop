"use server";

import { revalidatePath } from "next/cache";
import { requireVendor } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { overlapMessage, validatePromo, type PromoErrors, type PromoInput } from "@/lib/promos";

export type PromoFormState = {
  ok?: boolean;
  errors?: PromoErrors;
  formError?: string;
  values?: PromoInput;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function refresh() {
  revalidatePath("/dashboard/promos");
  revalidatePath("/dashboard/products");
}

// Create a promo. Every query runs as the signed-in user, so row-level
// security (promos_own, categories_own) limits it to the vendor's own rows.
// Overlaps: checked first for a clear message; the database constraint
// promos_no_overlap (error 23P01) still decides if two saves race.
export async function createPromo(_prev: PromoFormState, formData: FormData): Promise<PromoFormState> {
  const vendor = await requireVendor();
  const values: PromoInput = {
    categoryId: String(formData.get("categoryId") ?? ""),
    discount: String(formData.get("discount") ?? ""),
    startsAt: String(formData.get("startsAt") ?? ""),
    endsAt: String(formData.get("endsAt") ?? ""),
  };

  const supabase = await createClient();
  const now = new Date();
  const { data: categories, error: categoriesError } = await supabase.from("categories").select("id, name");
  if (categoriesError) {
    console.error("promo categories failed", { code: categoriesError.code });
    return { formError: "We could not save. Please try again.", values };
  }

  const result = validatePromo(values, now, (categories ?? []).map((c) => c.id as string));
  if (!result.ok) return { errors: result.errors, values };
  const { promo } = result;
  const categoryName = String(categories?.find((c) => c.id === promo.categoryId)?.name ?? "");

  const starts = promo.startsAt.toISOString();
  const ends = promo.endsAt.toISOString();
  const { data: clash } = await supabase
    .from("promos")
    .select("starts_at, ends_at")
    .eq("category_id", promo.categoryId)
    .lt("starts_at", ends)
    .gt("ends_at", starts)
    .limit(1);
  if (clash && clash.length > 0) {
    return { errors: { startsAt: overlapMessage(categoryName, clash[0], now) }, values };
  }

  const { error } = await supabase.from("promos").insert({
    vendor_id: vendor.id,
    category_id: promo.categoryId,
    discount_pct: promo.discountPct,
    starts_at: starts,
    ends_at: ends,
  });
  if (error?.code === "23P01") return { errors: { startsAt: overlapMessage(categoryName, null, now) }, values };
  if (error) {
    console.error("promo insert failed", { code: error.code });
    return { formError: "We could not save. Please try again.", values };
  }

  refresh();
  return { ok: true };
}

export type StopPromoState = { error?: string };

// A running promo ends now (it stays as history); a scheduled one is removed.
export async function stopPromo(_prev: StopPromoState, formData: FormData): Promise<StopPromoState> {
  await requireVendor();
  const id = String(formData.get("id") ?? "");
  const gone = { error: "That promo has already ended or was removed. Refresh the page." };
  if (!UUID.test(id)) return gone;

  const supabase = await createClient();
  const now = new Date().toISOString();

  const ended = await supabase
    .from("promos")
    .update({ ends_at: now })
    .eq("id", id)
    .lt("starts_at", now)
    .gt("ends_at", now)
    .select("id");
  if (ended.error) {
    console.error("promo end failed", { code: ended.error.code });
    return { error: "We could not stop the promo. Please try again." };
  }
  if (!ended.data?.length) {
    const removed = await supabase.from("promos").delete().eq("id", id).gte("starts_at", now).select("id");
    if (removed.error) {
      console.error("promo delete failed", { code: removed.error.code });
      return { error: "We could not cancel the promo. Please try again." };
    }
    if (!removed.data?.length) return gone;
  }

  refresh();
  return {};
}
