import { Suspense } from "react";
import Link from "next/link";
import { requireVendor } from "@/lib/auth";
import { listCategories } from "@/lib/categories";
import { countFixedPriceProducts } from "@/lib/products";
import { listCurrentPromos } from "@/lib/promo-list";
import { promoState } from "@/lib/promos";
import { formatLagos, toLagosInput } from "@/lib/time";
import { NewPromoForm, PromoList, type PromoView } from "./promo-forms";

export default function PromosPage() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Promos</h1>
        <p className="text-gray-600">
          One discount per category at a time. Buyers see the deal price only while it runs.
        </p>
      </div>
      <Suspense fallback={<p className="text-gray-500">Loading promos…</p>}>
        <Promos />
      </Suspense>
    </div>
  );
}

async function Promos() {
  await requireVendor(); // its Supabase client awaits io(), so reading the clock below is request-time
  const now = new Date();
  const [categories, promos, counts] = await Promise.all([
    listCategories(),
    listCurrentPromos(now),
    countFixedPriceProducts(),
  ]);

  const views: PromoView[] = [];
  for (const promo of promos) {
    const state = promoState(promo, now);
    if (state === "ended") continue;
    views.push({
      id: promo.id,
      categoryId: promo.category_id,
      categoryName: promo.categoryName,
      discountPct: promo.discount_pct,
      state,
      startsLabel: formatLagos(new Date(promo.starts_at), now),
      endsLabel: formatLagos(new Date(promo.ends_at), now),
      productCount: counts.get(promo.category_id) ?? 0,
    });
  }

  return (
    <>
      <div className="rounded-2xl border border-line bg-white p-4">
        {categories.length === 0 ? (
          <p className="text-sm text-gray-600">
            Promos apply to a whole category.{" "}
            <Link href="/dashboard/categories" className="font-semibold text-brand">
              Add a category first
            </Link>
            .
          </p>
        ) : (
          <NewPromoForm
            categories={categories.map(({ id, name }) => ({ id, name }))}
            defaultStart={toLagosInput(now)}
          />
        )}
      </div>
      <PromoList
        title="Running now"
        promos={views.filter((v) => v.state === "active")}
        empty="No promo is running."
      />
      <PromoList
        title="Scheduled"
        promos={views.filter((v) => v.state === "scheduled")}
        empty="Nothing scheduled."
      />
    </>
  );
}
