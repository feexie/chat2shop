// Promo rules shared by the server actions, the page and the tests.
// No server-only imports: safe in the browser too.
// Times are typed and shown in Nigeria time (lib/time.ts).

import { MAX_DISCOUNT_PCT } from "@/lib/money";
import { DAY_MS, MINUTE_MS, formatLagos, parseLagosInput } from "@/lib/time";

/** Longest promo; longer than this is almost always a typo in the year or month. */
export const PROMO_MAX_DAYS = 90;

export type PromoState = "scheduled" | "active" | "ended";

/** Same half-open range as the database: running while starts_at <= now < ends_at. */
export function promoState(promo: { starts_at: string; ends_at: string }, now: Date): PromoState {
  const at = now.getTime();
  if (at < Date.parse(promo.starts_at)) return "scheduled";
  if (at < Date.parse(promo.ends_at)) return "active";
  return "ended";
}

export type PromoInput = { categoryId: string; discount: string; startsAt: string; endsAt: string };
export type PromoErrors = Partial<Record<keyof PromoInput, string>>;
export type ValidPromo = { categoryId: string; discountPct: number; startsAt: Date; endsAt: Date };

/**
 * Checks a promo from the form. `categoryIds` are the vendor's categories.
 * A start time already past means "start now", so it becomes `now`
 * (rounded down to the minute); the end must be after both.
 */
export function validatePromo(
  input: PromoInput,
  now: Date,
  categoryIds: readonly string[],
): { ok: true; promo: ValidPromo } | { ok: false; errors: PromoErrors } {
  const errors: PromoErrors = {};

  if (!input.categoryId) errors.categoryId = "Choose a category.";
  else if (!categoryIds.includes(input.categoryId)) {
    errors.categoryId = "That category no longer exists. Refresh the page.";
  }

  const discountText = input.discount.trim().replace(/%$/, "").trim();
  const discountPct = Number(discountText);
  if (discountText === "") errors.discount = "Enter the discount.";
  else if (!/^\d+$/.test(discountText) || discountPct < 1 || discountPct > MAX_DISCOUNT_PCT) {
    errors.discount = `Enter a whole number from 1 to ${MAX_DISCOUNT_PCT}, for example 15.`;
  }

  const nowMinute = new Date(Math.floor(now.getTime() / MINUTE_MS) * MINUTE_MS);
  const typedStart = input.startsAt.trim() === "" ? nowMinute : parseLagosInput(input.startsAt);
  if (!typedStart) errors.startsAt = "Enter a real date and time.";
  const startsAt = typedStart && typedStart < nowMinute ? nowMinute : typedStart;

  const endsAt = parseLagosInput(input.endsAt);
  if (input.endsAt.trim() === "") errors.endsAt = "Enter when the promo ends.";
  else if (!endsAt) errors.endsAt = "Enter a real date and time.";
  else if (endsAt <= now) errors.endsAt = "The end time has already passed.";
  else if (startsAt && endsAt <= startsAt) errors.endsAt = "The promo must end after it starts.";
  else if (startsAt && endsAt.getTime() - startsAt.getTime() > PROMO_MAX_DAYS * DAY_MS) {
    errors.endsAt = `A promo can last at most ${PROMO_MAX_DAYS} days. Check the month and year.`;
  }

  if (Object.keys(errors).length > 0 || !startsAt || !endsAt) return { ok: false, errors };
  return { ok: true, promo: { categoryId: input.categoryId, discountPct, startsAt, endsAt } };
}

/** Message for an overlap with another promo in the same category. */
export function overlapMessage(
  categoryName: string,
  other: { starts_at: string; ends_at: string } | null,
  now: Date,
): string {
  const base = `${categoryName || "This category"} already has a promo`;
  if (!other) return `${base} during part of that time. Change the dates, or end the other promo first.`;
  return `${base} from ${formatLagos(new Date(other.starts_at), now)} to ${formatLagos(
    new Date(other.ends_at),
    now,
  )}. Change the dates, or end that promo first.`;
}
