-- 005_send_messages.sql: record outgoing messages and count them (task A-04).
--
-- Adds:
--   messages.send_error: why an outgoing message failed, as a short code only
--     (Meta's error code such as '131047', or ours such as
--     'outside_24h_window'). Never Meta's message text, which can quote data.
--   messages.media_id now also holds the image URL of an outgoing image.
--   outgoing_target(): for one conversation of one vendor, everything needed
--     to send to the buyer: channel, our account id, the buyer's ids and when
--     the buyer last wrote (for the 24-hour customer-service window).
--   record_outgoing_message(): stores one outgoing message as 'sent' or
--     'failed' and, when sent, adds 1 to usage_counters for the vendor, the
--     month (Lagos time) and the channel, in the same transaction.
--
-- Both functions are called only by api/ with the service role.
--
-- How to run: after 004, paste into the Supabase SQL Editor and click Run, once.
-- Check: run supabase/tests/send_check.sql; it should say
-- "All send checks passed". Then re-run supabase/tests/rls_check.sql.

begin;

alter table public.messages add column send_error text
  check (send_error is null or send_error ~ '^[a-z0-9_]{1,40}$');

-- Returns no row when the conversation is not this vendor's.
create function public.outgoing_target(p_vendor_id uuid, p_conversation_id uuid)
returns table (
  channel          text,
  account_id       text,      -- channel_accounts.external_id; null if none connected
  channel_user_id  text,      -- BSUID (or number), PSID or IGSID
  phone            text,      -- WhatsApp number when Meta sent it
  last_inbound_at  timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.channel,
    (select ca.external_id
       from public.channel_accounts ca
      where ca.vendor_id = c.vendor_id
        and ca.channel = c.channel
        and ca.status = 'connected'
      order by ca.created_at desc
      limit 1),
    b.channel_user_id,
    b.phone,
    (select max(m.created_at)
       from public.messages m
      where m.vendor_id = c.vendor_id
        and m.conversation_id = c.id
        and m.direction = 'in')
  from public.conversations c
  join public.buyers b on b.id = c.buyer_id and b.vendor_id = c.vendor_id
  where c.vendor_id = p_vendor_id
    and c.id = p_conversation_id;
$$;

-- Returns the new message id.
create function public.record_outgoing_message(
  p_vendor_id          uuid,
  p_conversation_id    uuid,
  p_kind               text,           -- 'text', 'image' or 'product_card'
  p_body               text,           -- text, or image caption
  p_media_url          text,           -- image URL, else null
  p_status             text,           -- 'sent' or 'failed'
  p_channel_message_id text,           -- Meta's id when sent
  p_send_error         text            -- short code when failed
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_channel    text;
  v_message_id uuid;
begin
  if p_status not in ('sent', 'failed') then
    raise exception 'record_outgoing_message: status must be sent or failed, not %', p_status;
  end if;

  select c.channel into v_channel
  from public.conversations c
  where c.vendor_id = p_vendor_id and c.id = p_conversation_id;
  if v_channel is null then
    raise exception 'record_outgoing_message: conversation not found for this vendor';
  end if;

  insert into public.messages
    (vendor_id, conversation_id, direction, kind, body, media_id, status, channel_message_id, send_error)
  values
    (p_vendor_id, p_conversation_id, 'out', p_kind, p_body, p_media_url, p_status,
     case when p_status = 'sent' then p_channel_message_id end,
     case when p_status = 'failed' then coalesce(p_send_error, 'unknown') end)
  returning id into v_message_id;

  if p_status = 'sent' then
    update public.conversations c
       set last_message_at = greatest(c.last_message_at, now())
     where c.vendor_id = p_vendor_id and c.id = p_conversation_id;

    insert into public.usage_counters as u (vendor_id, month, channel, messages_out)
    values (
      p_vendor_id,
      date_trunc('month', now() at time zone 'Africa/Lagos')::date,
      v_channel,
      1)
    on conflict (vendor_id, month, channel) do update
      set messages_out = u.messages_out + 1;
  end if;

  return v_message_id;
end;
$$;

revoke execute on function public.outgoing_target(uuid, uuid) from public, anon, authenticated;
grant execute on function public.outgoing_target(uuid, uuid) to service_role;
revoke execute on function public.record_outgoing_message(uuid, uuid, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.record_outgoing_message(uuid, uuid, text, text, text, text, text, text)
  to service_role;

commit;
