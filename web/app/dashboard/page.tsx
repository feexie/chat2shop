import { Suspense } from "react";
import Link from "next/link";
import { requireVendor } from "@/lib/auth";

// Dashboard home. Catalogue, promos, orders and settings arrive in D-06 to D-10.
export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="text-gray-500">Loading your shop…</p>}>
      <Welcome />
    </Suspense>
  );
}

async function Welcome() {
  const vendor = await requireVendor();
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5">
      <h1 className="text-2xl font-bold">Welcome, {vendor.business_name}</h1>
      <p className="text-gray-600">Your shop in {vendor.city} is set up.</p>
      <p className="flex flex-col gap-1">
        <Link href="/dashboard/categories" className="font-semibold text-brand hover:text-brand-dark">
          Set up your categories →
        </Link>
        <Link href="/dashboard/products/new" className="font-semibold text-brand hover:text-brand-dark">
          Add a product →
        </Link>
      </p>
    </section>
  );
}
