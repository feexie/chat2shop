-- send_check.sql: proves outgoing_target and record_outgoing_message (migration
-- 005) find the right buyer for a vendor only, store sent and failed messages,
-- and count only sent messages in usage_counters.
--
-- How to run: after 005, paste the whole file into the Supabase SQL Editor and
-- click Run. Confirm the destructive-operation warning if shown (the script
-- deletes its own test data at the end).
--   Pass: the result shows "All send checks passed".
--   Fail: an error starting with "SEND CHECK FAILED" names the check.
-- If any check fails, nothing it created is kept.

do $$
declare
  user_a   constant uuid := 'e0000000-0000-4000-8000-0000000000d1';
  user_b   constant uuid := 'e0000000-0000-4000-8000-0000000000d2';
  vendor_a constant uuid := 'e1000000-0000-4000-8000-0000000000d1';
  vendor_b constant uuid := 'e1000000-0000-4000-8000-0000000000d2';
  this_month constant date := date_trunc('month', now() at time zone 'Africa/Lagos')::date;
  r        record;
  conv_a   uuid;
  msg_id   uuid;
  n        bigint;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values
    ('00000000-0000-0000-0000-000000000000', user_a, 'authenticated', 'authenticated',
     'send-test-a@example.com', '', '{}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', user_b, 'authenticated', 'authenticated',
     'send-test-b@example.com', '', '{}', '{}', now(), now(), '', '', '', '');
  insert into public.vendors (id, auth_user_id, business_name, city, whatsapp_phone, consent_at, consent_version) values
    (vendor_a, user_a, 'Send Test A', 'Lagos', '2348000000021', now(), '2'),
    (vendor_b, user_b, 'Send Test B', 'Kano',  '2348000000022', now(), '2');
  insert into public.channel_accounts (vendor_id, channel, external_id, status) values
    (vendor_a, 'whatsapp', 'send-test-pnid-a', 'connected'),
    (vendor_a, 'messenger', 'send-test-page-a', 'disconnected');

  select conversation_id into conv_a from public.ingest_incoming_message(
    'whatsapp', 'send-test-pnid-a', 'NG.S1', 'wamid.send-in-1', now() - interval '2 hours', 'text',
    'hi', null, null, 'Ada', '2348031234567');

  -- 1. The target is found for the right vendor, with the buyer's ids and last message time.
  select * into r from public.outgoing_target(vendor_a, conv_a);
  if r.channel <> 'whatsapp' or r.account_id <> 'send-test-pnid-a' or r.channel_user_id <> 'NG.S1'
     or r.phone <> '2348031234567' or r.last_inbound_at is null then
    raise exception 'SEND CHECK FAILED 1: target was %', r;
  end if;

  -- 2. Another vendor gets nothing for this conversation.
  select count(*) into n from public.outgoing_target(vendor_b, conv_a);
  if n <> 0 then raise exception 'SEND CHECK FAILED 2: vendor B can see vendor A''s target'; end if;

  -- 3. A sent message is stored and counted once for this month and channel.
  msg_id := public.record_outgoing_message(vendor_a, conv_a, 'text', 'Hello', null, 'sent', 'wamid.send-out-1', null);
  select count(*) into n from public.messages
  where id = msg_id and vendor_id = vendor_a and direction = 'out' and status = 'sent'
    and channel_message_id = 'wamid.send-out-1' and send_error is null;
  if n <> 1 then raise exception 'SEND CHECK FAILED 3: sent message not stored'; end if;
  select messages_out into n from public.usage_counters
  where vendor_id = vendor_a and month = this_month and channel = 'whatsapp';
  if n is distinct from 1 then raise exception 'SEND CHECK FAILED 3: usage is %, not 1', n; end if;

  -- 4. A second sent image adds to the same counter row.
  perform public.record_outgoing_message(
    vendor_a, conv_a, 'product_card', 'Ankara dress', 'https://example.com/a.jpg', 'sent', 'wamid.send-out-2', null);
  select messages_out into n from public.usage_counters
  where vendor_id = vendor_a and month = this_month and channel = 'whatsapp';
  if n is distinct from 2 then raise exception 'SEND CHECK FAILED 4: usage is %, not 2', n; end if;

  -- 5. A failed message is stored with its error code and is not counted.
  msg_id := public.record_outgoing_message(vendor_a, conv_a, 'text', 'Late', null, 'failed', null, 'outside_24h_window');
  select count(*) into n from public.messages
  where id = msg_id and status = 'failed' and send_error = 'outside_24h_window' and channel_message_id is null;
  if n <> 1 then raise exception 'SEND CHECK FAILED 5: failed message not stored'; end if;
  select messages_out into n from public.usage_counters
  where vendor_id = vendor_a and month = this_month and channel = 'whatsapp';
  if n is distinct from 2 then raise exception 'SEND CHECK FAILED 5: a failed send was counted'; end if;

  -- 6. Recording into another vendor's conversation is refused.
  begin
    perform public.record_outgoing_message(vendor_b, conv_a, 'text', 'x', null, 'sent', 'wamid.send-out-3', null);
    raise exception 'SEND CHECK FAILED 6: vendor B recorded into vendor A''s conversation';
  exception when raise_exception then
    if sqlerrm like 'SEND CHECK FAILED%' then raise; end if;  -- expected: conversation not found
  end;

  -- 7. Statuses other than sent or failed are refused; error codes must be short codes.
  begin
    perform public.record_outgoing_message(vendor_a, conv_a, 'text', 'x', null, 'draft', null, null);
    raise exception 'SEND CHECK FAILED 7: status draft was accepted';
  exception when raise_exception then
    if sqlerrm like 'SEND CHECK FAILED%' then raise; end if;
  end;
  begin
    perform public.record_outgoing_message(vendor_a, conv_a, 'text', 'x', null, 'failed', null, 'Buyer 0803 said no');
    raise exception 'SEND CHECK FAILED 7: free text was accepted as send_error';
  exception when check_violation then null;
  end;

  -- 8. A connected account is required: no Messenger account is connected for vendor A.
  insert into public.buyers (vendor_id, channel, channel_user_id) values (vendor_a, 'messenger', 'PSID.S1');
  insert into public.conversations (vendor_id, buyer_id, channel)
  select vendor_a, id, 'messenger' from public.buyers where vendor_id = vendor_a and channel_user_id = 'PSID.S1';
  select * into r from public.outgoing_target(vendor_a,
    (select c.id from public.conversations c join public.buyers b on b.id = c.buyer_id
      where b.channel_user_id = 'PSID.S1'));
  if r.account_id is not null or r.last_inbound_at is not null then
    raise exception 'SEND CHECK FAILED 8: disconnected account or missing inbound time returned';
  end if;

  -- 9. api/ (service role) can call both functions.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
  select count(*) into n from public.outgoing_target(vendor_a, conv_a);
  perform public.record_outgoing_message(vendor_a, conv_a, 'text', 'svc', null, 'sent', 'wamid.send-out-4', null);
  reset role;
  if n <> 1 then raise exception 'SEND CHECK FAILED 9: service role got % rows', n; end if;

  -- 10. Signed-in vendors (the dashboard) cannot call them; only api/ can.
  perform set_config('request.jwt.claims', json_build_object('sub', user_a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.outgoing_target(vendor_a, conv_a);
    raise exception 'SEND CHECK FAILED 10: a signed-in vendor can call outgoing_target';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.record_outgoing_message(vendor_a, conv_a, 'text', 'x', null, 'sent', 'wamid.send-out-5', null);
    raise exception 'SEND CHECK FAILED 10: a signed-in vendor can call record_outgoing_message';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- Clean up as the owner. Deleting the auth users cascades to all test rows.
  delete from auth.users where id in (user_a, user_b);
  select count(*) into n from public.usage_counters where vendor_id in (vendor_a, vendor_b);
  if n <> 0 then raise exception 'SEND CHECK FAILED: clean-up left % usage rows', n; end if;

  raise notice 'All send checks passed';
end;
$$;

select 'All send checks passed' as result;
