# Progress report

## Date and task
12 December 2026. D-03 Money helpers. D-02 Database schema is now ticked, after Yusuf's run on the real Supabase project (eu-west-3): the migration applied, the seed loaded 8 products, and the RLS check passed.

## Done
- **`web/lib/money.ts`** has the two helpers all money in the dashboard must use:
  - `formatNaira(kobo)`: `2400000` → `₦24,000`. Kobo show only when there are some (`₦24,000.50`). Negatives look like `-₦1,500`. Digits are grouped by hand, not with the browser's locale, so the output is the same on every phone, in Node and in Python.
  - `dealPriceKobo(priceKobo, discountPct)`: the price after a whole-number discount from 0 to 90%. Other discounts, negative prices and fractions of a kobo are rejected with an error.
- **Rounding rule** (written in the code comment and in ARCHITECTURE section 5):
  - Round to the nearest ₦50; exact halves round up. ₦24,000 at 15% off is ₦20,400. ₦12,345 at 10% off is ₦11,110.50, which becomes ₦11,100.
  - A deal price is never ₦0 and never at or above the original price. Only prices of ₦2,500 or less ever hit this. For those, it falls back to the nearest ₦1, then the nearest kobo. For example, ₦1,000 at 1% off is ₦990, not ₦1,000.
  - It uses integer maths only, with no floating point, so the Python copy will match it exactly.
- **`docs/money_cases.json`**: 32 cases that both `web/` and `api/` must pass, plus 8 invalid inputs that both must reject. They cover zero, rounding (including exact halves), 1% and 90% discounts, small prices that need the fallback, and large amounts up to the largest safe integer. I checked every expected value against a separate Python version written with exact fractions; all of them matched.
- **Tests:**
  - All shared cases.
  - Inputs JSON cannot hold (NaN, Infinity).
  - Every discount from 1 to 90% on 11 prices: the result is a whole number of kobo, above zero and below the price.
  - Above ₦2,500 the result is always a multiple of ₦50.
  - A bigger discount never gives a higher price.
- **"All money in the UI uses these helpers" is enforced by a test.** `tests/money-guard.test.ts` fails if any file in `web/app`, `web/components` or `web/lib`, other than `money.ts`, writes `₦`, `NGN`, `toLocaleString`, `Intl.NumberFormat` or `toFixed`. I checked it with a temporary bad file: it failed and named the file and line. The UI has no money on screen yet, so nothing else needed changing.
- `npm test` (50 tests), `npm run lint`, `tsc --noEmit` and `npm run build` all pass.

## Files changed
- `web/lib/money.ts`: new. `formatNaira`, `dealPriceKobo` and `MAX_DISCOUNT_PCT`.
- `web/tests/money.test.ts`: new. Shared cases, invalid inputs and properties.
- `web/tests/money-guard.test.ts`: new. Blocks money formatting outside `lib/money.ts`.
- `docs/money_cases.json`: new. Shared cases for `web/` and `api/`.
- `web/tsconfig.json`: `target` raised from ES2017 to ES2020, so BigInt literals type-check. This changes no build output, and Next.js 16 already supports only newer browsers (Chrome 111+, Safari 16.4+).
- `web/README.md`: new "Money" section.
- `docs/ARCHITECTURE.md`: section 5 states the rounding rule, including the small-price fallback.
- `docs/ROADMAP.md`: D-02 and D-03 ticked.
- `PROGRESS.md`: this report.

## How to test
In PowerShell or the MSYS2 terminal:
```
cd web
npm test
```
Expect `Tests 50 passed`. To see the guard work, create `web/app/probe.ts` containing `` export const p = `₦100`; ``. Run `npm test` and the guard test fails, naming `app/probe.ts:1`. Delete the file afterwards.

## Not done or broken
- **`api/app/money.py` is not written yet**, because `api/` is set up in A-01. When it is added, it must pass `docs/money_cases.json` with pytest. ARCHITECTURE section 5 already asks for this.
- **Variable name for the Supabase key.** You said `web/.env.local` has the "publishable key", but `.env.example` and `web/README.md` call it `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Supabase's newer `sb_publishable_...` keys do the same job. I'll settle the name in D-04, where the app first reads it. I did not open `.env.local`.
## Decisions needed
- **Is the rounding rule right for vendors?** Deal prices round to the nearest ₦50, with halves up. The alternative is always rounding down, so the buyer never pays more than the exact discount. For example, ₦11,125 would become ₦11,100 instead of ₦11,150. Changing it later is cheap (one function and the cases file) until orders store deal prices in Phase 3.
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
D-04 Sign-in and onboarding.
