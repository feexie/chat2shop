-- ingest_check.sql: proves ingest_incoming_message (migration 004) stores
-- incoming messages once, links them to the right vendor, buyer and
-- conversation, and ignores duplicate deliveries.
--
-- How to run: after 004, paste the whole file into the Supabase SQL Editor and
-- click Run. Confirm the destructive-operation warning if shown (the script
-- deletes its own test data at the end).
--   Pass: the result shows "All ingest checks passed".
--   Fail: an error starting with "INGEST CHECK FAILED" names the check.
-- If any check fails, nothing it created is kept.

do $$
declare
  user_a   constant uuid := 'e0000000-0000-4000-8000-0000000000c1';
  user_b   constant uuid := 'e0000000-0000-4000-8000-0000000000c2';
  vendor_a constant uuid := 'e1000000-0000-4000-8000-0000000000c1';
  vendor_b constant uuid := 'e1000000-0000-4000-8000-0000000000c2';
  r        record;
  first_conversation uuid;
  n        bigint;
  t        timestamptz;
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values
    ('00000000-0000-0000-0000-000000000000', user_a, 'authenticated', 'authenticated',
     'ingest-test-a@example.com', '', '{}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', user_b, 'authenticated', 'authenticated',
     'ingest-test-b@example.com', '', '{}', '{}', now(), now(), '', '', '', '');
  insert into public.vendors (id, auth_user_id, business_name, city, whatsapp_phone, consent_at, consent_version) values
    (vendor_a, user_a, 'Ingest Test A', 'Lagos', '2348000000011', now(), '2'),
    (vendor_b, user_b, 'Ingest Test B', 'Kano',  '2348000000012', now(), '2');
  insert into public.channel_accounts (vendor_id, channel, external_id, status) values
    (vendor_a, 'whatsapp',  'ingest-test-pnid-a', 'connected'),
    (vendor_b, 'whatsapp',  'ingest-test-pnid-b', 'connected'),
    (vendor_a, 'messenger', 'ingest-test-page-a', 'disconnected');

  -- 1. A message for an account nobody connected is not stored.
  select * into r from public.ingest_incoming_message(
    'whatsapp', 'ingest-test-unknown', 'NG.1', 'wamid.ingest-1', now(), 'text', 'hi');
  if r.outcome <> 'unknown_account' then
    raise exception 'INGEST CHECK FAILED 1: unknown account gave %', r.outcome;
  end if;

  -- 2. The first message creates the buyer, the conversation and the message.
  select * into r from public.ingest_incoming_message(
    'whatsapp', 'ingest-test-pnid-a', 'NG.1', 'wamid.ingest-1', '2026-12-13 10:00+00', 'text',
    'Abeg how much?', null, null, 'Ada', '2348031234567');
  if r.outcome <> 'stored' or r.vendor_id <> vendor_a or r.message_id is null then
    raise exception 'INGEST CHECK FAILED 2: first message gave % for vendor %', r.outcome, r.vendor_id;
  end if;
  first_conversation := r.conversation_id;
  select count(*) into n from public.buyers
  where vendor_id = vendor_a and channel = 'whatsapp' and channel_user_id = 'NG.1'
    and display_name = 'Ada' and phone = '2348031234567';
  if n <> 1 then raise exception 'INGEST CHECK FAILED 2: buyer not stored as sent'; end if;
  select count(*) into n from public.messages
  where id = r.message_id and direction = 'in' and kind = 'text' and status is null
    and created_at = '2026-12-13 10:00+00';
  if n <> 1 then raise exception 'INGEST CHECK FAILED 2: message not stored as sent'; end if;

  -- 3. The same delivery again is ignored.
  select * into r from public.ingest_incoming_message(
    'whatsapp', 'ingest-test-pnid-a', 'NG.1', 'wamid.ingest-1', '2026-12-13 10:00+00', 'text', 'Abeg how much?');
  select count(*) into n from public.messages where vendor_id = vendor_a;
  if r.outcome <> 'duplicate' or n <> 1 then
    raise exception 'INGEST CHECK FAILED 3: duplicate gave %, % messages stored', r.outcome, n;
  end if;

  -- 4. A voice note from the same buyer joins the same conversation and keeps
  --    the buyer's name and number when Meta leaves them out.
  select * into r from public.ingest_incoming_message(
    'whatsapp', 'ingest-test-pnid-a', 'NG.1', 'wamid.ingest-2', '2026-12-13 10:05+00', 'audio',
    null, 'media-123', 'audio/ogg; codecs=opus');
  if r.outcome <> 'stored' or r.conversation_id <> first_conversation then
    raise exception 'INGEST CHECK FAILED 4: second message gave % in another conversation', r.outcome;
  end if;
  select count(*) into n from public.buyers
  where vendor_id = vendor_a and display_name = 'Ada' and phone = '2348031234567';
  if n <> 1 then raise exception 'INGEST CHECK FAILED 4: buyer name or number was erased'; end if;
  select count(*) into n from public.messages
  where id = r.message_id and kind = 'audio' and media_id = 'media-123' and body is null;
  if n <> 1 then raise exception 'INGEST CHECK FAILED 4: voice note media not stored'; end if;

  -- 5. A late delivery of an older message does not move the conversation back.
  select * into r from public.ingest_incoming_message(
    'whatsapp', 'ingest-test-pnid-a', 'NG.1', 'wamid.ingest-0', '2026-12-13 09:00+00', 'other');
  select last_message_at into t from public.conversations where id = first_conversation;
  if r.outcome <> 'stored' or t <> '2026-12-13 10:05+00' then
    raise exception 'INGEST CHECK FAILED 5: last_message_at is % after a late delivery', t;
  end if;

  -- 6. Another vendor's message with the same id is its own message.
  select * into r from public.ingest_incoming_message(
    'whatsapp', 'ingest-test-pnid-b', 'NG.1', 'wamid.ingest-1', now(), 'text', 'hello');
  if r.outcome <> 'stored' or r.vendor_id <> vendor_b then
    raise exception 'INGEST CHECK FAILED 6: other vendor gave % for vendor %', r.outcome, r.vendor_id;
  end if;
  select count(*) into n from public.buyers where vendor_id = vendor_b;
  if n <> 1 then raise exception 'INGEST CHECK FAILED 6: vendor B has % buyers', n; end if;

  -- 7. A disconnected account receives nothing.
  select * into r from public.ingest_incoming_message(
    'messenger', 'ingest-test-page-a', 'PSID.1', 'm_ingest-1', now(), 'text', 'hi');
  if r.outcome <> 'unknown_account' then
    raise exception 'INGEST CHECK FAILED 7: disconnected account gave %', r.outcome;
  end if;

  -- 8. Unknown kinds are refused by the table.
  begin
    perform public.ingest_incoming_message(
      'whatsapp', 'ingest-test-pnid-a', 'NG.1', 'wamid.ingest-9', now(), 'poll');
    raise exception 'INGEST CHECK FAILED 8: kind "poll" was accepted';
  exception when check_violation then null;  -- expected
  end;

  -- 9. api/ (service role) can call it.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
  select * into r from public.ingest_incoming_message(
    'whatsapp', 'ingest-test-pnid-a', 'NG.3', 'wamid.ingest-11', now(), 'image', 'this one', 'media-9', 'image/jpeg');
  if r.outcome <> 'stored' then
    raise exception 'INGEST CHECK FAILED 9: the service role got %', r.outcome;
  end if;
  reset role;

  -- 10. Signed-in vendors (the dashboard) cannot call it; only api/ can.
  perform set_config('request.jwt.claims', json_build_object('sub', user_a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.ingest_incoming_message(
      'whatsapp', 'ingest-test-pnid-a', 'NG.2', 'wamid.ingest-10', now(), 'text', 'x');
    raise exception 'INGEST CHECK FAILED 10: a signed-in vendor can call ingest_incoming_message';
  exception when insufficient_privilege then null;  -- expected
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- Clean up as the owner. Deleting the auth users cascades to all test rows.
  delete from auth.users where id in (user_a, user_b);
  select count(*) into n from public.channel_accounts where external_id like 'ingest-test-%';
  if n <> 0 then raise exception 'INGEST CHECK FAILED: clean-up left % channel accounts', n; end if;

  raise notice 'All ingest checks passed';
end;
$$;

select 'All ingest checks passed' as result;
