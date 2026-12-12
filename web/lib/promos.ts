// Promo rules shared by the server actions, the page and the tests.
// No server-only imports: safe in the browser too.
//
// Times: vendors type dates in Nigeria time. Nigeria is on WAT (UTC+1) all
// year, with no daylight saving, so a fixed +01:00 offset is exact.

import { MAX_DISCOUNT_PCT } from "@/lib/money";

export const LAGOS_OFFSET_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Longest promo; longer than this is almost always a typo in the year or month. */
export const PROMO_MAX_DAYS = 90;

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** A Date as the value of an <input type="datetime-local">, in Nigeria time. */
export function toLagosInput(date: Date): string {
  return new Date(date.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 16);
}

/**
 * "2026-12-12T10:00" typed in Nigeria time -> the Date it means, or null if it
 * is not a real date and time. (JavaScript would quietly turn 30 February
 * into 2 March, so the result is checked by converting it back.)
 */
export function parseLagosInput(text: string): Date | null {
  const trimmed = text.trim();
  if (!LOCAL.test(trimmed)) return null;
  const ms = Date.parse(`${trimmed}:00+01:00`);
  if (Number.isNaN(ms)) return null;
  const date = new Date(ms);
  return toLagosInput(date) === trimmed ? date : null;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Fri 12 Dec, 10:00" in Nigeria time; the year is added when it is not `now`'s year. */
export function formatLagos(date: Date, now: Date): string {
  const d = new Date(date.getTime() + LAGOS_OFFSET_MS);
  const year = d.getUTCFullYear();
  const nowYear = new Date(now.getTime() + LAGOS_OFFSET_MS).getUTCFullYear();
  const time = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  const day = `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return `${day}${year === nowYear ? "" : ` ${year}`}, ${time}`;
}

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
