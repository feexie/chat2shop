# Progress report

## Date and task
13 December 2026. Three things:
- **A-02 Meta webhook:** the log check. A-02 stays unticked, because Meta's test events never arrived.
- **Dashboard region:** `web/` moves to Paris.
- **A-03 Normalise and store messages:** done and ticked. Messages are only stored live once you run migration 004 in Supabase.

## Done
- **A-02 log check** (Vercel CLI, logs from 17:23 to 18:33 UTC; requests from the last 11 hours):
  - **Verify and save worked.** At 18:16 UTC, `GET /webhooks/meta` from `facebookplatform/1.0` logged `meta_subscription_verified` and returned 200.
  - **A bad signature gets 401 in production.** This is the 17:59 curl check.
  - **Meta's 2 test events never reached Vercel.** The request log has no POST from Meta to `chat2shop-api` or `chat2shop` in the last 11 hours. It does include requests our code rejects, so the events weren't refused here. So there's no `meta_event_received` to confirm, and A-02 stays unticked as you asked. A-02's written criteria are met (Meta's verification, and 401 for a bad signature); only your extra check is missing.
  - **Log limits:** Hobby keeps runtime logs for 1 hour only. Request logs go back 12 hours.
- **Dashboard in Paris.** `web/vercel.json` now has `"regions": ["cdg1"]`, the same as the API and Supabase. It takes effect on this push's build.
- **A-03: incoming messages are normalised and stored.**
  - `POST /webhooks/meta` turns WhatsApp, Instagram and Messenger payloads into one shape and stores them before it answers 200.
  - Each message is one database call. In one transaction it:
    1. finds the vendor from the account the message was sent to (`channel_accounts`)
    2. creates or updates the buyer and the conversation
    3. stores the message
  - **Duplicates are ignored.** Meta retries deliveries; a message id already stored for that vendor is skipped. A repeat inside one batch is dropped too.
  - **What is stored:**
    - Text, button taps, list choices, quick replies and postbacks are stored as `text`.
    - Voice notes are stored as `audio`, with the media id or URL and its type, ready for A-05.
    - Photos are stored as `image`, with their caption.
    - Video, documents, stickers, locations and unsupported types are stored as `other`, so you'll still see them in the inbox.
  - **Skipped:** WhatsApp delivery statuses, reactions, the business's own echoed messages (hand-off is A-09), deletes, edits and read receipts.
  - **WhatsApp buyers are identified by Meta's new business-scoped user id (BSUID).** Meta's docs now say to key on it, because buyers who use a WhatsApp username may not send a phone number. The number is stored separately (`buyers.phone`) when Meta sends it.
  - **Unknown or disconnected accounts:** the message is answered with 200 and not stored. The log shows our account id, never the buyer's.
  - **Database errors:** the webhook answers 500, so Meta retries. The retry stores the rest, and anything already stored is skipped as a duplicate.
  - **Privacy:** logs hold only ids, counts and error codes. Tests check that no text, name, number or buyer id appears in them.
- **Checks:**
  - `pytest`: 79 pass (36 new). Fixture payloads for all three channels; duplicate, unknown-account, error and retry cases.
  - The new SQL check `supabase/tests/ingest_check.sql` passed locally. So did `rls_check.sql`. I ran migrations 001, 002 and 004 on PGlite, an in-process Postgres, with a stand-in for Supabase's auth tables. That run caught a column-name clash, which is fixed.
  - `ruff` is clean.
- **Payload shapes** were checked against Meta's docs today: the WhatsApp per-type pages, Messenger messages, echoes and postbacks, and Instagram webhooks. The URLs are in `normalise.py`.

## Files changed
- `api/app/channels/normalise.py`: new. Parses Meta payloads into `IncomingMessage`.
- `api/app/channels/store.py`: new. Stores messages through `ingest_incoming_message`.
- `api/app/channels/meta_webhook.py`: parses and stores before the 200; 500 on a storage error, 503 without Supabase settings.
- `supabase/migrations/004_ingest_messages.sql`: new.
  - `messages.media_id` and `media_mime`, and message kind `other`.
  - Incoming messages must have a channel id.
  - `buyers.phone`, and the function `ingest_incoming_message`, which only `api/` may call.
- `supabase/tests/ingest_check.sql`: new. 10 checks, in the style of `rls_check.sql`.
- `api/tests/test_normalise.py`, `api/tests/test_meta_store.py`, `api/tests/fixtures/meta/*.json`: new tests and fixtures. All data in them is fake.
- `api/tests/test_deploy_config.py`: checks that `web/` is in `cdg1`.
- `web/vercel.json`: region `cdg1`.
- `docs/ARCHITECTURE.md`: region, the A-03 decision (store before the 200), data model and message flow.
- `docs/ROADMAP.md`: A-02 status note; A-03 ticked.
- `api/README.md`, `supabase/README.md`: new files listed; how to run 004.
- `PROGRESS.md`: this report.

## How to test
1. **Run migration 004** (needed before any message can be stored):
   - In the Supabase SQL Editor, paste all of `supabase/migrations/004_ingest_messages.sql` and click Run. Expect "Success. No rows returned".
   - Then paste all of `supabase/tests/ingest_check.sql` and click Run. Expect `All ingest checks passed`.
   - Then run `supabase/tests/rls_check.sql` again. Expect `All RLS checks passed`.
   - Until 004 is run, any message with a body gets a 500 from the webhook and Meta will retry it. Meta's sample payloads have one.
2. **Finish A-02:** Meta → WhatsApp → Configuration → Webhook fields → `messages` → **Test**. Tell me the time and I'll look for it in the logs within the hour. Or check it yourself: Vercel → chat2shop-api → Logs, search `meta_event_received`.
   - With 004 run, Meta's sample is answered 200. It also logs `message_for_unknown_account`, because its phone number id isn't one of your accounts.
3. **A real message end to end** (optional now; it needs your Meta test number):
   - Copy the Phone number ID from Meta → WhatsApp → API Setup.
   - In the SQL Editor, run:
     `insert into channel_accounts (vendor_id, channel, external_id, status) select id, 'whatsapp', 'PHONE_NUMBER_ID', 'connected' from vendors where business_name = 'YOUR SHOP NAME';`
   - Message the test number from your phone. Table Editor → `messages` should show one new row with direction `in`.
4. **Local tests** (MSYS2; in PowerShell use `.venv\Scripts\python -m pytest`):
   - `cd api`
   - `.venv/Scripts/python -m pytest -q`: expect 79 passed.
5. **Region:** Vercel → chat2shop → the latest deployment → Functions should show `cdg1`.

## Not done or broken
- **A-02 isn't ticked.** No signed event from Meta has reached the API yet (see Done). If your test events were sent before Verify and save at 18:16 UTC, they had nowhere to go. Send one more (step 2).
- **Messages aren't stored live until 004 is run** (step 1). I can't run SQL on your Supabase project. Migrations go through the SQL Editor.
- **The dashboard can't connect a channel yet.** `channel_accounts` rows are added by hand (step 3) until the channel connection task.
- **Storage was only tested locally.** I haven't tested the SQL function against your Supabase project. PGlite is real Postgres (version 19, which may be newer than your Supabase project), but Supabase has its own auth tables, so `ingest_check.sql` there is the real check.
- **Nothing is sent back to the buyer yet.** Replies are A-04 and A-07, and voice notes are transcribed in A-05.
- D-10a is still deferred (no sending domain).

## Decisions needed
- **Buyer phone numbers:** I store a WhatsApp buyer's number (`buyers.phone`) when Meta sends it. Sending replies (A-04) and delivery contact will likely need it, but it is personal data. Keep it, or drop it until a feature needs it?
- **Monthly price:** ₦5,000 is the working figure. It must cover at least Vercel Pro ($20 a month).

## Suggested next task
Run migration 004 and send one Meta test event to close A-02. Then A-04 Send adapters.
