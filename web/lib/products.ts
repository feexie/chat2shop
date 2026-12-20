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
import type { PriceMode, PricePeriod } from "@/lib/industry-templates";
import { productPhotoPaths } from "@/lib/photos";
import type { ProductStatus } from "@/lib/validation/product";

/** Enough for the pilot; paging comes when a vendor needs more. */
export const CATALOGUE_LIMIT = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The columns every product view needs. Main photo: product_photos, else photo_path. */
const COLUMNS =
  "id, name, category_id, price_kobo, price_mode, price_period, negotiable, stock, status, photo_path, categories(name), product_photos(path, sort_order)";

type Row = {
  id: string;
  name: string;
  category_id: string;
  price_kobo: number | null;
  price_mode: PriceMode;
  price_period: PricePeriod | null;
  negotiable: boolean;
  stock: number;
  status: ProductStatus;
  photo_path: string | null;
  categories: { name: string } | null;
  product_photos: { path: string; sort_order: number }[] | null;
};

function fromRow(row: Row, discounts: Map<string, number>): CatalogueProduct {
  const photos = productPhotoPaths(row.product_photos, row.photo_path);
  return withDeal(
    {
      id: row.id,
      name: row.name,
      categoryId: row.category_id,
      categoryName: row.categories?.name ?? "",
      priceKobo: row.price_kobo,
      priceMode: row.price_mode,
      pricePeriod: row.price_period,
      negotiable: row.negotiable,
      stock: row.stock,
      status: row.status,
      photoPath: photos[0] ?? null,
      photoCount: photos.length,
    },
    discounts,
  );
}

type Client = Awaited<ReturnType<typeof createClient>>;

async function loadDiscounts(supabase: Client, now: Date): Promise<Map<string, number>> {
  const iso = now.toISOString();
  const { data, error } = await supabase
    .from("promos")
    .select("category_id, discount_pct, starts_at, ends_at")
    .lte("starts_at", iso)
    .gt("ends_at", iso);
  if (error) throw new Error(`Could not load promos: ${error.message}`);
  return activeDiscounts((data ?? []) as Promo[], now);
}

/**
 * The signed-in vendor's products for the catalogue grid, newest first, with
 * the deal price where a promo is running now. Two queries: products (with
 * the category name and photos embedded) and the promos running now. Row-level security
 * limits both to this vendor.
 */
export async function listCatalogue(
  filters: CatalogueFilters,
): Promise<{ products: CatalogueProduct[]; truncated: boolean }> {
  const supabase = await createClient(); // awaits io() first, so the clock read below is request-time
  const now = new Date();

  let query = supabase
    .from("products")
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(CATALOGUE_LIMIT + 1);

  if (filters.q) query = query.ilike("name", `%${escapeLike(filters.q)}%`);
  if (filters.category) query = query.eq("category_id", filters.category);
  if (filters.status === "active") query = query.eq("status", "active").gt("stock", 0);
  if (filters.status === "hidden") query = query.eq("status", "hidden");
  if (filters.status === "sold_out") {
    query = query.neq("status", "hidden").or("status.eq.sold_out,stock.eq.0");
  }

  const [productsResult, discounts] = await Promise.all([query, loadDiscounts(supabase, now)]);
  if (productsResult.error) throw new Error(`Could not load products: ${productsResult.error.message}`);

  const rows = (productsResult.data ?? []) as unknown as Row[];
  const products = rows.slice(0, CATALOGUE_LIMIT).map((row) => fromRow(row, discounts));
  return { products, truncated: rows.length > CATALOGUE_LIMIT };
}

export type ProductDetails = CatalogueProduct & {
  description: string;
  sizes: string[];
  colours: string[];
  /** Every photo path, main photo first. */
  photos: string[];
  details: { label: string; value: string }[];
};

/** One of the signed-in vendor's products with its photos and details, or null. */
export async function loadProduct(id: string): Promise<ProductDetails | null> {
  if (!UUID.test(id)) return null;
  const supabase = await createClient();
  const now = new Date();
  const [{ data, error }, discounts] = await Promise.all([
    supabase
      .from("products")
      .select(`${COLUMNS}, description, sizes, colours, product_details(label, value, sort_order)`)
      .eq("id", id)
      .maybeSingle(),
    loadDiscounts(supabase, now),
  ]);
  if (error) throw new Error(`Could not load the product: ${error.message}`);
  if (!data) return null;
  const row = data as unknown as Row & {
    description: string | null;
    sizes: string[];
    colours: string[];
    product_details: { label: string; value: string; sort_order: number }[] | null;
  };
  return {
    ...fromRow(row, discounts),
    description: row.description ?? "",
    sizes: row.sizes,
    colours: row.colours,
    photos: productPhotoPaths(row.product_photos, row.photo_path),
    details: [...(row.product_details ?? [])]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(({ label, value }) => ({ label, value })),
  };
}

/**
 * The name and category name of every product of the signed-in vendor, hidden
 * ones too, so an import can tell what is already there. Read in pages,
 * because Supabase returns at most 1,000 rows at a time.
 */
export async function listProductKeys(): Promise<{ name: string; category: string }[]> {
  const supabase = await createClient();
  const page = 1000;
  const keys: { name: string; category: string }[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from("products")
      .select("name, categories(name)")
      .order("id")
      .range(from, from + page - 1);
    if (error) throw new Error(`Could not load products: ${error.message}`);
    const rows = (data ?? []) as unknown as { name: string; categories: { name: string } | null }[];
    keys.push(...rows.map((row) => ({ name: row.name, category: row.categories?.name ?? "" })));
    if (rows.length < page) return keys;
  }
}

/**
 * Fixed-price products per category: the ones a promo lowers. Same rule as
 * withDeal in lib/catalogue.ts.
 */
export async function countFixedPriceProducts(): Promise<Map<string, number>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, products(count)")
    .eq("products.price_mode", "fixed");
  if (error) throw new Error(`Could not count products: ${error.message}`);
  const rows = (data ?? []) as unknown as { id: string; products: { count: number }[] | null }[];
  return new Map(rows.map((row) => [row.id, row.products?.[0]?.count ?? 0]));
}
