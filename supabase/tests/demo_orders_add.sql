-- demo_orders_add.sql: add 8 demo orders to YOUR shop, to see the orders list
-- (/dashboard/orders, task D-09) before real orders arrive in Phase 3.
--
-- 1. Replace you@example.com below with the email you sign in with.
-- 2. Paste into the Supabase SQL Editor and click Run.
-- 3. Remove them afterwards with demo_orders_remove.sql. Run this once: a
--    second run stops with a "duplicate key" error and adds nothing.
--
-- It adds 5 demo buyers (channel ids "demo-…", not phone numbers) and 8
-- orders using your own products, newest first: paid, held, awaiting payment
-- with a "claimed, not paid" alert, cancelled, expired; spread over 40 days
-- and the three channels. Amounts are your stored kobo prices × quantity,
-- with no discount. This is the SQL Editor (service role), which is how test
-- data gets in: from the dashboard, orders are read-only.

do $$
declare
  my_email constant text := 'you@example.com';  -- <-- change this
  v_id  uuid;
  prods uuid[];
  n     int;
begin
  select v.id into v_id
  from public.vendors v join auth.users u on u.id = v.auth_user_id
  where lower(u.email) = lower(my_email);
  if v_id is null then
    raise exception 'No vendor found for %. Change my_email at the top of the script.', my_email;
  end if;

  select array_agg(id order by created_at desc) into prods from public.products where vendor_id = v_id;
  if prods is null then
    raise exception 'Add at least one product first (Dashboard > Products).';
  end if;
  n := array_length(prods, 1);

  insert into public.buyers (vendor_id, channel, channel_user_id, display_name) values
    (v_id, 'whatsapp',  'demo-musa',  'Musa (demo)'),
    (v_id, 'instagram', 'demo-tolu',  'Tolu B. (demo)'),
    (v_id, 'instagram', 'demo-amina', 'Amina (demo)'),
    (v_id, 'messenger', 'demo-emeka', 'Emeka (demo)'),
    (v_id, 'whatsapp',  'demo-ngozi', 'Ngozi C. (demo)')
  on conflict (vendor_id, channel, channel_user_id) do nothing;

  with spec (k, buyer, qty, status, age, hold_left, ref) as (values
    (1, 'demo-musa',  2, 'paid',             interval '2 hours',   null::interval,       'DEMO-1'),
    (2, 'demo-amina', 1, 'held',             interval '10 minutes', interval '20 minutes', null),
    (3, 'demo-emeka', 1, 'awaiting_payment', interval '3 hours',   interval '30 minutes', 'DEMO-3'),
    (4, 'demo-tolu',  1, 'paid',             interval '1 day',     null,                 'DEMO-4'),
    (5, 'demo-ngozi', 1, 'paid',             interval '5 days',    null,                 'DEMO-5'),
    (6, 'demo-musa',  1, 'expired',          interval '8 days',    interval '-8 days',   null),
    (7, 'demo-tolu',  1, 'cancelled',        interval '20 days',   null,                 null),
    (8, 'demo-amina', 3, 'paid',             interval '40 days',   null,                 'DEMO-8')
  )
  insert into public.orders (vendor_id, buyer_id, product_id, qty, unit_price_kobo, discount_pct, amount_kobo,
                             status, hold_expires_at, gateway, gateway_reference, paid_at, created_at)
  select v_id, b.id, p.id, s.qty, p.price_kobo, 0, p.price_kobo * s.qty,
         s.status, now() + s.hold_left,
         case when s.ref is null then null else 'opay' end,
         case when s.ref is null then null else s.ref || '-' || left(v_id::text, 8) end,
         case when s.status = 'paid' then now() - s.age + interval '5 minutes' end,
         now() - s.age
  from spec s
  join public.buyers b on b.vendor_id = v_id and b.channel_user_id = s.buyer
  join public.products p on p.id = prods[1 + (s.k - 1) % n];

  insert into public.alerts (vendor_id, kind, order_id)
  select v_id, 'unconfirmed_claim', o.id
  from public.orders o join public.buyers b on b.id = o.buyer_id
  where o.vendor_id = v_id and b.channel_user_id = 'demo-emeka' and o.status = 'awaiting_payment';

  raise notice 'Added 8 demo orders';
end;
$$;

select count(*) as demo_orders
from public.orders o join public.buyers b on b.id = o.buyer_id
where b.channel_user_id like 'demo-%';
