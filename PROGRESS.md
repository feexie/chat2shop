# Progress report

## Date and task
12 December 2026. D-07 Catalogue: ticked after your check. D-08 Promo: built, waiting for your check before I tick it.

## Done
- **D-07 ticked** in `docs/ROADMAP.md`.
- **New Promos page** (`/dashboard/promos`), with a Promos tab in the dashboard nav.
- **New promo form:** category, discount (a whole number from 1 to 90; "15%" also works), start and end.
  - Times are Nigeria time (WAT). Nigeria has no daylight saving, so a fixed UTC+1 is exact. The database stores UTC.
  - Start is pre-filled with now. A start time already past simply starts the promo now.
  - The end must be in the future and after the start. A promo can last at most 90 days, which catches a mistyped month or year.
  - Impossible dates such as 30 February are refused. JavaScript would otherwise quietly turn them into 2 March.
  - After an error, what you typed stays in the form.
- **One promo per category at a time:**
  - Before saving, the app looks for an overlapping promo in that category and names it, for example "Gowns already has a promo from Sat 12 Dec, 10:00 to Sun 13 Dec, 22:00. Change the dates, or end that promo first."
  - The database rule `promos_no_overlap` still has the final say if two saves happen at once (error 23P01). That case shows the same kind of message.
  - Back-to-back promos are allowed: one can start exactly when another ends.
- **Lists:**
  - **"Running now"** shows each promo's category, a "−15%" badge, when it ends, and how many products it covers. A link opens the catalogue filtered to that category, with the deal prices.
  - **"Scheduled"** shows the start and end times.
  - Ended promos never show, and never change a price.
- **Stopping a promo:**
  - "End now" on a running promo asks first, then sets its end to now. It stays in the table as history, and buyers go back to the normal price straight away.
  - "Cancel" on a scheduled promo deletes it.
- **Catalogue:** saving or stopping a promo refreshes the catalogue too. Deal prices there were built in D-07 and use `dealPriceKobo` (round down to ₦50).
- **Checks:**
  - **The database rule itself,** on a local copy of the schema:
    - overlaps (inside, or across the start) are refused with 23P01
    - back-to-back promos, and the same times in another category, are allowed
    - a 91% discount and an end before the start are refused
    - ending a promo early frees the rest of its time
  - **Your real Supabase API:** the four new query shapes passed its syntax and table checks.
  - **Your signed-in Chrome:** `/dashboard/promos` loaded and showed your three categories. Submitting the empty form showed the four field errors and saved nothing. `npm run check:dev-log` found no prerender errors.
  - **Code checks:** `npm test` passes 292 tests (up from 250). `npm run lint` shows no warnings, and `tsc` and `npm run build` pass.

## Files changed
- `docs/ROADMAP.md`: D-07 ticked.
- `docs/ARCHITECTURE.md`: promos row says ranges may not overlap, and times are WAT.
- `web/lib/promos.ts`: new. Nigeria-time parsing and formatting, promo state, form validation, overlap message.
- `web/lib/promo-list.ts`: new. Server query for promos that have not ended.
- `web/app/dashboard/promos/page.tsx`: new. Promos page.
- `web/app/dashboard/promos/promo-forms.tsx`: new. New promo form, Running now and Scheduled lists, End now and Cancel.
- `web/app/dashboard/promos/actions.ts`: new. `createPromo` and `stopPromo`.
- `web/app/dashboard/layout.tsx`: Promos tab.
- `web/tests/promos.test.ts`: new. Time parsing (including midnight and 30 February), promo start and end edges, validation rules.
- `web/tests/promo-actions.test.ts`: new. Saving, the overlap query, refusing an overlap, 23P01, End now and Cancel, with a fake Supabase client.
- `web/tests/promo-forms.test.tsx`: new. The form keeps typed values on error; the lists, links and confirm step.
- `web/README.md`: Promos section.
- `PROGRESS.md`: this report.

## How to test
1. `cd web`, then `npm test`. You should see 292 passed.
2. Make sure one category has products, say `2kva`. With `npm run dev` running, open Dashboard > Promos.
3. **Running promo:**
   - Choose `2kva`, discount `15`, leave Starts as it is, and set Ends to tomorrow evening. Save.
   - It shows under "Running now" with "−15%".
   - Tap its products link: the catalogue shows each deal price in orange, with the normal price struck through.
   - Check one: the deal price is 15% off, rounded down to ₦50. For example, ₦24,000 becomes ₦20,400, and ₦12,345 becomes ₦10,450.
4. **Overlap refused:** add another `2kva` promo starting tomorrow morning. You should see "2kva already has a promo from … to …", and nothing is saved.
5. **Back-to-back allowed:** add a `2kva` promo that starts exactly when the first one ends. It shows under "Scheduled".
6. **Errors:** try discount `95`, an end time already past, and an end before the start. Each shows its own message.
7. **Expired promos stop showing:**
   - Tap "End now" on the running promo and confirm. It disappears, and the catalogue shows normal prices again.
   - "Cancel" removes the scheduled one.
   - Alternatively, make a promo that ends in 2 minutes, wait, and reload both pages.
8. In Supabase, the ended promo is still in `promos`, with `ends_at` set to when you tapped End now.

## Not done or broken
- **D-08 is not ticked yet:** it waits for your check on real data.
- **No edit for a promo:** to change one, end or cancel it and create a new one. Say if you want edit.
- **Old promos are kept but not shown:** promo history is not shown anywhere yet. It could go on the insights page later.

## Decisions needed
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
After your check: tick D-08, then D-09 Orders list.
