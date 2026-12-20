-- 009_import_products.sql: save a batch of imported products (task X-02b).
--
-- Adds one function, import_products(). In a single transaction it finds or
-- creates each product's category, skips products the vendor already has, and
-- saves the rest with save_product() from 008. So an imported product follows
-- exactly the rules of the product form: price modes and periods, at most 10
-- photos and 20 details, own photo folder, photo_path equal to the main photo.
--
-- Only a function with its grants. No table, column, policy, index or data change.
--
-- SECURITY INVOKER: it runs as the signed-in vendor, so the row-level security
-- of 001 and 007 applies to every statement here and in save_product().
--
-- "Already exists" means the same name in the same category, ignoring case and
-- extra spaces. There is no unique index for that (existing data may hold
-- duplicates), so a lock per vendor makes two imports at the same moment wait
-- for each other. The product form does not take this lock.
--
-- Docs: https://supabase.com/docs/guides/database/functions
--       https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS
--
-- How to run: after 008, paste into the Supabase SQL Editor and click Run.
-- Run it BEFORE pushing the dashboard code that calls it. Safe to run twice.
-- Check: run supabase/tests/import_products_check.sql; it should say
-- "All import product checks passed".

begin;

-- p_items: 1 to 10 of
--   {"category": "Gowns", "product": {...}, "photos": ["..."], "details": [...]}
--   product, photos and details are as in save_product(); a category_id or
--   vendor_id inside product is ignored.
-- Returns one result per item, in the same order:
--   {"status": "created", "id": "..."} or {"status": "exists", "id": "..."}.
-- Any broken rule raises an error and saves nothing of the batch.
create or replace function public.import_products(p_items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_vendor   uuid := public.current_vendor_id();
  v_results  jsonb := '[]';
  v_item     jsonb;
  v_category text;
  v_name     text;
  v_cat_id   uuid;
  v_id       uuid;
begin
  if v_vendor is null then
    raise insufficient_privilege using message = 'no vendor is signed in';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) not between 1 and 10 then
    raise check_violation using message = 'a batch must have 1 to 10 products';
  end if;

  -- Held until this transaction ends.
  perform pg_advisory_xact_lock(hashtextextended('import_products:' || v_vendor::text, 0));

  for v_item in
    select e.item from jsonb_array_elements(p_items) with ordinality as e(item, n) order by e.n
  loop
    v_category := regexp_replace(btrim(v_item ->> 'category', E' \t\r\n'), '\s+', ' ', 'g');
    v_name := regexp_replace(btrim(v_item -> 'product' ->> 'name', E' \t\r\n'), '\s+', ' ', 'g');
    if coalesce(v_category, '') = '' or coalesce(v_name, '') = '' then
      raise check_violation using message = 'a product needs a name and a category';
    end if;

    select c.id into v_cat_id
    from public.categories c
    where c.vendor_id = v_vendor
      and lower(regexp_replace(btrim(c.name, E' \t\r\n'), '\s+', ' ', 'g')) = lower(v_category)
    order by c.created_at, c.id
    limit 1;

    v_id := null;
    if v_cat_id is null then
      insert into public.categories (vendor_id, name) values (v_vendor, v_category)
      returning id into v_cat_id;
    else
      select p.id into v_id
      from public.products p
      where p.vendor_id = v_vendor and p.category_id = v_cat_id
        and lower(regexp_replace(btrim(p.name, E' \t\r\n'), '\s+', ' ', 'g')) = lower(v_name)
      order by p.created_at, p.id
      limit 1;
    end if;

    if v_id is not null then
      v_results := v_results || jsonb_build_object('status', 'exists', 'id', v_id);
    else
      v_id := public.save_product(
        null,
        (v_item -> 'product') || jsonb_build_object('category_id', v_cat_id, 'name', v_name),
        array(select ph.path from jsonb_array_elements_text(coalesce(v_item -> 'photos', '[]'))
                with ordinality as ph(path, n) order by ph.n),
        v_item -> 'details');
      v_results := v_results || jsonb_build_object('status', 'created', 'id', v_id);
    end if;
  end loop;

  return v_results;
end;
$$;

revoke execute on function public.import_products(jsonb) from public, anon;
grant execute on function public.import_products(jsonb) to authenticated;

commit;
