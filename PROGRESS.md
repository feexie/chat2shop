# Progress report

## Date and task
12 December 2026. D-05 Categories, plus Yusuf's decisions after D-04: D-04 ticked, invite-only sign-in, consent version with migration 002, and a custom-email task added before D-11. The decisions are in commit `ea060f2`; D-05 is in this commit.

## Done
**Decisions after D-04 (commit `ea060f2`)**
- **D-04 ticked**, after your end-to-end test.
- **Invite-only sign-in.** The magic link is requested with `shouldCreateUser: false`. An email that hasn't been invited gets "This email has not been invited yet…", and no email is sent. I confirmed that your real project answers `422 otp_disabled` for an unknown address.
  - `supabase/README.md` → "Inviting a vendor" explains both ways to add a vendor:
    - **Create user with Auto Confirm**: simplest, sends no email.
    - **Send invitation**: needs the Invite template edited, as shown there.
- **Consent version.**
  - The data notice is now **version 2**. It adds "For data requests or questions, email yusuf.muhammad@ecityenergy.com."
  - New vendors get `consent_version = '2'`. Existing rows, yours and the demo vendor's, are backfilled to `'1'`, the notice they actually saw.
  - `web/lib/consent.ts` explains how to raise the version when the text changes.
  - The seed and RLS check now insert `consent_version` too.
- **ROADMAP:** new task **D-10a Custom sign-in email** (Resend SMTP with your own domain), placed before D-11 Deploy.

**D-05 Categories**
- **New `/dashboard/categories` page.**
  - Add a category, rename it in place (Save/Cancel), or delete it with a two-step "Delete "Bags"? This cannot be undone. Yes, delete / Cancel".
  - Each category shows how many products it has. Delete is greyed out for categories with products, with the reason shown underneath. The database blocks that delete too, and if it ever happens the vendor sees a plain message.
  - **Empty state:** "No categories yet", with examples.
  - Names are trimmed and spaces collapsed, so `"  Ankara   Sets "` is saved as `"Ankara Sets"`.
  - Duplicates in a different case (`bags` vs `Bags`) are rejected: "You already have a category called…". Trimming matters here: without it, `"  bags "` gets past the database's duplicate check, as I found in testing.
- **RLS respected.** Every read and write uses the signed-in vendor's own Supabase session, never a service key, and `vendor_id` comes from the server, not the form.
- **Dashboard layout.** Every dashboard page now shares a header with the logo, Sign out, and a nav bar (Home, Categories) that scrolls sideways on narrow screens. Buttons are at least 44 px tall for thumbs. The home page links to Categories.

**Checked**
- `npm test`: 131 tests pass. New ones cover category name rules, error messages, product-count wording, the login error messages, and the category list: empty state, counts, delete disabled with products, delete confirmation, rename.
- `npm run lint`, `tsc` and `npm run build` pass.
- **Local Postgres (PGlite) with your real migration files:**
  - 001 and the old seed, plus a vendor like yours, then 002: both existing vendors become version `'1'`.
  - The new seed runs twice. A vendor without `consent_version`, or with `'v2'`, is rejected.
  - `rls_check.sql` returns "All RLS checks passed".
  - Signed in as a vendor: create, rename, duplicate rejected (23505), delete with products blocked (23503), sees only their own categories, and can't delete another vendor's.
- **Real project:** the product-count query passes Supabase's relationship check. Without a session it's refused by permissions, as expected.

## Files changed
In commit `ea060f2` (decisions):
- `supabase/migrations/002_consent_version.sql`: new. Adds `vendors.consent_version`, backfills `'1'`, then makes it required and digits only.
- `supabase/seed.sql`, `supabase/tests/rls_check.sql`: insert `consent_version`.
- `supabase/README.md`: how to run 002, and "Inviting a vendor".
- `web/lib/consent.ts`: `CONSENT_VERSION = "2"`, contact line.
- `web/app/onboarding/actions.ts`: stores `consent_version`.
- `web/app/login/actions.ts`, `web/app/login/page.tsx`: invite-only, copy mentions the invitation.
- `web/lib/login-errors.ts`, `web/tests/login-errors.test.ts`: new. Sign-in error messages and their tests.
- `docs/ROADMAP.md`: D-04 ticked; D-10a added.
- `docs/ARCHITECTURE.md`: `consent_version` in the vendors table.

In this commit (D-05):
- `web/app/dashboard/layout.tsx`, `nav-link.tsx`: new. Shared header and nav.
- `web/app/dashboard/page.tsx`: header moved to the layout; link to Categories.
- `web/app/dashboard/categories/page.tsx`, `category-forms.tsx`, `actions.ts`: new. Categories page, list and forms, and create/rename/delete server actions.
- `web/lib/categories.ts`: new. Lists categories with product counts.
- `web/lib/validation/category.ts`: new. Name rules, error messages, count wording.
- `web/tests/category-validation.test.ts`, `web/tests/category-list.test.tsx`: new.
- `web/README.md`: routes, invite-only and consent-version notes.
- `PROGRESS.md`: this report.

## How to test
1. **Run migration 002 first.** Without it, onboarding a new vendor fails. In Supabase → SQL Editor → New query, paste all of `supabase/migrations/002_consent_version.sql` and click Run. You should see "Success. No rows returned". In Table Editor → `vendors`, your row should show `consent_version` = `1`. It's the same file in the repo; here it is in full:
   ```sql
   begin;

   alter table public.vendors add column consent_version text;

   update public.vendors set consent_version = '1' where consent_version is null;

   alter table public.vendors
     alter column consent_version set not null,
     add constraint vendors_consent_version_check
       check (consent_version ~ '^[0-9]+$');

   comment on column public.vendors.consent_version is
     'Version of the data notice the vendor agreed to (web/lib/consent.ts CONSENT_VERSION).';

   commit;
   ```
2. **Optional:** re-run `supabase/tests/rls_check.sql`. You should see "All RLS checks passed".
3. **Invite-only:** `cd web`, then `npm run dev`. On http://localhost:3000/login, enter an email that isn't a Supabase user. You should see "This email has not been invited yet". Your own email still gets a link.
4. **Categories on a phone width.** On your phone (same Wi-Fi: open `http://<your PC's IP>:3000`) or in Chrome DevTools' device toolbar (Ctrl+Shift+M, e.g. iPhone 12), sign in and tap **Categories**:
   1. With no categories, you should see "No categories yet".
   2. Add `Gowns`, then `  bags ` (with spaces). They should be saved as "Gowns" and "bags".
   3. Add `Bags`. You should get "You already have a category called "Bags"."
   4. Rename "bags" to "Handbags". It should update in place.
   5. Delete "Handbags": tap **Delete**, then **Yes, delete**. It disappears.
   6. Categories with products (none yet in your shop; products come in D-06) show Delete greyed out with the reason.
   7. Check Table Editor → `categories`: rows have your `vendor_id`, and the demo vendor's categories never appear in your list.
5. `npm test` should show 131 passed.

## Not done or broken
- **D-05 is not ticked yet.** "CRUD works on a phone-width screen" needs a signed-in session, which I can't create without your inbox. Every part I could reach is tested. Tell me once step 4 passes and I'll tick it.
- **Phone access through the IP address:** Supabase only redirects magic links to `http://localhost:3000/**`. On the phone, either sign in on the phone with the link opened there, after adding `http://<your PC's IP>:3000/**` to Redirect URLs, or test with DevTools' device toolbar on the PC.
- Moving products between categories comes with the product form (D-06) and the catalogue's quick edit (D-07).
- Vendors who agreed to version 1 aren't asked to agree again. Adding a contact line doesn't change what data is used. When a future change does, we'll need a re-consent screen.
- Showing "not invited" tells someone whether an email has an account. That's acceptable for a 10-vendor pilot, but worth switching to a neutral message before a public launch.

## Decisions needed
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
After you confirm step 4: tick D-05, then D-06 Add product from photo.
