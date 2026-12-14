-- 006_auto_reply.sql: the minimal sales agent (task A-07).
--
-- Adds:
--   vendors.auto_reply: pilot switch, off by default. When on, api/ answers
--     the vendor's WhatsApp text messages by itself.
--   messages.auto_reply_claimed_at: set once, just before the agent answers an
--     incoming message. Only the request that sets it may reply, so Meta's
--     retries can never send a second reply.
--   conversations.handoff_at, handoff_reason: the agent told the buyer that a
--     person will follow up. handoff_at is the latest time; the reason is a
--     short code, never message text.
--
-- No new grants or policies: vendors already read their own rows, only api/
-- writes messages and conversations, and a vendor may change their own switch.
--
-- How to run: after 005, paste into the Supabase SQL Editor and click Run, once.
-- Check: run supabase/tests/auto_reply_check.sql; it should say
-- "All auto-reply checks passed".

begin;

alter table public.vendors add column auto_reply boolean not null default false;

alter table public.messages add column auto_reply_claimed_at timestamptz;
alter table public.messages add constraint messages_claim_only_incoming
  check (auto_reply_claimed_at is null or direction = 'in');

alter table public.conversations add column handoff_at timestamptz;
alter table public.conversations add column handoff_reason text
  check (handoff_reason is null or handoff_reason ~ '^[a-z0-9_]{1,40}$');

commit;
