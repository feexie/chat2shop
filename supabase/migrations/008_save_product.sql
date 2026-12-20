-- 008_save_product.sql: save a product with its photos and details in one go
-- (task X-01, dashboard part).
--
-- Adds:
--   save_product(): creates or updates one product, its product_photos and its
--     product_details in a single transaction. Everything is saved or nothing
--     is, so products.photo_path always equals the main photo (sort_order 0).
--     Separate requests from the dashboard could not promise that: a dropped
--     connection between two of them would leave the tables disagreeing.
--   A second run of the 007 photo backfill, for products added after 007 by
--     the old product form, which wrote only products.photo_path.
--
-- No new table, column or policy. The function is SECURITY INVOKER: it runs as
-- the signed-in vendor, so the row-level security of 001 and 007 applies to
-- every statement, and all table checks (10 photos, 20 details, own folder,
-- price rules) still decide.
--
-- Docs: https://supabase.com/docs/guides/database/functions
--       https://www.postgresql.org/docs/current/functions-json.html
--
-- How to run: after 007, paste into the Supabase SQL Editor and click Run, once.
-- Run it BEFORE pushing the dashboard code that calls it.
-- Check: run supabase/tests/save_product_check.sql; it should say
-- "All save product checks passed".

begin;

-- p_id:      null creates a product; otherwise the product to update.
-- p_product: name, category_id, description, price_kobo, price_mode,
--            price_period, negotiable, sizes, colours, stock, status.
--            Any other key (such as vendor_id or photo_path) is ignored.
-- p_photos:  every photo path of the product, in order; the first is the main one.
-- p_details: [{"label": "...", "value": "..."}, ...] in order.
-- Returns the product id, or null when p_id is not one of this vendor's products.
create function public.save_product(
  p_id      uuid,
  p_product jsonb,
  p_photos  text[],
  p_details jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_vendor uuid := public.current_vendor_id();
  v_photos text[] := coalesce(p_photos, '{}');
  v_id     uuid;
  r        public.products;
begin
  if v_vendor is null then
    raise insufficient_privilege using message = 'no vendor is signed in';
  end if;
  if (select count(distinct u.path) from unnest(v_photos) as u(path)) <> cardinality(v_photos) then
    raise check_violation using message = 'a photo is missing or listed twice';
  end if;

  r := jsonb_populate_record(null::public.products, p_product);

  if p_id is null then
    insert into public.products (vendor_id, category_id, name, description, price_kobo, price_mode,
      price_period, negotiable, sizes, colours, stock, status, photo_path)
    values (v_vendor, r.category_id, r.name, r.description, r.price_kobo, r.price_mode,
      r.price_period, r.negotiable, r.sizes, r.colours, r.stock, r.status, v_photos[1])
    returning id into v_id;
  else
    -- Also locks the row, so two saves of one product cannot mix.
    update public.products p set
      category_id = r.category_id, name = r.name, description = r.description,
      price_kobo = r.price_kobo, price_mode = r.price_mode, price_period = r.price_period,
      negotiable = r.negotiable, sizes = r.sizes, colours = r.colours,
      stock = r.stock, status = r.status, photo_path = v_photos[1]
    where p.id = p_id and p.vendor_id = v_vendor
    returning p.id into v_id;
    if v_id is null then
      return null;
    end if;
  end if;

  -- Photos: drop removed ones, renumber the rest in one statement (the unique
  -- order is checked at its end), then add new ones.
  delete from public.product_photos ph
  where ph.product_id = v_id and ph.path <> all (v_photos);
  update public.product_photos ph set sort_order = u.n - 1
  from unnest(v_photos) with ordinality as u(path, n)
  where ph.product_id = v_id and ph.path = u.path;
  insert into public.product_photos (vendor_id, product_id, path, sort_order)
  select v_vendor, v_id, u.path, u.n - 1
  from unnest(v_photos) with ordinality as u(path, n)
  where not exists (
    select 1 from public.product_photos ph where ph.product_id = v_id and ph.path = u.path);

  -- Details have no identity of their own, so replace them.
  delete from public.product_details d where d.product_id = v_id;
  insert into public.product_details (vendor_id, product_id, label, value, sort_order)
  select v_vendor, v_id, e.item ->> 'label', e.item ->> 'value', e.n - 1
  from jsonb_array_elements(coalesce(p_details, '[]')) with ordinality as e(item, n);

  return v_id;
end;
$$;

revoke execute on function public.save_product(uuid, jsonb, text[], jsonb) from public, anon;
grant execute on function public.save_product(uuid, jsonb, text[], jsonb) to authenticated;

-- Backfill again, only for products that have a photo_path and no photo row.
insert into public.product_photos (vendor_id, product_id, path, sort_order)
select p.vendor_id, p.id, p.photo_path, 0
from public.products p
where p.photo_path is not null
  and not exists (select 1 from public.product_photos ph where ph.product_id = p.id);

commit;
