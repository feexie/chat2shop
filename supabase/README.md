# supabase/: database

Postgres schema for Chat2Shop on Supabase (free tier).

```
supabase/
  migrations/001_init.sql   # all tables, indexes, triggers, grants and row-level security
  migrations/002_consent_version.sql  # vendors.consent_version (which data notice was agreed to)
  migrations/003_product_photos.sql   # Storage bucket product-photos and its upload policies
  migrations/004_ingest_messages.sql  # message media columns, kind 'other', buyers.phone, ingest_incoming_message()
  migrations/005_send_messages.sql    # messages.send_error, outgoing_target(), record_outgoing_message() (counts usage)
  migrations/006_auto_reply.sql       # vendors.auto_reply, reply claims, hand-off mark
  migrations/007_industry_photos_details.sql  # vendors.industry, price modes, product_photos, product_details
  migrations/008_save_product.sql     # save_product(): a product, its photos and details saved together
  migrations/009_import_products.sql  # import_products(): up to 10 products from the Excel import, all or none
  seed.sql                  # demo vendor "Amaka Couture": 3 categories, 8 products, 5 buyers, 8 orders
  tests/rls_check.sql       # proves one vendor cannot see or change another vendor's rows
  tests/ingest_check.sql    # proves incoming messages are stored once, for the right vendor (after 004)
  tests/send_check.sql      # proves sends are recorded for the right vendor and only sent ones are counted (after 005)
  tests/industry_photos_details_check.sql  # proves price modes, photo and detail limits, and vendor separation (after 007)
  tests/save_product_check.sql  # proves a product, its photos and details are saved together, for its own vendor only (after 008)
  tests/import_products_check.sql  # proves imports create categories, skip existing products and stay with their own vendor (after 009)
  tests/catalogue_load_add.sql / catalogue_load_remove.sql  # 50 test products in your shop, and removing them
  tests/demo_orders_add.sql / demo_orders_remove.sql        # 8 demo orders in your shop, and removing them
```

## Apply to your Supabase project (SQL Editor, no install needed)

This is the simplest route on Windows. The Supabase CLI needs Docker for its local database, and we don't need that yet.

**1. Run the migration (once per project).**
1. Open https://supabase.com/dashboard and choose your project.
2. Left menu: **SQL Editor**, then **+ New query** (or "New SQL snippet").
3. Open `supabase/migrations/001_init.sql` in VS Code or Notepad, select all (Ctrl+A), copy, and paste into the editor.
4. Click **Run** (or Ctrl+Enter). If Supabase warns that the query has destructive operations (it sees the `revoke` lines), click **Run this query**.
5. Expected: "Success. No rows returned".
6. Check: left menu **Table Editor** lists 13 tables: `alerts`, `buyers`, `categories`, `channel_accounts`, `conversations`, `gateway_accounts`, `messages`, `orders`, `payment_events`, `products`, `promos`, `usage_counters`, `vendors`. None of them should show an "RLS disabled" or "Unrestricted" warning.

Run the migration only once. A second run fails with `relation "vendors" already exists`, which is harmless; nothing changes.

Then run each later migration (`002_…`, `003_…`) the same way, in number order, once each. On a project that already has `001`, run only the new ones.

**1b. Migration 002 (consent version).** Paste all of `supabase/migrations/002_consent_version.sql`, click **Run**.
- Expected: "Success. No rows returned".
- Check: Table Editor → `vendors` has a `consent_version` column. Existing rows (your own and the demo vendor) show `1`. New vendors get the current version from `web/lib/consent.ts`.
- A second run fails with `column "consent_version" of relation "vendors" already exists`, which is harmless; the file runs in one transaction, so nothing changes.

**1c. Migration 004 (storing incoming messages).** Paste all of `supabase/migrations/004_ingest_messages.sql`, click **Run**.
- Expected: "Success. No rows returned".
- Check: paste all of `supabase/tests/ingest_check.sql`, click **Run** (confirm the destructive-operation warning). The result is one row: `All ingest checks passed`. Then re-run `tests/rls_check.sql`.
- A second run fails with `column "media_id" of relation "messages" already exists`, which is harmless; the file runs in one transaction, so nothing changes.

**1d. Migration 005 (sending messages).** Paste all of `supabase/migrations/005_send_messages.sql`, click **Run**.
- Expected: "Success. No rows returned".
- Check: paste all of `supabase/tests/send_check.sql`, click **Run** (confirm the destructive-operation warning). The result is one row: `All send checks passed`. Then re-run `tests/rls_check.sql`.
- A second run fails with `column "send_error" of relation "messages" already exists`, which is harmless; the file runs in one transaction, so nothing changes.

**1e. Migration 006 (auto-reply).** Paste all of `supabase/migrations/006_auto_reply.sql`, click **Run**.
- Expected: "Success. No rows returned".
- Check: paste all of `supabase/tests/auto_reply_check.sql`, click **Run** (confirm the destructive-operation warning). The result is one row: `All auto-reply checks passed`.
- Auto-reply is off for every vendor. For the demo, run `supabase/demo_auto_reply_on.sql`: the result lists the vendors, with `true` only for Calabar Kitchen.

**1f. Migration 007 (industry, price modes, negotiable mark, photos, details).** Run it before you push the code that reads the new columns, or the catalogue and the auto-reply stop working until it is run. Paste all of `supabase/migrations/007_industry_photos_details.sql`, click **Run** (confirm the destructive-operation warning if shown).
- Expected: "Success. No rows returned".
- Check: paste all of `supabase/tests/industry_photos_details_check.sql`, click **Run** (confirm the warning). The result is one row: `All industry, photo and detail checks passed`. Then re-run `tests/rls_check.sql`.
- A second run fails with `column "industry" of relation "vendors" already exists`, which is harmless; the file runs in one transaction, so nothing changes.

**1g. Migration 008 (saving a product with its photos and details).** Run it before you push the dashboard code that calls it, or "Save product" fails until it is run. Paste all of `supabase/migrations/008_save_product.sql`, click **Run** (confirm the destructive-operation warning if shown).
- Expected: "Success. No rows returned".
- Check: paste all of `supabase/tests/save_product_check.sql`, click **Run** (confirm the warning). The result is one row: `All save product checks passed`.
- A second run fails with `function "save_product" already exists with same argument types`, which is harmless; the file runs in one transaction, so nothing changes.

**1h. Migration 009 (saving products from the Excel import).** Run it before you push the import code that calls it, or "Save products" fails until it is run. Needs 008. Paste all of `supabase/migrations/009_import_products.sql`, click **Run**.
- Expected: "Success. No rows returned".
- Check: paste all of `supabase/tests/import_products_check.sql`, click **Run** (confirm the warning). The result is one row: `All import product checks passed`.
- A second run is harmless: it only replaces the same function.

**2. Load the demo data (optional, safe to repeat).**
1. **+ New query**, paste all of `supabase/seed.sql`, click **Run**.
2. Expected: "Success. No rows returned".
3. Check: Table Editor → `products` shows 8 rows. Prices are in kobo, so `2800000` means ₦28,000.

The seed creates a demo sign-in user `demo-vendor@example.com`, which nobody can log into. It exists only because each vendor row must belong to a real Supabase user.

**3. Check that vendors are kept apart (RLS check).**
1. **+ New query**, paste all of `supabase/tests/rls_check.sql`, click **Run**. Confirm the destructive-operation warning if shown (the script deletes its own test data at the end).
2. **Pass:** the result is one row: `All RLS checks passed`.
3. **Fail:** an error that starts with `RLS CHECK FAILED` and names the check, e.g. `RLS CHECK FAILED 2: A can read B's products`.

The script creates two throwaway vendors, A and B, then acts as signed-in vendor A, using the same role and login claims Supabase uses for a real user. It checks that A:
- sees only its own vendor row, products, categories, buyers and orders (checks 1 to 6)
- cannot change, delete or add to B's catalogue (7 to 9)
- cannot link its product to B's category (10)
- cannot rename B's business (11)
- cannot mark even its own order paid from the dashboard (12; only `api/` can)
- cannot read `payment_events` (13)

It also checks that B still sees its own data (14) and that someone not signed in sees nothing (15). Then it deletes everything it created. If any check fails, nothing it created is kept. Re-run it after every future migration.

## What the schema enforces

- Money columns (`price_kobo`, `unit_price_kobo`, `amount_kobo`) are integer kobo (`bigint`), never decimals.
- Row-level security on every table. Vendors can read and write their own categories, products and promos. They can read their own channel connections, buyers, conversations, messages, orders, alerts and usage. Only `api/` (service role) writes those. `payment_events` is visible to `api/` only.
- Only `api/` can change an order, so only the payment webhook can set `paid`. A paid order must have `paid_at` and `gateway_reference`.
- Composite foreign keys stop one vendor's row from pointing at another vendor's category, product, buyer or conversation.
- A product has at most 10 photos and 20 details. Vendors can read and write only their own.
- A product has no price only when its price mode is `on_request`, and a period only when it is `per_period`. It can be marked negotiable unless it is `on_request`.
- A category with products cannot be deleted.
- Promos for one category cannot overlap in time, and the discount is 1 to 90%.
- WhatsApp numbers are stored as `234` followed by 10 digits, e.g. `2348012345678`.
- A vendor row cannot exist without `consent_at` and `consent_version` (NDPA consent: when, and to which notice).
- `products.search` is a full-text vector over name, category, colours, detail values and description. It is kept current by triggers, including when a category is renamed or a detail changes. `pg_trgm` indexes the product name for fuzzy matches.
- Deleting a user in Supabase Auth deletes their vendor row and all their data.

**1c. Migration 003 (product photos).** Paste all of `supabase/migrations/003_product_photos.sql`, click **Run**.
- Expected: "Success. No rows returned".
- Check: left menu **Storage** shows a bucket `product-photos` marked **Public**. Under Storage → Policies, it has three policies: `product_photos_insert_own`, `product_photos_select_own` and `product_photos_delete_own`.
- "Public" means anyone with a photo's link can view it, which is what product photos are for. Links contain random ids and the bucket can't be listed, and only the owning vendor can upload or delete, inside their own `<vendor_id>/` folder.
- A second run fails with `policy "product_photos_insert_own" ... already exists`, which is harmless; it runs in one transaction, so nothing changes.

## Sign-in emails (D-04)

The dashboard signs vendors in with an email magic link.

**URL configuration** (Authentication → URL Configuration): Site URL `http://localhost:3000` and Redirect URL `http://localhost:3000/**` (done). At D-11, add the Vercel URL the same way.

**Email templates (recommended).** Supabase's default email works, but only if the link is opened in the same browser that asked for it. Vendors often ask on a laptop and open the email on their phone. To make that work, in Authentication → Emails → Templates, change the link in both **Magic link** and **Confirm sign up** (a brand-new user gets Confirm sign up) to:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">Sign in to Chat2Shop</a>
```

`web/app/auth/confirm/route.ts` handles both link styles. Docs: https://supabase.com/docs/guides/auth/server-side/email-based-auth-with-pkce-flow-for-ssr

**Built-in email limits.** Until custom SMTP is set up, Supabase sends sign-in emails only to members of your Supabase organisation (Team tab), at most 2 an hour for the whole project. Other addresses get "We cannot send sign-in emails to this address yet". Pilot vendors need custom SMTP. Docs: https://supabase.com/docs/guides/auth/auth-smtp

## Inviting a vendor (sign-up is invite-only)

The dashboard only sends sign-in links to people who already have a Supabase user, so you add each pilot vendor yourself. Two ways, in Authentication → **Users** → **Add user**:

**A. Create new user (simplest).**
1. Enter the vendor's email. Leave the password empty if allowed, or use a long random one; the vendor never needs it.
2. Tick **Auto Confirm User**, then click **Create user**. No email is sent.
3. Tell the vendor to open the dashboard's `/login` and enter that email. They get the usual magic link, then fill in onboarding.

**B. Send invitation.**
1. Enter the vendor's email and click **Send invitation**. Supabase emails an invite.
2. First, edit the **Invite user** template (Authentication → Emails → Templates) so its link is:
   ```html
   <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite">Open your Chat2Shop dashboard</a>
   ```
   With the default template, the vendor lands on the home page without being signed in.

Either way, until custom SMTP is set up (roadmap D-10a), Supabase only emails members of your Supabase organisation, at most 2 emails an hour. To remove a vendor, delete their user here. That deletes their vendor row and all their data.

Someone who is not invited sees "This email has not been invited yet" on `/login`, and no email is sent.

## Later migrations

Add a new numbered file (`002_<what>.sql`) and apply it the same way. Never edit `001_init.sql` after it has run on a real project.

## Optional: Supabase CLI

If you later install Docker Desktop, the Supabase CLI (`npx supabase`) can run a local copy of the database and apply `migrations/` plus `seed.sql` automatically (https://supabase.com/docs/guides/local-development). Not needed for the pilot.
