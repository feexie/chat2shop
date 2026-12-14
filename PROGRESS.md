## Date and task
2026-12-14: A-07 Agent core (minimal version): model default, live Groq check, wording

## Done
- **Model:** the agent uses `openai/gpt-oss-120b` when `GROQ_CHAT_MODEL` is missing or blank. Without `GROQ_API_KEY` it stays silent.
- **Live Groq check passed:** `openai/gpt-oss-120b`, HTTP 200, reply `{"reply":"Mornin"}`, tokens: 125 prompt, 253 completion, 378 total.
- **Wording:** claims that we run on Llama now say "open models" or name the real model. N-ATLaS stays in the PRD and roadmap, where it is described as a candidate for Hausa, Yoruba and Igbo.
- **Prices:** confirmed that a price reaches the buyer only through a slot filled from the database. The model's text is checked before slots are filled (`api/app/agent/guard.py`, `compose`). Tests: `test_a_grounded_reply_is_sent_stored_and_counted`, `test_a_running_deal_sets_the_price`, `test_an_amount_the_model_wrote_is_never_sent`, `test_an_amount_is_found` (19 cases), `test_compose_blocks`, `test_compose_fills_slots`.
- **Duplicates:** confirmed that a message is claimed in the database before Groq or Meta is called, and only one request can claim it (`api/app/agent/reply.py`, `_claim`). Tests: `test_a_duplicate_webhook_sends_nothing_more`, `test_a_failed_send_is_not_retried_by_a_duplicate`, `test_a_retry_answers_a_message_that_was_stored_but_not_claimed`.
- All 199 API tests pass (Groq, Meta and the database mocked).

## Files changed
- `api/app/config.py`: default model; a blank value also means the default
- `api/app/groq_check.py`: new check script
- `api/app/agent/llm.py`, `reply.py`: request body shared with the check script; comment updated
- `api/tests/test_agent.py`, `test_groq_check.py`: tests for the default and the script
- `.env.example`: `GROQ_CHAT_MODEL` is optional; heading no longer says Llama
- `index.html`: footer says "Built with open models" (one line, as Yusuf asked; the prototype is otherwise unchanged)
- `api/README.md`, `docs/AGENT_SPEC.md`, `docs/ARCHITECTURE.md`, `docs/PRD.md`, `docs/ROADMAP.md`: model wording

## How to test
- Groq: from `api/`, with the virtual environment active, run `python -m app.groq_check`.
- Going live, in this order:
  1. Supabase SQL Editor: run `supabase/migrations/006_auto_reply.sql`, then `supabase/tests/auto_reply_check.sql` (expect "All auto-reply checks passed"), then `supabase/demo_auto_reply_on.sql`.
  2. Vercel, chat2shop-api, Production: add `GROQ_API_KEY`, and check that `WHATSAPP_ACCESS_TOKEN` is there.
  3. Tell Claude the migration is done, so it can push. The push deploys the API and updates the footer on the public site.
  4. On WhatsApp, send "Abeg how much be jollof rice?", then "Do you have pizza?".

## Not done or broken
- Not pushed: waiting for Yusuf to confirm the Supabase migration. A-07 stays unticked.
- The Groq check used a short test message, not the real sales prompt, so the quality of replies is not known yet. "Mornin" is weak Pidgin, so check the Pidgin replies in the live test.
- Migration 006 has not been run on a real Postgres. The tests send duplicates one after another; `auto_reply_check.sql` checks the claim in the real database.
- Limits of the price guard: a bare one- or two-digit number ("50") passes, because sizes and quantities look the same. It also cannot tell if the model picked the wrong product's slot: the amount would be real, but for another item.
- A hand-over marks the conversation but alerts nobody until A-09.
- Calabar Kitchen has one product, spelled "Jallof Rice".

## Decisions needed
- If the ideathon requires Llama, the demo does not meet that now. Check the rules before filming.

## Suggested next task
Live test of A-07, then A-09 Hand-off
