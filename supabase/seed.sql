-- seed.sql: demo data for local testing. Run AFTER all files in migrations/, in order.
-- Safe to run more than once (fixed ids, ON CONFLICT DO NOTHING).
-- All names, numbers and prices are sample data (as in the prototype).
-- Prices are integer kobo: 2800000 kobo = ₦28,000.

-- Demo sign-in user. Nobody can log in as it (example.com email, no password);
-- it exists only because vendors.auth_user_id must point at a real auth user.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) values (
  '00000000-0000-0000-0000-000000000000',
  'a0000000-0000-4000-8000-000000000001',
  'authenticated', 'authenticated', 'demo-vendor@example.com', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now(),
  '', '', '', ''
) on conflict (id) do nothing;

insert into public.vendors (
  id, auth_user_id, business_name, city, whatsapp_phone, reply_mode,
  business_hours, delivery_note, low_stock_threshold, consent_at, consent_version
) values (
  'b0000000-0000-4000-8000-000000000001',
  'a0000000-0000-4000-8000-000000000001',
  'Amaka Couture', 'Abuja', '2348000000000', 'draft',
  '{"mon_sat": "09:00-19:00", "sun": "closed"}',
  'Delivery within Abuja in 1 to 2 days. Other states 3 to 5 days by courier.',
  2, now(), '2'
) on conflict (id) do nothing;

insert into public.categories (id, vendor_id, name) values
  ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'Gowns'),
  ('c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'Ankara Sets'),
  ('c0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', 'Shoes')
on conflict (id) do nothing;

-- Includes the items task A-06 must find: "blue gown", "ankara midi navy",
-- "dat red shoe size 42". One product is sold out and one is hidden, for UI states.
insert into public.products (
  id, vendor_id, category_id, name, description, price_kobo, sizes, colours, stock, status
) values
  ('d0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001',
   'c0000000-0000-4000-8000-000000000001', 'Navy Ankara Midi',
   'Midi gown in navy Ankara print with a flared cut. Cotton, fully lined.',
   2800000, '{10,12,14,16}', '{navy}', 6, 'active'),
  ('d0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001',
   'c0000000-0000-4000-8000-000000000001', 'Blue Lace Gown',
   'Floor-length lace gown with short sleeves. Good for owambe and dinners.',
   3500000, '{10,12,14}', '{blue}', 3, 'active'),
  ('d0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001',
   'c0000000-0000-4000-8000-000000000001', 'Emerald Satin Maxi',
   'Satin maxi gown with a wrap waist.',
   3100000, '{12,14}', '{green}', 2, 'active'),
  ('d0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001',
   'c0000000-0000-4000-8000-000000000002', 'Ankara Two-Piece Set',
   'Crop top and palazzo trousers in bold Ankara print.',
   2400000, '{S,M,L}', '{orange,yellow}', 4, 'active'),
  ('d0000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000001',
   'c0000000-0000-4000-8000-000000000002', 'Ankara Kaftan',
   'Loose kaftan in Ankara print, one size fits most.',
   2250000, '{M,L,XL}', '{brown,gold}', 8, 'active'),
  ('d0000000-0000-4000-8000-000000000006', 'b0000000-0000-4000-8000-000000000001',
   'c0000000-0000-4000-8000-000000000002', 'Ankara Wrap Skirt and Top',
   'Wrap skirt with matching peplum top.',
   2600000, '{S,M}', '{multicolour}', 0, 'sold_out'),
  ('d0000000-0000-4000-8000-000000000007', 'b0000000-0000-4000-8000-000000000001',
   'c0000000-0000-4000-8000-000000000003', 'Red Block Heel Shoe',
   'Suede block heel, 7 cm. Comfortable for long events.',
   1850000, '{38,39,40,41,42,43}', '{red}', 5, 'active'),
  ('d0000000-0000-4000-8000-000000000008', 'b0000000-0000-4000-8000-000000000001',
   'c0000000-0000-4000-8000-000000000003', 'Black Leather Sandals',
   'Flat leather sandals with ankle strap.',
   1200000, '{39,40,41,42,43,44}', '{black}', 7, 'hidden')
on conflict (id) do nothing;
