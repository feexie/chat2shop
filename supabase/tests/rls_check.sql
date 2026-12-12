-- rls_check.sql: proves one vendor cannot see or change another vendor's rows.
--
-- How to run: paste the whole file into the Supabase SQL Editor and click Run.
--   Pass: the result shows "All RLS checks passed".
--   Fail: an error starting with "RLS CHECK FAILED" names the check that failed.
-- It creates two throwaway vendors (A and B), runs the checks while signed in as
-- A (by setting the same role and JWT claims Supabase uses for a logged-in user),
-- then deletes everything it created. If any check fails, nothing is kept.
-- It does not need seed.sql.

do $$
declare
  user_a   constant uuid := 'e0000000-0000-4000-8000-00000000000a';
  user_b   constant uuid := 'e0000000-0000-4000-8000-00000000000b';
  vendor_a constant uuid := 'e1000000-0000-4000-8000-00000000000a';
  vendor_b constant uuid := 'e1000000-0000-4000-8000-00000000000b';
  cat_a    constant uuid := 'e2000000-0000-4000-8000-00000000000a';
  cat_b    constant uuid := 'e2000000-0000-4000-8000-00000000000b';
  prod_a   constant uuid := 'e3000000-0000-4000-8000-00000000000a';
  prod_b   constant uuid := 'e3000000-0000-4000-8000-00000000000b';
  buyer_a  constant uuid := 'e4000000-0000-4000-8000-00000000000a';
  buyer_b  constant uuid := 'e4000000-0000-4000-8000-00000000000b';
  order_a  constant uuid := 'e5000000-0000-4000-8000-00000000000a';
  order_b  constant uuid := 'e5000000-0000-4000-8000-00000000000b';
  n        bigint;
begin
  -- Setup, as the database owner (bypasses RLS).
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values
    ('00000000-0000-0000-0000-000000000000', user_a, 'authenticated', 'authenticated',
     'rls-test-a@example.com', '', '{}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', user_b, 'authenticated', 'authenticated',
     'rls-test-b@example.com', '', '{}', '{}', now(), now(), '', '', '', '');
  insert into public.vendors (id, auth_user_id, business_name, city, whatsapp_phone, consent_at, consent_version) values
    (vendor_a, user_a, 'RLS Test A', 'Lagos', '2348000000001', now(), '2'),
    (vendor_b, user_b, 'RLS Test B', 'Kano',  '2348000000002', now(), '2');
  insert into public.categories (id, vendor_id, name) values
    (cat_a, vendor_a, 'Test A'), (cat_b, vendor_b, 'Test B');
  insert into public.products (id, vendor_id, category_id, name, price_kobo, stock) values
    (prod_a, vendor_a, cat_a, 'A product', 100000, 1),
    (prod_b, vendor_b, cat_b, 'B product', 100000, 1);
  insert into public.buyers (id, vendor_id, channel, channel_user_id) values
    (buyer_a, vendor_a, 'whatsapp', 'test-buyer-a'),
    (buyer_b, vendor_b, 'whatsapp', 'test-buyer-b');
  insert into public.orders (id, vendor_id, buyer_id, product_id, unit_price_kobo, amount_kobo) values
    (order_a, vendor_a, buyer_a, prod_a, 100000, 100000),
    (order_b, vendor_b, buyer_b, prod_b, 100000, 100000);

  -- Act as signed-in vendor A.
  perform set_config('request.jwt.claims', json_build_object('sub', user_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into n from public.vendors;
  if n <> 1 then raise exception 'RLS CHECK FAILED 1: A sees % vendor rows, expected 1', n; end if;

  select count(*) into n from public.products where vendor_id = vendor_b;
  if n <> 0 then raise exception 'RLS CHECK FAILED 2: A can read B''s products'; end if;

  select count(*) into n from public.products;
  if n <> 1 then raise exception 'RLS CHECK FAILED 3: A sees % products, expected only its own 1', n; end if;

  select count(*) into n from public.categories where vendor_id = vendor_b;
  if n <> 0 then raise exception 'RLS CHECK FAILED 4: A can read B''s categories'; end if;

  select count(*) into n from public.orders where vendor_id = vendor_b;
  if n <> 0 then raise exception 'RLS CHECK FAILED 5: A can read B''s orders'; end if;

  select count(*) into n from public.buyers where vendor_id = vendor_b;
  if n <> 0 then raise exception 'RLS CHECK FAILED 6: A can read B''s buyers'; end if;

  update public.products set price_kobo = 1 where id = prod_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS CHECK FAILED 7: A changed B''s product price'; end if;

  delete from public.categories where id = cat_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'RLS CHECK FAILED 8: A deleted B''s category'; end if;

  begin
    insert into public.products (vendor_id, category_id, name, price_kobo)
    values (vendor_b, cat_b, 'Planted by A', 100000);
    raise exception 'RLS CHECK FAILED 9: A inserted a product into B''s catalogue';
  exception when insufficient_privilege then null;  -- expected: blocked by RLS
  end;

  begin
    insert into public.products (vendor_id, category_id, name, price_kobo)
    values (vendor_a, cat_b, 'Linked to B category', 100000);
    raise exception 'RLS CHECK FAILED 10: A linked its product to B''s category';
  exception when foreign_key_violation then null;  -- expected: composite foreign key
  end;

  begin
    update public.vendors set business_name = 'Hijacked' where id = vendor_b;
    get diagnostics n = row_count;
    if n <> 0 then raise exception 'RLS CHECK FAILED 11: A renamed vendor B'; end if;
  end;

  begin
    update public.orders set status = 'paid', paid_at = now(), gateway_reference = 'fake'
    where id = order_a;
    raise exception 'RLS CHECK FAILED 12: a vendor marked its own order paid from the dashboard';
  exception when insufficient_privilege then null;  -- expected: orders are read-only
  end;

  begin
    select count(*) into n from public.payment_events;
    raise exception 'RLS CHECK FAILED 13: a vendor can read payment_events';
  exception when insufficient_privilege then null;  -- expected: api only
  end;

  -- Sanity: vendor B sees its own rows (RLS is not just blocking everything).
  perform set_config('request.jwt.claims', json_build_object('sub', user_b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.products;
  if n <> 1 then raise exception 'RLS CHECK FAILED 14: B sees % products, expected 1', n; end if;

  -- Not signed in (anon key): no access at all.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  begin
    select count(*) into n from public.products;
    raise exception 'RLS CHECK FAILED 15: anonymous visitors can query products';
  exception when insufficient_privilege then null;  -- expected
  end;

  -- Clean up as the owner. Deleting the auth users cascades to all test rows.
  reset role;
  perform set_config('request.jwt.claims', '', true);
  delete from auth.users where id in (user_a, user_b);

  raise notice 'All RLS checks passed';
end;
$$;

select 'All RLS checks passed' as result;
