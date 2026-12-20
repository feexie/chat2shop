import { Suspense } from "react";
import Link from "next/link";
import { requireVendor } from "@/lib/auth";
import { listCategories } from "@/lib/categories";
import { loadProduct } from "@/lib/products";
import { supabaseEnv } from "@/lib/supabase/env";
import { ProductForm } from "../../product-form";
import { ProductGone } from "../../product-gone";

type Props = PageProps<"/dashboard/products/[id]/edit">;

export default function EditProductPage({ params }: Props) {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-2xl font-bold">Edit product</h1>
      <Suspense fallback={<p className="text-gray-500">Loading product…</p>}>
        <EditProduct params={params} />
      </Suspense>
    </div>
  );
}

async function EditProduct({ params }: Pick<Props, "params">) {
  const vendor = await requireVendor();
  const { id } = await params;
  const [product, categories] = await Promise.all([loadProduct(id), listCategories()]);
  if (!product) return <ProductGone />;
  return (
    <>
      <div className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        <ProductForm
          vendorId={vendor.id}
          industry={vendor.industry}
          categories={categories.map((category) => ({ id: category.id, name: category.name }))}
          supabaseUrl={supabaseEnv().url}
          product={product}
        />
      </div>
      <Link
        href={`/dashboard/products/${product.id}`}
        className="text-center text-sm font-semibold text-brand hover:text-brand-dark"
      >
        Cancel and keep it as it was
      </Link>
    </>
  );
}
