-- industry_photos_details_check.sql: proves migration 007 behaves: price modes,
-- photo and detail limits, vendor separation, search and the photo backfill.
--
-- How to run: after 007, paste the whole file into the Supabase SQL Editor and
-- click Run. Confirm the destructive-operation warning if shown (the script
-- deletes its own test data at the end).
--   Pass: the result shows "All industry, photo and detail checks passed".
--   Fail: an error starting with "INDUSTRY CHECK FAILED" names the check.
-- If any check fails, nothing it created is kept.

do $$
declare
  user_a   constant uuid := 'e0000000-0000-4000-8000-0000000000f1';
  user_b   constant uuid := 'e0000000-0000-4000-8000-0000000000f2';
  vendor_a constant uuid := 'e1000000-0000-4000-8000-0000000000f1';
  vendor_b constant uuid := 'e1000000-0000-4000-8000-0000000000f2';
  cat_a    constant uuid := 'e2000000-0000-4000-8000-0000000000f1';
  cat_b    constant uuid := 'e2000000-0000-4000-8000-0000000000f2';
  prod_a   constant uuid := 'e3000000-0000-4000-8000-0000000000f1';
  prod_b   constant uuid := 'e3000000-0000-4000-8000-0000000000f2';
  n        bigint;
  t        text;
begin
  -- 1. Backfill: every product with a photo that existed when 007 ran has it as
  --    its main photo. Backfilled rows carry the time 007 ran, so products
  --    added later from the dashboard (photo_path only, for now) don't count.
  select count(*) into n from public.products p
  where p.photo_path is not null
    and p.created_at <= coalesce((select min(created_at) from public.product_photos), now())
    and not exists (select 1 from public.product_photos ph
                    where ph.product_id = p.id and ph.vendor_id = p.vendor_id
                      and ph.sort_order = 0 and ph.path = p.photo_path);
  if n <> 0 then raise exception 'INDUSTRY CHECK FAILED 1: % products have no photo row from the backfill', n; end if;

  -- Setup, as the database owner (bypasses RLS).
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values
    ('00000000-0000-0000-0000-000000000000', user_a, 'authenticated', 'authenticated',
     'industry-test-a@example.com', '', '{}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', user_b, 'authenticated', 'authenticated',
     'industry-test-b@example.com', '', '{}', '{}', now(), now(), '', '', '', '');
  insert into public.vendors (id, auth_user_id, business_name, city, whatsapp_phone, consent_at, consent_version) values
    (vendor_a, user_a, 'Industry Test A', 'Lagos', '2348000000041', now(), '2'),
    (vendor_b, user_b, 'Industry Test B', 'Kano',  '2348000000042', now(), '2');
  insert into public.categories (id, vendor_id, name) values
    (cat_a, vendor_a, 'Test A'), (cat_b, vendor_b, 'Test B');
  insert into public.products (id, vendor_id, category_id, name, price_kobo, stock) values
    (prod_a, vendor_a, cat_a, 'A product', 100000, 1),
    (prod_b, vendor_b, cat_b, 'B product', 100000, 1);
  insert into public.product_photos (vendor_id, product_id, path, sort_order)
  values (vendor_b, prod_b, vendor_b || '/' || gen_random_uuid() || '.jpg', 0);
  insert into public.product_details (vendor_id, product_id, label, value, sort_order)
  values (vendor_b, prod_b, 'Mileage', '82,000 km', 0);

  -- 2. Defaults keep old behaviour; unknown industries are refused.
  select industry into t from public.vendors where id = vendor_a;
  if t <> 'other' then raise exception 'INDUSTRY CHECK FAILED 2: default industry is %', t; end if;
  select price_mode into t from public.products where id = prod_a;
  if t <> 'fixed' then raise exception 'INDUSTRY CHECK FAILED 2: default price mode is %', t; end if;
  begin
    update public.vendors set industry = 'pharmacy' where id = vendor_a;
    raise exception 'INDUSTRY CHECK FAILED 2: industry pharmacy was accepted';
  exception when check_violation then null;  -- expected
  end;

  -- Act as signed-in vendor A.
  perform set_config('request.jwt.claims', json_build_object('sub', user_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 3. A cannot read B's photos or details.
  select count(*) into n from public.product_photos;
  if n <> 0 then raise exception 'INDUSTRY CHECK FAILED 3: A sees % photo rows, expected 0', n; end if;
  select count(*) into n from public.product_details;
  if n <> 0 then raise exception 'INDUSTRY CHECK FAILED 3: A sees % detail rows, expected 0', n; end if;

  -- 4. A cannot change or delete them.
  update public.product_photos set sort_order = 5 where vendor_id = vendor_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'INDUSTRY CHECK FAILED 4: A changed B''s photo'; end if;
  update public.product_details set value = 'x' where vendor_id = vendor_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'INDUSTRY CHECK FAILED 4: A changed B''s detail'; end if;
  delete from public.product_photos where vendor_id = vendor_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'INDUSTRY CHECK FAILED 4: A deleted B''s photo'; end if;
  delete from public.product_details where vendor_id = vendor_b;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'INDUSTRY CHECK FAILED 4: A deleted B''s detail'; end if;

  -- 5. A cannot add rows as B.
  begin
    insert into public.product_photos (vendor_id, product_id, path, sort_order)
    values (vendor_b, prod_b, vendor_b || '/' || gen_random_uuid() || '.jpg', 1);
    raise exception 'INDUSTRY CHECK FAILED 5: A added a photo as B';
  exception when insufficient_privilege then null;  -- expected: blocked by RLS
  end;
  begin
    insert into public.product_details (vendor_id, product_id, label, value, sort_order)
    values (vendor_b, prod_b, 'Planted', 'by A', 1);
    raise exception 'INDUSTRY CHECK FAILED 5: A added a detail as B';
  exception when insufficient_privilege then null;
  end;

  -- 6. A cannot attach its own rows to B's product, or use a file in B's folder.
  begin
    insert into public.product_photos (vendor_id, product_id, path, sort_order)
    values (vendor_a, prod_b, vendor_a || '/' || gen_random_uuid() || '.jpg', 1);
    raise exception 'INDUSTRY CHECK FAILED 6: A linked a photo to B''s product';
  exception when foreign_key_violation then null;  -- expected: composite foreign key
  end;
  begin
    insert into public.product_details (vendor_id, product_id, label, value, sort_order)
    values (vendor_a, prod_b, 'Planted', 'by A', 1);
    raise exception 'INDUSTRY CHECK FAILED 6: A linked a detail to B''s product';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into public.product_photos (vendor_id, product_id, path, sort_order)
    values (vendor_a, prod_a, vendor_b || '/' || gen_random_uuid() || '.jpg', 0);
    raise exception 'INDUSTRY CHECK FAILED 6: A used a photo from B''s folder';
  exception when check_violation then null;
  end;

  -- 7. A can add 10 photos to its own product; the 11th is refused, whichever
  --    sort_order it uses.
  insert into public.product_photos (vendor_id, product_id, path, sort_order)
  select vendor_a, prod_a, vendor_a || '/' || gen_random_uuid() || '.jpg', i from generate_series(0, 9) as i;
  begin
    insert into public.product_photos (vendor_id, product_id, path, sort_order)
    values (vendor_a, prod_a, vendor_a || '/' || gen_random_uuid() || '.jpg', 10);
    raise exception 'INDUSTRY CHECK FAILED 7: an 11th photo was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.product_photos (vendor_id, product_id, path, sort_order)
    values (vendor_a, prod_a, vendor_a || '/' || gen_random_uuid() || '.jpg', 9);
    raise exception 'INDUSTRY CHECK FAILED 7: an 11th photo was accepted in a used place';
  exception when unique_violation then null;
  end;

  -- 8. One statement can swap the main photo with another.
  select path into t from public.product_photos where product_id = prod_a and sort_order = 1;
  update public.product_photos set sort_order = 1 - sort_order where product_id = prod_a and sort_order in (0, 1);
  select count(*) into n from public.product_photos where product_id = prod_a and sort_order = 0 and path = t;
  if n <> 1 then raise exception 'INDUSTRY CHECK FAILED 8: photos were not swapped'; end if;

  -- 9. 20 details are accepted, the 21st is refused.
  insert into public.product_details (vendor_id, product_id, label, value, sort_order)
  select vendor_a, prod_a, 'Label ' || i, 'value' || i, i from generate_series(0, 19) as i;
  begin
    insert into public.product_details (vendor_id, product_id, label, value, sort_order)
    values (vendor_a, prod_a, 'One more', 'x', 20);
    raise exception 'INDUSTRY CHECK FAILED 9: a 21st detail was accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.product_details (vendor_id, product_id, label, value, sort_order)
    values (vendor_a, prod_a, 'One more', 'x', 19);
    raise exception 'INDUSTRY CHECK FAILED 9: a 21st detail was accepted in a used place';
  exception when unique_violation then null;
  end;

  -- 10. Labels are trimmed, 1 to 40 characters; values 1 to 200, not blank.
  foreach t in array array['', ' Year', 'Year ', repeat('x', 41)] loop
    begin
      update public.product_details set label = t where product_id = prod_a and sort_order = 0;
      raise exception 'INDUSTRY CHECK FAILED 10: label "%" was accepted', t;
    exception when check_violation then null;
    end;
  end loop;
  foreach t in array array['', '   ', repeat('x', 201)] loop
    begin
      update public.product_details set value = t where product_id = prod_a and sort_order = 0;
      raise exception 'INDUSTRY CHECK FAILED 10: value "%" was accepted', t;
    exception when check_violation then null;
    end;
  end loop;
  update public.product_details set label = repeat('x', 40), value = repeat('y', 200)
   where product_id = prod_a and sort_order = 0;

  -- 11. Search finds detail values, and follows changes and deletes.
  update public.product_details set value = 'Automatic Toyota' where product_id = prod_a and sort_order = 1;
  select count(*) into n from public.products where id = prod_a and search @@ to_tsquery('simple', 'toyota & product');
  if n <> 1 then raise exception 'INDUSTRY CHECK FAILED 11: search does not find a detail value'; end if;
  update public.product_details set value = 'Honda' where product_id = prod_a and sort_order = 1;
  select count(*) into n from public.products
  where id = prod_a and search @@ to_tsquery('simple', 'honda') and not search @@ to_tsquery('simple', 'toyota');
  if n <> 1 then raise exception 'INDUSTRY CHECK FAILED 11: search did not follow a changed value'; end if;
  delete from public.product_details where product_id = prod_a and sort_order = 1;
  select count(*) into n from public.products where id = prod_a and search @@ to_tsquery('simple', 'honda');
  if n <> 0 then raise exception 'INDUSTRY CHECK FAILED 11: search still finds a deleted value'; end if;

  -- 12. per_period needs a period; the other modes must not have one.
  begin
    update public.products set price_mode = 'per_period' where id = prod_a;
    raise exception 'INDUSTRY CHECK FAILED 12: per_period without a period was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.products set price_mode = 'fixed', price_period = 'year' where id = prod_a;
    raise exception 'INDUSTRY CHECK FAILED 12: fixed with a period was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.products set price_mode = 'on_request', price_kobo = null, price_period = 'year' where id = prod_a;
    raise exception 'INDUSTRY CHECK FAILED 12: on_request with a period was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.products set price_mode = 'per_period', price_period = 'week' where id = prod_a;
    raise exception 'INDUSTRY CHECK FAILED 12: period week was accepted';
  exception when check_violation then null;
  end;
  update public.products set price_mode = 'per_period', price_period = 'year' where id = prod_a;
  begin
    update public.products set price_mode = 'asking', price_period = null where id = prod_a;
    raise exception 'INDUSTRY CHECK FAILED 12: unknown mode asking was accepted';
  exception when check_violation then null;
  end;

  -- 13. Only on_request may be without a price, and it must be.
  begin
    update public.products set price_kobo = null where id = prod_a;
    raise exception 'INDUSTRY CHECK FAILED 13: per_period without a price was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.products set price_mode = 'fixed', price_period = null, price_kobo = null where id = prod_a;
    raise exception 'INDUSTRY CHECK FAILED 13: fixed without a price was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.products set price_mode = 'on_request', price_period = null where id = prod_a;
    raise exception 'INDUSTRY CHECK FAILED 13: on_request with a price was accepted';
  exception when check_violation then null;
  end;
  begin
    update public.products set price_kobo = 0 where id = prod_a;
    raise exception 'INDUSTRY CHECK FAILED 13: a price of 0 was accepted';
  exception when check_violation then null;
  end;

  -- 14. Negotiable is off by default, allowed with per_period and fixed, and
  --     refused with on_request.
  select count(*) into n from public.products where id = prod_a and price_mode = 'per_period' and not negotiable;
  if n <> 1 then raise exception 'INDUSTRY CHECK FAILED 14: negotiable is on by default'; end if;
  update public.products set negotiable = true where id = prod_a;
  update public.products set price_mode = 'fixed', price_period = null where id = prod_a;
  select count(*) into n from public.products where id = prod_a and price_mode = 'fixed' and negotiable;
  if n <> 1 then raise exception 'INDUSTRY CHECK FAILED 14: a fixed price could not be negotiable'; end if;
  begin
    update public.products set price_mode = 'on_request', price_kobo = null where id = prod_a;
    raise exception 'INDUSTRY CHECK FAILED 14: negotiable with on_request was accepted';
  exception when check_violation then null;
  end;
  update public.products set price_mode = 'on_request', price_kobo = null, negotiable = false where id = prod_a;

  -- 15. B still sees its own rows, unchanged.
  perform set_config('request.jwt.claims', json_build_object('sub', user_b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.product_photos where sort_order = 0;
  if n <> 1 then raise exception 'INDUSTRY CHECK FAILED 15: B sees % photos, expected 1', n; end if;
  select count(*) into n from public.product_details where value = '82,000 km';
  if n <> 1 then raise exception 'INDUSTRY CHECK FAILED 15: B sees % details, expected 1', n; end if;

  -- 16. Not signed in (anon key): no access at all.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  begin
    select count(*) into n from public.product_photos;
    raise exception 'INDUSTRY CHECK FAILED 16: anonymous visitors can query photos';
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.product_details;
    raise exception 'INDUSTRY CHECK FAILED 16: anonymous visitors can query details';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- 17. Deleting a product removes its photos and details. Then clean up:
  --     deleting the auth users cascades to all test rows.
  delete from public.products where id = prod_a;
  select (select count(*) from public.product_photos where product_id = prod_a)
       + (select count(*) from public.product_details where product_id = prod_a) into n;
  if n <> 0 then raise exception 'INDUSTRY CHECK FAILED 17: % rows left after deleting the product', n; end if;
  delete from auth.users where id in (user_a, user_b);
  select count(*) into n from public.product_details where vendor_id in (vendor_a, vendor_b);
  if n <> 0 then raise exception 'INDUSTRY CHECK FAILED: clean-up left % detail rows', n; end if;

  raise notice 'All industry, photo and detail checks passed';
end;
$$;

select 'All industry, photo and detail checks passed' as result;
