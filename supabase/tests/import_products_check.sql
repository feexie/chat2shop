-- import_products_check.sql: proves migration 009 imports products and their
-- categories for the signed-in vendor only, and never twice.
--
-- How to run: after 009, paste the whole file into the Supabase SQL Editor and
-- click Run. Confirm the destructive-operation warning if shown: the script
-- deletes the two test users it made, and nothing else.
--   Pass: the result shows "All import product checks passed".
--   Fail: an error starting with "IMPORT CHECK FAILED" names the check.
-- It is one statement, so if any check fails, nothing it created is kept.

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
  base     constant jsonb := '{"name": "x", "description": null, "price_kobo": 1500000, "price_mode": "fixed",
    "price_period": null, "negotiable": false, "sizes": [], "colours": [], "stock": 2, "status": "active"}';
  photos   text[];
  batch    jsonb;
  bad      jsonb;
  result   jsonb;
  n        bigint;
  t        text;
begin
  -- Setup, as the database owner (bypasses RLS).
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values
    ('00000000-0000-0000-0000-000000000000', user_a, 'authenticated', 'authenticated',
     'import-test-a@example.com', '', '{}', '{}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', user_b, 'authenticated', 'authenticated',
     'import-test-b@example.com', '', '{}', '{}', now(), now(), '', '', '', '');
  insert into public.vendors (id, auth_user_id, business_name, city, whatsapp_phone, consent_at, consent_version) values
    (vendor_a, user_a, 'Import Test A', 'Lagos', '2348000000061', now(), '3'),
    (vendor_b, user_b, 'Import Test B', 'Kano',  '2348000000062', now(), '3');
  insert into public.categories (id, vendor_id, name) values
    (cat_a, vendor_a, 'Gowns'), (cat_b, vendor_b, 'Only B has this');
  insert into public.products (id, vendor_id, category_id, name, price_kobo, stock) values
    (prod_a, vendor_a, cat_a, 'Old Gown', 100000, 7),
    (prod_b, vendor_b, cat_b, 'B product', 100000, 1);

  -- Act as signed-in vendor A.
  perform set_config('request.jwt.claims', json_build_object('sub', user_a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. One batch: a known category in another case, an existing product, two
  --    spellings of one new category, a category only B has, a repeat, a rental
  --    and a product with no price.
  select array_agg(vendor_a || '/' || gen_random_uuid() || '.jpg') into photos from generate_series(1, 3);
  batch := jsonb_build_array(
    jsonb_build_object('category', ' gowns ', 'product', base || '{"name": "Ankara gown"}', 'photos', to_jsonb(photos),
      'details', '[{"label": "Fabric", "value": "Cotton"}, {"label": "Care", "value": "Hand wash"}]'::jsonb),
    jsonb_build_object('category', 'GOWNS', 'product', base || '{"name": " old   GOWN "}', 'photos', '[]'::jsonb, 'details', '[]'::jsonb),
    jsonb_build_object('category', 'New  Bags', 'product', base || '{"name": "Tote"}', 'photos', '[]'::jsonb, 'details', '[]'::jsonb),
    jsonb_build_object('category', 'new bags', 'product', base || '{"name": "Clutch"}', 'photos', '[]'::jsonb, 'details', '[]'::jsonb),
    jsonb_build_object('category', 'Only B has this', 'product', base || '{"name": "B product"}', 'photos', '[]'::jsonb, 'details', '[]'::jsonb),
    jsonb_build_object('category', 'new bags', 'product', base || '{"name": "TOTE"}', 'photos', '[]'::jsonb, 'details', '[]'::jsonb),
    jsonb_build_object('category', 'Flats', 'product', base || '{"name": "Flat", "price_mode": "per_period", "price_period": "year", "negotiable": true}'),
    jsonb_build_object('category', 'Flats', 'product', base || '{"name": "Plot", "price_mode": "on_request", "price_kobo": null}'));
  result := public.import_products(batch);
  select string_agg(r.item ->> 'status', ',' order by r.n) into t
  from jsonb_array_elements(result) with ordinality as r(item, n);
  if t is distinct from 'created,exists,created,created,created,exists,created,created' then
    raise exception 'IMPORT CHECK FAILED 1: results are %', t;
  end if;

  -- 2. Categories: the old one was used, the new ones were created once each.
  select string_agg(name, ',' order by name collate "C") into t from public.categories;
  if t is distinct from 'Flats,Gowns,New Bags,Only B has this' then
    raise exception 'IMPORT CHECK FAILED 2: categories are %', t;
  end if;

  -- 3. Photos, details and main photo of the first product.
  select count(*) into n from public.products p
  where p.id = (result -> 0 ->> 'id')::uuid and p.vendor_id = vendor_a and p.category_id = cat_a
    and p.name = 'Ankara gown' and p.price_kobo = 1500000 and p.photo_path = photos[1]
    and photos = (select array_agg(ph.path order by ph.sort_order) from public.product_photos ph where ph.product_id = p.id)
    and 'Fabric=Cotton,Care=Hand wash' = (select string_agg(d.label || '=' || d.value, ',' order by d.sort_order)
                                          from public.product_details d where d.product_id = p.id);
  if n <> 1 then raise exception 'IMPORT CHECK FAILED 3: the product, its photos or its details are wrong'; end if;

  -- 4. The existing product was not changed.
  select count(*) into n from public.products
  where id = prod_a and name = 'Old Gown' and price_kobo = 100000 and stock = 7;
  if n <> 1 or (result -> 1 ->> 'id')::uuid <> prod_a then
    raise exception 'IMPORT CHECK FAILED 4: the existing product changed';
  end if;

  -- 5. The same batch again creates nothing.
  result := public.import_products(batch);
  select count(*) into n from jsonb_array_elements(result) as r(item) where r.item ->> 'status' <> 'exists';
  if n <> 0 then raise exception 'IMPORT CHECK FAILED 5: the second run created % products', n; end if;
  select (select count(*) from public.products) * 100 + (select count(*) from public.categories) into n;
  if n <> 704 then raise exception 'IMPORT CHECK FAILED 5: expected 7 products and 4 categories, got code %', n; end if;

  -- 6. A broken rule refuses the whole batch: the good product and the new
  --    category sent with it are not kept.
  for bad in
    select * from jsonb_array_elements(jsonb_build_array(
      jsonb_build_object('product', base || '{"price_kobo": null}'),
      jsonb_build_object('product', base || '{"price_kobo": 0}'),
      jsonb_build_object('product', base || '{"price_mode": "on_request"}'),
      jsonb_build_object('product', base || '{"price_mode": "on_request", "price_kobo": null, "negotiable": true}'),
      jsonb_build_object('product', base || '{"price_mode": "per_period"}'),
      jsonb_build_object('product', base || '{"price_period": "year"}'),
      jsonb_build_object('product', base || '{"stock": -1}'),
      jsonb_build_object('product', base || '{"name": "  "}'),
      jsonb_build_object('product', base, 'photos',
        (select jsonb_agg(vendor_a || '/' || gen_random_uuid() || '.jpg') from generate_series(1, 11))),
      jsonb_build_object('product', base, 'details',
        (select jsonb_agg(jsonb_build_object('label', 'L' || i, 'value', 'v')) from generate_series(1, 21) as i)),
      jsonb_build_object('product', base, 'photos', jsonb_build_array(vendor_b || '/' || gen_random_uuid() || '.jpg'))))
  loop
    begin
      perform public.import_products(jsonb_build_array(
        jsonb_build_object('category', 'Should not stay', 'product', base || '{"name": "Good one"}'),
        bad || '{"category": "Should not stay"}'));
      raise exception 'IMPORT CHECK FAILED 6: accepted %', left(bad::text, 200);
    exception when check_violation then null;  -- expected
    end;
  end loop;
  -- A category that is empty, and batches that are empty or too big.
  foreach bad in array array[
    jsonb_build_array(jsonb_build_object('category', ' ', 'product', base)),
    '[]'::jsonb,
    (select jsonb_agg(jsonb_build_object('category', 'Should not stay', 'product', base)) from generate_series(1, 11))]
  loop
    begin
      perform public.import_products(bad);
      raise exception 'IMPORT CHECK FAILED 6: accepted a bad batch';
    exception when check_violation then null;
    end;
  end loop;
  select (select count(*) from public.products) * 100 + (select count(*) from public.categories) into n;
  if n <> 704 then raise exception 'IMPORT CHECK FAILED 6: a refused batch left something, code %', n; end if;

  -- 7. A cannot plant anything in B's shop by sending B's ids.
  result := public.import_products(jsonb_build_array(jsonb_build_object('category', 'Gowns',
    'product', base || jsonb_build_object('name', 'Planted', 'vendor_id', vendor_b, 'category_id', cat_b, 'id', prod_b))));
  select count(*) into n from public.products
  where id = (result -> 0 ->> 'id')::uuid and vendor_id = vendor_a and category_id = cat_a and id <> prod_b;
  if n <> 1 then raise exception 'IMPORT CHECK FAILED 7: ids were taken from the request'; end if;

  -- 8. B still has exactly one category and one product, unchanged.
  perform set_config('request.jwt.claims', json_build_object('sub', user_b, 'role', 'authenticated')::text, true);
  select (select count(*) from public.categories where id = cat_b and name = 'Only B has this') * 1000
       + (select count(*) from public.categories) * 100
       + (select count(*) from public.products where id = prod_b and name = 'B product' and price_kobo = 100000) * 10
       + (select count(*) from public.products) into n;
  if n <> 1111 then raise exception 'IMPORT CHECK FAILED 8: B''s shop changed, code %', n; end if;

  -- 9. Not signed in: cannot call it at all.
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  begin
    perform public.import_products(batch);
    raise exception 'IMPORT CHECK FAILED 9: anonymous visitors can import products';
  exception when insufficient_privilege then null;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- 10. It runs as the caller, not as its owner.
  select count(*) into n from pg_catalog.pg_proc
  where oid = 'public.import_products(jsonb)'::regprocedure and not prosecdef;
  if n <> 1 then raise exception 'IMPORT CHECK FAILED 10: import_products is SECURITY DEFINER'; end if;

  -- Clean up: deleting the two test users cascades to all test rows.
  delete from auth.users where id in (user_a, user_b);
  select (select count(*) from public.vendors where id in (vendor_a, vendor_b))
       + (select count(*) from public.categories where vendor_id in (vendor_a, vendor_b))
       + (select count(*) from public.products where vendor_id in (vendor_a, vendor_b)) into n;
  if n <> 0 then raise exception 'IMPORT CHECK FAILED 11: % test rows were left', n; end if;
  raise notice 'All import product checks passed';
end;
$$;

select 'All import product checks passed' as result;
