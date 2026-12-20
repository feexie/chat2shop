import { Suspense } from "react";
import Link from "next/link";
import { FormMessage } from "@/components/form";
import { requireVendor } from "@/lib/auth";
import { loadProduct } from "@/lib/products";
import { supabaseEnv } from "@/lib/supabase/env";
import { ProductGone } from "../product-gone";
import { ProductView } from "../product-view";

type Props = PageProps<"/dashboard/products/[id]">;

export default function ProductPage({ params, searchParams }: Props) {
  return (
    <div className="flex flex-col gap-5">
      <Link href="/dashboard/products" className="text-sm font-semibold text-brand hover:text-brand-dark">
        All products
      </Link>
      <Suspense fallback={<p className="text-gray-500">Loading product…</p>}>
        <Product params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Product({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  await requireVendor();
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);
  const product = await loadProduct(id);
  if (!product) return <ProductGone />;
  return (
    <>
      {saved && <FormMessage tone="info">Saved.</FormMessage>}
      <ProductView product={product} supabaseUrl={supabaseEnv().url} />
    </>
  );
}
