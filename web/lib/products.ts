import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  activeDiscounts,
  escapeLike,
  withDeal,
  type CatalogueFilters,
  type CatalogueProduct,
  type Promo,
} from "@/lib/catalogue";
import type { PricePeriod } from "@/lib/industry-templates";
import type { ProductStatus } from "@/lib/validation/product";

/** Enough for the pilot; paging comes when a vendor needs more. */
export const CATALOGUE_LIMIT = 200;

type Row = {
  id: string;
  name: string;
  category_id: string;
  price_kobo: number | null;
  price_period: PricePeriod | null;
  negotiable: boolean;
  stock: number;
  status: ProductStatus;
  photo_path: string | null;
  categories: { name: string } | null;
};

/**
 * The signed-in vendor's products for the catalogue grid, newest first, with
 * the deal price where a promo is running now. Two queries: products (with
 * the category name embedded) and the promos running now. Row-level security
 * limits both to this vendor.
 */
export async function listCatalogue(
  filters: CatalogueFilters,
): Promise<{ products: CatalogueProduct[]; truncated: boolean }> {
  const supabase = await createClient(); // awaits io() first, so the clock read below is request-time
  const now = new Date();

  let query = supabase
    .from("products")
    .select(
      "id, name, category_id, price_kobo, price_period, negotiable, stock, status, photo_path, categories(name)",
    )
    .order("created_at", { ascending: false })
    .limit(CATALOGUE_LIMIT + 1);

  if (filters.q) query = query.ilike("name", `%${escapeLike(filters.q)}%`);
  if (filters.category) query = query.eq("category_id", filters.category);
  if (filters.status === "active") query = query.eq("status", "active").gt("stock", 0);
  if (filters.status === "hidden") query = query.eq("status", "hidden");
  if (filters.status === "sold_out") {
    query = query.neq("status", "hidden").or("status.eq.sold_out,stock.eq.0");
  }

  const iso = now.toISOString();
  const [productsResult, promosResult] = await Promise.all([
    query,
    supabase
      .from("promos")
      .select("category_id, discount_pct, starts_at, ends_at")
      .lte("starts_at", iso)
      .gt("ends_at", iso),
  ]);
  if (productsResult.error) throw new Error(`Could not load products: ${productsResult.error.message}`);
  if (promosResult.error) throw new Error(`Could not load promos: ${promosResult.error.message}`);

  const discounts = activeDiscounts((promosResult.data ?? []) as Promo[], now);
  const rows = (productsResult.data ?? []) as unknown as Row[];
  const products = rows.slice(0, CATALOGUE_LIMIT).map((row) =>
    withDeal(
      {
        id: row.id,
        name: row.name,
        categoryId: row.category_id,
        categoryName: row.categories?.name ?? "",
        priceKobo: row.price_kobo,
        pricePeriod: row.price_period,
        negotiable: row.negotiable,
        stock: row.stock,
        status: row.status,
        photoPath: row.photo_path,
      },
      discounts,
    ),
  );
  return { products, truncated: rows.length > CATALOGUE_LIMIT };
}
