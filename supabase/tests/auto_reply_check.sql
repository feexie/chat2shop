-- auto_reply_check.sql: proves migration 006 behaves. Every row it creates is
-- removed at the end, or rolled back if a check fails.
--
-- How to run: after 006, paste the whole file into the Supabase SQL Editor and
-- click Run. Confirm the destructive-operation warning if shown.
--   Pass: the result shows "All auto-reply checks passed".
--   Fail: an error starting with "AUTO REPLY CHECK FAILED" names the check.

do $$
declare
  user_a   constant uuid := 'e0000000-0000-4000-8000-0000000000e1';
  vendor_a constant uuid := 'e1000000-0000-4000-8000-0000000000e1';
  conv_a   uuid;
  msg_in   uuid;
  msg_out  uuid;
  n        int;
  flag     boolean;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values
    ('00000000-0000-0000-0000-000000000000', user_a, 'authenticated', 'authenticated',
     'auto-reply-test-a@example.com', '', '{}', '{}', now(), now(), '', '', '', '');
  insert into public.vendors (id, auth_user_id, business_name, city, whatsapp_phone, consent_at, consent_version)
  values (vendor_a, user_a, 'Auto Reply Test A', 'Lagos', '2348000000031', now(), '2');
  insert into public.channel_accounts (vendor_id, channel, external_id, status)
  values (vendor_a, 'whatsapp', 'auto-reply-test-pnid', 'connected');

  -- 1. Off by default.
  select auto_reply into flag from public.vendors where id = vendor_a;
  if flag then raise exception 'AUTO REPLY CHECK FAILED 1: on by default'; end if;

  select conversation_id, message_id into conv_a, msg_in from public.ingest_incoming_message(
    'whatsapp', 'auto-reply-test-pnid', 'NG.R1', 'wamid.auto-in-1', now(), 'text', 'hi');

  -- 2. The first claim wins; the second changes nothing.
  update public.messages set auto_reply_claimed_at = now()
   where id = msg_in and vendor_id = vendor_a and direction = 'in' and auto_reply_claimed_at is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'AUTO REPLY CHECK FAILED 2: first claim changed % rows', n; end if;
  update public.messages set auto_reply_claimed_at = now()
   where id = msg_in and vendor_id = vendor_a and direction = 'in' and auto_reply_claimed_at is null;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'AUTO REPLY CHECK FAILED 2: second claim changed % rows', n; end if;

  -- 3. An outgoing message can never be claimed.
  msg_out := public.record_outgoing_message(vendor_a, conv_a, 'text', 'x', null, 'sent', 'wamid.auto-out-1', null);
  begin
    update public.messages set auto_reply_claimed_at = now() where id = msg_out;
    raise exception 'AUTO REPLY CHECK FAILED 3: an outgoing message was claimed';
  exception when check_violation then null;
  end;

  -- 4. The hand-over reason is a short code, not free text.
  update public.conversations set handoff_at = now(), handoff_reason = 'agent_unsure' where id = conv_a;
  begin
    update public.conversations set handoff_reason = 'Buyer said hello' where id = conv_a;
    raise exception 'AUTO REPLY CHECK FAILED 4: free text accepted as a reason';
  exception when check_violation then null;
  end;

  -- 5. api/ (service role) can claim.
  update public.messages set auto_reply_claimed_at = null where id = msg_in;
  set local role service_role;
  update public.messages set auto_reply_claimed_at = now()
   where id = msg_in and auto_reply_claimed_at is null;
  get diagnostics n = row_count;
  reset role;
  if n <> 1 then raise exception 'AUTO REPLY CHECK FAILED 5: service role claimed % rows', n; end if;

  delete from auth.users where id = user_a;
end;
$$;

select 'All auto-reply checks passed' as result;
