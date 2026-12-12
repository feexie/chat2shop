-- catalogue_load_remove.sql: remove the 50 products added by
-- catalogue_load_add.sql. Paste into the Supabase SQL Editor and click Run.
-- It deletes only products named "Load test 01" to "Load test 50" that have
-- the test description, and never touches their (shared) photo files.

delete from public.products
where name ~ '^Load test [0-9]{2}$'
  and description = 'Test product for the catalogue load check. Safe to delete.';

select count(*) as load_test_products_left from public.products where name like 'Load test __';
