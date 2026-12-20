-- save_product_check.sql: proves migration 008 saves a product, its photos and
-- its details together, for the signed-in vendor only.
--
-- How to run: after 008, paste the whole file into the Supabase SQL Editor and
-- click Run. Confirm the destructive-operation warning if shown (the script
-- deletes its own test data at the end).
--   Pass: the result shows "All save product checks passed".
--   Fail: an error starting with "SAVE CHECK FAILED" names the check.
-- If any check fails, nothing it created is kept.

do $$
declare
  user_a   constant uuid := 'e0000000-0000-4000-8000-0000000000e1';
  user_b   constant uuid := 'e0000000-0000-4000-8000-0000000000e2';
  vendor_a constant uuid := 'e1000000-0000-4000-8000-0000000000e1';
  vendor_b constant uuid := 'e1000000-0000-4000-8000-0000000000e2';
  cat_a    constant uuid := 'e2000000-0000-4000-8000-0000000000e1';
  cat_b    constant uuid := 'e2000000-0000-4000-8000-0000000000e2';
  prod_b   constant uuid := 'e3000000-0000-4000-8000-0000000000e2';
  photo_b  constant text := vendor_b || '/' || gen_random_uuid() || '.jpg';
  item     jsonb := jsonb_build_object(
    'name', 'Toyota Corolla', 'category_id', cat_a, 'description', null, 'price_kobo', 850000000,
    'price_mode', 'fixed', 'price_period', null, 'negotiable', true,
    'sizes', '[]'::jsonb, 'colours', '[]'::jsonb, 'stock', 1, 'status', 'active');
  car      uuid;
  other_id uuid;
  photos   text[];
  details  jsonb;
  n        bigint;
  t        text;
begin
  -- 1. The backfill left no product with a photo_path but no photo rows.
  --    (Run this check right after 008, before the old form adds more.)
  select count(*) into n from public.products p
  where p.photo_path is not null
    and not exists (select 1 from public.product_photos ph where ph.product_id = p.id);
  if n <> 0 then raise exception 'SAVE CHECK FAILED 1: % products have a photo_path but no photo row', n; end if;

  -- Setup, as the database owner (bypasses RLS).
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values
    ('00000000-0000-0000-0000-000000000000', user_a, 'authenticated', 'authenticated',
     'save-test-a@example.com', '', '{}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', user_b, 'authenticated', 'authenticated',
     'save-test-b@example.com', '', '{}', '{}', now(), now(), '', '', '', '');
  insert into public.vendors (id, auth_user_id, business_name, city, whatsapp_phone, consent_at, consent_version) values
    (vendor_a, user_a, 'Save Test A', 'Lagos', '2348000000051', now(), '3'),
    (vendor_b, user_b, 'Save Test B', 'Kano',  '2348000000052', now(), '3');
  insert into public.categories (id, vendor_id, name) values
    (cat_a, vendor_a, 'Test A'), (cat_b, vendor_b, 'Test B');
  insert into public.products (id, vendor_id, category_id, name, price_kobo, stock, photo_path) values
    (prod_b, vendor_b, cat_b, 'B product', 100000, 1, photo_b);
  insert into public.product_photos (vendor_id, product_id, path, sort_order) values (vendor_b, prod_b, photo_b, 0);

  -- Act as signed-in vendor A.
  perform set_config('request.jwt.claims', json_build_object('sub', user_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 2. A new car with 6 photos and 5 details.
  select array_agg(vendor_a || '/' || gen_random_uuid() || '.jpg') into photos from generate_series(1, 6);
  select jsonb_agg(jsonb_build_object('label', 'Label ' || i, 'value', 'value ' || i) order by i)
    into details from generate_series(1, 5) as i;
  car := public.save_product(null, item, photos, details);
  select array_agg(path order by sort_order) = photos into strict t from public.product_photos where product_id = car;
  if t is distinct from 'true' then raise exception 'SAVE CHECK FAILED 2: the 6 photos are not stored in order'; end if;
  select count(*) into n from public.product_details where product_id = car;
  if n <> 5 then raise exception 'SAVE CHECK FAILED 2: % details, expected 5', n; end if;
  select count(*) into n from public.products
  where id = car and vendor_id = vendor_a and photo_path = photos[1] and price_kobo = 850000000 and negotiable;
  if n <> 1 then raise exception 'SAVE CHECK FAILED 2: the product row is wrong'; end if;

  -- 3. Reorder, delete and add photos in one save: photo_path follows the main photo.
  photos := array[photos[4], photos[1], vendor_a || '/' || gen_random_uuid() || '.jpg', photos[6]];
  perform public.save_product(car, item, photos, '[{"label": "Year", "value": "2015"}]');
  select array_agg(path order by sort_order) = photos into strict t from public.product_photos where product_id = car;
  if t is distinct from 'true' then raise exception 'SAVE CHECK FAILED 3: photos were not reordered'; end if;
  select photo_path into t from public.products where id = car;
  if t is distinct from photos[1] then raise exception 'SAVE CHECK FAILED 3: photo_path is not the main photo'; end if;
  select string_agg(label || '=' || value, ',') into t from public.product_details where product_id = car;
  if t is distinct from 'Year=2015' then raise exception 'SAVE CHECK FAILED 3: details are %', t; end if;

  -- 4. 11 photos or 21 details are refused, and a refused save changes nothing.
  begin
    perform public.save_product(car, item || '{"name": "Changed"}',
      (select array_agg(vendor_a || '/' || gen_random_uuid() || '.jpg') from generate_series(1, 11)), '[]');
    raise exception 'SAVE CHECK FAILED 4: 11 photos were accepted';
  exception when check_violation then null;  -- expected
  end;
  begin
    perform public.save_product(car, item || '{"name": "Changed"}', photos,
      (select jsonb_agg(jsonb_build_object('label', 'L' || i, 'value', 'v')) from generate_series(1, 21) as i));
    raise exception 'SAVE CHECK FAILED 4: 21 details were accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.save_product(car, item, array[photos[1], photos[1]], '[]');
    raise exception 'SAVE CHECK FAILED 4: a repeated photo was accepted';
  exception when check_violation then null;
  end;
  select name into t from public.products where id = car;
  if t <> 'Toyota Corolla' then raise exception 'SAVE CHECK FAILED 4: a refused save changed the name'; end if;
  select count(*) into n from public.product_photos where product_id = car;
  if n <> 4 then raise exception 'SAVE CHECK FAILED 4: a refused save left % photos, expected 4', n; end if;

  -- 5. Price modes: rent per year and negotiable; on request with no price.
  other_id := public.save_product(null,
    item || '{"name": "2 bed flat", "price_mode": "per_period", "price_period": "year", "price_kobo": 350000000}',
    array[vendor_a || '/' || gen_random_uuid() || '.jpg'], '[]');
  select count(*) into n from public.products
  where id = other_id and price_mode = 'per_period' and price_period = 'year' and negotiable;
  if n <> 1 then raise exception 'SAVE CHECK FAILED 5: the rental is wrong'; end if;
  other_id := public.save_product(null,
    item || '{"name": "Plot", "price_mode": "on_request", "price_kobo": null, "negotiable": false}',
    array[vendor_a || '/' || gen_random_uuid() || '.jpg'], null);
  select count(*) into n from public.products where id = other_id and price_kobo is null;
  if n <> 1 then raise exception 'SAVE CHECK FAILED 5: the on_request product is wrong'; end if;

  -- 6. A product with only photo_path (old form) gets its photo row on save.
  insert into public.products (vendor_id, category_id, name, price_kobo, stock, photo_path)
  values (vendor_a, cat_a, 'Old form', 100000, 1, vendor_a || '/' || gen_random_uuid() || '.jpg')
  returning id, photo_path into other_id, t;
  perform public.save_product(other_id, item, array[t], '[]');
  select count(*) into n from public.product_photos where product_id = other_id and path = t and sort_order = 0;
  if n <> 1 then raise exception 'SAVE CHECK FAILED 6: the missing photo row was not created'; end if;

  -- 7. A cannot save over B's product, use B's photos or category, or plant a
  --    product in B's shop by sending B's vendor_id.
  if public.save_product(prod_b, item, '{}', '[]') is not null then
    raise exception 'SAVE CHECK FAILED 7: A saved over B''s product';
  end if;
  begin
    perform public.save_product(car, item, array[photo_b], '[]');
    raise exception 'SAVE CHECK FAILED 7: A used B''s photo';
  exception when check_violation then null;
  end;
  begin
    perform public.save_product(null, item || jsonb_build_object('category_id', cat_b), '{}', '[]');
    raise exception 'SAVE CHECK FAILED 7: A used B''s category';
  exception when foreign_key_violation then null;
  end;
  other_id := public.save_product(null, item || jsonb_build_object('vendor_id', vendor_b), '{}', '[]');
  select count(*) into n from public.products where id = other_id and vendor_id = vendor_a;
  if n <> 1 then raise exception 'SAVE CHECK FAILED 7: vendor_id was taken from the request'; end if;

  -- 8. B's product, photo and main photo are untouched.
  perform set_config('request.jwt.claims', json_build_object('sub', user_b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.products p
  join public.product_photos ph on ph.product_id = p.id and ph.path = p.photo_path and ph.sort_order = 0
  where p.id = prod_b and p.name = 'B product' and p.photo_path = photo_b;
  if n <> 1 then raise exception 'SAVE CHECK FAILED 8: B''s product changed'; end if;

  -- 9. Not signed in: cannot call it at all.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  begin
    perform public.save_product(null, item, '{}', '[]');
    raise exception 'SAVE CHECK FAILED 9: anonymous visitors can save products';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- Clean up: deleting the auth users cascades to all test rows.
  delete from auth.users where id in (user_a, user_b);
  raise notice 'All save product checks passed';
end;
$$;

select 'All save product checks passed' as result;
