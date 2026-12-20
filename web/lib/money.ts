// Shared money helpers. Every naira amount shown in web/ must go through
// formatNaira, and every deal price must come from dealPriceKobo.
//
// Money is always integer kobo (₦1 = 100 kobo). These functions use integer
// maths only (BigInt inside), never floating point, so the Python copy in
// api/app/money.py can give exactly the same results. The shared cases in
// docs/money_cases.json are the contract both sides are tested against.
//
// tests/money.test.ts checks this file against those cases, and
// tests/money-guard.test.ts fails if any other file in web/ formats money itself.

const KOBO_PER_NAIRA = 100n;

/** The naira sign, for input prefixes. Amounts themselves go through formatNaira. */
export const NAIRA_SIGN = "₦";

/** Largest discount a promo may have (matches the promos table check). */
export const MAX_DISCOUNT_PCT = 90;

function assertKobo(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a whole number of kobo, got ${value}`);
  }
}

/**
 * Format kobo for display: 2400000 -> "₦24,000".
 *
 * Kobo are shown only when there are some: 2400050 -> "₦24,000.50".
 * Negative amounts get a leading minus: -150000 -> "-₦1,500".
 * Digits are grouped by hand rather than with Intl, so the output is the
 * same in every browser, in Node and in Python.
 */
export function formatNaira(kobo: number): string {
  assertKobo(kobo, "kobo");
  const sign = kobo < 0 ? "-" : "";
  const abs = BigInt(Math.abs(kobo));
  const naira = (abs / KOBO_PER_NAIRA).toString();
  const rest = abs % KOBO_PER_NAIRA;
  const grouped = naira.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const koboPart = rest === 0n ? "" : `.${rest.toString().padStart(2, "0")}`;
  return `${sign}₦${grouped}${koboPart}`;
}

// Round numerator / denominator down to a multiple of `step`. All values
// are positive BigInts, so this is exact (BigInt division truncates).
function roundDown(numerator: bigint, denominator: bigint, step: bigint): bigint {
  return (numerator / (denominator * step)) * step;
}

/**
 * Price after a percentage discount, in kobo.
 *
 * Rounding rule (keep identical to api/app/money.py):
 * 1. The exact price is priceKobo * (100 - discountPct) / 100.
 * 2. Round it DOWN to a multiple of ₦50 (5,000 kobo), so the buyer never
 *    pays more than the advertised discount.
 *    Example: ₦24,000 at 15% off is ₦20,400 exactly, so it stays ₦20,400.
 *    ₦12,345 at 10% off is ₦11,110.50, which becomes ₦11,100.
 *    ₦1,250 at 10% off is ₦1,125, which becomes ₦1,100.
 * 3. A deal price is never free. If rounding down to ₦50 gives ₦0 (only
 *    when the exact deal price is under ₦50), round down to ₦1 instead. If
 *    that is still ₦0, round down to the kobo, with a minimum of 1 kobo.
 *    Example: ₦20 at 50% off is ₦10, which stays ₦10.
 *    Rounding down never reaches the original price, because any discount
 *    of 1% or more puts the exact price below it (the 1-kobo minimum aside).
 *
 * A discount of 0 means no promo and returns the price unchanged.
 * Discounts must be whole numbers from 0 to 90; anything else throws.
 */
export function dealPriceKobo(priceKobo: number, discountPct: number): number {
  assertKobo(priceKobo, "priceKobo");
  if (priceKobo < 0) {
    throw new RangeError(`priceKobo must not be negative, got ${priceKobo}`);
  }
  if (
    !Number.isInteger(discountPct) ||
    discountPct < 0 ||
    discountPct > MAX_DISCOUNT_PCT
  ) {
    throw new RangeError(
      `discountPct must be a whole number from 0 to ${MAX_DISCOUNT_PCT}, got ${discountPct}`,
    );
  }
  if (discountPct === 0 || priceKobo === 0) return priceKobo;

  const numerator = BigInt(priceKobo) * BigInt(100 - discountPct);
  const denominator = 100n;

  for (const step of [5000n, 100n, 1n]) {
    const rounded = roundDown(numerator, denominator, step);
    if (rounded > 0n) return Number(rounded);
  }
  return 1;
}

/**
 * Read a naira amount typed by a vendor and return kobo, or null if it is
 * not a clear amount. String maths only, no floating point.
 *
 * Accepts: "24000", "24,000", "24 000", "₦24,000", "N24000", "24000.5"
 * (₦24,000.50) and "24000.05". Commas must group thousands correctly.
 * Rejects: "", "24k", "-500", "24,00", "24000.123", "1e5" and more than
 * 13 naira digits. Zero is returned as 0; callers decide if it is allowed.
 */
export function parseNairaToKobo(input: string): number | null {
  let text = input.replace(/\s+/g, "");
  if (text.startsWith(NAIRA_SIGN)) text = text.slice(NAIRA_SIGN.length);
  else if (/^n/i.test(text)) text = text.slice(1);

  const match = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;

  const naira = match[1].replace(/,/g, "").replace(/^0+(?=\d)/, "");
  if (naira.length > 13) return null;
  const kobo = (match[2] ?? "").padEnd(2, "0");
  return Number(naira) * 100 + Number(kobo);
}

/**
 * parseNairaToKobo, plus the short forms vendors write in a spreadsheet:
 * "15k" (15,000 naira) and "1.5m" (1,500,000 naira). String maths only.
 * Returns null if it is not a clear amount or has parts of a kobo.
 * Callers must show the amount that was read, so the vendor can check it.
 */
export function parseShorthandNairaToKobo(input: string): number | null {
  const short = /^(?:₦|n)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?([km])$/i.exec(input.replace(/\s+/g, ""));
  if (!short) return parseNairaToKobo(input);
  const zeros = short[3].toLowerCase() === "k" ? 5 : 8; // kobo in a thousand and in a million naira
  const fraction = short[2] ?? "";
  if (fraction.length > zeros) return null;
  const digits = (short[1].replace(/,/g, "") + fraction.padEnd(zeros, "0")).replace(/^0+(?=\d)/, "");
  return digits.length > 15 ? null : Number(digits);
}

/**
 * Kobo as the plain number a vendor would type into a price field, so an
 * edit form can be pre-filled: 2400000 -> "24000", 2400050 -> "24000.50".
 * parseNairaToKobo(koboToNairaInput(k)) === k for every valid amount.
 */
export function koboToNairaInput(kobo: number): string {
  assertKobo(kobo, "kobo");
  if (kobo < 0) throw new RangeError(`kobo must not be negative, got ${kobo}`);
  const naira = BigInt(kobo) / KOBO_PER_NAIRA;
  const rest = BigInt(kobo) % KOBO_PER_NAIRA;
  return rest === 0n ? naira.toString() : `${naira}.${rest.toString().padStart(2, "0")}`;
}
