# Progress report

## Date and task
11 December 2026. D-02 Database schema, plus a font change to D-01 (Space Grotesk headings).

## Done
- **Fonts:** headings (`h1` to `h3` and the wordmark) use Space Grotesk, and body text uses Inter, as in the prototype. The new `font-heading` Tailwind class is available.
- **Migration `supabase/migrations/001_init.sql`:** all 13 tables from ARCHITECTURE section 4, with `pg_trgm` and `btree_gist` enabled.
  - **Row-level security on every table.** A signed-in vendor sees only their own rows. They can edit their own categories, products and promos, and can only read their orders, messages, buyers and so on. Only `api/` can change orders, so only the payment webhook can mark one paid. `payment_events` is not visible to vendors. Visitors who are not signed in get nothing.
  - **Database rules:** integer kobo money, no overlapping promos per category, 1 to 90% discounts, no deleting a category that has products, Nigerian WhatsApp number format, consent required, and no linking rows across vendors.
  - **Search:** a full-text vector over name, category, colours and description, kept up to date by triggers, plus a trigram index on product names.
- **Seed `supabase/seed.sql`:** demo vendor "Amaka Couture" (Abuja) with 3 categories (Gowns, Ankara Sets, Shoes) and 8 products. These include a blue gown, a navy Ankara midi and a red shoe in size 42 for A-06, plus one sold-out and one hidden product. Safe to run twice.
- **RLS check `supabase/tests/rls_check.sql`:** one paste into the SQL Editor. It creates vendors A and B, runs 15 checks as A (plus as B and as a signed-out visitor), and cleans up. It ends with "All RLS checks passed" or a named failure.
- **Tested locally** on PGlite (Postgres 17 in WebAssembly) with a stand-in for Supabase's `auth` schema and roles:
  - The migration applies, and the seed loads twice without errors.
  - The RLS check passes on two runs in a row, so its cleanup works.
  - It also fails as it should when a leaking policy is added on purpose.
  - Overlapping promos, a 91% discount, a bad phone number, a paid order with no payment proof, deleting a category that has products, and creating a vendor row for another user are all rejected.
  - Renaming a category refreshes product search, and deleting a user removes all their data.
- `npm test`, `npm run lint` and `npm run build` in `web/` still pass.

## Files changed
- `supabase/migrations/001_init.sql`: new. Schema, indexes, triggers, grants, RLS policies.
- `supabase/seed.sql`: new. Demo vendor, categories, products.
- `supabase/tests/rls_check.sql`: new. Vendor-isolation check for the SQL Editor.
- `supabase/README.md`: step-by-step apply and check instructions, and what the schema enforces.
- `docs/ARCHITECTURE.md`: `messages` gains `vendor_id`; money columns are `bigint`.
- `web/app/layout.tsx`: loads Space Grotesk alongside Inter.
- `web/app/globals.css`: `--font-heading` token; `h1` to `h3` use it.
- `web/app/page.tsx`: wordmark uses the heading font.
- `web/README.md`: font note.
- `PROGRESS.md`: this report.

## How to test
Follow `supabase/README.md` (Supabase dashboard → SQL Editor):
1. Paste and run `supabase/migrations/001_init.sql`. Expect "Success. No rows returned". Table Editor shows 13 tables, all with RLS on.
2. Paste and run `supabase/seed.sql`. Expect 8 rows in `products`.
3. Paste and run `supabase/tests/rls_check.sql`. Expect one row: `All RLS checks passed`.
4. Fonts: `cd web`, `npm run dev`, open http://localhost:3000. The heading and "Chat2Shop" are in Space Grotesk; body text is in Inter.

## Not done or broken
- **D-02 is not ticked yet.** Its acceptance criterion is "migration applies cleanly on a fresh Supabase project". I tested on a local Postgres stand-in, but only Yusuf can run it on the real project (DDL needs the dashboard or service role, not the anon key). Once steps 1 to 3 pass, tell me and I'll tick it.
- I did not open `web/.env.local`; it wasn't needed.
- Money columns are `bigint`, not `int` as first written in the spec. They are still integer kobo, but this allows amounts above ₦21.4 million (the `int` limit).
- Products that already have orders cannot be deleted (order history stays intact). The catalogue UI (D-07) should offer "hide" instead.
- Seed orders for the orders list come with D-09.

## Decisions needed
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
After you confirm the SQL Editor steps pass: tick D-02, then D-03 Money helpers.
