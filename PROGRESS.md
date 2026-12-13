# Progress report

## Date and task
13 December 2026. D-11 Deploy: ticked. The Vercel tools for Claude Code are set up on this computer, with one step left for you (the MCP sign-in).

## Done
- **D-11 ticked** in `docs/ROADMAP.md`. The dashboard is live at https://chat2shop-seven.vercel.app.
  - Vercel project `chat2shop`, team `yusufs-projects-70ccf193`, Root Directory `web`.
  - Every push to `main` deploys.
- **Your phone check passed:** sign-in with a magic link and adding a product.
- **My checks on the live URL:**
  - `/` and `/login` return 200 from Vercel. `/dashboard` sends a signed-out visitor to `/login?next=%2Fdashboard`. In Chrome, the sign-in page shows "Sign in" with the email field.
  - Your Supabase project's auth service answers (200).
  - The Supabase URL isn't in the sign-in page's browser code, which fits the sign-in running on the server. Your phone sign-in shows the live site reaches Supabase.
  - I didn't sign in from Chrome, because that would send a magic link to your email.
- **README:** the root `README.md` has a new "Live" section. It gives the URL, the Vercel project and team, and the Supabase Site URL and redirect URLs. `web/README.md` points to the live URL.
- **Vercel set up for Claude Code** (on this computer, not in the repo), following https://vercel.com/get-started.md. The `?team=` and `?user=` versions give the same steps.
  - **CLI:** Vercel CLI 69.1.0 installed with `npm install --global vercel@latest`. Signed in as `feexie` after you approved the device code.
  - **Plugin:** `vercel setup plugin --agent claude-code --yes` failed and named the manual command. `claude plugins install vercel@claude-plugins-official` then installed plugin version 0.56.0, user scope, enabled. Its commands include `/vercel:status`, `/vercel:deploy`, `/vercel:env` and `/vercel:bootstrap`.
  - **MCP:** the plugin already brings the Vercel MCP server, listed as `plugin:vercel:vercel` at exactly `https://mcp.vercel.com`. So I did not run `vercel mcp --clients "Claude Code"`, which would add a second copy of the same server. It is not signed in yet (see How to test).
  - **No project linked or created.** There is no `.vercel` folder in the repo, and I didn't use `--project`, templates or `--temporary`.
  - **No auto-approve rules were added,** so every Vercel MCP action still asks you first.

## Files changed
- `docs/ROADMAP.md`: D-11 ticked.
- `README.md`: new "Live" section with the production URL, Vercel project and Supabase auth URLs.
- `web/README.md`: deploy section points to the live URL.
- `PROGRESS.md`: this report.
- Outside the repo (this computer only): the Vercel CLI installed globally, the CLI signed in, and the Vercel plugin installed for Claude Code at user scope.

## How to test
1. Open https://chat2shop-seven.vercel.app on your phone and sign in. The dashboard should load.
2. In a terminal, run `vercel whoami`. It should print `feexie`.
3. **Sign the Vercel MCP server in (your step):**
   - In Claude Code, type `/mcp`, select `plugin:vercel:vercel`, and choose Authenticate.
   - Check that the sign-in page is on `vercel.com` and approve it.
   - Afterwards, `claude mcp list` should show it as Connected.
   - Then ask me to run the guide's two read-only checks: a docs search and listing your teams.

## Not done or broken
- **The Vercel MCP server isn't signed in yet,** so the guide's last check (a docs search, then listing your teams) hasn't run. It needs step 3 above.
- **The plugin warns it "needs bun"** for some packages, and bun isn't installed. Its hooks run on `node`, which you have. bun looks like it's only for the plugin's own build and tests. I didn't install bun; say if you want it.
- **D-10a is still deferred** (no sending domain).

## Decisions needed
- **Plugin telemetry:** the Vercel plugin sends anonymous usage events to Vercel by default (a daily ping, a random install ID, and the names of its skills when used; no prompts, commands or file paths). Keep it, or turn it off with the environment variable `VERCEL_PLUGIN_TELEMETRY=off`?
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
Gate 1: you add 10 real products and set a Friday deal on the live dashboard. After you confirm the gate, A-01 API service.
