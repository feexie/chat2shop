import { Suspense } from "react";
import { Wordmark } from "@/components/wordmark";
import { requireVendor } from "@/lib/auth";
import { signOut } from "@/app/auth/actions";

// Placeholder home for signed-in vendors. Catalogue, promos, orders and
// settings arrive in D-05 to D-10.
export default function DashboardPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-10">
      <header className="flex items-center justify-between gap-4">
        <Wordmark />
        <form action={signOut}>
          <button
            type="submit"
            className="rounded-xl border border-line bg-white px-3.5 py-2 text-sm font-semibold hover:bg-cream"
          >
            Sign out
          </button>
        </form>
      </header>
      <Suspense fallback={<p className="text-gray-500">Loading your shop…</p>}>
        <Welcome />
      </Suspense>
    </main>
  );
}

async function Welcome() {
  const vendor = await requireVendor();
  return (
    <section className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5">
      <h1 className="text-2xl font-bold">Welcome, {vendor.business_name}</h1>
      <p className="text-gray-600">
        Your shop in {vendor.city} is set up. Adding products comes next.
      </p>
    </section>
  );
}
