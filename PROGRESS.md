# Progress report

## Date and task
13 December 2026. Three things:
- **Meta publishing assets:** privacy policy page and app icon. Done, pushed on their own (commit `d186a98`).
- **A-02 Meta webhook:** ticked, as you asked.
- **A-04 Send adapters:** code done and tested with Meta mocked. **Not ticked**, because its acceptance check is a live send, which needs the tokens below and migration 005.

## Done
- **Privacy policy (live):** https://feexie.github.io/chat2shop/privacy.html
  - It covers:
    - who runs Chat2Shop and how to contact you
    - what is collected (including `buyers.phone`, named as you decided)
    - why it's used; data is never sold
    - who processes it: Meta, Supabase (EU), Vercel (EU) and Groq (USA)
    - how long it's kept, and that each vendor sees only their own buyers
    - NDPA 2023 rights
    - a section titled exactly **"Data deletion"** (anchor `#data-deletion`)
  - It is linked from the footer of `index.html`. That one link is the only change to the prototype. CLAUDE.md says not to touch the prototype, so I changed only what you asked for.
- **App icon (live):** https://feexie.github.io/chat2shop/assets/icon-1024.png
  - 1024×1024 PNG, 39 KB.
  - A white chat bubble with three teal dots on brand orange, the same mark as the site logo.
  - Full-bleed square, because Meta rounds the corners itself.
- **A-02 ticked** in the roadmap, with today's note.
- **A-04: sending text and images on all three channels** (`api/app/channels/send.py`):
  - **WhatsApp:** sends to the buyer's number when Meta gave us one, else to their BSUID. Image by link, with caption.
  - **Messenger:** sends with the Page token, `messaging_type` RESPONSE. Image as an attachment URL.
  - **Instagram:** uses Instagram API with Instagram Login (`graph.instagram.com`).
  - **Every send is recorded** as `sent` (with Meta's message id) or `failed` (with a short code such as `meta_131047`, `meta_190`, `timeout` or `no_token`).
  - **Counting:** each sent message adds 1 to `usage_counters` for the vendor, month (Lagos time) and channel, in the same database transaction. Failed sends are not counted.
  - **The 24-hour rule** is checked before calling Meta. A message more than 24 hours after the buyer's last one is stored as failed (`outside_24h_window`) and never sent. The rule is written out in the code (top of `send.py`), `docs/ARCHITECTURE.md` and `docs/META_SETUP.md` section 9.
  - **No automatic retry**, so a buyer never gets the same message twice.
  - **Privacy:** logs show ids and error codes only, never text, numbers, buyer ids or tokens.
  - **Live test command:** `python -m app.send_test` sends one test message, for the acceptance check.
- **Migration 005** (`supabase/migrations/005_send_messages.sql`), all additive:
  - the column `messages.send_error`
  - `outgoing_target()`: who to send to, for one vendor's conversation only
  - `record_outgoing_message()`: stores the message and counts it
  - Only `api/` (the service role) can call either function.
- **Checks:**
  - `pytest`: 93 pass (14 new), with Meta mocked through `httpx.MockTransport`.
  - `ruff` is clean.
  - The new `supabase/tests/send_check.sql` passed on PGlite (in-process Postgres), as did `rls_check.sql` and `ingest_check.sql`. That run used migrations 001, 002, 004 and 005.
- **Docs checked today:** Meta's WhatsApp send, BSUID, error codes, pricing (the window) and access tokens pages, Messenger send-messages and policy, and Instagram Login messaging. The URLs are in `send.py`.

## Files changed
- `privacy.html`: new privacy policy page.
- `assets/icon-1024.png`: new app icon.
- `index.html`: footer link to the privacy policy (only change).
- `api/app/channels/send.py`: new. Builds requests, checks the 24-hour rule, calls Meta, records the outcome.
- `api/app/send_test.py`: new. One live test send from the command line.
- `api/app/config.py`: new settings for the Graph API version (default `v27.0`) and the three send tokens.
- `api/tests/test_send.py`: new. 14 tests.
- `supabase/migrations/005_send_messages.sql`: new.
- `supabase/tests/send_check.sql`: new. 10 checks.
- `.env.example`: the three send tokens, each with its permissions; `META_GRAPH_API_VERSION=v27.0`.
- `docs/META_SETUP.md`: new section 9, covering tokens, the 24-hour rule and the live test.
- `docs/ARCHITECTURE.md`: `messages.send_error` and the sending flow.
- `docs/ROADMAP.md`: A-02 ticked; A-04 status note.
- `api/README.md`, `supabase/README.md`: new files listed; how to run 005.
- `PROGRESS.md`: this report.

## How to test
1. **Fix the vendor name** in the Supabase SQL Editor:
   `update public.vendors set business_name = 'Calabar Kitchen' where business_name = 'CCalabar Kitchen';`
   Expect "1 row affected".
2. **Run migration 005:**
   - Paste all of `supabase/migrations/005_send_messages.sql` into the SQL Editor and click Run. Expect "Success. No rows returned".
   - Then run `supabase/tests/send_check.sql`. Expect `All send checks passed`.
   - Then run `rls_check.sql` again. Expect `All RLS checks passed`.
3. **Local tests** (MSYS2; in PowerShell use `.venv\Scripts\python`):
   - `cd api`
   - `.venv/Scripts/python -m pytest -q`: expect 93 passed.
4. **Live send (A-04 acceptance), once the tokens are set.** Follow `docs/META_SETUP.md` section 9:
   - Message the test number from your phone.
   - Copy the conversation's `id` and `vendor_id` from the `conversations` table.
   - Run `.venv/Scripts/python -m app.send_test VENDOR_ID CONVERSATION_ID --text "Test from Chat2Shop"` within 24 hours.
   - It should arrive on your phone, and `usage_counters` should go up by 1.

## Not done or broken
- **A-04 not ticked:** no live message has been sent. It needs the tokens (below) and migration 005. I haven't asked for a token, as you said.
- **Nothing sends automatically yet.** The adapters are ready, but the agent (A-07) and the draft/auto modes (A-08) will call them.
- **Instagram image body:** Meta's page contradicts itself. Its single-image sample uses `"attachments"` with one object; its text says `attachment`. I followed the sample exactly. If the first live image fails, that's the line to change (`send.py`, Instagram branch).
- **Sending to a BSUID** (WhatsApp buyers with no number) follows Meta's "Send to a BSUID" section. I couldn't read the page's "5 November 2026 update" note, because the page is too long for my fetch tool. Your test number sends your phone number, so the live test uses the number.
- **WhatsApp templates and Messenger/Instagram message tags** are not built. Outside the 24-hour window, nothing is sent.
- **A product card is an image plus caption** supplied by the caller. Writing the caption with the price from the database is the composer's job (A-07), so no price is formed here.
- **If Meta accepts a send but the database write fails** right after, the message is delivered but not recorded. The error is logged. This is rare, and retrying would risk a double send.

## Decisions needed
- **Tokens for A-04.** Set these in Vercel → `chat2shop-api` → Settings → Environment Variables (Production), and in `api/.env` for the local test:
  - **`WHATSAPP_ACCESS_TOKEN`**: use a **System User token**, not the temporary one.
    - The temporary token from API Setup expires within hours (Meta's words). It will do for a 5-minute test, then sends fail with `meta_190`.
    - To make one: Business settings → System users → Add (Admin) → Assign assets: the Chat2Shop app ("Manage app") and the WhatsApp account → Generate token, with the longest expiry offered.
    - Permissions: **`whatsapp_business_messaging`** (to send), plus `whatsapp_business_management` and `business_management`, as Meta's token page lists them.
  - **`META_PAGE_ACCESS_TOKEN`**: a Page access token for your test Page, with `pages_messaging`. Only needed for the Messenger test.
  - **`INSTAGRAM_ACCESS_TOKEN`**: an Instagram User token, with `instagram_business_basic` and `instagram_business_manage_messages`. Only needed for the Instagram test.
  - After adding them, redeploy the API so it reads them.
- **Instagram login type:** I built on **Instagram API with Instagram Login**. Its docs were readable, and its account id matches what `channel_accounts` stores. The other option, Facebook Login through the Page token, needs no extra token, but its doc page returned 404 today. OK to keep Instagram Login?
- **Retention in the privacy policy:** I wrote "kept while the vendor uses Chat2Shop; deleted within 30 days after a vendor closes their account". Change it if you want a different period.
- **Monthly price** (still open): ₦5,000 is the working figure. It must cover at least Vercel Pro ($20 a month).

## Suggested next task
Set the WhatsApp System User token, run migration 005, and do the live send to tick A-04. Then **A-05 Voice notes**.
