// Nigeria time, shared by every page that shows or takes a date.
// Nigeria is on WAT (UTC+1) all year, with no daylight saving, so a fixed
// +01:00 offset is exact. The database stores UTC (timestamptz).

export const LAGOS_OFFSET_MS = 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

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

/** Midnight Nigeria time at the start of the day `daysAgo` days before `now`'s day. */
export function startOfLagosDay(now: Date, daysAgo = 0): Date {
  const shifted = now.getTime() + LAGOS_OFFSET_MS;
  const midnight = Math.floor(shifted / DAY_MS) * DAY_MS - daysAgo * DAY_MS;
  return new Date(midnight - LAGOS_OFFSET_MS);
}
