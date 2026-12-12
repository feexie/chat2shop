# Progress report

## Date and task
12 December 2026. D-10 Settings: ticked after your check, plus your delivery-price decision. D-10a Custom sign-in email: deferred (no domain yet). D-11 Deploy: started, waiting on you for the two environment values.

## Done
- **D-10 ticked** in `docs/ROADMAP.md`.
- **Delivery note hint.** Under the Delivery note field, Settings now says: "Describe how delivery works. Delivery fees will have their own field." The field points to this hint for screen readers, and a new test checks both.
- **Your decision is written into the agent spec.** `docs/AGENT_SPEC.md` section 3 now says:
  - the agent never quotes a ₦ amount from the delivery note, even though the note is stored in the database
  - only slots fill amounts, so the guard blocks an amount in the note like any other unslotted price
- **New roadmap item A-06a Delivery fee**, placed before A-07 Agent core so it lands before the agent goes live:
  - a `vendors.delivery_fee_kobo` field: integer kobo, null means not set, 0 means free
  - one flat fee for now; zones come later
  - a Delivery fee field in Settings
  - the agent gets the fee as a `{{delivery_fee}}` slot
  - a guard test shows "Delivery ₦2,000" typed in the note is blocked
- **D-10a marked deferred** in the roadmap (no sending domain yet). It still has to be done before you invite vendors outside the Supabase organisation, because Supabase's built-in email only reaches organisation members.
- **D-11 started.** In your Chrome, Vercel's New Project page is open with everything filled in: the `feexie/chat2shop` repo, branch `main`, Root Directory `web`, Next.js, project name `chat2shop`, on your free Hobby team. Nothing is deployed yet.
  - I stopped before the environment variables. One of them is the Supabase key, and I don't type keys into forms.
- **Checks:** `npm test` passes 361 tests (up from 360). `npm run lint` shows no warnings and `tsc --noEmit` is clean.

## Files changed
- `docs/ROADMAP.md`: D-10 ticked; D-10a marked deferred; new A-06a Delivery fee item before A-07.
- `docs/AGENT_SPEC.md`: never quote a ₦ amount from the delivery note; delivery fees come through a slot.
- `web/app/dashboard/settings/settings-form.tsx`: new delivery note hint text.
- `web/tests/settings-form.test.tsx`: test for the hint and its link to the field.
- `web/README.md`: Settings section notes the delivery-note rule and A-06a.
- `PROGRESS.md`: this report.

## How to test
1. `cd web`, then `npm test`. You should see 361 passed.
2. Open Settings. Under "Delivery note" you should see "Describe how delivery works. Delivery fees will have their own field."
3. **Finish the D-11 deploy.** On the Vercel New Project tab I left open in Chrome:
   - Open **Environment Variables** and add these two, copying each value from `web/.env.local`:
     - `NEXT_PUBLIC_SUPABASE_URL`
     - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - Leave out `NEXT_PUBLIC_API_URL` until `api/` is on Render (A-01). The dashboard doesn't use it yet.
   - Click **Deploy**, wait for it to finish, and copy the production URL (likely `https://chat2shop….vercel.app`).
4. In Supabase, go to **Authentication → URL Configuration**. Set the **Site URL** to the Vercel URL, and add `https://<your-vercel-url>/**` under **Redirect URLs**. Keep `http://localhost:3000/**` so local sign-in still works.
5. On your phone, open the URL, sign in with a magic link, and add a product. That is D-11's acceptance check.
6. Send me the URL. I'll add it to `README.md`, run the same check from Chrome, and tick D-11.

## Not done or broken
- **D-11 is not ticked:** the deploy waits on steps 3 and 4 above, and then your phone check.
- **The production URL isn't in `README.md` yet,** because it doesn't exist until the first deploy.
- **D-10a is deferred.** Until it's done, magic links only reach members of your Supabase organisation and are limited to about 2 emails an hour. That's fine for your own phone check.

## Decisions needed
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.
- For A-06a: should a vendor be able to choose "Delivery fee: ask me" (hand-off to you) instead of a flat fee, for vendors whose fees vary too much? I'd treat null (not set) that way unless you say otherwise.

## Suggested next task
Finish D-11 Deploy (steps 3 to 6 above). Then Gate 1: you add 10 real products and set a Friday deal on the live dashboard.
