# Chat2Shop MVP: architecture

## 1. Overview

```
Buyer (WhatsApp / Instagram / Messenger)
        │
        ▼
Meta messaging APIs (one Meta app, webhooks)
        │
        ▼
api/  FastAPI service (Vercel free tier, separate project)
  ├─ channel adapters: normalise in, send out
  ├─ speech to text (Whisper via Groq)
  ├─ agent (openai/gpt-oss-120b via Groq)
  ├─ reply composer: inserts prices from the database
  ├─ payment adapter (OPay first) + webhook
  └─ vendor alerts (WhatsApp)
        │
        ▼
Supabase (Postgres + Auth + Storage), free tier
        ▲
        │
web/  Next.js vendor dashboard (Vercel free tier)
```

- `web/` talks to Supabase directly (Auth, database with row-level security, Storage for photos). It calls `api/` only for AI actions (photo onboarding) and channel connection steps.
- `api/` uses the Supabase service role key, so it must always filter by `vendor_id` itself.
- The static prototype at the repo root stays as it is (GitHub Pages).

## 2. Stack

| Part | Choice | Why |
| --- | --- | --- |
| Dashboard | Next.js (App Router, TypeScript, Tailwind CSS) | Fast to build, free hosting on Vercel |
| Database, auth, files | Supabase | Postgres + Auth + Storage on one free tier |
| Backend | Python 3.12, FastAPI, httpx, pydantic | Yusuf works in Python; good for webhooks and AI |
| LLM | `openai/gpt-oss-120b` (open-weight model) on Groq, set by `GROQ_CHAT_MODEL` | Fast, and works on our Groq account (checked 14 Dec 2026). Groq ended its Llama chat models for free accounts in Aug 2026; check its deprecations page before changing |
| Speech to text | Whisper on Groq | Same provider, free tier |
| Product matching | Postgres full-text + `pg_trgm` fuzzy search | No vector database needed at pilot size |
| Payments | OPay merchant API (Cashier / bank transfer) | Dynamic account per order with webhook |
| Hosting | Vercel (web), Vercel (api, separate project with Root Directory `api`) | Free tiers, no card needed, no idle sleep for webhooks. Render (`render.yaml`) is a documented alternative |
| Tests | Vitest (web), pytest (api) | Standard |

### API hosting limits (Vercel Hobby, checked 13 Dec 2026)

`api/` runs as one Python function on Vercel (FastAPI entrypoint `app.main:app`, Python 3.12, Fluid compute on by default for new projects). Limits that shape how we build it:

| Limit | Hobby value | What it means for us |
| --- | --- | --- |
| Function duration | 300 s default and maximum | One request (webhook, agent turn, payment re-query) must finish in under 5 minutes. Agent turns should take seconds; set a lower `maxDuration` in `api/vercel.json` if a route needs a tighter cap |
| Shutdown cleanup | 500 ms after SIGTERM | Don't rely on work after the response is sent. Do the work inside the request, or store it and let a scheduled job pick it up |
| Request and response body | 4.5 MB each (streamed responses excepted) | Meta and OPay webhooks are small. Voice notes and photos are downloaded from the channel's media URL by the function, never uploaded to it |
| Memory | 2 GB, 1 vCPU | Enough. Whisper runs on Groq, not in the function |
| Bundle size | 500 MB uncompressed (Python) | Keep dependencies lean; tests are excluded by `api/.vercelignore` |
| Monthly included usage | 1,000,000 invocations, 4 active CPU-hours, 360 GB-hours provisioned memory, 100 GB fast data transfer | Far above pilot traffic. If a limit is passed, Vercel pauses that feature until 30 days have passed, so watch usage in the dashboard |

Sources: https://vercel.com/docs/functions/limitations, https://vercel.com/docs/functions/configuring-functions/duration, https://vercel.com/docs/fluid-compute, https://vercel.com/docs/plans/hobby, https://vercel.com/docs/frameworks/backend/fastapi.

**Region.** The API function runs in `cdg1` (Paris, France; AWS eu-west-3), the same place as the Supabase database (West EU, Paris, eu-west-3), so database calls stay short. The dashboard (`web/`) runs there too, so its server-side Supabase calls stay short. Set in `api/vercel.json` and `web/vercel.json` (`"regions": ["cdg1"]`). Hobby allows one region per project. Docs: https://vercel.com/docs/functions/configuring-functions/region, https://vercel.com/docs/regions.

**Builds only when their folder changes.** `web/vercel.json` and `api/vercel.json` each have an `ignoreCommand`. It compares the last deployed commit (`VERCEL_GIT_PREVIOUS_SHA`) with the new one, limited to the project's own folder. Exit 0 skips the build. Anything else builds: a change in the folder, a first deploy, a **redeploy of the same commit** (previous SHA equals `git rev-parse HEAD`, as after changing an environment variable and clicking Redeploy), or a commit too old for Vercel's depth-10 clone. Docs: https://vercel.com/kb/guide/how-do-i-use-the-ignored-build-step-field-on-vercel, https://vercel.com/docs/environment-variables/system-environment-variables.

**No work after the response.** Vercel's Python runtime has no `waitUntil` equivalent (it exists only for JavaScript), and the docs don't say whether FastAPI background tasks finish after the response. So webhook handlers do their essential work (verify, store) before answering, and slow work (agent reply, transcription) needs its own trigger. Messenger requires a 200 within 5 seconds. A-03 decision: `POST /webhooks/meta` stores every buyer message before answering, with one database call per message (`ingest_incoming_message`, see section 8); a storage error answers 500 so Meta retries, and duplicates are ignored. A-07 decision: the agent answers WhatsApp texts inside the same request, after storing. It first claims the message (`messages.auto_reply_claimed_at`), so if Meta stops waiting and retries, no second reply is sent. Transcription is decided in A-05; Messenger's 5-second limit is looked at again when the agent covers it.

Not yet checked: which scheduler P-05 uses (GitHub Actions cron is the free default).

## 3. Repository layout

```
chat2shop/
  CLAUDE.md
  PROGRESS.md
  README.md
  .env.example
  index.html, dashboard.html, chat.html, vendor.html   # static prototype, do not modify
  docs/
    PRD.md  ARCHITECTURE.md  AGENT_SPEC.md  ROADMAP.md
  supabase/
    migrations/        # numbered SQL files, applied in order
    seed.sql           # demo vendor and products for local testing
  web/                 # Next.js dashboard
    app/  components/  lib/  tests/
  api/                 # FastAPI service
    app/
      main.py
      config.py
      db.py
      channels/        # whatsapp.py, instagram.py, messenger.py, base.py
      agent/           # llm.py, tools.py, composer.py, prompts.py, guard.py
      payments/        # base.py, opay.py
      alerts.py
      speech.py
    tests/
    requirements.txt
```

## 4. Data model (Supabase Postgres)

All tables have `id uuid primary key default gen_random_uuid()` and `created_at timestamptz default now()`. Money columns are `bigint` kobo. The full schema is `supabase/migrations/001_init.sql`. Every vendor-owned table has `vendor_id` and a row-level security policy that limits access to the signed-in vendor.

| Table | Key columns |
| --- | --- |
| `vendors` | `auth_user_id`, `business_name`, `city`, `whatsapp_phone`, `reply_mode` (`draft` or `auto`), `auto_reply` bool default false (pilot switch for the minimal agent; `reply_mode` has no effect on it until A-08), `business_hours` jsonb (`{"mon": {"open": "09:00", "close": "19:00"}, …, "sun": null}`, Nigeria time, null = closed; see `web/lib/settings.ts`), `delivery_note`, `low_stock_threshold` int default 2, `industry` (`retail_food`, `cars`, `property`, `other`; default `other`; template in `web/lib/industry-templates/`), `consent_at`, `consent_version` (data notice version, `web/lib/consent.ts`) |
| `channel_accounts` | `vendor_id`, `channel` (`whatsapp`, `instagram`, `messenger`), `external_id` (phone number id, IG account id, page id), `status` |
| `gateway_accounts` | `vendor_id`, `gateway` (`opay`), `merchant_id`, `status`; secrets stored in Supabase Vault or encrypted, never in plain columns |
| `categories` | `vendor_id`, `name` |
| `products` | `vendor_id`, `category_id`, `name`, `description`, `price_kobo` bigint (null only for `on_request`), `price_mode` (`fixed`, `per_period`, `on_request`; default `fixed`), `price_period` (`night`, `month`, `year`; set only for `per_period`), `negotiable` bool default false (never true with `on_request`), `sizes` text[], `colours` text[], `stock` int, `status` (`active`, `hidden`, `sold_out`), `photo_path` (deprecated since 007, use `product_photos`; Storage bucket `product-photos`: `<vendor_id>/<uuid>.jpg`, max 1600 px, plus `<uuid>-thumb.jpg` at 400 px; public read, writes only to the vendor's own folder), `search` tsvector (name, category, colours, detail values, description) |
| `product_photos` | `vendor_id`, `product_id`, `path` (`<vendor_id>/<uuid>.jpg`), `sort_order` int (0 to 9, unique per product, so at most 10; 0 is the main photo). The dashboard writes it only through `save_product()` (migration 008), which saves a product with its photos and details in one transaction and sets `products.photo_path` to the main photo. The Excel import calls `import_products()` (migration 009): up to 10 products in one transaction, creating missing categories and skipping a name and category the vendor already has; it saves each one through `save_product()`) |
| `product_details` | `vendor_id`, `product_id`, `label` (1 to 40 characters), `value` (1 to 200), `sort_order` int (0 to 19, unique per product, so at most 20) |
| `promos` | `vendor_id`, `category_id`, `discount_pct` int (1 to 90), `starts_at`, `ends_at`; at most one promo per category at any moment (`[starts_at, ends_at)` ranges may not overlap; times shown in WAT, UTC+1). Lowers only products with `price_mode` `fixed` |
| `buyers` | `vendor_id`, `channel`, `channel_user_id` (WhatsApp: business-scoped user id (BSUID), or the number if Meta sends no BSUID; Messenger PSID; Instagram IGSID), `display_name`, `phone` (WhatsApp number when Meta sends it; buyers with usernames may have none) |
| `conversations` | `vendor_id`, `buyer_id`, `channel`, `last_message_at`, `paused_until` (hand-off), `handoff_at` and `handoff_reason` (the agent said a person will follow up; short code) |
| `messages` | `vendor_id` (copied for RLS and Realtime), `conversation_id`, `direction` (`in`, `out`), `kind` (`text`, `audio`, `image`, `product_card`, `other` for video, stickers, locations and the like), `body` (text, button title or caption), `transcript`, `media_id` (WhatsApp media id or Instagram/Messenger attachment URL) and `media_mime`, `status` (`draft`, `sent`, `rejected`, `failed`; null for incoming), `send_error` (short code when an outgoing message failed, e.g. `outside_24h_window`, `meta_131047`), `channel_message_id` (required for incoming; unique per vendor, so duplicate deliveries are ignored). Outgoing images keep their URL in `media_id` |
| `orders` | `vendor_id`, `buyer_id`, `conversation_id`, `product_id`, `size`, `colour`, `qty`, `unit_price_kobo`, `discount_pct`, `amount_kobo`, `status` (`held`, `awaiting_payment`, `paid`, `cancelled`, `expired`), `hold_expires_at`, `gateway`, `gateway_reference`, `pay_account_number`, `pay_bank_name`, `paid_at` |
| `payment_events` | `order_id`, `gateway`, `event_id` (unique, for idempotency), `payload` jsonb, `signature_ok` bool, `status_check` text, `received_at` |
| `alerts` | `vendor_id`, `kind` (`paid`, `unconfirmed_claim`, `low_stock`, `draft_waiting`), `order_id`, `sent_at` |
| `usage_counters` | `vendor_id`, `month`, `channel`, `messages_out` int |

Order states: `held → awaiting_payment → paid`, or `held/awaiting_payment → expired/cancelled`. Only the payment webhook handler can set `paid`.

## 5. Shared money logic

One function per side, with tests:

- `web/lib/money.ts` and `api/app/money.py`: `format_naira(kobo) -> "₦24,000"`, `deal_price_kobo(price_kobo, discount_pct)` (round down to a multiple of ₦50, so the buyer never pays more than the advertised discount; if that gives ₦0, round down to ₦1, then to the kobo, with a minimum of 1 kobo, so a deal is never free; full rule in the comment in `web/lib/money.ts`), and `parse_naira(text) -> kobo or None` for prices vendors type ("24,000", "₦24,000", "N24000", "24000.50"). Both must give identical results for the same inputs; a test fixture file `docs/money_cases.json` holds shared cases.

## 6. API endpoints (`api/`)

| Method and path | Purpose |
| --- | --- |
| `GET /health` | Health check |
| `GET /webhooks/meta` | Meta webhook verification (`hub.challenge`) |
| `POST /webhooks/meta` | Incoming WhatsApp, Instagram and Messenger events; verify `X-Hub-Signature-256` |
| `POST /webhooks/opay` | Payment notifications; verify, re-query, match, mark paid |
| `POST /vendor/products/suggest` | Photo onboarding: returns suggested name, category, description, questions (auth: Supabase JWT) |
| `POST /vendor/drafts/{message_id}/approve` | Approve and send a draft reply (auth: Supabase JWT) |
| `POST /jobs/expire-holds` | Called on a schedule to expire unpaid holds (protected by a shared secret) |

## 7. Environment variables

See `.env.example`. Never commit `.env`.

## 8. Key flows

**Buyer message → reply**
1. `POST /webhooks/meta` → verify signature → normalise (`api/app/channels/normalise.py`) → store with `ingest_incoming_message` (`api/app/channels/store.py`, migration 004): vendor from `channel_accounts`, upsert buyer and conversation, insert message unless its `channel_message_id` is already stored. Skipped: WhatsApp statuses, reactions, echoes of the business's own messages, deletes, edits, read receipts.
2. If audio: transcribe, store transcript.
3. If the conversation is paused (hand-off), stop.
4. Agent runs with tools (see `AGENT_SPEC.md`); output is a reply plan with text and price slots.
5. Composer fills slots from the database; guard checks for any amount not from the database.
6. Draft mode: store as draft and alert the vendor. Auto mode: send, store as sent, increment usage counter.

**Minimal agent (A-07, `api/app/agent/`, migration 006)**
1. Runs only for WhatsApp texts to a vendor with `auto_reply` on, when the conversation is not paused and the 24-hour window is open.
2. Claims the message with one conditional update. A crash after this means no reply rather than two.
3. `catalogue.py` loads active and sold-out products and running deals. `llm.py` makes one Groq call that returns JSON: language, reply, products named, hand-over yes or no.
4. `guard.py` blocks any amount the model wrote and any product reference not in the catalogue, then fills `{{price:P1}}` slots from the database. P1, P2 and so on are short ids for that one prompt. A product whose `price_mode` is not `fixed` has no price in the prompt, and a slot for it is blocked; a price question about it gets "The vendor will confirm the price for you" and a hand-over (`price_needs_vendor`). A negotiable `fixed` price is quoted as stored.
5. If the model fails, is unsure or is blocked, the buyer gets a fixed sentence saying a person will follow up, and the conversation gets `handoff_at` and `handoff_reason`. It is not paused and the vendor is not alerted yet (A-09).
6. The reply goes through the A-04 adapter below.

**Sending (A-04, `api/app/channels/send.py`, migration 005)**
1. `outgoing_target(vendor_id, conversation_id)` gives the channel, our connected account id, the buyer's ids and when the buyer last wrote. No row means the conversation is not this vendor's.
2. **24-hour customer-service window.** A free-form message (text, image) may only be sent within 24 hours of the buyer's last message; each buyer message restarts the 24 hours. After that WhatsApp accepts only approved templates (error 131047), and Messenger and Instagram only tagged messages (Human Agent tag: up to 7 days). We check this before calling Meta and record `outside_24h_window`. Templates and tags are not built yet, so later replies go to the vendor (A-08, A-09).
3. One Graph API call: WhatsApp `graph.facebook.com/{v}/{phone_number_id}/messages` (to the number when known, else to the BSUID), Messenger `graph.facebook.com/{v}/{page_id}/messages` (Page token), Instagram `graph.instagram.com/{v}/{ig_id}/messages` (Instagram Login token). No automatic retry, so a buyer never gets a message twice.
4. `record_outgoing_message` stores the message as `sent` (with Meta's id) or `failed` (with a short error code) and, when sent, adds 1 to `usage_counters` for the vendor, month (Lagos time) and channel, in one transaction.
5. Pilot tokens come from env (`WHATSAPP_ACCESS_TOKEN`, `META_PAGE_ACCESS_TOKEN`, `INSTAGRAM_ACCESS_TOKEN`); per-vendor tokens move to Supabase Vault when vendors connect their own accounts (O-03).

**Order → payment**
1. Agent calls `hold_item` → order `held`, stock reserved, `hold_expires_at = now + 30 min`.
2. Agent calls `create_payment` → gateway adapter creates a dynamic account → order `awaiting_payment` → composer sends the account details.
3. Gateway webhook → verify → re-query status → match amount and reference → order `paid`, stock decremented → confirm to buyer → alert vendor.
4. Expiry job releases holds that are still unpaid.

## 9. Reference docs (check before building each integration)

- WhatsApp Cloud API: https://developers.facebook.com/docs/whatsapp/cloud-api
- WhatsApp pricing: https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
- Instagram Messaging API: https://developers.facebook.com/docs/instagram-platform
- Messenger Platform: https://developers.facebook.com/docs/messenger-platform
- OPay merchant docs: https://documentation.opayweb.com
- Groq docs: https://console.groq.com/docs
- Supabase docs: https://supabase.com/docs
