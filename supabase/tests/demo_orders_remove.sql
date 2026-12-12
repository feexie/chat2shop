-- demo_orders_remove.sql: remove what demo_orders_add.sql added: orders of
-- buyers whose channel id starts with "demo-" (their alerts go with them),
-- then those buyers. Paste into the Supabase SQL Editor and click Run.

delete from public.orders
where buyer_id in (select id from public.buyers where channel_user_id like 'demo-%');

delete from public.buyers where channel_user_id like 'demo-%';

select count(*) as demo_buyers_left from public.buyers where channel_user_id like 'demo-%';
