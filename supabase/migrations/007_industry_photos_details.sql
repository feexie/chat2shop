-- 007_industry_photos_details.sql: industry, price modes, several photos and
-- structured details (task X-01, database part; docs/PRD.md section 5.9).
--
-- Adds:
--   vendors.industry: which template (web/lib/industry-templates/) the vendor
--     uses. Existing vendors become 'other' until they choose.
--   products.price_mode and price_period: what the stored price means: one
--     price, a price per night, month or year, or no price (on request).
--   products.negotiable: the vendor is open to offers on the stored price. It
--     is a separate mark, not a mode, so a rent can be per year and negotiable.
--     Not allowed with on_request: there is no shown price to negotiate.
--   product_photos: up to 10 photos per product, sort_order 0 is the main one.
--   product_details: up to 20 label and value pairs per product.
--   products.search now also covers the detail values.
--
-- How on_request products are stored: price_kobo is NULL, and NULL is allowed
-- only for on_request. Why not a 0 or a placeholder number: a made-up amount
-- could be formatted and sent to a buyer as a real price. Why not keep a
-- hidden real price: the agent must never reveal it, and what is not stored
-- cannot leak. So the rule is strict both ways: on_request has no price, every
-- other mode has one. The check price_kobo > 0 from 001 still applies (a check
-- passes on NULL). Existing rows all have a price and become 'fixed', so they
-- are unchanged, and the money helpers still only ever receive integer kobo.
-- Code that reads price_kobo must check for NULL before formatting it, and
-- must do so before any screen lets a vendor choose on_request.
--
-- How the limits of 10 and 20 work: sort_order must be 0 to 9 (or 0 to 19) and
-- unique within the product, so there is no free place for one more row. Unlike
-- a trigger that counts rows, two uploads at the same moment cannot pass it.
--
-- Photo files: no Storage change. The bucket and policies from 003 already
-- limit each vendor to their own <vendor_id>/ folder, for any number of files.
--
-- Docs: https://supabase.com/docs/guides/database/postgres/row-level-security
--       https://www.postgresql.org/docs/current/sql-createtable.html (DEFERRABLE)
--
-- How to run: after 006, paste into the Supabase SQL Editor and click Run, once.
-- Check: run supabase/tests/industry_photos_details_check.sql; it should say
-- "All industry, photo and detail checks passed". Then re-run
-- supabase/tests/rls_check.sql.

begin;

-- ---------------------------------------------------------------------------
-- Vendors: industry
-- ---------------------------------------------------------------------------
alter table public.vendors add column industry text not null default 'other'
  constraint vendors_industry_check check (industry in ('retail_food', 'cars', 'property', 'other'));

comment on column public.vendors.industry is
  'Template id in web/lib/industry-templates/.';

-- ---------------------------------------------------------------------------
-- Products: price mode and period
-- ---------------------------------------------------------------------------
alter table public.products
  add column price_mode text not null default 'fixed'
    constraint products_price_mode_check
      check (price_mode in ('fixed', 'per_period', 'on_request')),
  add column price_period text
    constraint products_price_period_check
      check (price_period in ('night', 'month', 'year')),
  add column negotiable boolean not null default false,
  alter column price_kobo drop not null,
  -- A period exactly when the price is per period.
  add constraint products_price_period_matches_mode
    check ((price_mode = 'per_period') = (price_period is not null)),
  -- No price exactly when the price is on request.
  add constraint products_price_matches_mode
    check ((price_mode = 'on_request') = (price_kobo is null)),
  add constraint products_negotiable_needs_price
    check (not (negotiable and price_mode = 'on_request'));

comment on column public.products.price_kobo is
  'Integer kobo. NULL only when price_mode = on_request.';

-- ---------------------------------------------------------------------------
-- Product photos
-- ---------------------------------------------------------------------------
create table public.product_photos (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  vendor_id  uuid not null references public.vendors (id) on delete cascade,
  product_id uuid not null,
  path       text not null,  -- path in the product-photos bucket
  sort_order int not null,   -- 0 is the main photo
  constraint product_photos_max_10 check (sort_order between 0 and 9),
  -- <vendor_id>/<uuid>.jpg, in this vendor's own folder (web/lib/photos.ts).
  constraint product_photos_path_own_folder check (
    path ~ ('^' || vendor_id::text
      || '/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.jpg$')
  ),
  -- Deferrable makes Postgres check at the end of each statement, so one
  -- UPDATE (or upsert on id) can swap two photos.
  constraint product_photos_product_order_key
    unique (product_id, sort_order) deferrable initially immediate,
  -- Same vendor only, as for products and categories.
  foreign key (product_id, vendor_id) references public.products (id, vendor_id) on delete cascade
);
create index product_photos_vendor_idx on public.product_photos (vendor_id);

-- ---------------------------------------------------------------------------
-- Product details
-- ---------------------------------------------------------------------------
create table public.product_details (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  vendor_id  uuid not null references public.vendors (id) on delete cascade,
  product_id uuid not null,
  label      text not null,
  value      text not null,
  sort_order int not null,
  constraint product_details_max_20 check (sort_order between 0 and 19),
  constraint product_details_label_check check (
    label = btrim(label, E' \t\r\n') and char_length(label) between 1 and 40
  ),
  -- 1 to 200 characters, and not only spaces.
  constraint product_details_value_check check (
    char_length(value) <= 200 and char_length(btrim(value, E' \t\r\n')) >= 1
  ),
  constraint product_details_product_order_key
    unique (product_id, sort_order) deferrable initially immediate,
  foreign key (product_id, vendor_id) references public.products (id, vendor_id) on delete cascade
);
create index product_details_vendor_idx on public.product_details (vendor_id);

-- ---------------------------------------------------------------------------
-- Privileges and row level security: the same pattern as products in 001.
-- ---------------------------------------------------------------------------
revoke all on public.product_photos, public.product_details from anon, authenticated;
grant all on public.product_photos, public.product_details to service_role;
grant select, insert, update, delete on public.product_photos, public.product_details to authenticated;

alter table public.product_photos  enable row level security;
alter table public.product_details enable row level security;

create policy product_photos_own on public.product_photos
  for all to authenticated
  using (vendor_id = (select public.current_vendor_id()))
  with check (vendor_id = (select public.current_vendor_id()));
create policy product_details_own on public.product_details
  for all to authenticated
  using (vendor_id = (select public.current_vendor_id()))
  with check (vendor_id = (select public.current_vendor_id()));

-- ---------------------------------------------------------------------------
-- Search: add detail values. Same function as 001 plus one part; 'simple' config.
-- ---------------------------------------------------------------------------
create or replace function public.products_search_refresh()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.search :=
    setweight(to_tsvector('simple', coalesce(new.name, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(
      (select c.name from public.categories c where c.id = new.category_id), '')), 'B') ||
    setweight(to_tsvector('simple', array_to_string(new.colours, ' ')), 'B') ||
    setweight(to_tsvector('simple', coalesce(
      (select string_agg(d.value, ' ' order by d.sort_order)
         from public.product_details d where d.product_id = new.id), '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(new.description, '')), 'C');
  return new;
end;
$$;

-- When details change, touch the product so the trigger above runs again.
create function public.product_details_refresh_search()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- Nothing to refresh when the whole vendor is being deleted.
    update public.products p set name = p.name
     where p.id = old.product_id
       and exists (select 1 from public.vendors v where v.id = old.vendor_id);
  elsif tg_op = 'INSERT' then
    update public.products p set name = p.name where p.id = new.product_id;
  else
    update public.products p set name = p.name where p.id in (old.product_id, new.product_id);
  end if;
  return null;
end;
$$;

create trigger product_details_refresh_search
  after insert or delete or update of value, product_id, sort_order on public.product_details
  for each row execute function public.product_details_refresh_search();

-- ---------------------------------------------------------------------------
-- Backfill: each existing product photo becomes that product's main photo.
-- ---------------------------------------------------------------------------
insert into public.product_photos (vendor_id, product_id, path, sort_order)
select p.vendor_id, p.id, p.photo_path, 0
from public.products p
where p.photo_path is not null;

comment on column public.products.photo_path is
  'DEPRECATED since 007: use product_photos (sort_order 0 is the main photo). Still written and read by the dashboard; to be removed in a later migration.';

commit;
