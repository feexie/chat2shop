# Progress report

## Date and task
13 December 2026. A-01 API service, moved from Render to Vercel. **A-01 is ticked.**

## Done
- **The API is live on Vercel:** https://chat2shop-api.vercel.app/health returns `{"status":"ok"}` (checked from here after the deploy).
  - It is its own Vercel project, `chat2shop-api`, in the same team as the dashboard. Root Directory `api`, framework FastAPI, entrypoint `app.main:app`, Python 3.12.
  - It's connected to GitHub, so every push to `main` deploys it, like the dashboard.
  - I created the project and its settings with the Vercel CLI, signed in as you.
- **Checked on the live URL:**
  - `/docs` and `/openapi.json` return 404 in production, as intended.
  - Unknown paths return 404.
  - Every response has an `x-request-id`.
  - The live logs show our one-line JSON entries, with no query strings: a test phone number in a query string was not logged.
- **One deploy fix along the way.** The first deploy crashed with "No module named fastapi". Vercel installs packages from `pyproject.toml` when that file exists, and it had none listed, so `requirements.txt` was ignored.
  - The packages are now listed in `pyproject.toml` as well, and a test fails if the two lists ever differ.
- **Settings in Vercel:**
  - `APP_ENV=production` for production and `development` for previews.
  - `LOG_LEVEL=INFO`.
- **Checked against Vercel's docs** (FastAPI, Python runtime, Python version, function limits, duration, Fluid compute, Hobby plan). Doc links are in the code comments and in `docs/ARCHITECTURE.md`.
- **Function limits written down** in `docs/ARCHITECTURE.md`, under "API hosting limits":
  - 300 s per request (default and maximum on Hobby)
  - 4.5 MB request and response bodies
  - 2 GB memory
  - 500 MB bundle
  - 500 ms shutdown cleanup
  - monthly allowances (1M invocations, 4 active CPU-hours)
- **Render kept as an alternative.** `render.yaml` and the steps in `api/README.md` are marked "not used", with the reason (card needed, free plan sleeps).
- **A-01's acceptance check** now reads "`/health` returns ok locally and on the Vercel API URL", with a note on why it changed.
- **Checks:** `pytest` passes 20 tests (up from 15), and ruff is clean. The dashboard redeployed fine and still loads.

## Files changed
- `api/pyproject.toml`: `[tool.vercel] entrypoint = "app.main:app"`; packages listed in `dependencies`.
- `api/.python-version`: new, `3.12`, read by Vercel.
- `api/.vercelignore`: new; keeps `.venv`, `.env` and tests out of uploads.
- `api/tests/test_deploy_config.py`: new. Checks the entrypoint is the FastAPI app, Python 3.12 is pinned, packages are pinned and match between `pyproject.toml` and `requirements.txt`, and secrets and tests are ignored.
- `api/README.md`: "Deploy (Vercel, free)" section with the settings and environment variables; Render moved to "Alternative (not used)".
- `render.yaml`: marked as an alternative only.
- `docs/ARCHITECTURE.md`: hosting is Vercel for both projects; new "API hosting limits" table.
- `docs/ROADMAP.md`: A-01 ticked, acceptance check changed; P-05 note on schedulers.
- `README.md`: API production URL and project.
- `PROGRESS.md`: this report.

## How to test
1. Open https://chat2shop-api.vercel.app/health on your phone. You should see `{"status":"ok"}`.
2. Tests (PowerShell):
   - `cd api`
   - `.venv\Scripts\Activate.ps1` (set up as in `api/README.md`)
   - `pip install -r requirements-dev.txt`
   - `pytest`. You should see 20 passed.
3. In Vercel, open project **chat2shop-api** → Settings:
   - Root Directory is `api`.
   - Environment Variables shows `APP_ENV` and `LOG_LEVEL`.

## Not done or broken
- **Supabase secrets aren't in the API project yet.** They aren't on this computer, so I couldn't add them. Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (mark it **Sensitive**) in Vercel → chat2shop-api → Settings → Environment Variables, then redeploy. `/health` doesn't need them; A-03 does.
- The first commit of this change (`a4b8a61`) deployed a broken API for about two minutes, before the fix (`7a3ab20`). Nothing used the API yet.
- **Not checked yet, before A-02:**
  - whether FastAPI background tasks finish after the response on Vercel
  - Vercel's cron limits on Hobby, for P-05
- **Both projects rebuild on every push**, even when only `web/` or only `api/` changed. Harmless now, but it uses build minutes. An "ignored build step" can fix it later.
- D-10a still deferred (no sending domain).

## Decisions needed
- **Region:** the API function runs in Vercel's default region, Washington (`iad1`). It should sit next to the Supabase database. Which region is your Supabase project in (Supabase → Project Settings → General)? If it's in Europe, I'll move the API to London or Frankfurt in a small follow-up.
- **Commercial use on Hobby:** Vercel's free plan pages I read don't say the plan is non-commercial. They point to the Terms of Service for that, which I didn't read. Please check the terms before the paid pilot starts, since vendors will pay for Chat2Shop.
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
A-02 Meta webhook.
