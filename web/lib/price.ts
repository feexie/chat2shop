// How a product's price is worded in the dashboard. Amounts come from formatNaira.

import type { PriceMode, PricePeriod } from "@/lib/industry-templates";
import { formatNaira } from "@/lib/money";

/**
 * The amount, the amount with its period ("... a year"), or "Price on request"
 * when there is no price (price_kobo is null only for price_mode on_request).
 */
export function priceLabel(priceKobo: number | null, period: PricePeriod | null): string {
  if (priceKobo === null) return "Price on request";
  return period ? `${formatNaira(priceKobo)} a ${period}` : formatNaira(priceKobo);
}

/** The choices in the product form. */
export const PRICE_MODE_LABELS: Record<PriceMode, string> = {
  fixed: "One price",
  per_period: "Price per night, month or year",
  on_request: "Price on request",
};
