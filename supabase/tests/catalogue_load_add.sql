-- catalogue_load_add.sql: add 50 test products to YOUR shop, to check that
-- the catalogue (/dashboard/products) loads fast with 50 products (D-07).
--
-- 1. Replace you@example.com below with the email you sign in with.
-- 2. Paste into the Supabase SQL Editor and click Run.
-- 3. Remove them afterwards with catalogue_load_remove.sql.
--
-- The products are named "Load test 01" to "Load test 50", use your first
-- category (A to Z), and reuse the photo of your newest product that has one,
-- so the grid loads real thumbnails. Every 10th is sold out (stock 0) and
-- every 7th is hidden, to check badges and filters. Prices are integer kobo.

do $$
declare
  my_email constant text := 'you@example.com';  -- <-- change this
  v_id   uuid;
  c_id   uuid;
  photo  text;
begin
  select v.id into v_id
  from public.vendors v join auth.users u on u.id = v.auth_user_id
  where lower(u.email) = lower(my_email);
  if v_id is null then
    raise exception 'No vendor found for %. Change my_email at the top of the script.', my_email;
  end if;

  select id into c_id from public.categories where vendor_id = v_id order by lower(name) limit 1;
  if c_id is null then
    raise exception 'Add a category first (Dashboard > Categories).';
  end if;

  select photo_path into photo from public.products
  where vendor_id = v_id and photo_path is not null
  order by created_at desc limit 1;

  insert into public.products (vendor_id, category_id, name, description, price_kobo, stock, status, photo_path)
  select v_id, c_id,
         'Load test ' || lpad(n::text, 2, '0'),
         'Test product for the catalogue load check. Safe to delete.',
         (5000 + n * 250) * 100,                      -- ₦5,250 to ₦17,500, in kobo
         case when n % 10 = 0 then 0 else n % 9 + 1 end,
         case when n % 7 = 0 then 'hidden' else 'active' end,
         photo
  from generate_series(1, 50) as n;

  raise notice 'Added 50 test products';
end;
$$;

select count(*) as load_test_products from public.products where name like 'Load test __';
