## Date and task
2026-12-14: A-07 Agent core (minimal version): deployed for the demo

## Done
- Migration 006 is live in Supabase. Auto-reply is on for Calabar Kitchen only (checked in the database: Amaka Couture and Hadiza Styles are off).
- Pushed `39fbea4` and `6df0bd0` to `main`. The API deployment is Ready in production, `/health` answers ok, and no errors are logged so far.
- Vercel production has `GROQ_API_KEY`, `WHATSAPP_ACCESS_TOKEN`, and the Supabase and Meta variables (checked by name only). `GROQ_CHAT_MODEL` is not set, so the default `openai/gpt-oss-120b` is used.
- The Groq check passed earlier today from Yusuf's computer.

## Files changed
- `PROGRESS.md`: this report. The code changes are in the two commits above.

## How to test
From your phone to the test number (+1 555-647-0788):
1. "Abeg how much be jollof rice?" Expect a reply with ₦18,000.
2. "Do you have pizza?" Expect a reply that a person will follow up, with no invented dish.

To switch auto-reply off, in the Supabase SQL Editor:
`update public.vendors set auto_reply = false where business_name = 'Calabar Kitchen';`

## Not done or broken
- No live WhatsApp test of the agent yet, so A-07 stays unticked.
- Not confirmed: whether `supabase/tests/auto_reply_check.sql` was run and passed.
- The Groq key in Vercel has not been tested; the first live message will show if it works.
- A hand-over marks the conversation but alerts nobody until A-09.
- Calabar Kitchen has one product, spelled "Jallof Rice". Replies may use that spelling.
- Price guard limits: a bare one- or two-digit number passes, and it cannot tell if the model picked the wrong product's price.

## Decisions needed
- If the ideathon requires Llama, the demo does not meet that now. Check the rules before filming.

## Suggested next task
Live test of A-07, then A-09 Hand-off
