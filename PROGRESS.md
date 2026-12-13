# Progress report

## Date and task
13 December 2026. A-01 API service. Gate 1 recorded as passed (you confirmed 10+ products and a Friday deal live).

## Done
- **The API service exists** in `api/` (FastAPI) and runs locally.
  - `GET /health` returns `{"status":"ok"}`. Render will use it as its health check.
  - `/health` doesn't touch Supabase, so it stays fast and works even before secrets are set.
- **Settings from env.** `app/config.py` reads environment variables, and `api/.env` locally.
  - The service role key is held as a secret value, so it never shows up when settings are printed or logged.
  - New variables `APP_ENV` and `LOG_LEVEL` are in `.env.example` with comments. A test fails if an API setting is ever missing from `.env.example`.
- **Supabase client.** `app/db.py` provides `get_db()`, the one service-role client.
  - It is created on first use. It keeps no user session, and database calls time out after 10 seconds.
  - Checked against the Supabase Python docs and the installed library.
- **Structured logging.** Every log line is one JSON object on stdout, which is where Render shows logs.
  - Each request logs its id, method, path, status and duration.
  - Query strings, bodies and message text are never logged (NDPA). Uvicorn's own access log is switched off because it prints full URLs.
- **Tests.** pytest is set up with 15 tests: health, request logging without query strings, settings, the db client and the log format. `ruff format` and `ruff check` are clean.
- **Checked by hand:** I started the server locally. `curl localhost:8765/health` returned `{"status":"ok"}` and the JSON log lines looked right.
- **Render deploy is ready, not done.** `render.yaml` (a Render Blueprint) describes a free web service: Python 3.12, region Frankfurt, health check `/health`. The step-by-step guide is in `api/README.md`. All settings were checked against Render's docs.
- **Gate 1** is marked as passed in `docs/ROADMAP.md`.

## Files changed
- `api/app/main.py`: new. FastAPI app, `/health`, request log middleware, `/docs` in development only.
- `api/app/config.py`: new. Settings from env.
- `api/app/db.py`: new. Service-role Supabase client.
- `api/app/log.py`: new. JSON log formatter and setup.
- `api/app/__init__.py`, `api/tests/__init__.py`: new, empty.
- `api/tests/conftest.py`, `test_health.py`, `test_config.py`, `test_db.py`, `test_log.py`: new tests.
- `api/requirements.txt`: new. Pinned runtime packages (fastapi, uvicorn, pydantic, pydantic-settings, supabase, httpx).
- `api/requirements-dev.txt`: new. Adds pytest and ruff.
- `api/pyproject.toml`: new. pytest and ruff settings.
- `api/README.md`: how to run, test and deploy to Render.
- `render.yaml`: new. Render Blueprint for the API.
- `.python-version`: new. `3.12`, so Render uses Python 3.12.
- `.env.example`: `APP_ENV` and `LOG_LEVEL` added.
- `docs/ROADMAP.md`: Gate 1 passed; A-01 status note.
- `PROGRESS.md`: this report.

## How to test
1. **Tests (PowerShell):**
   - `cd api`
   - `python -m venv .venv` (or `py -3.12 -m venv .venv` if you install 3.12)
   - `.venv\Scripts\Activate.ps1`
   - `pip install -r requirements-dev.txt`
   - `pytest`. You should see 15 passed.
2. **Local server:** `uvicorn app.main:app --reload --port 8000`, then open http://localhost:8000/health. You should see `{"status":"ok"}`.
3. **Render:** follow "Deploy to Render" in `api/README.md` (New → Blueprint → the chat2shop repo, then paste the two Supabase secrets). Then open `https://<your-service>.onrender.com/health` and send me the URL.

## Not done or broken
- **A-01 is not ticked yet.** One of its checks is "`/health` returns ok on Render", and only you can create the Render service (it needs your Render account). Once you send the live URL, I'll check it and tick A-01.
- **Only Python 3.14 is on this computer.** I developed and tested with 3.14, but the code targets 3.12 (ruff checks for that), and Render will run 3.12. You can install 3.12 if you want an exact local match; it isn't required.
- **No live Supabase call was made.** There is no `api/.env` yet. The client is tested to build correctly, and the first real queries come in A-03.
- One harmless test warning: Starlette deprecates using `httpx` in its test client. Tests still pass, and I left it alone rather than switch packages without a reason.
- D-10a still deferred (no sending domain). The Vercel MCP checks are still waiting on a reconnect (see the last report).

## Decisions needed
- **Render region:** I picked Frankfurt, the closest Render region to Nigeria. It can't be changed once the service exists, so say now if you want another one.
- **Free plan sleep:** Render's free service sleeps after 15 minutes idle, and the first request after that is slow. That's fine for building. Before real buyers' webhooks arrive (Gate 2), we need either a keep-awake ping or a paid plan. No action now.
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
A-02 Meta webhook (after you deploy A-01 to Render and I tick it).
