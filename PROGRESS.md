# Progress report

## Date and task
13 December 2026. D-04 follow-up: new data request contact in the onboarding consent notice (consent version 3). Also the "CCalabar Kitchen" business name typo, which needs one step from you.

## Done
- **Consent notice contact changed.** The onboarding data notice now says "For data requests or questions, email yusuf.axora@gmail.com."
- **Consent version raised from 2 to 3** (`CONSENT_VERSION` in `web/lib/consent.ts`), because the notice text changed.
  - New vendors who agree from now on are stored with `consent_version` `3`. Nothing needs to run in Supabase; the column already accepts any number.
  - The contact is the only change, with no new data and no new use. So vendors who agreed to version 2 don't need to agree again, as the rule in `lib/consent.ts` allows.
  - The version history is noted in `lib/consent.ts` and in the comment of `supabase/migrations/002_consent_version.sql`, where the list of versions lives. Comment only; no SQL changed.
- **New test** `web/tests/consent.test.ts`: the notice names yusuf.axora@gmail.com, no longer mentions the old address, and the version is 3 (digits only, as the database check requires).
- **Business name typo found.** It's your vendor row's `business_name`, shown on the live dashboard as "Welcome, CCalabar Kitchen". The name isn't in the repo, and the dashboard has no field to edit it, so the fix is one change in Supabase (How to test, step 3).
- **Checks:** `npm test` passes 363 tests (up from 361). `npm run lint` shows no warnings and `tsc --noEmit` is clean.
- **Earlier today:** D-11 ticked (live at https://chat2shop-seven.vercel.app). The Vercel CLI and the Vercel plugin for Claude Code are set up on this computer.

## Files changed
- `web/lib/consent.ts`: new contact email; `CONSENT_VERSION` 3; version note.
- `supabase/migrations/002_consent_version.sql`: comment lists version 3 (no SQL change).
- `web/tests/consent.test.ts`: new. Contact email and version tests.
- `PROGRESS.md`: this report.

## How to test
1. `cd web`, then `npm test`. You should see 363 passed.
2. **Consent notice:** after this push deploys, open `/onboarding` while signed in as a user with no shop yet (for example a vendor you invite). The notice ends with "For data requests or questions, email yusuf.axora@gmail.com." Once they finish onboarding, their `vendors` row has `consent_version` `3`.
3. **Fix the business name:**
   - In Supabase, open **Table Editor → vendors**.
   - Find the row with `CCalabar Kitchen` and change `business_name` to the corrected spelling.
   - Reload the dashboard: the welcome line shows the new name.

## Not done or broken
- **The business name isn't fixed yet.** It's live data in Supabase, and there's no edit field in the dashboard (only onboarding sets it). See step 3 above.
- **The Vercel MCP server still needs your sign-in:** in Claude Code, `/mcp` → `plugin:vercel:vercel` → Authenticate. Then I'll run the docs search and teams list checks.
- D-10a is still deferred (no sending domain).

## Decisions needed
- **Spelling:** your message says "Calaber kitchen", but the name in Supabase is "CCalabar Kitchen", with "Calabar" like the city. Should it be "Calabar Kitchen" (only the extra C removed), or exactly "Calaber Kitchen"?
- Should vendors be able to edit their business name in Settings? It's a small addition, and it would let vendors fix typos like this themselves.
- **Vercel plugin telemetry:** keep it, or set `VERCEL_PLUGIN_TELEMETRY=off`?
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
Gate 1: you add 10 real products and set a Friday deal on the live dashboard. After you confirm the gate, A-01 API service.
