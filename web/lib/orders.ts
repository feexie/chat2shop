// Order list rules shared by the server query, the page and the tests.
// No server-only imports: safe in the browser too.

import { MINUTE_MS, startOfLagosDay } from "@/lib/time";

export type OrderStatus = "held" | "awaiting_payment" | "paid" | "cancelled" | "expired";
export type Channel = "whatsapp" | "instagram" | "messenger";

export const CHANNEL_LABELS: Record<Channel, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Facebook",
};

/** Status chips, as in the prototype. "Flagged": the buyer said they paid but no payment came. */
export const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "paid", label: "Paid" },
  { value: "awaiting", label: "Awaiting" },
  { value: "flagged", label: "Flagged" },
  { value: "closed", label: "Cancelled or expired" },
] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number]["value"];

export const DATE_FILTERS = [
  { value: "", label: "Any date" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
] as const;
export type DateFilter = (typeof DATE_FILTERS)[number]["value"];

export type OrderFilters = { status: StatusFilter; date: DateFilter; channel: "" | Channel };

type Params = Record<string, string | string[] | undefined>;

/** Read ?status=&date=&channel= safely; anything unexpected is ignored. */
export function parseOrderFilters(params: Params): OrderFilters {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const pick = <T extends string>(allowed: readonly T[], raw: string): T | "" =>
    allowed.find((value) => value === raw) ?? "";
  return {
    status: pick(STATUS_FILTERS.map((f) => f.value).filter(Boolean), first(params.status)) as StatusFilter,
    date: pick(DATE_FILTERS.map((f) => f.value).filter(Boolean), first(params.date)) as DateFilter,
    channel: pick(Object.keys(CHANNEL_LABELS) as Channel[], first(params.channel)),
  };
}

/** The URL for these filters with one changed (empty values are left out). */
export function ordersHref(filters: OrderFilters, change: Partial<OrderFilters>): string {
  const merged = { ...filters, ...change };
  const query = new URLSearchParams();
  for (const key of ["status", "date", "channel"] as const) if (merged[key]) query.set(key, merged[key]);
  const text = query.toString();
  return text ? `/dashboard/orders?${text}` : "/dashboard/orders";
}

/** Earliest created_at for the date filter, counted in Nigeria days; null for any date. */
export function dateFrom(filter: DateFilter, now: Date): Date | null {
  if (filter === "today") return startOfLagosDay(now);
  if (filter === "7d") return startOfLagosDay(now, 6);
  if (filter === "30d") return startOfLagosDay(now, 29);
  return null;
}

export type BadgeTone = "ok" | "warn" | "bad" | "gray";

/**
 * The badge for one order. Paid always wins: only the gateway's confirmation
 * sets status 'paid'. A buyer's "I don pay" without a payment is flagged.
 */
export function orderBadge(
  order: { status: OrderStatus; gateway: string | null; hold_expires_at: string | null; flagged: boolean },
  now: Date,
): { label: string; tone: BadgeTone } {
  if (order.status === "paid") {
    return { label: order.gateway === "opay" ? "Verified by OPay" : "Paid", tone: "ok" };
  }
  if (order.status === "cancelled") return { label: "Cancelled", tone: "gray" };
  if (order.status === "expired") return { label: "Hold expired", tone: "gray" };
  if (order.flagged) return { label: "Claimed, not paid", tone: "bad" };
  if (order.status === "awaiting_payment") return { label: "Awaiting payment", tone: "warn" };
  // held
  if (order.hold_expires_at) {
    const minutes = Math.ceil((Date.parse(order.hold_expires_at) - now.getTime()) / MINUTE_MS);
    return { label: minutes > 0 ? `Held · ${minutes} min` : "Held · ending", tone: "warn" };
  }
  return { label: "Held", tone: "warn" };
}

/** "4 × Classic Loafer (43, black)"; quantity only when more than one. */
export function orderItemLabel(order: {
  qty: number;
  productName: string;
  size: string | null;
  colour: string | null;
}): string {
  const options = [order.size, order.colour].filter((v): v is string => Boolean(v && v.trim()));
  const name = options.length ? `${order.productName} (${options.join(", ")})` : order.productName;
  return order.qty > 1 ? `${order.qty} × ${name}` : name;
}

/** Short reference for an order, from its id: "#3F9A2C". */
export function orderRef(id: string): string {
  return `#${id.replace(/-/g, "").slice(-6).toUpperCase()}`;
}
