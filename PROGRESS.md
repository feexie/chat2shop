# Progress report

## Date and task
12 December 2026. D-06 Add product from photo: ticked after your phone test. D-07 Catalogue: built, waiting for your check on real data before I tick it.

## Done
- **D-06 ticked** in `docs/ROADMAP.md`.
- **New Products page** (`/dashboard/products`). The dashboard nav now has Home, Categories, Products. "Add product" is a button on the Products page. The Saved card links to "See all products".
- **Grid:** two columns on a phone, three on wider screens. Each card shows:
  - the 400 px thumbnail, loaded lazily so 50 cards stay light
  - name, category, price and stock
  - the deal price, with the original price struck through and a "−15%" style badge, while a promo runs on the product's category
- **Badges:** "Sold out" when stock is 0 or the status is sold out. "Hidden" for hidden products. Both are dimmed. "0 in stock" shows in red.
- **Deal price:** always `dealPriceKobo` (round down to ₦50) on the stored kobo price. A promo counts only from its start time up to, but not including, its end time, the same rule the database uses to stop overlaps. Expired promos stop showing.
- **Search and filters:**
  - Search by name, ignoring case. Characters like `%` and `_` are matched literally.
  - Filter by category, and by status: Active in stock, Sold out, Hidden.
  - Filters live in the URL, so a reload or a shared link keeps them. Changing a dropdown applies at once.
  - With no matches you see "No products match" and "Clear filters". With an empty shop you see "No products yet".
- **Quick edit:** "Edit price & stock" opens two fields, pre-filled.
  - The price shows "Buyers see ₦25,000" as you type.
  - It uses the same rules and error messages as the Add product form.
  - It saves through row-level security, so a vendor can only change their own products, then refreshes the grid.
- **Limits:** loads up to 200 products, newest first. Above that it says so and asks you to search or filter. Paging can come when a vendor needs it.
- **Two queries per page load** (products with category names, and promos running now), both limited to your shop by row-level security.
- **Money stays in one place:** the price-to-text helper for the edit field is in `lib/money.ts` (`koboToNairaInput`), with a test that it round-trips through `parseNairaToKobo`. The money guard test still passes.
- **Load test SQL:** `supabase/tests/catalogue_load_add.sql` adds 50 products to your shop and `catalogue_load_remove.sql` removes exactly those. I ran both against a local copy of the schema:
  - it refuses to run until you put in your email
  - it adds 50 (5 sold out, 7 hidden, prices ₦5,250 to ₦17,500, reusing your newest photo)
  - the remove script deletes only those 50
- **Checks:**
  - I checked every query shape against your real Supabase API. All passed the syntax and relationship checks; deliberately broken versions were rejected as expected.
  - I opened `/dashboard/products` with filters in your signed-in Chrome: it rendered, and `npm run check:dev-log` found no prerender errors.
  - `npm test` (250 tests, up from 201), `npm run lint` (no warnings), `tsc` and `npm run build` all pass.

## Files changed
- `docs/ROADMAP.md`: D-06 ticked.
- `web/app/dashboard/products/page.tsx`: new. Catalogue page, empty and no-match states.
- `web/app/dashboard/products/product-card.tsx`: new. Product card, badges, deal price, quick edit form, grid.
- `web/app/dashboard/products/catalogue-filters.tsx`: new. Search box, category and status filters.
- `web/app/dashboard/products/actions.ts`: new. `updatePriceAndStock` server action.
- `web/lib/catalogue.ts`: new. Shown status, filter parsing, search escaping, running promos, deal price.
- `web/lib/products.ts`: new. Server query for the grid.
- `web/lib/validation/product.ts`: price and stock checks pulled out as `checkPrice` and `checkStock`, shared with quick edit.
- `web/lib/money.ts`: `koboToNairaInput` to pre-fill a price field.
- `web/app/dashboard/layout.tsx`: nav "Add product" became "Products".
- `web/app/dashboard/page.tsx`: home link goes to Products.
- `web/app/dashboard/products/new/page.tsx`: "See all products" link on the Saved card.
- `web/tests/catalogue.test.ts`: new. Filters, escaping, promo times (start, end, expired), deal price, quick edit rules.
- `web/tests/catalogue-grid.test.tsx`: new. Card display, sold out, hidden, deal price, quick edit, 50-product grid.
- `web/tests/money.test.ts`: `koboToNairaInput` cases and round trip.
- `supabase/tests/catalogue_load_add.sql`, `catalogue_load_remove.sql`: new. 50 test products, and removing them.
- `web/README.md`, `supabase/README.md`: catalogue notes and the new SQL files.
- `PROGRESS.md`: this report.

## How to test
1. `cd web`, then `npm test`. You should see 250 passed.
2. **Products in Chrome.** With `npm run dev` running, open Dashboard > Products. Your products should show with photo, price and stock.
3. **Quick edit saves.** Tap "Edit price & stock" on one product, set the price to `25,000` and the stock to `0`, then Save.
   - The card shows ₦25,000, "Sold out" and "0 in stock" in red.
   - Reload the page: the change is still there.
   - In Supabase, that product's `price_kobo` is `2500000`.
   - Try `24k`: you should see "Enter the price in naira…" and nothing is saved.
4. **Filters.** Choose Status: Sold out. Only that product shows. Search for part of a name, then use "Clear filters".
5. **50 products load fast.**
   - Open `supabase/tests/catalogue_load_add.sql`, put your sign-in email at the top, and run it in the SQL Editor.
   - Open Products on your phone. You should see 50 more cards, and the page should scroll smoothly.
   - Try Status: Hidden: you should see 7 test products.
   - Afterwards, run `catalogue_load_remove.sql`. It reports 0 left.
6. `npm run check:dev-log` after clicking around should report no prerender errors.

## Not done or broken
- **D-07 is not ticked yet:** I need your check on steps 3 and 5. I couldn't test quick edit or the 50-product load on real data, because your shop shows no products: see Decisions needed.
- **Deal prices can't be seen on real data yet.** Nothing creates promos until D-08, so on real data no deal prices appear. The display is covered by unit tests, and D-08 will show it for real.
- No paging above 200 products. That is enough for the pilot.

## Decisions needed
- **Your shop shows 0 products.** In your signed-in Chrome, the Categories page also says "0 products" in each category (10kva Inverter, 2kva, 5kva Inverter). Yet the D-06 phone test saved a product.
  - Did you sign in on the phone with a different email, or delete the test product afterwards?
  - If it was another account, both the phone and Chrome need the same email to see the same shop.
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
After your check: tick D-07, then D-08 Promo.
