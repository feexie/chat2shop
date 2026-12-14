## Date and task
2026-12-14: A-07 Agent core, minimal version for the video demo (A-05 skipped for now)

## Done
- When a buyer sends a WhatsApp text to a vendor with auto-reply on, the API answers from that vendor's catalogue in English or Pidgin, through the existing send adapter. The reply is stored and counted.
- Prices: the AI writes a slot and code fills in the amount from the database. Any amount the AI writes itself is blocked. A running deal is included in the price.
- Anything outside the catalogue, or any AI failure: the buyer is told a person will follow up, and the conversation is marked with a time and a reason.
- One reply per message, even when Meta retries. No reply outside 24 hours, to our own messages, or while a conversation is paused.
- All API tests pass, with Groq, Meta and the database mocked.

## Files changed
- `supabase/migrations/006_auto_reply.sql`: `auto_reply` flag (off by default), reply-once marker, hand-over fields
- `supabase/demo_auto_reply_on.sql`: turns the flag on for Calabar Kitchen only
- `supabase/tests/auto_reply_check.sql`: checks migration 006
- `api/app/agent/`: catalogue, prompt, Groq call, price guard, reply flow
- `api/app/money.py`: naira format and deal price, tested against the shared cases
- `api/app/channels/meta_webhook.py`, `store.py`: run the agent after storing
- `api/app/config.py`, `.env.example`: `GROQ_API_KEY` and `GROQ_CHAT_MODEL`
- `api/tests/test_agent.py`, `test_money_guard.py`: new tests
- `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, `api/README.md`, `supabase/README.md`: updated

## How to test
1. Supabase SQL Editor: run `006_auto_reply.sql`, then `tests/auto_reply_check.sql` (expect "All auto-reply checks passed"), then `demo_auto_reply_on.sql`.
2. Vercel, chat2shop-api, Environment Variables (Production): add `GROQ_API_KEY` and `GROQ_CHAT_MODEL`, and check that `WHATSAPP_ACCESS_TOKEN` is there.
3. Push to `main`, which deploys.
4. On WhatsApp, send "Abeg how much be jollof rice?" to the test number, then "Do you have pizza?".
- Tests: from `api/`, with the virtual environment active, run `python -m pytest`.

## Not done or broken
- No live test yet: no real Groq call has been made, so reply quality and speed are not known.
- The new SQL has not been run on a real Postgres. Step 1 above checks it.
- Committed but not pushed.
- A hand-over only marks the conversation. Alerting the vendor and pausing the agent are A-09, so for now nobody is told: look at `handoff_at` in the `conversations` table.
- The guard stops invented prices and invented product references. An invented product described only in words relies on the prompt.
- Calabar Kitchen has one product, "Jallof Rice" at ₦18,000. Replies will use that spelling.
- The dashboard still shows Calabar Kitchen in draft mode, because `auto_reply` is separate from `reply_mode` until A-08.

## Decisions needed
- **Which model?** Groq's deprecations page says its Llama chat models (`llama-3.3-70b-versatile`, `llama-3.1-8b-instant`) shut down for free and developer accounts on 16 Aug 2026. Either use a replacement Groq names, such as `openai/gpt-oss-120b`, or run Llama with another provider, which needs a small code change. The site says "Built with Llama", so this affects what the demo can claim.

## Suggested next task
Live test of A-07, then A-09 Hand-off (so the vendor is alerted)
