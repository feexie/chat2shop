# api/: backend service

Python 3.12 FastAPI service. It receives WhatsApp, Instagram and Messenger webhooks, runs the sales agent (`openai/gpt-oss-120b` on Groq), transcribes voice notes (Whisper on Groq), creates payment accounts and handles payment webhooks (OPay first), and sends vendor alerts. It uses the Supabase service role key, so every query must filter by `vendor_id` itself.

**Status:** A-01: `GET /health`, settings from env, the Supabase client, JSON logs and tests. Hosted on Vercel as project `chat2shop-api`.

## What is here

| File | What it does |
| --- | --- |
| `app/main.py` | The FastAPI app, `GET /health`, and one log line per request |
| `app/config.py` | Settings from environment variables (and `api/.env` locally) |
| `app/db.py` | `get_db()`: the one Supabase client, with the service role key, made on first use |
| `app/channels/meta_webhook.py` | `GET` and `POST /webhooks/meta`: Meta verification and signed events (setup: `docs/META_SETUP.md`) |
| `app/channels/normalise.py` | WhatsApp, Instagram and Messenger payloads into one `IncomingMessage` shape |
| `app/channels/store.py` | Stores incoming messages through the database function `ingest_incoming_message` (migration 004) |
| `app/channels/send.py` | Sends text and images on WhatsApp, Messenger and Instagram; checks the 24-hour rule; records `sent` or `failed` and counts usage (migration 005) |
| `app/send_test.py` | `python -m app.send_test VENDOR_ID CONVERSATION_ID --text "..."`: one live test send |
| `app/log.py` | JSON logs to stdout. Never log message text, phone numbers, names, query strings or bodies |
| `tests/` | pytest tests |
| `pyproject.toml` | What Vercel installs (`dependencies`), the Vercel entrypoint (`[tool.vercel] entrypoint = "app.main:app"`), pytest and ruff settings |
| `requirements.txt` | The same packages, for local setup and Render. A test fails if it differs from `pyproject.toml`. `requirements-dev.txt` adds pytest and ruff |
| `.python-version` | `3.12`, read by Vercel |
| `.vercelignore` | Keeps `.venv`, `.env` and tests out of the upload |

## Run it locally

Use Python 3.12 if you have it (`py -3.12`). Any Python from 3.12 up works for development; Vercel runs 3.12.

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

## Deploy (Vercel, free)

`api/` is its own Vercel project, separate from the dashboard. Docs: https://vercel.com/docs/frameworks/backend/fastapi

| Setting | Value |
| --- | --- |
| Project | `chat2shop-api`, team `yusufs-projects-70ccf193` |
| Root Directory | `api` |
| Framework | FastAPI. Entrypoint `app.main:app` from `pyproject.toml` |
| Python | 3.12, from `api/.python-version` (also Vercel's default) |
| Region | `cdg1` (Paris), next to Supabase (eu-west-3). Set in `api/vercel.json` |
| Builds | When `api/` changed since the last deploy, or on a Redeploy of the same commit (`ignoreCommand` in `api/vercel.json`) |
| Git | `feexie/chat2shop`, branch `main`. Every push to `main` deploys |
| Production URL | https://chat2shop-api.vercel.app (`/health` returns `{"status":"ok"}`) |

Environment variables (Vercel → chat2shop-api → Settings → Environment Variables):

| Name | Production | Preview |
| --- | --- | --- |
| `APP_ENV` | `production` (no `/docs`) | `development` |
| `LOG_LEVEL` | `INFO` | `INFO` |
| `SUPABASE_URL` | Your Supabase Project URL. Add it yourself | Same |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API keys → secret key. Add it as **Sensitive**. Never in the `chat2shop` (web) project | Same |

| `META_APP_SECRET` | Meta app secret (checks webhook signatures). Add as **Secret**. See `docs/META_SETUP.md` | Not needed |
| `META_VERIFY_TOKEN` | Your random webhook verify token. Add as **Secret** | Not needed |
| `WHATSAPP_ACCESS_TOKEN` | System User token, to send replies. Add as **Secret**. See `docs/META_SETUP.md` | Not needed |
| `GROQ_API_KEY` | From https://console.groq.com/keys, for the sales agent. Add as **Secret** | Not needed |
| `GROQ_CHAT_MODEL` | Optional. Without it the agent uses `openai/gpt-oss-120b`. Check https://console.groq.com/docs/deprecations before changing it | Not needed |

After changing a variable, redeploy (Deployments → ⋯ → Redeploy) so it takes effect.

Preview deployments are behind Vercel sign-in (standard protection). The production URL is public, which Meta and OPay webhooks need.

Limits (Hobby): each request must finish within 300 seconds, and bodies are capped at 4.5 MB. The full list is in `docs/ARCHITECTURE.md` ("API hosting limits").

## Alternative: Render (not used)

We host on Vercel. Render needs a credit card for new accounts and its free plan sleeps after 15 minutes idle, which is bad for Meta webhooks. These steps are kept in case that changes.

The Blueprint `render.yaml` at the repo root describes the service. Render docs: https://render.com/docs/infrastructure-as-code

1. Sign in at https://dashboard.render.com with GitHub and allow access to `feexie/chat2shop`.
2. **New → Blueprint**, choose the `chat2shop` repo, branch `main`. Render reads `render.yaml` and shows one free web service, `chat2shop-api`.
3. It asks for the two secrets. Paste the same values as in `api/.env`:
   - `SUPABASE_URL`: your Supabase Project URL.
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase → Project Settings → API keys → the secret (service role) key. Never put it in `web/` or in Vercel.
4. **Apply.** The first build takes a few minutes. When it is live, open `https://<your-service>.onrender.com/health`. You should see `{"status":"ok"}`.

What the Blueprint sets: Python 3.12 (from `.python-version`), region Frankfurt (closest to Nigeria; can't be changed later), build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/health`, `APP_ENV=production` (no `/docs`).

**Free plan limits** (https://render.com/docs/free): the service sleeps after 15 minutes without traffic, and the first request after that is slow while it wakes. That's fine for testing. Before real buyers' webhooks arrive (Gate 2), we need a way to keep it awake or a decision on a paid plan. Ask first. 750 free instance hours a month per workspace; a sleeping service uses none.

**New secrets later:** Render only asks for `sync: false` values when the Blueprint is first created. Add later ones (Meta, Groq, OPay) in the service's **Environment** tab.
