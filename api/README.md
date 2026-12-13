# api/: backend service

Python 3.12 FastAPI service. It receives WhatsApp, Instagram and Messenger webhooks, runs the sales agent (Llama on Groq), transcribes voice notes (Whisper on Groq), creates payment accounts and handles payment webhooks (OPay first), and sends vendor alerts. It uses the Supabase service role key, so every query must filter by `vendor_id` itself.

**Status:** A-01 done locally: `GET /health`, settings from env, the Supabase client, JSON logs and tests.

## What is here

| File | What it does |
| --- | --- |
| `app/main.py` | The FastAPI app, `GET /health`, and one log line per request |
| `app/config.py` | Settings from environment variables (and `api/.env` locally) |
| `app/db.py` | `get_db()`: the one Supabase client, with the service role key, made on first use |
| `app/log.py` | JSON logs to stdout. Never log message text, phone numbers, names, query strings or bodies |
| `tests/` | pytest tests |
| `requirements.txt` | What Render installs. `requirements-dev.txt` adds pytest and ruff |

## Run it locally

Use Python 3.12 if you have it (`py -3.12`). Any Python from 3.12 up works for development; Render runs 3.12.

PowerShell:

```powershell
cd api
py -3.12 -m venv .venv          # or: python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

Then open http://localhost:8000/health. You should see `{"status":"ok"}`. API docs are at http://localhost:8000/docs (development only).

Tests and formatting, in a second terminal (venv active, inside `api/`):

```powershell
pytest
ruff format .
ruff check .
```

MSYS2 UCRT64 terminal: same steps, but create the venv with `python -m venv .venv` and activate with `source .venv/Scripts/activate` (or `source .venv/bin/activate` if your Python is the MSYS2 build).

Copy the root `.env.example` to `api/.env` and fill in at least `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. `/health` works without them; anything that uses the database needs them.

## Deploy to Render (free, no Docker)

The Blueprint `render.yaml` at the repo root describes the service. Render docs: https://render.com/docs/infrastructure-as-code

1. Sign in at https://dashboard.render.com with GitHub and allow access to `feexie/chat2shop`.
2. **New → Blueprint**, choose the `chat2shop` repo, branch `main`. Render reads `render.yaml` and shows one free web service, `chat2shop-api`.
3. It asks for the two secrets. Paste the same values as in `api/.env`:
   - `SUPABASE_URL`: your Supabase Project URL.
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase → Project Settings → API keys → the secret (service role) key. Never put it in `web/` or in Vercel.
4. **Apply.** The first build takes a few minutes. When it is live, open `https://<your-service>.onrender.com/health`. You should see `{"status":"ok"}`.
5. Put that URL in Vercel as `NEXT_PUBLIC_API_URL` when `web/` first calls the API (A-12).

What the Blueprint sets: Python 3.12 (from `.python-version`), region Frankfurt (closest to Nigeria; can't be changed later), build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/health`, `APP_ENV=production` (no `/docs`).

**Free plan limits** (https://render.com/docs/free): the service sleeps after 15 minutes without traffic, and the first request after that is slow while it wakes. That's fine for testing. Before real buyers' webhooks arrive (Gate 2), we need a way to keep it awake or a decision on a paid plan. Ask first. 750 free instance hours a month per workspace; a sleeping service uses none.

**New secrets later:** Render only asks for `sync: false` values when the Blueprint is first created. Add later ones (Meta, Groq, OPay) in the service's **Environment** tab.
