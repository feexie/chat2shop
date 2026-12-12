# Progress report

## Date and task
12 December 2026. D-08 Promo: ticked after your check. D-09 Orders list: built, waiting for your check before I tick it.

## Done
- **D-08 ticked** in `docs/ROADMAP.md`.
- **New Orders page** (`/dashboard/orders`), with an Orders tab in the dashboard nav (Home, Categories, Products, Orders, Promos).
- **Rows match the prototype's Orders screen.** Each row shows:
  - on the left: `#3F9A2C · Musa` (a short reference from the order id), then the item and channel ("4 × Classic Loafer (43) · WhatsApp"), then the date and time in Nigeria time
  - on the right: the amount, from the stored `amount_kobo` through `formatNaira`, and a status badge
- **Badges** use the prototype's colours:
  - green "Verified by OPay" when paid
  - amber "Held · 22 min" (minutes left on the hold) or "Awaiting payment"
  - red "Claimed, not paid" when the buyer said they paid but no payment came: an `unconfirmed_claim` alert
  - grey "Cancelled" or "Hold expired"
  - Paid always wins: only the gateway's confirmation can set it.
- **Filters:**
  - **Status chips,** as in the prototype: All, Paid, Awaiting, Flagged, and Cancelled or expired.
  - **Date:** Today, Last 7 days or Last 30 days. Days count from midnight Nigeria time.
  - **Channel:** WhatsApp, Instagram, or Facebook (Messenger).
  - All filters live in the URL, and each chip keeps the date and channel you picked.
- **Empty states:**
  - "No orders yet" explains that an order moves to Paid only when your payment gateway confirms the money.
  - With filters, "No orders match" offers "Show all orders".
  - The prototype's footer line is kept: "Money settles straight into your own payment account. Chat2Shop never holds it."
- **Phone width:** long names are cut off with "…" or wrap, and the chip row scrolls sideways on its own, so the page never does.
- **Read-only:** the dashboard can't change orders. Row-level security allows only reading, and `rls_check.sql` already proves a vendor can't mark their own order paid.
- **Seed data until Phase 3:**
  - `supabase/seed.sql` now adds 5 demo buyers and 8 orders for the demo vendor. They cover every status, a flagged claim, all three channels, 40 days of dates, and one order paid during a 10% promo, priced with `dealPriceKobo`. The seed is still safe to run again.
  - Your own shop isn't the demo vendor, so `supabase/tests/demo_orders_add.sql` adds 8 demo orders to your shop, using your own products. `demo_orders_remove.sql` removes exactly those.
- **Shared Nigeria-time code:** the date helpers moved from `lib/promos.ts` to `lib/time.ts`, so Promos and Orders count time the same way.
- **Checks:**
  - **SQL on a local copy of the schema:**
    - the seed runs twice without errors
    - the add script refuses to run with no products, adds 8 orders whose amounts equal price × quantity, and stops if run twice
    - the remove script deletes only its own buyers and orders, and leaves the seed's
  - **Your real Supabase API:** the order query shapes passed its syntax and relationship checks, including joins through buyers and alerts.
  - **Your signed-in Chrome:**
    - "No orders yet" and "No orders match" both showed correctly.
    - In a 390 px phone-width frame the page didn't scroll sideways, and the chip row scrolled on its own.
    - No prerender errors in the dev log.
  - **Code checks:** `npm test` passes 323 tests (up from 292). `npm run lint` shows no warnings, and `tsc` and `npm run build` pass.

## Files changed
- `docs/ROADMAP.md`: D-08 ticked.
- `web/app/dashboard/orders/page.tsx`: new. Orders page, filters, empty states.
- `web/app/dashboard/orders/order-list.tsx`: new. Status chips and order rows (server-rendered, no client code).
- `web/lib/orders.ts`: new. Filters, filter links, date ranges, badges, item label, short reference.
- `web/lib/order-list.ts`: new. Server query with status, date and channel filters, and the flagged check.
- `web/lib/time.ts`: new. Nigeria-time helpers moved from `lib/promos.ts`, plus `startOfLagosDay`.
- `web/lib/promos.ts`, `web/app/dashboard/promos/page.tsx`: use `lib/time.ts`.
- `web/app/dashboard/layout.tsx`: Orders tab.
- `web/tests/orders.test.ts`: new. Filters, links, Nigeria-day ranges, every badge, item labels.
- `web/tests/order-list.test.tsx`: new. Row content and colours, long names at phone width, chips.
- `web/tests/order-query.test.ts`: new. Each filter's query, and how rows become orders.
- `web/tests/promos.test.ts`: imports from `lib/time.ts`; `startOfLagosDay` cases.
- `supabase/seed.sql`: 5 demo buyers, 8 demo orders, 1 claim alert.
- `supabase/tests/demo_orders_add.sql`, `demo_orders_remove.sql`: new. Demo orders in your shop, and removing them.
- `web/README.md`, `supabase/README.md`: Orders notes and the new SQL files.
- `PROGRESS.md`: this report.

## How to test
1. `cd web`, then `npm test`. You should see 323 passed.
2. **Empty state:** with `npm run dev` running, open Dashboard > Orders. You should see "No orders yet".
3. **Demo orders:**
   - Put your sign-in email at the top of `supabase/tests/demo_orders_add.sql`, and run it once in the SQL Editor. It reports `demo_orders` 8.
   - Reload Orders. You should see 8 rows, newest first: one "Held · N min", two "Verified by OPay", one red "Claimed, not paid" from Emeka on Facebook, then older paid, expired and cancelled orders.
4. **Filters:**
   - Paid shows 4. Awaiting shows 2, including the flagged one. Flagged shows 1. Cancelled or expired shows 2.
   - Last 7 days hides the 8-, 20- and 40-day-old orders. Instagram shows only Tolu's and Amina's orders.
   - Combine a chip with a date or channel, then tap another chip: the date and channel stay.
5. **Phone:** open Orders on your phone. The page shouldn't move sideways, and the chip row should swipe on its own.
6. **Compare with the prototype's Orders screen** (`dashboard.html`, last step) for the look.
7. **Remove the demo orders:** run `demo_orders_remove.sql`. It reports 0 left, and Orders shows "No orders yet" again.

## Not done or broken
- **D-09 is not ticked yet:** it waits for your check on real data and at phone width.
- **Prototype details with no data yet:** the prototype shows the buyer's city and language, but no table stores them yet. They can come with the agent (Phase 2) if you want them.
- **No order details page:** a tap does nothing yet. The roadmap doesn't ask for one in D-09.
- **No paging above 200 orders,** like the catalogue.
- **A tool I hadn't planned to use:** while tidying one test file, `npx prettier` downloaded Prettier, the standard code formatter, from the npm registry, and reformatted that file. Prettier isn't a project dependency, and `package.json` and the lockfile are unchanged.

## Decisions needed
- **Order reference:** rows show a short code taken from the order id (for example `#3F9A2C`), not a running number like the prototype's `#1043`. A running number needs a new column (a schema change). Keep the short code for the pilot?
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
After your check: tick D-09, then D-10 Settings.
