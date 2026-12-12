import Link from "next/link";
import { formatNaira } from "@/lib/money";
import {
  CHANNEL_LABELS,
  STATUS_FILTERS,
  orderItemLabel,
  orderRef,
  ordersHref,
  type BadgeTone,
  type OrderFilters,
} from "@/lib/orders";

// Server-rendered: no client JavaScript needed. Filters are links and a GET
// form, so they live in the URL and survive a reload.

const TONES: Record<BadgeTone, string> = {
  ok: "bg-green-100 text-green-800",
  warn: "bg-amber-100 text-amber-800",
  bad: "bg-red-100 text-red-800",
  gray: "bg-gray-100 text-gray-700",
};

export type OrderView = {
  id: string;
  buyerName: string;
  item: { qty: number; productName: string; size: string | null; colour: string | null };
  channel: keyof typeof CHANNEL_LABELS;
  amountKobo: number;
  badge: { label: string; tone: BadgeTone };
  whenLabel: string;
};

export function StatusChips({ filters }: { filters: OrderFilters }) {
  return (
    <nav aria-label="Order status" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <ul className="flex w-max gap-1.5">
        {STATUS_FILTERS.map((option) => {
          const active = filters.status === option.value;
          return (
            <li key={option.value}>
              <Link
                href={ordersHref(filters, { status: option.value })}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold ${
                  active ? "bg-ink text-white" : "border border-line bg-white text-ink hover:bg-cream"
                }`}
              >
                {option.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function OrderList({ orders }: { orders: OrderView[] }) {
  return (
    <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-white px-4">
      {orders.map((order) => (
        <li key={order.id} className="flex items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.95rem] font-semibold">
              {orderRef(order.id)} · {order.buyerName}
            </p>
            <p className="text-sm text-gray-500">
              <span className="break-words">{orderItemLabel(order.item)}</span> · {CHANNEL_LABELS[order.channel]}
            </p>
            <p className="text-xs text-gray-500">{order.whenLabel}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 text-right">
            <span className="font-bold">{formatNaira(order.amountKobo)}</span>
            <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${TONES[order.badge.tone]}`}>
              {order.badge.label}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}
