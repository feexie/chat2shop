# Progress report

## Date and task
13 December 2026. D-10 follow-up: business name field in Settings, so vendors can fix their own name (answers last report's question). Also Vercel plugin telemetry off.

## Done
- **Business name in Settings.** A new "Business name" field at the top of Settings, filled with the saved name.
  - Required, 2 to 80 characters after trimming. Runs of spaces inside the name become one space.
  - This is the same rule onboarding uses. It now lives in one shared function, `validateBusinessName` in `lib/validation/onboarding.ts`, so onboarding and Settings can't drift apart.
  - Errors show by the field, and everything else you typed stays.
- **Saved only on your own row.** Saving is still one update of the `vendors` row with your own id. The `vendors_update_own` RLS policy blocks every other row. A new test checks that the policy is still in the migration.
- **Welcome line updates straight away.** After a save, the whole dashboard is refreshed, so "Welcome, …" shows the new name.
- **Vercel plugin telemetry is off.** `VERCEL_PLUGIN_TELEMETRY=off` is set under `env` in your Claude Code user settings (`C:\Users\HP\.claude\settings.json`, outside the repo). It takes effect from the next Claude Code session.
- **Checks:** `npm test` passes 373 tests (up from 363). `npm run lint` shows no warnings and `tsc --noEmit` is clean.

## Files changed
- `web/lib/validation/onboarding.ts`: shared `validateBusinessName` and exported `BUSINESS_NAME_MIN` and `BUSINESS_NAME_MAX`; onboarding uses them.
- `web/lib/settings.ts`: business name added to the form values, the loaded row, the form reader, validation and the update (five columns now).
- `web/lib/settings-data.ts`: also loads `business_name`.
- `web/app/dashboard/settings/actions.ts`: refreshes the whole dashboard after saving, not only Settings.
- `web/app/dashboard/settings/settings-form.tsx`: new "Business name" field with hint and error.
- `web/tests/settings.test.ts`: name rules (empty, 1 character, 81 characters, trimming, the 2 and 80 limits), and a check that Settings and onboarding agree.
- `web/tests/settings-action.test.ts`: five columns, own row only, bad names never saved, RLS policy present.
- `web/tests/settings-form.test.tsx`: name shown, fixed and kept after saving; error by the field.
- `PROGRESS.md`: this report.

## How to test
1. `cd web`, then `npm test`. You should see 373 passed.
2. After this push deploys to https://chat2shop-seven.vercel.app:
   - Open **Settings**. "Business name" shows `CCalabar Kitchen`.
   - Change it to the right spelling and press **Save settings**. You should see "Settings saved."
   - Open the dashboard home. It says "Welcome, " with the new name.
3. Try clearing the name or typing one letter, then save. You should see "Enter your business name." and nothing is saved.

## Not done or broken
- **Vercel MCP checks not run.** In this session the Vercel MCP still offers only its sign-in tools. The docs search and `list_teams` tools never loaded, so neither check ran. A sign-in done in another window or before this session started usually needs a restart to show up here. Restart Claude Code (or run `/mcp` → `plugin:vercel:vercel` → Reconnect), then ask me again.
- **The business name typo isn't fixed in the data.** I left the spelling to you; the Settings field now lets you fix it yourself (step 2).
- D-10a is still deferred (no sending domain).

## Decisions needed
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
Gate 1: you add 10 real products and set a Friday deal on the live dashboard. After you confirm the gate, A-01 API service.
