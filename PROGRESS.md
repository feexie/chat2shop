## Date and task
2026-12-20: X-02b: Excel/CSV import, part 2 (save new products, new categories, photos from a ZIP)

## Done
**It works locally. It is not live: migration 009 must be run first, and only you can do that (steps below).**

- **Your template decisions:**
  - Cars and property have no sizes or colours columns.
  - Empty stock is 1 there, with a warning. Retail and other still get an error.
  - Empty negotiable follows the industry, and the Instructions sheet says so.
  - A row without photos is a warning and can still be saved.
- **Photos (ZIP):** optional, and read in the browser. Photos match by file name; folders and capital letters do not matter. Each row shows "3 of 3 photos found". A missing or unreadable photo is a warning. Photos no row uses are listed.
- **Save N products:** a line above the button says exactly what will be saved. Products are saved in groups of 10, with "Saved 30 of 120" on screen. If one group fails, the others continue.
- **Last screen:** saved, skipped and failed counts, and each failed row with its reason.
- **No duplicates:** choosing the same file again creates nothing. Neither does a double tap, or saving the same file in two tabs at once.
- **Migration 009** adds one function, `import_products`. It changes no existing data.

**Library for the ZIP:** `unzipit` 2.1.1. MIT, no dependencies, about 5 KB compressed, loaded only when a ZIP is chosen. `npm audit` finds 0 problems. I chose it over `fflate` because it reads one photo at a time straight from the file; `fflate` has to go through the whole ZIP.

**Tested automatically:**
- `npm test` (563) and `npm run build` pass in `web/`. `pytest` (215) and `ruff` pass in `api/`, which did not change.
- Migration 009, its check and the six older checks pass on a local Postgres, both empty and with existing data. Existing rows were unchanged.

**Tested in Chrome on my computer at phone width (360 px), with a local stand-in for Supabase:**
- Photos, double tap, two tabs, a failed group and then a retry.
- 200 products with a 47 MB ZIP of 152 photos, processor slowed 6 times: the ZIP was read in about 6 s and everything saved in 145 s. The longest freeze was 1.2 s. The stand-in is local, so a real upload on mobile data will take longer.
- **Memory:** I measured Chrome's page and graphics processes. Reading the 47 MB ZIP added about 15 MB. Saving 600 photos rose to about 385 MB by photo 35 and stayed there, so it does not grow with the number of photos. To get there I made the shared photo-shrinking code free its memory sooner; the product form uses it too, and its browser test still passes.

**Tested on real hardware:** only the templates, in real Microsoft Excel on Windows. **No real phone, and nothing on live Supabase.** A phone with little memory could still struggle.

## Files changed
- `supabase/migrations/009_import_products.sql`, `supabase/tests/import_products_check.sql` (new)
- `web/app/dashboard/products/import/`: `import-report.tsx`, `save-batch.ts`, `send-photo.ts` (new); `import-file.tsx`, `import-preview.tsx`, `page.tsx`
- `web/lib/import/`: `photo-zip.ts`, `match-photos.ts`, `save-import.ts` (new); `columns.ts`, `preview.ts`
- `web/app/dashboard/products/photo-picker.tsx`: its photo-shrinking function can now be used by the import (one word, `export`)
- `web/lib/image-resize.ts`: frees the picture's memory straight after shrinking
- `web/package.json`, `web/package-lock.json`: `unzipit`
- `web/tests/`: `import-photos.test.ts`, `save-import.test.ts` (new); `import-preview.test.ts`, `import-page.test.tsx`; fixtures
- `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`, `supabase/README.md`, `web/README.md`

## How to test
**Do these in order.** Steps 1 to 5 are in the Supabase SQL Editor: one new query each, then **Run**. If a step fails, stop and send me the message.

**1. Count products and look for duplicates (read-only).**
```sql
select v.business_name as vendor, count(p.id) as products, null::text as category, null::text as duplicate_name
from public.vendors v left join public.products p on p.vendor_id = v.id
group by v.id, v.business_name
union all
select v.business_name, count(*), c.name,
       lower(regexp_replace(btrim(p.name), '\s+', ' ', 'g'))
from public.products p
join public.vendors v on v.id = p.vendor_id
join public.categories c on c.id = p.category_id
group by v.id, v.business_name, c.id, c.name, lower(regexp_replace(btrim(p.name), '\s+', ' ', 'g'))
having count(*) > 1
order by vendor, duplicate_name nulls first;
```
Expected: one row per vendor. A row with something in `duplicate_name` is a duplicate; send me those. They do not block the next steps.

**2. Back up the four tables.** The copies go in a private `backups` schema, because new tables in `public` could be read through the Supabase API.
```sql
begin;
create schema if not exists backups;
revoke all on schema backups from public, anon, authenticated;
create table backups.products_20261220 as table public.products;
create table backups.categories_20261220 as table public.categories;
create table backups.product_photos_20261220 as table public.product_photos;
create table backups.product_details_20261220 as table public.product_details;
commit;
select 'products' as table_name, (select count(*) from public.products) as live, (select count(*) from backups.products_20261220) as backup
union all select 'categories', (select count(*) from public.categories), (select count(*) from backups.categories_20261220)
union all select 'product_photos', (select count(*) from public.product_photos), (select count(*) from backups.product_photos_20261220)
union all select 'product_details', (select count(*) from public.product_details), (select count(*) from backups.product_details_20261220);
```
Expected: four rows, with `live` equal to `backup` in each.

**3. Run the migration.** Paste all of `supabase/migrations/009_import_products.sql`. Expected: "Success. No rows returned".

**4. Run the check.** Paste all of `supabase/tests/import_products_check.sql` and confirm the warning if shown. Expected: `All import product checks passed`. It removes its two test vendors itself.

**5. Prove the function is there and safe (read-only).**
```sql
select p.oid::regprocedure as function,
       p.prosecdef as security_definer,
       has_function_privilege('authenticated', p.oid, 'execute') as vendors_can_run,
       has_function_privilege('anon', p.oid, 'execute') as visitors_can_run
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'import_products';
```
Expected: one row: `security_definer` false, `vendors_can_run` true, `visitors_can_run` false.

**6. Run `git push`** and wait until the Vercel project `chat2shop` is Ready.

**7. Phone test.**
1. Products → **Import from Excel** → download a new template. (Older cars and property templates have the two removed columns.)
2. Add three products: one with two photos named, one in a new category, and one naming a photo that is not in the ZIP.
3. Put the two photos in a ZIP. Choose the Excel file, then the ZIP.
4. Expect "2 of 2 photos found" on the first and a warning on the other two. Tap **Save 3 products**.
5. Expect Saved 3, Failed 0. Check the products, the new category and the photos.
6. Import the same file again: everything is skipped and there is nothing to save.
7. If you can, try a ZIP with 30 or more photos taken on the phone, and tell me if the page slows down or reloads.

## Not done or broken
- **Leftover photo files.** Photos are sent before their products are saved. If the save then fails, or the product turns out to exist already, the files stay in Storage. The last screen lists their paths under "For support", and they are in the browser console. Closing the page in the middle of an import also leaves files, and those are not listed.
- **The cleanup task must check `product_photos` before deleting a listed file.** If the connection drops at the wrong moment, a group can be listed as failed although it was saved.
- **Live duplicates are unknown** until you run step 1.
- The product form does not check for duplicates, so someone can still add one there by hand.
- iPhone HEIC photos are not accepted in the ZIP; the row gets a warning.
- Updating existing products is X-02c. They are always skipped.
- A broken Excel formula (`#DIV/0!`) is still read as an empty cell. On a cars or property sheet, a broken stock formula therefore becomes 1, with the warning.

## Decisions needed
1. **Duplicates:** if step 1 finds any, which should stay? I have not added a database rule against them.
2. **Backups:** when may the four backup tables be deleted? I suggest after the phone test passes.
3. **From X-01:** is the ₦10 billion price limit for cars and property right, and is it fine that the 5 MB photo cap applies after shrinking?

## Suggested next task
X-02c: update existing products from the file. The leftover photo cleanup is a small separate task after it.
