import "server-only";
import { createClient } from "@/lib/supabase/server";
import { dateFrom, type Channel, type OrderFilters, type OrderStatus } from "@/lib/orders";

/** Enough for the pilot; paging comes when a vendor needs more. */
export const ORDERS_LIMIT = 200;

export type OrderRow = {
  id: string;
  created_at: string;
  status: OrderStatus;
  qty: number;
  size: string | null;
  colour: string | null;
  amount_kobo: number;
  gateway: string | null;
  hold_expires_at: string | null;
  productName: string;
  buyerName: string;
  channel: Channel;
  flagged: boolean;
};

type Row = Omit<OrderRow, "productName" | "buyerName" | "channel" | "flagged"> & {
  products: { name: string } | null;
  buyers: { display_name: string | null; channel: Channel } | null;
  alerts: { kind: string }[] | null;
};

/**
 * The signed-in vendor's orders, newest first. Orders are read-only here:
 * only api/ writes them (RLS policy orders_select_own). "Flagged" means an
 * unconfirmed_claim alert exists for an order that is not paid.
 */
export async function listOrders(
  filters: OrderFilters,
  now: Date,
): Promise<{ orders: OrderRow[]; truncated: boolean }> {
  const supabase = await createClient();
  const flaggedOnly = filters.status === "flagged";
  const buyers = filters.channel ? "buyers!inner(display_name, channel)" : "buyers(display_name, channel)";
  const alerts = flaggedOnly ? "alerts!inner(kind)" : "alerts(kind)";

  let query = supabase
    .from("orders")
    .select(
      `id, created_at, status, qty, size, colour, amount_kobo, gateway, hold_expires_at, products(name), ${buyers}, ${alerts}`,
    )
    .order("created_at", { ascending: false })
    .limit(ORDERS_LIMIT + 1);

  if (filters.status === "paid") query = query.eq("status", "paid");
  if (filters.status === "awaiting") query = query.in("status", ["held", "awaiting_payment"]);
  if (filters.status === "closed") query = query.in("status", ["cancelled", "expired"]);
  if (flaggedOnly) query = query.in("status", ["held", "awaiting_payment"]).eq("alerts.kind", "unconfirmed_claim");
  if (filters.channel) query = query.eq("buyers.channel", filters.channel);
  const from = dateFrom(filters.date, now);
  if (from) query = query.gte("created_at", from.toISOString());

  const { data, error } = await query;
  if (error) throw new Error(`Could not load orders: ${error.message}`);
  const rows = (data ?? []) as unknown as Row[];
  const orders = rows.slice(0, ORDERS_LIMIT).map(({ products, buyers: buyer, alerts: found, ...row }) => ({
    ...row,
    productName: products?.name ?? "Removed product",
    buyerName: buyer?.display_name?.trim() || "Buyer",
    channel: buyer?.channel ?? "whatsapp",
    flagged: (found ?? []).some((alert) => alert.kind === "unconfirmed_claim"),
  }));
  return { orders, truncated: rows.length > ORDERS_LIMIT };
}
