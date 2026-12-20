## Date and task
2026-12-20: X-01a Industry templates, price modes, photos and details (database and templates only)

## Done
- Migration 007 is written. It adds the vendor's industry, price modes and periods, up to 10 photos and 20 details per product, and search over detail values. Existing products stay `fixed` with the same price, and each existing photo becomes that product's main photo.
- A product has no price (null) only when it is `on_request`, and then it must have none. A placeholder amount could be sent to a buyer by mistake, and a hidden price could leak.
- Four templates are ready as data: retail and food, cars, property (sale and rent), other. A mistake in a template file fails the tests and the build.
- Tested on a local throwaway Postgres (PGlite, with a small stand-in for Supabase's auth and storage), not on Supabase itself. 007 applies on a fresh database and on one already at 006 with products and photos, and all five check scripts pass on both.
- A read-only count on the live project (no data changed): 006 is in, 007 is not, and all 7 product photos have paths 007 accepts.
- `npm test` (397 tests) and `npm run build` pass in `web/`.

## Files changed
- `supabase/migrations/007_industry_photos_details.sql`: new migration
- `supabase/tests/industry_photos_details_check.sql`: new check script
- `web/lib/industry-templates/`: `retail_food.json`, `cars.json`, `property.json`, `other.json`, and `index.ts` (types, checks, loading)
- `web/tests/industry-templates.test.ts`: new tests
- `supabase/README.md`: how to run 007
- `docs/ARCHITECTURE.md`: section 4 updated for 007
- `docs/ROADMAP.md`: X-01 says what is done and what remains (not ticked)

## How to test
Run migration 007 in Supabase, once:
1. Open https://supabase.com/dashboard, choose **chat2shop**, then **SQL Editor** and **+ New query**.
2. Open `supabase/migrations/007_industry_photos_details.sql` in VS Code, press Ctrl+A then Ctrl+C, and paste it into the editor.
3. Click **Run**. If Supabase warns about destructive operations, click **Run this query**. Expect "Success. No rows returned".
4. New query: paste all of `supabase/tests/industry_photos_details_check.sql`, click **Run** and confirm the warning. Expect one row: `All industry, photo and detail checks passed`.
5. New query: do the same with `supabase/tests/rls_check.sql`. Expect `All RLS checks passed`.
6. Open the dashboard catalogue: products, prices and photos look the same as before.

If step 3 shows an error, nothing was changed; send me the message. If it says `column "industry" ... already exists`, 007 has already run.

Web tests, in PowerShell or MSYS2: `cd web`, then `npm test`, then `npm run build`.

## Not done or broken
- 007 has not been run on the live Supabase project.
- No dashboard changes: no industry step, detail fields, multiple photos or price mode selector yet. All existing vendors are `other`.
- Until the dashboard part is built, new products save only the old `photo_path`, with no `product_photos` row. The dashboard part must repeat the backfill.
- **Do not set a product to a mode other than `fixed` by hand yet.** With `on_request`, the catalogue page fails, and so does the auto-reply for that vendor, because both expect a price. With `asking` or `per_period`, the agent would quote the amount as a plain price.

## Decisions needed
- **Rent that is also negotiable:** a product has one mode, so "₦X a year, asking" cannot be stored. I made rent default to per year, with `asking` as the other choice; choosing `asking` drops the period. Is that enough, or do you want a separate "negotiable" mark?
- **Sizes and Colours** are suggested labels for retail, as you asked, but products already have columns for them. I marked them to be saved in those columns, not as details. OK?
- **Excel for property** has an extra `price_period` column, not in the X-02 list, because rent needs a period. Cars and property have no `sizes` and `colours` columns. OK?
- **Template "other"** was not specified: I chose fixed price, 1 photo, and the labels Brand and Condition.

## Suggested next task
Run 007, then the live test of A-07 and A-09 Hand-off. The rest of X-01 (dashboard) can run alongside.
