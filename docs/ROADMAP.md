# Chat2Shop MVP roadmap: build tasks

Work top to bottom. One task per session. Tick a task only when every acceptance criterion passes. Each phase ends with a gate: do not start the next phase until Yusuf confirms the gate.

Target dates (part-time, holiday break 22 Dec to 3 Jan):

| Phase | Dates | Gate |
| --- | --- | --- |
| 1 Dashboard | 4 to 24 Jan 2027 | A vendor adds 10 products and sets a deal |
| 2 Agent and channels | 25 Jan to 21 Feb 2027 | Works end to end on WhatsApp, Instagram and Messenger (own test accounts) |
| 3 Payments | 22 Feb to 7 Mar 2027 | 20 test orders paid and matched; fake claims flagged |
| 4 Pilot readiness | by 7 Mar 2027 | Onboarding kit, metrics and monitoring ready |
| Pilot | 8 Mar to 4 Apr 2027 | 6 of 10 vendors active; 4 would pay |

---

## Phase 0: Setup

- [x] **S-01 Repo setup.** Add `.gitignore` entries for Node, Python, `.env`. Create empty `web/`, `api/`, `supabase/migrations/` folders with README stubs. Update the root `README.md` with the folder layout and how to run each part.
  - Accept: `git status` clean after commit; README explains `web/` and `api/`; prototype files untouched.

## Phase 1: Dashboard (build first)

- [x] **D-01 Scaffold the dashboard.** Next.js (App Router, TypeScript strict, Tailwind) in `web/`, Inter font, brand colours from `CLAUDE.md`. A landing route `/` that links to `/login`. Vitest set up with one passing test.
  - Accept: `npm run dev` serves the app; `npm test` passes; `npm run build` succeeds; deploy steps for Vercel written in `web/README.md`.

- [x] **D-02 Database schema.** Supabase migration in `supabase/migrations/001_init.sql` creating the tables in `docs/ARCHITECTURE.md` section 4, with row-level security so a signed-in vendor can only read and write their own rows. Enable `pg_trgm`. Add `supabase/seed.sql` with one demo vendor, 3 categories, 8 products.
  - Accept: migration applies cleanly on a fresh Supabase project; an RLS test shows vendor A cannot read vendor B's products; setup steps written in `supabase/README.md`.

- [x] **D-03 Money helpers.** `web/lib/money.ts` with `formatNaira(kobo)` and `dealPriceKobo(priceKobo, discountPct)`; shared cases in `docs/money_cases.json`.
  - Accept: unit tests cover zero, rounding, 1% and 90% discounts, large amounts; all money in the UI uses these helpers.

- [x] **D-04 Sign-in and onboarding.** Supabase email magic link. First sign-in creates a `vendors` row via an onboarding form: business name, WhatsApp number (Nigerian format, validated), city, consent checkbox (NDPA notice text).
  - Accept: new user can sign in, finish onboarding, sign out and back in; consent time stored; protected routes redirect to `/login`.

- [x] **D-05 Categories.** Create, rename, delete (blocked if it has products).
  - Accept: CRUD works on a phone-width screen; empty-state message; RLS respected.

- [x] **D-06 Add product from photo.** Upload a photo to Supabase Storage (resize to max 1600 px on the client), then a form: name, category, description, price (₦, stored as kobo), sizes, colours, stock, status.
  - Accept: product saved with photo; validation errors are clear; price stored as integer kobo; works from a phone camera.

- [x] **D-07 Catalogue.** Grid of products with photo, name, price, deal price (if a promo is active), stock; search by name; filter by category and status; quick edit of price and stock from the grid.
  - Accept: 50 products load fast; quick edit saves; sold-out shown when stock is 0.

- [x] **D-08 Promo.** Set one discount per category with start and end time; show active and scheduled promos; deal price shown in the catalogue.
  - Accept: cannot create two overlapping promos for one category; deal price matches `dealPriceKobo`; expired promos stop showing.

- [x] **D-09 Orders list.** Table of orders with status badges and filters (status, date, channel), using seed data until Phase 3.
  - Accept: matches the prototype's look; empty state; phone-width layout scrolls cleanly.

- [x] **D-10 Settings.** Reply mode (draft or auto, default draft), business hours, delivery note, low-stock threshold, and placeholders for channel and payment connections (status only).
  - Accept: settings saved and reloaded; draft is the default for new vendors.

- [ ] **D-10a Custom sign-in email.** *Deferred (12 Dec 2026): no sending domain yet. Skip it until Yusuf has one; it must be done before vendors outside the Supabase organisation are invited.* Set up Resend as Supabase's custom SMTP with Yusuf's own sending domain (DNS records for SPF and DKIM), so invited vendors outside the Supabase organisation get sign-in links and the 2-emails-an-hour limit is lifted. Free tier first; ask before any paid plan. Update the email templates' sender name to Chat2Shop.
  - Accept: a magic link and an invite reach an address outside the Supabase organisation; `supabase/README.md` documents the setup.

- [x] **D-11 Deploy.** Deploy `web/` to Vercel (free), connected to Supabase. Add the production URL to `README.md`.
  - Accept: Yusuf can sign in on his phone at the live URL and add a product.

**Gate 1:** Yusuf adds 10 real products and sets a Friday deal on the live dashboard. *Passed 13 Dec 2026 (Yusuf confirmed).*

## Phase 1b: Vendor onboarding by industry (added 20 Dec 2026)

Why: vendors sell very different things. A pharmacy needs one photo and a fixed price; a car dealer or estate agent needs many photos, structured details and a negotiable price. Onboarding picks an industry template so each vendor gets the right fields, price wording and AI rules. Build the templates as data (one JSON file per industry), so adding an industry is a content change.

Order note: the live test of A-07 and A-09 come first (see Phase 2). X-01 can run in parallel with them. **D-10a (custom sign-in email) must be done before real vendors outside the Supabase organisation can sign up.**

- [x] **X-01 Industry templates, price modes, photos and details.**
  - Note: Built and live. Phone test passed for: property per-year rent with negotiable and photos, on-request price, car with 6 photos and 8 details, industry picker, and saving an old fixed-price product. DB check clean: 0 null prices, 0 main-photo mismatches. Not yet phone-tested: fixed-price car with Negotiable mark, edit main photo and remove a photo, Take a photo on camera, Promos page with non-fixed products.
  - Migration: `vendors.industry` (retail_food, cars, property, other); `products.price_mode` (`fixed`, `per_period`, `on_request`) with `price_period` (night, month, year) for `per_period`, and `products.negotiable` (not with `on_request`); new table `product_photos` (product_id, vendor_id, path, sort_order, max 10 per product, first is the main photo); new table `product_details` (product_id, vendor_id, label, value, sort_order). RLS: a vendor sees and writes only their own rows.
  - Templates in `web/lib/industry-templates/*.json`: default price mode, suggested detail labels, photo guidance, AI rules, Excel column list. Launch with **retail_food, cars, property (sale and rent), other**. Pharmacy waits until the health-advice rules are decided.
  - Dashboard: onboarding step to choose an industry; product form shows the template's detail fields and accepts several photos (resize to 1600 px, 5 MB cap, as D-06); price mode selector with the template default.
  - Accept: migration and RLS tests pass (vendor A cannot read vendor B's photos or details); a car product can hold 6 photos and 5 details; a retail product still works with one photo and no details; price stays integer kobo; all money output uses the shared helpers.
  - Status (20 Dec 2026): **built, not ticked: migration 008 is live and its checks passed; waiting for Yusuf to confirm on the live dashboard.** X-01a: migration 007 (live since 20 Dec 2026, checks passed), the four templates, safe reading of the price modes; the agent quotes only `fixed` prices. X-01b: industry choice in onboarding and Settings; product form (new and edit) driven by the template, with price mode, period, negotiable mark, details and up to 10 photos (reorder, delete, main photo); product page with all photos and details; "+N photos" in the catalogue; promos lower only `fixed` prices. A product, its photos and its details are saved together by `save_product()` (migration `008_save_product.sql`), so `products.photo_path` always equals the main photo.
  - Remaining: Yusuf's phone test of the product form, catalogue and promos. Later, in their own tasks: Excel import (X-02), the agent's wording, details and photos (X-03), the preview gate (X-04).

#### X-01 open checks

On a phone, on the live dashboard:

- [ ] Fixed-price car with the Negotiable mark
- [ ] Edit the main photo and remove a photo
- [ ] Take a photo on the camera
- [ ] Promos page with non-fixed products

- [ ] **X-02 Excel import with industry templates.**
  - Download a template `.xlsx` per industry with the right columns (`name, category, price, price_mode, stock, description, sizes, colours, photo_1 to photo_10`, plus `price_period` and `negotiable` where the template has them; any extra column becomes a detail with its heading as the label).
  - Upload `.xlsx` or `.csv`, optionally with a ZIP of photos; rows name their photos by filename. Do not accept pasted share links (Google Drive and similar pages are not image files). Direct image links to the vendor's own images may be added later, with a size and type check.
  - A preview shows what will be created, with row-level errors (missing price, unknown category, photo not found). **Nothing is saved until the vendor confirms.**
  - Accept: a 50-row file imports with a preview and a clear error list; a bad row does not block good rows; re-uploading the same file does not duplicate products; categories are created or matched; photos from the ZIP are resized and stored.
  - Status (20 Dec 2026): **X-02a and X-02b built, X-02 not ticked: migration 009 is not live yet, and no real phone test yet.** X-02a: the Import page (`/dashboard/products/import`) makes the template for the vendor's industry, reads a filled `.xlsx` or `.csv` (5 MB, 200 products) in the browser, and shows a preview with the cell and the reason for each problem. X-02b: photos from an optional ZIP (50 MB, 600 photos), matched by file name; saving in batches of 10 through `import_products()` (migration 009), which creates missing categories and skips products that already exist, so the same file twice creates nothing; a final screen with saved, skipped and failed rows.
  - Remaining: Yusuf runs migration 009 and its check, then a phone test. **X-02c:** update existing products from the file. **Photo cleanup task:** delete files left in Storage when a product was not saved, after checking `product_photos`.

- [ ] **X-03 Agent uses price modes, details and photos.** (after A-06 and A-07 are live-tested)
  - The composer words prices by mode from the slot: fixed "₦X"; per_period "₦X a year"; a negotiable price adds that the vendor is open to offers; on_request hands off. Until then the agent quotes only `fixed` prices (X-01a). The AI never types a number and never negotiates.
  - The AI answers from the description and `product_details` only. For cars and property it never states ownership, title status or accident history unless the vendor entered it, and viewing or inspection requests go to `handoff_to_vendor`.
  - The AI sends the main photo with the answer and sends more photos only on request, one message per photo, up to 5 per request (the WhatsApp API sends no albums).
  - Accept: tests for each price mode and for the guard on all four; cases in `api/tests/agent_cases.yaml` for a car, a rental and a retail item; 100% pass on "no unslotted price".

- [ ] **X-04 Onboarding preview gate.** Before auto-reply can be turned on, the vendor sees a sample reply built from their own first product and confirms the sector rules.
  - Accept: auto mode stays off until the preview is confirmed; draft is still the default.

**Gate 1b:** Yusuf onboards one real vendor in each of two industries using only the onboarding flow and the Excel template (no help from a developer).

Gate 1b acceptance also needs the X-01 open checks to pass on a phone:

- [ ] Fixed-price car with the Negotiable mark
- [ ] Edit the main photo and remove a photo
- [ ] Take a photo on the camera
- [ ] Promos page with non-fixed products

## Phase 2: Agent and channels

- [x] **A-01 API service.** FastAPI in `api/` with `/health`, settings from env, Supabase client (service role), structured logging, pytest set up. Deployed to Vercel (free) as a separate project with Root Directory `api`; Render steps kept as an alternative.
  - Accept: `pytest` passes; `/health` returns ok locally and on the Vercel API URL.
  - Changed 13 Dec 2026: Vercel instead of Render, because Render needs a credit card for new accounts and its free plan sleeps (bad for Meta webhooks).

- [x] **A-02 Meta webhook.** `GET /webhooks/meta` verification and `POST /webhooks/meta` with `X-Hub-Signature-256` validation. Write `docs/META_SETUP.md`: creating the Meta app, adding WhatsApp, Instagram and Messenger, test numbers and test users, business verification, app review notes.
  - Accept: Meta's webhook verification succeeds; requests with a bad signature get 401; tests for both.
  - Status (13 Dec 2026, evening): Verify and save succeeded (Vercel log `meta_subscription_verified`, 200, from `facebookplatform/1.0` at 18:16 UTC) and a bad signature gets 401 in production. Not ticked yet, as Yusuf asked to tick only once a signed event from Meta is seen: the 2 test events shown in Meta's dashboard never reached Vercel (no POST from Meta in the request log). Waiting for one test event to arrive with 200.
  - Ticked 13 Dec 2026 (Yusuf): the written criteria are met. Migration 004 is applied and the WhatsApp test number is linked to a vendor.

- [x] **A-03 Normalise and store messages.** Parse WhatsApp, Instagram and Messenger payloads into one internal schema; upsert buyers and conversations; store messages; ignore duplicates by channel message id.
  - Accept: fixture payloads for all three channels parse correctly (tests); duplicates ignored.
  - Done 13 Dec 2026: `api/app/channels/normalise.py`, `store.py`, migration `004_ingest_messages.sql` (checked by `supabase/tests/ingest_check.sql`). Yusuf must run 004 in Supabase before live messages are stored.

- [x] **A-04 Send adapters.** Send text and image (product card) on each channel; record `sent` or `failed`; count outgoing messages in `usage_counters`.
  - Accept: a test message reaches Yusuf's own WhatsApp, Instagram and Messenger test accounts.
  - Status (14 Dec 2026): ticked on Yusuf's instruction after the live WhatsApp text send passed (stored as `sent` with Meta's message id, counted in `usage_counters`). **Follow-up, still open:** live sends on Instagram and Messenger (need `INSTAGRAM_ACCESS_TOKEN` and `META_PAGE_ACCESS_TOKEN`), and a live image send.

- [ ] **A-05 Voice notes.** Download media from the channel, transcribe with Whisper on Groq, store the transcript.
  - Accept: 10 sample Pidgin voice notes transcribe; transcripts stored; failures fall back to "Abeg type am for me".

- [ ] **A-06 Product search.** `search_products` using Postgres full-text plus `pg_trgm` over name, description, category, colours.
  - Accept: queries like "blue gown", "ankara midi navy", "dat red shoe size 42" find the right seed products in tests.

- [ ] **A-06a Delivery fee.** Add `vendors.delivery_fee_kobo` (integer kobo; 0 means free; null means not set, and then the agent hands off to the vendor for the fee instead of quoting one, as Yusuf decided on 12 Dec 2026) as one flat fee; zones come later. Settings gets a "Delivery fee" field in ₦, read and stored with the shared money helpers. `get_business_info` returns it as a slot (`{{delivery_fee}}`), never as text. Must be done before the agent goes live (Gate 2).
  - Accept: migration and RLS tests pass; the fee saves and reloads as integer kobo; a guard test shows an amount typed into the delivery note (for example "Delivery ₦2,000") is blocked, while `{{delivery_fee}}` is filled from the database; with a null fee, a buyer asking about delivery cost gets `handoff_to_vendor`.

- [ ] **A-07 Agent core.** LLM call on Groq with the tools in `docs/AGENT_SPEC.md`, system prompt in `api/app/agent/prompts.py`, conversation memory (last 20 messages), price slots, composer and guard.
  - Accept: the guard blocks any unslotted price (tests with tricky cases: "15k", "N15,000", "₦15000", "fifteen thousand naira"); sizes and quantities are not blocked.
  - Status (14 Dec 2026): **minimal version built for the video demo, before A-05 and A-06 (Yusuf's choice). Not ticked.** WhatsApp texts are answered from the whole catalogue for vendors with `vendors.auto_reply` on. Price slots, composer, guard (the acceptance tests pass), one reply per message, and a hand-over mark are done. Still to do: the live test (needs migration 006 in Supabase and the Groq key in Vercel), the tools in `docs/AGENT_SPEC.md` section 4, 20-message memory (now 10), and Instagram and Messenger.

- [ ] **A-08 Draft and auto modes.** Draft mode stores replies as drafts and sends the vendor a WhatsApp message with Approve and Edit options; dashboard inbox shows drafts with Approve. Auto mode sends directly.
  - Accept: both modes work end to end on Yusuf's test accounts.

- [ ] **A-09 Hand-off.** When the vendor replies manually in a conversation, pause the agent for that conversation for 30 minutes; `handoff_to_vendor` tool alerts the vendor and pauses.
  - Accept: tested on WhatsApp; pause visible in the dashboard inbox.

- [ ] **A-10 Live inbox.** Dashboard conversations view with messages, transcripts, drafts and pause status, updating via Supabase Realtime.
  - Accept: a new buyer message appears without a page reload.

- [ ] **A-11 Agent test set.** `api/tests/agent_cases.yaml` with 30 or more cases from `docs/AGENT_SPEC.md` section 6, and a script that runs them and prints a pass rate.
  - Accept: 90% or more pass, and 100% on the "no unslotted price" checks.

- [ ] **A-12 AI photo onboarding.** `POST /vendor/products/suggest`: from a product photo, suggest name, category and description and up to 3 questions; dashboard shows the suggestion for the vendor to confirm or edit before saving.
  - Accept: works on 5 sample product photos; nothing saves without the vendor's confirmation.

- [ ] **A-13 Hausa language layer.** Language detection per message; Hausa replies via a translation step (N-ATLaS candidate, behind a feature flag) with price slots preserved; Hausa voice notes transcribed. 30 Hausa eval cases in `api/tests/agent_cases_ha.yaml`.
  - Accept: Yusuf rates 90% or more of Hausa replies as natural and correct; 100% pass the price guard; flag off means no Hausa replies.

- [ ] **A-14 Co-pilot mode.** While a conversation is paused for the vendor, show translations of buyer messages in the inbox and offer "send in buyer's language" for the vendor's reply; vendor setting: quiet, translate only, translate and suggest.
  - Accept: vendor types English, buyer receives Hausa, both versions stored; nothing sends without the vendor's tap.

- [ ] **A-15 Hand-over summary card.** `handoff_to_vendor` sends the summary in AGENT_SPEC section 7 to the vendor (WhatsApp alert and inbox).
  - Accept: tested with a fake payment claim and an angry buyer; card data matches the database.

**Gate 2:** A buyer conversation on each channel (WhatsApp, Instagram, Messenger) goes from question to held item using Yusuf's test accounts, in draft and auto mode.

## Phase 3: Payments

- [ ] **P-01 Gateway adapter.** `api/app/payments/base.py` interface (`create_payment_account`, `verify_webhook`, `query_status`) and `opay.py` implementation from OPay's official docs, in sandbox mode.
  - Accept: sandbox account creation works; credentials only from env; doc URLs in comments.

- [ ] **P-02 Hold and pay flow.** `hold_item` and `create_payment` tools; 30-minute holds; payment details sent by the composer.
  - Accept: order moves `held → awaiting_payment`; stock reserved; buyer receives account details. Order creation refuses a product with no price (`price_mode` `on_request` or null `price_kobo`).

- [ ] **P-03 Payment webhook.** `POST /webhooks/opay`: verify signature, re-query status, match amount and reference, mark `paid` once (idempotent on event id), decrement stock, store `payment_events`.
  - Accept: tests for valid, duplicate, wrong amount, bad signature and unknown reference cases.

- [ ] **P-04 Confirmations and alerts.** On paid: confirm to the buyer and send the vendor "Paid and verified" with item, size, buyer and amount. Unconfirmed payment claims and low stock also alert the vendor.
  - Accept: alerts arrive on Yusuf's WhatsApp in sandbox tests; each alert stored in `alerts`.

- [ ] **P-05 Expiry job.** `POST /jobs/expire-holds` (shared secret) expires unpaid holds and releases stock; scheduled every 5 minutes (free scheduler, e.g. GitHub Actions cron; check Vercel cron limits on Hobby first).
  - Accept: a held order expires after 30 minutes in a test with a shortened timer.

- [ ] **P-06 Payment settings.** Dashboard flow to connect a vendor's OPay merchant account (credentials stored securely), with a test-connection button.
  - Accept: credentials never shown again after saving; test connection reports success or a clear error.

**Gate 3:** 20 sandbox orders paid and matched end to end; 5 fake payment claims correctly flagged.

## Phase 4: Pilot readiness

- [ ] **O-01 Metrics.** SQL views and a dashboard page for the pilot metrics in `docs/PRD.md` section 8, per vendor and overall.
  - Accept: numbers match a manual count on seed data.

- [ ] **O-02 Monitoring.** Error alerts to Yusuf (email or WhatsApp) for failed sends, failed webhooks and guard blocks; daily usage counts per vendor.
  - Accept: a forced error produces an alert within 5 minutes.

- [ ] **O-03 Onboarding kit.** `docs/PILOT_ONBOARDING.md`: step-by-step for connecting a vendor's WhatsApp (coexistence), Instagram and Facebook Page, and OPay; a privacy notice and pilot terms in plain English.
  - Accept: Yusuf can follow it to onboard a test vendor in under 30 minutes.

- [ ] **O-04 Backups and data export.** Document Supabase backup on the free tier; a script to export a vendor's data on request.
  - Accept: export script produces a JSON file for the demo vendor.

- [ ] **O-05 Paid hosting before charging vendors.** Move web and api to Vercel Pro (or another host) before charging vendors. Vercel Hobby is for personal, non-commercial use only (Yusuf, 13 Dec 2026). Vercel Pro is $20 a month for the team, with 1 deploying seat and $20 of usage credit included (https://vercel.com/pricing, checked 13 Dec 2026). Both projects live in one team, so one seat covers both. Ask Yusuf before upgrading.
  - Accept: both projects run on the paid plan (or the new host) with `/health` and the dashboard working, before the first vendor is charged; the cost is in `docs/PRD.md` pricing notes.

**Gate 4:** Yusuf onboards one friendly vendor and runs a full real order. Then the pilot starts.

## Phase 5: Posts and insights (after the pilot gate, unless time allows earlier)

- [ ] **G-01 Connect Facebook Page and Instagram professional account.** Graph API permissions for insights and content publishing; document app review needs in `docs/META_SETUP.md`. Check the current Graph API docs for which follower-activity metrics exist before building.
  - Accept: insights pull works for Yusuf's own test page and account.

- [ ] **G-02 Best time to post.** Hour-by-day heatmap from follower activity metrics, with a fallback to the vendor's own engagement and inbound message times.
  - Accept: heatmap matches the raw data for the test account; fallback used when the metric is missing.

- [ ] **G-03 Post scheduler.** Schedule an image post with an AI-drafted, vendor-edited caption to Facebook and Instagram at a chosen or suggested time; prices inserted from the catalogue.
  - Accept: a scheduled post goes live on both test accounts at the set time.

- [ ] **G-04 Post performance and insight.** Reach, engagement, DMs started, orders and verified revenue per post (keyword attribution); weekly "what sells" summary including buyer languages.
  - Accept: numbers match a manual count on test data.

## Phase 6: After the pilot (prototype features, added 20 Dec 2026)

These are shown in the prototype (https://feexie.github.io/chat2shop/tour.html) and built only after Gate 4. Order is a proposal; Yusuf confirms.

- [ ] **B-01 Voice notes and accessible shopping.** A-05 first, then: options read aloud in a fixed order, read-back before any payment or booking, codes spoken digit by digit and repeatable. No accessibility claim until blind and low-vision shoppers in Abuja have tested it.
- [ ] **B-02 Buyer search across vendors.** Needs enough vendors with live catalogues to return real results. Results show only vendors who have confirmed stock; the buyer is then connected to that vendor's own assistant.
- [ ] **B-03 Delivery adapters.** Buyer books the rider and agrees the fee; vendor hands over the parcel against a pickup code; buyer pays the rider on delivery. First check each courier's booking API for pay on delivery and for city coverage (Kwik, Chowdeck Relay, GIG Logistics; Abuja first). The delivery commission is a plan, not an agreement.
- [ ] **B-04 Co-pilot and Hausa** (A-13, A-14) and **growth** (G-01 to G-04) once vendors are active.

