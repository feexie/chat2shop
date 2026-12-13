# Progress report

## Date and task
13 December 2026. Hosting follow-ups (API region, build skipping, paid-hosting roadmap item), then **A-02 Meta webhook** (code done; not ticked until Meta's verification succeeds).

## Done
- **API runs in Paris.** `api/vercel.json` sets `"regions": ["cdg1"]`, next to your Supabase database (eu-west-3).
  - Confirmed live: the response header shows `cdg1`.
  - Recorded in `docs/ARCHITECTURE.md`.
- **Each project only rebuilds when its own folder changes.** `web/vercel.json` and `api/vercel.json` have an `ignoreCommand` that compares the last deployed commit with the new one, for that folder only.
  - It still builds on a first deploy, or when the last deployed commit is too old for Vercel's shallow clone.
  - I tested all four cases locally in a throwaway repo. This report's commit changes neither folder, so both projects should skip it (How to test, step 4).
- **Paid hosting on the roadmap.** New item **O-05**: "Move web and api to Vercel Pro (or another host) before charging vendors".
  - Vercel Pro is $20 a month for the team, with 1 deploying seat and $20 of usage credit (vercel.com/pricing, checked today). One seat covers both projects.
  - The cost is in `docs/PRD.md`: the Cost line, and the open question on the monthly price.
- **A-02 Meta webhook** (`api/app/channels/meta_webhook.py`):
  - `GET /webhooks/meta`: when `hub.mode=subscribe` and the verify token matches, it returns `hub.challenge` as plain text. Anything else gets 403.
  - `POST /webhooks/meta`: checks `X-Hub-Signature-256` (HMAC-SHA256 with the app secret) over the raw body bytes, as Meta's docs require. A missing, wrong or old-format signature gets **401**.
  - A valid event gets 200 straight away. Meta wants a fast answer (Messenger: within 5 seconds). Storing messages is A-03.
  - **Logs** hold only counts (which product, number of entries and events). Never message text, phone numbers or ids from the payload (NDPA). A test checks this.
  - **Missing secrets:** until `META_APP_SECRET` and `META_VERIFY_TOKEN` are set, the endpoint answers **503 "not configured"** rather than failing silently. That's what it answers live right now.
  - Checked against Meta's webhook docs (Graph API v27.0); links are in the code and in the setup guide.
- **`docs/META_SETUP.md`:** step by step for creating the Meta app, the two secrets, WhatsApp (test number and recipients), Messenger, Instagram, test users in development mode, business verification and app review.
- **Background work answered:** Vercel's Python runtime has no way to keep working after the response (`waitUntil` is JavaScript only). Recorded in ARCHITECTURE, so A-03 stores messages inside the request.
- **Checks:**
  - `pytest` passes 43 tests (up from 20): 22 for the webhook, plus the region and build-skip config.
  - `ruff` is clean, and the web's 373 tests pass.
  - Both projects deployed fine; `/health` is ok and the dashboard loads.

## Files changed
- `api/app/channels/meta_webhook.py`: new. Verification, signature check, safe log counts.
- `api/app/channels/__init__.py`: new, empty.
- `api/app/config.py`: `META_APP_SECRET` and `META_VERIFY_TOKEN` settings (hidden values).
- `api/app/main.py`: includes the webhook routes.
- `api/tests/test_meta_webhook.py`: new. Verification (ok, wrong token, wrong mode, no challenge, not configured); signatures (ok, missing, wrong, other secret, body changed, raw bytes vs re-encoded JSON); not JSON; logs without personal data; counts.
- `api/tests/test_deploy_config.py`: region `cdg1`, and the same build-skip command in both projects.
- `api/vercel.json`: new. Region `cdg1`, build-skip command.
- `web/vercel.json`: new. Build-skip command (the region stays the default; see Decisions).
- `api/README.md`: region, build rule, Meta variables, webhook file.
- `docs/META_SETUP.md`: new. Meta app setup guide.
- `docs/ARCHITECTURE.md`: region, build skipping, and no work after the response.
- `docs/ROADMAP.md`: O-05 added; A-02 status note.
- `docs/PRD.md`: hosting cost in the Cost line and the open price question.
- `PROGRESS.md`: this report.

## How to test
1. Tests (PowerShell, in `api` with the venv active): `pytest`. You should see 43 passed.
2. Open https://chat2shop-api.vercel.app/webhooks/meta. It says `Webhook not configured` until you add the Meta secrets.
3. **To finish A-02,** follow `docs/META_SETUP.md` sections 1 to 3:
   - Create the Meta app.
   - Add `META_APP_SECRET` and `META_VERIFY_TOKEN` to chat2shop-api in Vercel (Secret, Production), then redeploy.
   - In Meta → WhatsApp → Configuration, enter the callback URL `https://chat2shop-api.vercel.app/webhooks/meta` and your verify token, then click **Verify and save**. It should succeed.
   - Send "hi" to the test number. Vercel → chat2shop-api → Logs shows `meta_event_received`.
4. **Build skipping:** in Vercel, the deployments for this report's commit (`PROGRESS.md` only) should show as skipped ("Ignored Build Step") in both projects.

## Not done or broken
- **A-02 is not ticked yet.** Its first check, "Meta's webhook verification succeeds", needs your Meta app and secrets (step 3). Tell me when "Verify and save" works, and I'll confirm in the logs and tick it.
- **Instagram's `object` value isn't confirmed.** Meta's pages don't state it. The webhook accepts any value and logs a warning for unknown ones; to confirm in A-03.
- **Manual redeploys:** I haven't confirmed whether Vercel runs the build-skip step on a manual "Redeploy" after you change an environment variable. If a redeploy says "skipped", use **Redeploy** with the latest commit, or push any change in `api/`.
- D-10a still deferred (no sending domain).

## Decisions needed
- **Move the dashboard to Paris too?** The dashboard (`web/`) also talks to Supabase from Vercel's default region, Washington (`iad1`). Moving it to `cdg1` is one line in `web/vercel.json` and would make pages faster. Shall I?
- **Monthly price:** ₦5,000 is the working figure. It now needs to cover at least Vercel Pro ($20 a month) plus WhatsApp message costs above the free tier.

## Suggested next task
Finish A-02 (Meta verification on your side), then A-03 Normalise and store messages.
