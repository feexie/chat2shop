import { Suspense } from "react";
import Link from "next/link";
import { requireVendor } from "@/lib/auth";
import { parseCatalogueFilters } from "@/lib/catalogue";
import { listCategories } from "@/lib/categories";
import { CATALOGUE_LIMIT, listCatalogue } from "@/lib/products";
import { supabaseEnv } from "@/lib/supabase/env";
import { CatalogueFilterBar } from "./catalogue-filters";
import { CatalogueGrid } from "./product-card";

export default function ProductsPage({ searchParams }: PageProps<"/dashboard/products">) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">Products</h1>
          <p className="text-gray-600">Everything your assistant can sell.</p>
        </div>
        <Link
          href="/dashboard/products/new"
          className="inline-flex min-h-11 shrink-0 items-center rounded-xl bg-brand px-4 font-semibold text-white hover:bg-brand-dark"
        >
          Add product
        </Link>
      </div>
      <Link
        href="/dashboard/products/import"
        className="inline-flex min-h-11 items-center self-start font-semibold text-brand hover:text-brand-dark"
      >
        Import from Excel
      </Link>
      <Suspense fallback={<p className="text-gray-500">Loading products…</p>}>
        <Catalogue searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Catalogue({ searchParams }: { searchParams: PageProps<"/dashboard/products">["searchParams"] }) {
  await requireVendor();
  const filters = parseCatalogueFilters(await searchParams);
  const [{ products, truncated }, categories] = await Promise.all([
    listCatalogue(filters),
    listCategories(),
  ]);
  const filtering = Boolean(filters.q || filters.category || filters.status);
  const { url } = supabaseEnv();

  return (
    <>
      <CatalogueFilterBar
        filters={filters}
        categories={categories.map(({ id, name }) => ({ id, name }))}
      />
      {products.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-white px-5 py-8 text-center">
          {filtering ? (
            <>
              <p className="font-semibold">No products match</p>
              <p className="mt-1 text-sm text-gray-600">Try another name, or clear the filters.</p>
              <Link href="/dashboard/products" className="mt-3 inline-block font-semibold text-brand">
                Clear filters
              </Link>
            </>
          ) : (
            <>
              <p className="font-semibold">No products yet</p>
              <p className="mt-1 text-sm text-gray-600">Add your first product with a photo, or import many from Excel.</p>
            </>
          )}
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-500" aria-live="polite">
            {products.length} {products.length === 1 ? "product" : "products"}
            {truncated && ` (showing the newest ${CATALOGUE_LIMIT}; search or filter to find others)`}
          </p>
          <CatalogueGrid products={products} supabaseUrl={url} />
        </>
      )}
    </>
  );
}
