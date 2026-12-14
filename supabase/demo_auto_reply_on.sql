-- demo_auto_reply_on.sql: turn auto-reply on for Calabar Kitchen only.
-- Run after migration 006, in the Supabase SQL Editor. Safe to repeat.
-- It stops with an error unless exactly one vendor has that name.
--
-- To turn it off again:
--   update public.vendors set auto_reply = false where business_name = 'Calabar Kitchen';

do $$
declare
  n int;
begin
  update public.vendors set auto_reply = true where business_name = 'Calabar Kitchen';
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception 'Expected one vendor named Calabar Kitchen, found %. Nothing was changed.', n;
  end if;
end;
$$;

select business_name, auto_reply from public.vendors order by business_name;
