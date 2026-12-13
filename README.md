# Chat2Shop

AI sales assistant for Nigerian vendors who sell on WhatsApp, Instagram and Facebook.

Chat2Shop answers buyers from the vendor's real catalogue (in English or Pidgin), runs promotions, and only confirms an order when a payment gateway such as OPay, Moniepoint or Paystack confirms the money has landed, so fake payment alerts don't get through.

This repository holds two things:

1. The **static prototype website** at the repo root (ideathon demo, served by GitHub Pages).
2. The **MVP** being built for a 10-vendor pilot, in `web/`, `api/` and `supabase/`.

## Live

- **Vendor dashboard (production):** https://chat2shop-seven.vercel.app
  - Vercel project `chat2shop`, team `yusufs-projects-70ccf193`, Root Directory `web`.
  - Every push to `main` deploys.
  - Supabase Auth: the Site URL is this address; redirect URLs are `https://chat2shop-seven.vercel.app/**` and `http://localhost:3000/**`.
- **API (production):** https://chat2shop-api.vercel.app (`/health` returns `{"status":"ok"}`)
  - Vercel project `chat2shop-api`, same team, Root Directory `api`. Every push to `main` deploys. Setup and limits in `api/README.md`.
- **Prototype (ideathon demo):** served by GitHub Pages from the repo root.

## Folder layout

```
chat2shop/
  index.html, dashboard.html, chat.html, vendor.html   # static prototype (do not modify)
  docs/          # PRD, architecture, agent spec, roadmap
  web/           # Next.js vendor dashboard (TypeScript, Tailwind), deployed to Vercel
  api/           # Python 3.12 FastAPI service: webhooks, agent, payments, alerts; deployed to Vercel (project chat2shop-api)
  supabase/      # database migrations and seed data
  .env.example   # every environment variable, with comments
  PROGRESS.md    # latest build progress report
  CLAUDE.md      # working rules for Claude Code
```

| Part | What it is | Details |
| --- | --- | --- |
| `web/` | Vendor dashboard: sign-in, catalogue, promos, orders, inbox, settings. Talks to Supabase directly. | [`web/README.md`](web/README.md) |
| `api/` | Backend: Meta webhooks (WhatsApp, Instagram, Messenger), sales agent, voice notes, payment webhooks, vendor alerts. | [`api/README.md`](api/README.md) |
| `supabase/` | Postgres schema with row-level security, seed data. | [`supabase/README.md`](supabase/README.md) |

Read [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full design and [`docs/ROADMAP.md`](docs/ROADMAP.md) for build order.

## Setup

1. Copy `.env.example` to `.env` (and to `web/.env.local` / `api/.env` as each part's README says) and fill in the values. Never commit `.env` files.
2. Follow the README in each folder.

## Run each part

**Prototype** (no build step). Open `index.html` in a browser, or serve the folder:

```bash
python -m http.server 8000     # PowerShell or MSYS2; use python3 on macOS/Linux
```

**Dashboard (`web/`)** — available after roadmap task D-01. Needs Node.js LTS.

```bash
cd web
npm install
npm run dev        # http://localhost:3000
```

**API (`api/`)** — available after roadmap task A-01. Needs Python 3.12.

```powershell
cd api
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1          # MSYS2: source .venv/Scripts/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

**Database (`supabase/`)** — available after roadmap task D-02. See `supabase/README.md`.

## Prototype pages

| Page | What it shows |
| --- | --- |
| `index.html` | Landing page |
| `dashboard.html` | Vendor dashboard: photo-to-catalogue, Friday deal, catalogue, orders, engagement |
| `chat.html` | Buyer chat in Pidgin, ending with a gateway-confirmed payment |
| `vendor.html` | Vendor's alerts: fake alert blocked, paid and verified order |

All names, prices and figures in the prototype are sample data for the demo.

## Pilot

Vendors can sign up for the free pilot here: https://tally.so/r/Vp0Y9y

---

Ideathon entry, AI for Business track, The AI Academy Nigeria. Implemented by RAIN, sponsored by Meta, in collaboration with 3MTT, NITDA/NCAIR and FMCIDE.
