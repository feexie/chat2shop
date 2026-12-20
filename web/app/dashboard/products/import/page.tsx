import { Suspense } from "react";
import Link from "next/link";
import { requireVendor } from "@/lib/auth";
import { listCategories } from "@/lib/categories";
import { templateFor } from "@/lib/industry-templates";
import { listProductKeys } from "@/lib/products";
import { ImportFile } from "./import-file";

export default function ImportProductsPage() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Import products</h1>
        <p className="text-gray-600">Add many products at once from an Excel or CSV file. You check them before anything is saved.</p>
      </div>
      <Suspense fallback={<p className="text-gray-500">Loading…</p>}>
        <ImportProducts />
      </Suspense>
      <Link href="/dashboard/products" className="text-sm font-semibold text-brand hover:text-brand-dark">
        Back to products
      </Link>
    </div>
  );
}

// The preview needs the vendor's own category and product names, read through
// row-level security. Saving is in save-batch.ts.
async function ImportProducts() {
  const vendor = await requireVendor();
  const [categories, products] = await Promise.all([listCategories(), listProductKeys()]);
  return (
    <ImportFile
      vendorId={vendor.id}
      industry={vendor.industry}
      industryLabel={templateFor(vendor.industry).label}
      existing={{ categories: categories.map(({ name }) => name), products }}
    />
  );
}
