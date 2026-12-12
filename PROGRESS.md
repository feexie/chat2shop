# Progress report

## Date and task
12 December 2026. D-09 Orders list: ticked after your check, and short order codes kept for the pilot. D-08 fix: the promo form kept no category after an overlap error. D-10 Settings: built, waiting for your check before I tick it.

## Done
- **D-09 ticked** in `docs/ROADMAP.md`. Orders keep the short codes (for example `#3F9A2C`) for the pilot, as you decided.

### Promo form fix (D-08), and the same bug in the product form
- **Cause:**
  - React 19 resets a form after its action runs. The reset puts each `<select>` back to the option it had when it was first shown, not the one sent back with the error.
  - Text inputs aren't affected, which is why the dates stayed.
  - In a test, the category reset after *every* error. You saw it on the overlap error because that's the error you get with a valid category.
- **Fix:** the form now rebuilds after each submission, using the values the server sent back. So after an overlap error, a database overlap error (23P01) or any other error, the category you chose stays. A successful save still clears the form.
- **First fix attempt failed:** a separate counter fired too early and rebuilt the form with the old values. The counter now lives in the action's own state, so the rebuild and the returned values arrive together.
- **Tests:** five new ones cover the pre-check overlap error, the 23P01 error, another field error, changing category between two failed saves, and a successful save clearing the form. They pass with the fix, and 5 failed with the fix removed.
- **Same bug in Add product (D-06):** after an error such as price `24k`, Category (with more than one category, like your three) and Status went back to their first option. Fixed the same way, with a test that first failed.

### Settings (D-10)
- **New Settings page** (`/dashboard/settings`), with a Settings tab in the nav.
- **Replies:** Draft (recommended: you approve each reply with one tap) or Auto (sent straight away). New vendors get Draft from the database default; onboarding never sets it. A note says it takes effect once the assistant is connected to a channel.
- **Business hours:**
  - One row per day: tick the days you're open, then set the opening and closing time (Nigeria time).
  - Until you save, Monday to Saturday 09:00 to 18:00 is suggested, marked "Not saved yet".
  - Closing must be after opening. Unticked days ignore their times.
- **Delivery note:** up to 500 characters, which the assistant will share when buyers ask about delivery. Left empty, it's stored as empty.
- **Low-stock alert:** a whole number from 0 to 1000 (default 2). 0 means alert only when sold out.
- **Connections, status only:** WhatsApp, Instagram, Facebook Messenger and OPay, each shown as Not connected, Pending, Connected, Disconnected or Needs attention, read from the database. There are no buttons, so nothing pretends to connect yet.
- **Saving:**
  - Only those four columns are written, and only on your own row (row-level security).
  - After a save, the form shows exactly what was saved. After an error, everything you typed stays, including the reply-mode choice and the ticked days, with each message next to its field.
- **Business hours storage format:** `{"mon": {"open": "09:00", "close": "19:00"}, …, "sun": null}`. Days are `mon` to `sun`, times are 24-hour Nigeria time, and `null` means closed. It's documented in `lib/settings.ts` and `docs/ARCHITECTURE.md`, for the agent's `get_business_info` tool later.
  - The seed's demo vendor now uses this format.
  - Any other shape, such as the old seed's `{"mon_sat": …}` still in your project's demo row, counts as "not set".

### Checks
- **Database, on a local copy of the schema:**
  - a vendor inserted the way onboarding does it gets `reply_mode` `draft`, no hours, no note, and threshold 2
  - a settings save is stored as expected
  - an invalid reply mode or a negative threshold is refused by the database
  - the new seed hours load in the new format
- **Your real Supabase API:** all four settings queries passed its syntax checks. Run signed out, each was refused with "permission denied" before touching any data.
- **Your signed-in Chrome:**
  - Settings showed Draft, the suggested hours marked "Not saved yet", threshold 2, and all four connections "Not connected".
  - An invalid save (Monday closing 08:00, threshold "many", Auto chosen) showed both errors and kept Auto, 08:00 and "many".
  - A reload confirmed nothing was saved, and the dev log had no prerender errors.
- **Code checks:** `npm test` passes 360 tests (up from 323). `npm run lint` shows no warnings, and `tsc` and `npm run build` pass.

## Files changed
- `docs/ROADMAP.md`: D-09 ticked.
- `docs/ARCHITECTURE.md`: business hours format on the vendors row.
- `web/app/dashboard/promos/promo-forms.tsx`: category kept after errors; the form rebuilds from the action state.
- `web/app/dashboard/products/new/product-form.tsx`: category and status kept after errors, the same way.
- `web/app/dashboard/settings/page.tsx`: new. Settings page.
- `web/app/dashboard/settings/settings-form.tsx`: new. Reply mode, hours, delivery note, low-stock form.
- `web/app/dashboard/settings/connections.tsx`: new. Status-only connection list.
- `web/app/dashboard/settings/actions.ts`: new. `updateSettings`.
- `web/lib/settings.ts`: new. Hours format, form reading, validation, defaults.
- `web/lib/settings-data.ts`: new. Loads settings and connection statuses.
- `web/app/dashboard/layout.tsx`: Settings tab.
- `web/tests/promo-forms.test.tsx`: category-kept tests; mock typed.
- `web/tests/product-form.test.tsx`: category and status kept after a price error.
- `web/tests/settings.test.ts`: new. Hours format, validation, defaults; the seed's hours are in the format.
- `web/tests/settings-action.test.ts`: new. Only four columns saved, on your row; onboarding never sets `reply_mode`.
- `web/tests/settings-form.test.tsx`: new. New-vendor defaults; saved values and typed values survive React's form reset.
- `supabase/seed.sql`: demo vendor hours in the new format.
- `web/README.md`: Settings section; note on forms with server actions.
- `PROGRESS.md`: this report.

## How to test
1. `cd web`, then `npm test`. You should see 360 passed.
2. **Promo form fix:** in Promos, make a promo on a category, then try an overlapping one in the same category. After "… already has a promo …", Category still shows your choice.
3. **Product form fix:** in Add product, choose your second category and Status Hidden, enter price `24k` and save. The error shows, and Category and Status keep your choices.
4. **Settings: new vendor defaults.** Open Settings. Draft is selected, the hours say "Suggested hours below. Not saved yet.", the threshold is 2, and all connections show Not connected.
5. **Save and reload:**
   - Choose Auto and untick Saturday.
   - Tick Sunday and set it to 12:00 to 16:00.
   - Write a delivery note, set the threshold to 5, and save. You should see "Settings saved."
   - Reload the page: every value is still there, and "Not saved yet" is gone.
   - In Supabase, your vendor row has `reply_mode` `auto`, `business_hours` with `"sat": null` and Sunday's times, and `low_stock_threshold` 5.
6. **Errors:** set Monday's closing time before its opening time, and the threshold to `many`. Save. Both messages show, and what you typed stays.
7. **Default for new vendors:** a vendor you invite (or the seed row) starts with `reply_mode` `draft` without anyone setting it.
8. Put your settings back the way you want them, for example Draft.

## Not done or broken
- **D-10 is not ticked yet:** it waits for your check.
- **Connections are placeholders,** as the roadmap asks. Connecting WhatsApp, Instagram and Messenger comes in Phase 2, and OPay in P-06.
- **Business hours can't run past midnight** (for example 20:00 to 02:00): closing must be after opening on the same day.
- **Your project's demo vendor row** still has the old hours shape, because the seed uses "do nothing if it exists". It reads as "not set" and only matters for the demo shop.

## Decisions needed
- **Prices in the delivery note.** CLAUDE.md says any agent reply with a ₦ amount that didn't come from the database must be blocked. A vendor might write "Delivery ₦2,000 within Abuja" in the note. Should the agent be allowed to quote amounts from the vendor's own note (it is stored in the database), or should delivery fees become a separate kobo field later, with the note kept free of amounts? For now the note accepts any text.
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
After your check: tick D-10, then D-10a Custom sign-in email (Resend SMTP). It needs your sending domain and DNS access.
