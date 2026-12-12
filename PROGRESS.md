# Progress report

## Date and task
12 December 2026. D-06 Add product from photo: fix for the "unstable value Date.now() while prerendering" errors in `npm run dev`. D-06 stays unticked until your phone test.

## Done
- **Cause found.** Every page that reads the session calls Supabase's `getClaims()`, which checks whether the session has expired using `Date.now()` (`@supabase/auth-js`, `GoTrueClient.js` line 2538).
  - With `cacheComponents` and Partial Prefetching on, `cookies()` can resolve during a prerender. So that clock read happened inside a prerender, and Next flagged it even though the pages wrap it in `<Suspense>`.
  - It affected `/dashboard`, `/dashboard/categories`, `/dashboard/products/new`, `/onboarding` and `/login`. Your dev log had 20 of these errors, and I reproduced one more on `/dashboard` before fixing.
- **Fix, as the Next.js 16 docs recommend** (`io.md`, `blocking-prerender-current-time.md`):
  - `createClient()` in `web/lib/supabase/server.ts` now starts with `await io()` from `next/cache`. Every server-side Supabase call goes through it: the sign-in checks, categories, products, the server actions and `/auth/confirm`.
  - The docs prefer `io()` over `connection()`: they behave the same here, but `io()` also works inside cached code.
  - During real requests, server actions and route handlers it resolves immediately, so nothing else changes.
- **Confirmed in `npm run dev`:** I loaded each route in your signed-in Chrome, against your own running dev server: `/dashboard`, `/dashboard/categories`, `/dashboard/products/new` (plain and with `?added=`), `/onboarding` and `/login`. There were no prerender errors after the fix, against one on the same `/dashboard` load just before. The pages rendered normally, and I closed my tab afterwards.
- **So it can't come back:**
  - **Unit test** `tests/supabase-server-io.test.ts`: `createClient` must call `io()` before `cookies()` and before creating the Supabase client.
  - **Guard test** (same file): no file in `app/`, `lib/` or `components/` may create a Supabase server client except `lib/supabase/server.ts` and the proxy, so new code can't skip the fix.
  - **New `npm run check:dev-log`** reads the running dev server's log (`.next/dev/logs/next-development.log`) and fails if it contains prerender or Instant Navigation validation errors. `-- --since HH:MM:SS` skips older lines. This is needed because Next only runs that validation for real browser page loads in `next dev`; `next build` and unit tests can't see it.
    - On your current session it lists the 21 errors from before the fix and reports none after it (`--since 02:02:00`).
- `npm test` (201 tests), `npm run lint`, `tsc` and `npm run build` all pass.
- **Migration 003 is applied.** Your message still had "[delete this line if not yet]", so I checked rather than assumed. Storage answers "Object not found" (not "Bucket not found") for a test path in `product-photos`, so the bucket exists.
- **Public photo bucket:** kept as you decided.

## Files changed
- `web/lib/supabase/server.ts`: `await io()` before cookies and the Supabase client, with the reason and doc links.
- `web/tests/supabase-server-io.test.ts`: new. Call-order test and the single-entry-point guard.
- `web/scripts/check-dev-log.mjs`: new. Dev-log check for prerender errors.
- `web/package.json`: `check:dev-log` script.
- `web/README.md`: "Request-time data (Cache Components)" section; `check:dev-log` in the commands.
- `PROGRESS.md`: this report.

## How to test
1. Stop and restart `npm run dev`, so the log starts fresh.
2. Signed in, open `/dashboard`, `/dashboard/categories` and `/dashboard/products/new`, and click between them a few times.
3. The `npm run dev` terminal should show no "unstable value Date.now()" errors.
4. In a second terminal: `cd web`, then `npm run check:dev-log`. You should see "No prerender errors in this dev session."
5. `npm test` should show 201 passed.
6. Then the D-06 phone test, steps 2 to 6 from the previous report:
   - **Validation:** with an empty form, **Save product** shows the field errors and nothing is uploaded.
   - **From the phone camera:** take a portrait photo, fill in Name `Navy Ankara Midi`, Price `24,000`, Sizes `10, 12, 14`, Colours `Navy`, and **Save product**. You should see the "Saved" card with the thumbnail and "₦24,000 · 1 in stock".
   - **Check the data:** `products` has `price_kobo` = `2400000` and a `photo_path` in your vendor folder. Storage has `<id>.jpg` and `<id>-thumb.jpg`.
   - Price `24k` shows "Enter the price in naira…".
   - **On the phone,** add `http://<your PC's IP>:3000/**` to Supabase's Redirect URLs, and open the sign-in link on the phone.

## Not done or broken
- **D-06 is not ticked**, as you asked: it waits for your phone test.
- `check:dev-log` checks only pages you've actually opened in the browser during that dev session. Run it after clicking through the pages you changed.
- While checking, I found and stopped a leftover production server I had started on port 3100 during D-04 testing. Your own dev server on port 3000 kept running throughout.

## Decisions needed
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
After your phone test passes: tick D-06, then D-07 Catalogue.
