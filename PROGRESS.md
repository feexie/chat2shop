# Progress report

## Date and task
12 December 2026. D-04 Sign-in and onboarding, plus Yusuf's D-03 rounding decision (deal prices now round down).

## Done
**Deal rounding (D-03 change).** `dealPriceKobo` now rounds down to a multiple of ₦50, so a buyer never pays more than the advertised discount.
- ₦1,250 at 10% off is ₦1,100, not ₦1,150.
- The small-price fallback stays. If rounding down to ₦50 gives ₦0, it rounds down to ₦1, then to the kobo, with a minimum of 1 kobo. A deal is never free.
- `docs/money_cases.json` has new expected values and 3 extra cases. I checked them again with a separate Python version; all matched.
- New property tests check that a deal is never above the exact discounted price and always less than ₦50 below it. ARCHITECTURE section 5 is updated.

**Sign-in (D-04).**
- **`/login`**: the vendor enters their email and gets a magic link. Friendly messages cover a bad email, too many emails, and addresses Supabase's built-in email won't send to.
- **`/auth/confirm`**: the link lands here. The session starts and the vendor goes to `/dashboard`, or to the page they first asked for.
  - It accepts both link styles: Supabase's default email (same browser only) and the recommended `token_hash` template (works when the link is opened on another device).
  - A bad or expired link goes back to `/login` with "That sign-in link has expired or was already used".
- **Protected routes.** `proxy.ts` (Next.js 16's new name for middleware) refreshes the session on every request. It sends signed-out visitors from `/dashboard` and `/onboarding`, and anything under them, to `/login?next=…`.
  - Pages check again on the server (`lib/auth.ts`), and row-level security protects the data.
  - `next` only accepts paths on this site, so the link can't be used to redirect people to other sites.
- **`/onboarding`**: business name, WhatsApp number, city, and the NDPA data notice with a required checkbox.
  - Numbers typed as `0803 123 4567`, `8031234567` or `+234 803 123 4567` are stored as `2348031234567`. Non-Nigerian and non-mobile numbers are rejected with a clear message.
  - `consent_at` is set from the server clock when the row is created.
  - A user who already has a vendor row is sent to the dashboard.
- **`/dashboard`**: a placeholder showing "Welcome, {business name}", with Sign out. A signed-in user with no vendor row is sent to `/onboarding`.
- **Personal data.** Error logs contain only Supabase's status and error code, never the email address, phone number or token.

**Checked:**
- `npm test`: 108 tests pass. They cover the money cases, phone normalisation (11 valid and 10 invalid formats), form validation, email check, protected paths, and the safe redirect (including `//evil.example` and `https://…`).
- `npm run lint` and `npm run build` pass. The three pages show their layout at once and load the signed-in content after.
- Against your real Supabase project, with the production server:
  - `/dashboard`, `/dashboard/products?x=1` and `/onboarding` redirect to `/login?next=…`.
  - A fake `token_hash` and a fake `code` are both rejected by Supabase and land on the "expired link" message.
  - `?next=https://evil.example` falls back to `/dashboard`.

## Files changed
- `web/lib/money.ts`, `docs/money_cases.json`, `web/tests/money.test.ts`, `docs/ARCHITECTURE.md`: round-down rule.
- `web/proxy.ts`: new. Runs the session refresh on every page.
- `web/lib/supabase/env.ts`, `server.ts`, `proxy.ts`: new. Supabase clients and the session refresh with the protected-route redirect.
- `web/lib/auth.ts`: new. `getUserId`, `requireUserId`, `getVendor`, `requireVendor`.
- `web/lib/routes.ts`: new. Protected paths and `safeNextPath`.
- `web/lib/validation/onboarding.ts`: new. Phone normalisation, onboarding and email validation.
- `web/lib/consent.ts`: new. NDPA notice text.
- `web/app/login/page.tsx`: real sign-in page (was a placeholder).
- `web/app/login/actions.ts`, `login-form.tsx`: new. Send magic link.
- `web/app/auth/confirm/route.ts`: new. Magic-link landing.
- `web/app/auth/actions.ts`: new. Sign out.
- `web/app/onboarding/page.tsx`, `actions.ts`, `onboarding-form.tsx`: new.
- `web/app/dashboard/page.tsx`: new placeholder.
- `web/components/form.tsx`, `wordmark.tsx`: new. Shared form fields, button, messages and logo.
- `web/app/globals.css`: `line` colour token (`#E5E2DA`, from the prototype).
- `web/tests/onboarding-validation.test.ts`, `web/tests/routes.test.ts`: new.
- `web/package.json`, `package-lock.json`: added `@supabase/supabase-js` and `@supabase/ssr` (Supabase's official client and Next.js cookie sessions), and `server-only` (stops server code being sent to the browser, as Next's docs recommend).
- `web/README.md`: sign-in section, folder layout, env variables now required.
- `supabase/README.md`: email template change and built-in email limits.
- `.env.example`: `NEXT_PUBLIC_SUPABASE_ANON_KEY` comment says it holds the publishable key.
- `PROGRESS.md`: this report.

## How to test
1. **Optional, recommended first:** in Supabase → Authentication → Emails → Templates, edit the link in both **Magic link** and **Confirm sign up**, as shown in `supabase/README.md`. Without this, open the email link in the same browser you signed in from.
2. `cd web`, then `npm run dev`, then open http://localhost:3000/dashboard. You should land on `/login`.
3. Enter your email (it must belong to your Supabase organisation, see below). You should see "Check your email".
4. Open the link. You should land on `/onboarding`.
   - Try a bad number such as `0123` and leaving the box unticked. Each field should show its own error.
   - Then enter real details and click **Finish setup**. You should land on `/dashboard`: "Welcome, {your business}".
5. In Supabase → Table Editor → `vendors`, your row should have `whatsapp_phone` like `234…` and `consent_at` set.
6. Click **Sign out**. You should see "You are signed out". Opening `/dashboard` should send you to `/login`.
7. Sign in again with a new link. You should go straight to `/dashboard`, not onboarding.
8. `npm test` should show 108 passed.

## Not done or broken
- **D-04 is not ticked yet.** "Sign in, finish onboarding, sign out and back in" needs a real magic-link email in your inbox. Everything else is tested. Tell me once steps 2 to 7 pass and I'll tick it.
- **Email limits.** Supabase's built-in email sends only to members of your Supabase organisation, and at most 2 emails an hour for the whole project. That's fine for your own testing (wait if you hit it), but pilot vendors can't sign in until custom SMTP is set up. See "Decisions needed".
- I didn't run a sign-in end to end myself, because that sends a real email.
- The consent text in `web/lib/consent.ts` is my plain-English draft, not legal advice.

## Decisions needed
- **Email sender for the pilot (needed before D-11 or the first vendor).** Supabase needs custom SMTP to email anyone outside your organisation, and to send more than 2 emails an hour. Options with free tiers include Resend, Brevo and Amazon SES. This adds a third-party provider, so which one do you want? Each needs a sending domain you control.
- **Consent notice.** Please review `web/lib/consent.ts`.
  - Is the wording right?
  - Should it name a contact (an email or WhatsApp number) for data requests? NDPA expects one.
  - Should we store which version of the notice the vendor agreed to? Today only the time is stored. A version column would be a schema change.
- **Open sign-up.** Any email can request a link and create an account. Fine with the SMTP allow-list for now, but for the pilot, do you want invite-only (`shouldCreateUser: false` plus inviting vendors from Supabase)?
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
After you confirm the sign-in steps: tick D-04, then D-05 Categories.
