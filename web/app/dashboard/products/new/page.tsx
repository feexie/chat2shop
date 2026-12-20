import { Suspense } from "react";
import Link from "next/link";
import { requireVendor } from "@/lib/auth";
import { listCategories } from "@/lib/categories";
import type { PricePeriod } from "@/lib/industry-templates";
import { publicPhotoUrl, thumbPathFor } from "@/lib/photos";
import { priceLabel } from "@/lib/price";
import { supabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { ProductForm } from "../product-form";

export default function NewProductPage({ searchParams }: PageProps<"/dashboard/products/new">) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Add a product</h1>
        <p className="text-gray-600">Start with a clear photo. Your assistant only sells what is here.</p>
      </div>
      <Suspense fallback={<p className="text-gray-500">Loading…</p>}>
        <NewProduct searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewProduct({
  searchParams,
}: {
  searchParams: PageProps<"/dashboard/products/new">["searchParams"];
}) {
  const vendor = await requireVendor();
  const { added } = await searchParams;
  const addedId = typeof added === "string" ? added : undefined;
  const [categories, saved] = await Promise.all([
    listCategories(),
    addedId ? loadSaved(addedId) : Promise.resolve(null),
  ]);

  if (categories.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-line bg-white px-5 py-8 text-center">
        <p className="font-semibold">Add a category first</p>
        <p className="mt-1 text-sm text-gray-600">Every product belongs to a category, such as Gowns or Shoes.</p>
        <Link
          href="/dashboard/categories"
          className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-brand px-4 font-semibold text-white hover:bg-brand-dark"
        >
          Go to Categories
        </Link>
      </div>
    );
  }

  return (
    <>
      {saved && <SavedCard product={saved} />}
      <div className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        {/* key: a fresh, empty form after each save */}
        <ProductForm
          key={addedId ?? "new"}
          vendorId={vendor.id}
          industry={vendor.industry}
          supabaseUrl={supabaseEnv().url}
          categories={categories.map(({ id, name }) => ({ id, name }))}
        />
      </div>
    </>
  );
}

type Saved = {
  name: string;
  price_kobo: number | null;
  price_period: PricePeriod | null;
  negotiable: boolean;
  stock: number;
  photo_path: string | null;
};

// The product just saved, read back through row-level security.
async function loadSaved(id: string): Promise<Saved | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("products")
    .select("name, price_kobo, price_period, negotiable, stock, photo_path")
    .eq("id", id)
    .maybeSingle();
  return data;
}

function SavedCard({ product }: { product: Saved }) {
  const { url } = supabaseEnv();
  return (
    <section
      role="status"
      className="flex items-center gap-4 rounded-2xl border border-accent/30 bg-[#E6F4F1] p-4"
    >
      {product.photo_path && (
        // eslint-disable-next-line @next/next/no-img-element -- already-resized thumbnail from public Storage; next/image would add Vercel image quota for no gain
        <img
          src={publicPhotoUrl(url, thumbPathFor(product.photo_path))}
          alt=""
          width={64}
          height={64}
          className="size-16 shrink-0 rounded-xl object-cover"
        />
      )}
      <div className="min-w-0">
        <p className="font-semibold text-accent">Saved</p>
        <p className="truncate font-semibold">{product.name}</p>
        <p className="text-sm text-gray-700">
          {priceLabel(product.price_kobo, product.price_period)}
          {product.negotiable && " · Negotiable"} · {product.stock} in stock
        </p>
        <Link href="/dashboard/products" className="text-sm font-semibold text-brand hover:text-brand-dark">
          See all products
        </Link>
      </div>
    </section>
  );
}
