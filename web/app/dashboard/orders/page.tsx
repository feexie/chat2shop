import { Suspense } from "react";
import Link from "next/link";
import { requireVendor } from "@/lib/auth";
import { ORDERS_LIMIT, listOrders } from "@/lib/order-list";
import { CHANNEL_LABELS, DATE_FILTERS, orderBadge, parseOrderFilters } from "@/lib/orders";
import { formatLagos } from "@/lib/time";
import { inputClass } from "@/components/form";
import { OrderList, StatusChips, type OrderView } from "./order-list";

export default function OrdersPage({ searchParams }: PageProps<"/dashboard/orders">) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Orders</h1>
        <p className="text-gray-600">Every payment is verified with your payment gateway before an order shows as paid.</p>
      </div>
      <Suspense fallback={<p className="text-gray-500">Loading orders…</p>}>
        <Orders searchParams={searchParams} />
      </Suspense>
      <p className="text-xs text-gray-500">
        Money settles straight into your own payment account. Chat2Shop never holds it.
      </p>
    </div>
  );
}

async function Orders({ searchParams }: { searchParams: PageProps<"/dashboard/orders">["searchParams"] }) {
  await requireVendor(); // its Supabase client awaits io(), so reading the clock below is request-time
  const filters = parseOrderFilters(await searchParams);
  const now = new Date();
  const { orders, truncated } = await listOrders(filters, now);
  const filtering = Boolean(filters.status || filters.date || filters.channel);

  const views: OrderView[] = orders.map((order) => ({
    id: order.id,
    buyerName: order.buyerName,
    item: { qty: order.qty, productName: order.productName, size: order.size, colour: order.colour },
    channel: order.channel,
    amountKobo: order.amount_kobo,
    badge: orderBadge(order, now),
    whenLabel: formatLagos(new Date(order.created_at), now),
  }));

  return (
    <>
      <StatusChips filters={filters} />
      {/* Date and channel: a GET form that keeps the status chip. */}
      <form method="get" action="/dashboard/orders" className="flex gap-2">
        {filters.status && <input type="hidden" name="status" value={filters.status} />}
        <label htmlFor="date" className="sr-only">
          Date
        </label>
        <select id="date" name="date" defaultValue={filters.date} className={`${inputClass} min-w-0 flex-1 py-2.5`}>
          {DATE_FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <label htmlFor="channel" className="sr-only">
          Channel
        </label>
        <select
          id="channel"
          name="channel"
          defaultValue={filters.channel}
          className={`${inputClass} min-w-0 flex-1 py-2.5`}
        >
          <option value="">All channels</option>
          {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="min-h-11 shrink-0 rounded-xl border border-line bg-white px-4 text-sm font-semibold hover:bg-cream"
        >
          Apply
        </button>
      </form>

      {views.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-white px-5 py-8 text-center">
          {filtering ? (
            <>
              <p className="font-semibold">No orders match</p>
              <p className="mt-1 text-sm text-gray-600">Try another status, date or channel.</p>
              <Link href="/dashboard/orders" className="mt-3 inline-block font-semibold text-brand">
                Show all orders
              </Link>
            </>
          ) : (
            <>
              <p className="font-semibold">No orders yet</p>
              <p className="mt-1 text-sm text-gray-600">
                When a buyer orders in chat, it shows here. It moves to Paid only when your payment gateway
                confirms the money.
              </p>
            </>
          )}
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-500" aria-live="polite">
            {views.length} {views.length === 1 ? "order" : "orders"}
            {truncated && ` (showing the newest ${ORDERS_LIMIT}; filter to find older ones)`}
          </p>
          <OrderList orders={views} />
        </>
      )}
    </>
  );
}
