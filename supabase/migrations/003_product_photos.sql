-- 003_product_photos.sql: Storage bucket for product photos (task D-06).
--
-- Public bucket: anyone with a photo's URL can view it, which is what product
-- photos are for (later the channels send these URLs to buyers). Paths are
-- <vendor_id>/<random uuid>.jpg, so they cannot be guessed or listed.
-- Uploads and deletes are still checked by the policies below: a vendor can
-- only write inside their own <vendor_id>/ folder.
--
-- Docs:
--   Buckets:        https://supabase.com/docs/guides/storage/buckets/creating-buckets
--   Public buckets: https://supabase.com/docs/guides/storage/buckets/fundamentals
--   Access control: https://supabase.com/docs/guides/storage/security/access-control
--   foldername():   https://supabase.com/docs/guides/storage/schema/helper-functions
--
-- How to run: paste into the Supabase SQL Editor and click Run, once.

begin;

-- 5 MB per file (the client resizes to about 300 KB); images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-photos', 'product-photos', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Upload only into your own folder.
create policy product_photos_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = (select public.current_vendor_id())::text
  );

-- See and delete only your own files. Storage needs SELECT for deletes;
-- viewing by public URL needs no policy at all.
create policy product_photos_select_own on storage.objects
  for select to authenticated
  using (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = (select public.current_vendor_id())::text
  );

create policy product_photos_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'product-photos'
    and (storage.foldername(name))[1] = (select public.current_vendor_id())::text
  );

commit;
