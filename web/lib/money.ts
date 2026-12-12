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

// Round numerator / denominator to the nearest multiple of `step`, with
// halves going up. All values are positive BigInts, so this is exact.
function roundHalfUp(numerator: bigint, denominator: bigint, step: bigint): bigint {
  const unit = denominator * step;
  return ((numerator * 2n + unit) / (unit * 2n)) * step;
}

/**
 * Price after a percentage discount, in kobo.
 *
 * Rounding rule (keep identical to api/app/money.py):
 * 1. The exact price is priceKobo * (100 - discountPct) / 100.
 * 2. Round it to the nearest ₦50 (5,000 kobo); exact halves round up.
 *    Example: ₦24,000 at 15% off is ₦20,400 exactly, so it stays ₦20,400.
 *    ₦12,345 at 10% off is ₦11,110.50, which rounds to ₦11,100.
 * 3. A deal price must be above ₦0 and below the original price. If the
 *    ₦50 rounding breaks that, use the nearest ₦1 instead. If that still
 *    breaks it, use the nearest kobo, kept between 1 kobo and the original.
 *    This only happens for prices of ₦2,500 or less: ₦1,000 at 1% off is
 *    ₦990, which would round up to the full ₦1,000, so it stays ₦990.
 *    Above ₦2,500, 1% is more than ₦25, so the ₦50 rounding always works.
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

  const price = BigInt(priceKobo);
  const numerator = price * BigInt(100 - discountPct);
  const denominator = 100n;

  for (const step of [5000n, 100n]) {
    const rounded = roundHalfUp(numerator, denominator, step);
    if (rounded > 0n && rounded < price) return Number(rounded);
  }

  const toKobo = roundHalfUp(numerator, denominator, 1n);
  const clamped = toKobo < 1n ? 1n : toKobo > price ? price : toKobo;
  return Number(clamped);
}
