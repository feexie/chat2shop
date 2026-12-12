import "server-only";
import { createClient } from "@/lib/supabase/server";

export type PromoRow = {
  id: string;
  category_id: string;
  discount_pct: number;
  starts_at: string;
  ends_at: string;
  categoryName: string;
};

/**
 * The signed-in vendor's promos that have not ended, soonest first. Ended
 * promos stay in the table (history) but are never listed. RLS limits rows
 * to this vendor.
 */
export async function listCurrentPromos(now: Date): Promise<PromoRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("promos")
    .select("id, category_id, discount_pct, starts_at, ends_at, categories(name)")
    .gt("ends_at", now.toISOString())
    .order("starts_at", { ascending: true });
  if (error) throw new Error(`Could not load promos: ${error.message}`);
  type Row = Omit<PromoRow, "categoryName"> & { categories: { name: string } | null };
  return ((data ?? []) as unknown as Row[]).map(({ categories, ...row }) => ({
    ...row,
    categoryName: categories?.name ?? "",
  }));
}
