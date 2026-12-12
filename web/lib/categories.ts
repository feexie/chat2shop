import "server-only";
import { createClient } from "@/lib/supabase/server";

export type CategoryRow = { id: string; name: string; productCount: number };

/**
 * The signed-in vendor's categories, A to Z, with how many products each has.
 * Row-level security limits both categories and the product count to this
 * vendor's own rows.
 */
export async function listCategories(): Promise<CategoryRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, products(count)")
    .order("name", { ascending: true });
  if (error) throw new Error(`Could not load categories: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id as string,
    name: row.name as string,
    productCount: (row.products as { count: number }[] | null)?.[0]?.count ?? 0,
  }));
}
