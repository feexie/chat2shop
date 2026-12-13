-- 004_ingest_messages.sql: store incoming WhatsApp, Instagram and Messenger
-- messages (task A-03).
--
-- Adds:
--   messages.media_id, messages.media_mime: for voice notes and photos, the
--     channel's media id (WhatsApp) or attachment URL (Instagram, Messenger)
--     and its type, so A-05 can download and transcribe them later.
--   messages kind 'other': video, documents, stickers, locations and anything
--     else the agent cannot read yet. Stored so the vendor sees it in the inbox.
--   buyers.phone: the WhatsApp number when Meta sends it. WhatsApp buyers are
--     keyed by their business-scoped user id (BSUID, channel_user_id), as
--     Meta now requires; the number can be missing for buyers with usernames.
--   ingest_incoming_message(): one call per message from api/. In one
--     transaction it finds the vendor from the channel account, upserts the
--     buyer and conversation, and inserts the message, ignoring a message
--     whose channel message id was already stored (Meta retries deliveries).
--
-- How to run: paste into the Supabase SQL Editor and click Run, once.
-- Check: run supabase/tests/ingest_check.sql; it should say
-- "All ingest checks passed". Then re-run supabase/tests/rls_check.sql.

begin;

alter table public.messages add column media_id text;
alter table public.messages add column media_mime text;

alter table public.messages drop constraint messages_kind_check;
alter table public.messages add constraint messages_kind_check
  check (kind in ('text', 'audio', 'image', 'product_card', 'other'));

-- Incoming messages always carry the channel's id; duplicates rely on it.
alter table public.messages add constraint messages_in_has_channel_id
  check (direction <> 'in' or channel_message_id is not null);

-- International format without "+", as WhatsApp sends it (any country).
alter table public.buyers add column phone text check (phone ~ '^[0-9]{6,15}$');

-- Returns one row: outcome is 'stored', 'duplicate' or 'unknown_account'.
-- Called only by api/ with the service role. Ids only in the result, so the
-- caller can log it without personal data.
create function public.ingest_incoming_message(
  p_channel            text,
  p_account_id         text,   -- channel_accounts.external_id
  p_channel_user_id    text,
  p_channel_message_id text,
  p_sent_at            timestamptz,
  p_kind               text,
  p_body               text default null,
  p_media_id           text default null,
  p_media_mime         text default null,
  p_display_name       text default null,
  p_phone              text default null
)
returns table (outcome text, vendor_id uuid, conversation_id uuid, message_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
-- The result columns share names with table columns: names in queries mean
-- the table's columns. Local variables all start with v_.
#variable_conflict use_column
declare
  v_vendor_id       uuid;
  v_buyer_id        uuid;
  v_conversation_id uuid;
  v_message_id      uuid;
begin
  select ca.vendor_id into v_vendor_id
  from public.channel_accounts ca
  where ca.channel = p_channel
    and ca.external_id = p_account_id
    and ca.status <> 'disconnected';

  if v_vendor_id is null then
    return query select 'unknown_account'::text, null::uuid, null::uuid, null::uuid;
    return;
  end if;

  -- Cheap early exit for a retried delivery; the insert below is the real guard.
  select m.id, m.conversation_id into v_message_id, v_conversation_id
  from public.messages m
  where m.vendor_id = v_vendor_id and m.channel_message_id = p_channel_message_id;
  if v_message_id is not null then
    return query select 'duplicate'::text, v_vendor_id, v_conversation_id, v_message_id;
    return;
  end if;

  insert into public.buyers as b (vendor_id, channel, channel_user_id, display_name, phone)
  values (v_vendor_id, p_channel, p_channel_user_id, nullif(trim(p_display_name), ''), p_phone)
  on conflict (vendor_id, channel, channel_user_id) do update
    set display_name = coalesce(excluded.display_name, b.display_name),
        phone        = coalesce(excluded.phone, b.phone)
  returning b.id into v_buyer_id;

  insert into public.conversations as c (vendor_id, buyer_id, channel, last_message_at)
  values (v_vendor_id, v_buyer_id, p_channel, p_sent_at)
  on conflict (vendor_id, buyer_id) do update
    -- Deliveries can arrive out of order: never move the time backwards.
    set last_message_at = greatest(c.last_message_at, excluded.last_message_at)
  returning c.id into v_conversation_id;

  insert into public.messages
    (created_at, vendor_id, conversation_id, direction, kind, body, media_id, media_mime, channel_message_id)
  values
    (p_sent_at, v_vendor_id, v_conversation_id, 'in', p_kind, p_body, p_media_id, p_media_mime, p_channel_message_id)
  on conflict (vendor_id, channel_message_id) where channel_message_id is not null do nothing
  returning id into v_message_id;

  if v_message_id is null then  -- a concurrent delivery of the same message won
    return query select 'duplicate'::text, v_vendor_id, v_conversation_id, null::uuid;
    return;
  end if;

  return query select 'stored'::text, v_vendor_id, v_conversation_id, v_message_id;
end;
$$;

revoke execute on function public.ingest_incoming_message(
  text, text, text, text, timestamptz, text, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.ingest_incoming_message(
  text, text, text, text, timestamptz, text, text, text, text, text, text
) to service_role;

commit;
