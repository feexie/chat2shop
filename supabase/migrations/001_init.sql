-- 001_init.sql: Chat2Shop MVP schema (docs/ARCHITECTURE.md section 4).
--
-- Apply once on a fresh Supabase project (see supabase/README.md).
-- Docs used:
--   Row level security: https://supabase.com/docs/guides/database/postgres/row-level-security
--   Extensions:         https://supabase.com/docs/guides/database/extensions
--   pg_trgm:            https://www.postgresql.org/docs/current/pgtrgm.html
--   btree_gist:         https://www.postgresql.org/docs/current/btree-gist.html
--
-- Rules carried into the schema:
--   * Money is integer kobo (bigint), never float.
--   * Every vendor-owned table has vendor_id and RLS limited to the signed-in vendor.
--   * Composite foreign keys (x_id, vendor_id) stop a row pointing at another vendor's row.
--   * Vendors can read orders but cannot change them. Only api/ (service role) writes
--     orders, so only the payment webhook handler can set status = 'paid'.
--   * Gateway secrets are never stored in plain columns (Supabase Vault, task P-06).

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;     -- fuzzy product search
create extension if not exists btree_gist with schema extensions;  -- no overlapping promos

-- ---------------------------------------------------------------------------
-- Vendors
-- ---------------------------------------------------------------------------
create table public.vendors (
  id                  uuid primary key default gen_random_uuid(),
  created_at          timestamptz not null default now(),
  auth_user_id        uuid not null unique references auth.users (id) on delete cascade,
  business_name       text not null check (length(trim(business_name)) > 0),
  city                text not null,
  -- Nigerian number in international format without "+", e.g. 2348012345678.
  whatsapp_phone      text not null check (whatsapp_phone ~ '^234[0-9]{10}$'),
  reply_mode          text not null default 'draft' check (reply_mode in ('draft', 'auto')),
  business_hours      jsonb,
  delivery_note       text,
  low_stock_threshold int not null default 2 check (low_stock_threshold >= 0),
  -- NDPA 2023: no vendor row exists without recorded consent.
  consent_at          timestamptz not null
);

-- The signed-in vendor's id. SECURITY DEFINER so policies can call it without
-- re-running RLS on vendors. Empty search_path, as Supabase recommends.
create function public.current_vendor_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.id from public.vendors v where v.auth_user_id = auth.uid()
$$;

revoke execute on function public.current_vendor_id() from public, anon;
grant execute on function public.current_vendor_id() to authenticated;

-- ---------------------------------------------------------------------------
-- Channel and gateway connections
-- ---------------------------------------------------------------------------
create table public.channel_accounts (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  vendor_id   uuid not null references public.vendors (id) on delete cascade,
  channel     text not null check (channel in ('whatsapp', 'instagram', 'messenger')),
  external_id text not null,  -- phone number id, IG account id or page id
  status      text not null default 'pending'
              check (status in ('pending', 'connected', 'disconnected', 'error')),
  -- An incoming webhook must map to exactly one vendor.
  unique (channel, external_id)
);
create index channel_accounts_vendor_idx on public.channel_accounts (vendor_id);

create table public.gateway_accounts (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  vendor_id   uuid not null references public.vendors (id) on delete cascade,
  gateway     text not null check (gateway in ('opay')),
  merchant_id text not null,
  status      text not null default 'pending'
              check (status in ('pending', 'connected', 'disconnected', 'error')),
  -- No secret columns here: keys go to Supabase Vault (task P-06).
  unique (vendor_id, gateway)
);

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
create table public.categories (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  vendor_id  uuid not null references public.vendors (id) on delete cascade,
  name       text not null check (length(trim(name)) > 0),
  unique (id, vendor_id)  -- target for composite foreign keys
);
create unique index categories_vendor_name_key on public.categories (vendor_id, lower(name));

create table public.products (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  vendor_id   uuid not null references public.vendors (id) on delete cascade,
  category_id uuid not null,
  name        text not null check (length(trim(name)) > 0),
  description text,
  price_kobo  bigint not null check (price_kobo > 0),
  sizes       text[] not null default '{}',
  colours     text[] not null default '{}',
  stock       int not null default 0 check (stock >= 0),
  status      text not null default 'active' check (status in ('active', 'hidden', 'sold_out')),
  photo_path  text,      -- path in Supabase Storage
  search      tsvector,  -- kept up to date by products_search_refresh()
  unique (id, vendor_id),
  -- Same vendor only. NO ACTION (not RESTRICT): deleting a category that still has
  -- products fails, but deleting a whole vendor cascades cleanly.
  foreign key (category_id, vendor_id) references public.categories (id, vendor_id)
);
create index products_vendor_status_idx on public.products (vendor_id, status);
create index products_category_idx on public.products (category_id, vendor_id);
create index products_search_idx on public.products using gin (search);
create index products_name_trgm_idx on public.products using gin (name extensions.gin_trgm_ops);

-- Full-text vector over name, category, colours and description.
-- 'simple' config: no English stemming, so Pidgin and product words stay as typed;
-- pg_trgm handles misspellings. Task A-06 builds the search query on top.
create function public.products_search_refresh()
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
    setweight(to_tsvector('simple', coalesce(new.description, '')), 'C');
  return new;
end;
$$;

create trigger products_search_refresh
  before insert or update on public.products
  for each row execute function public.products_search_refresh();

-- When a category is renamed, refresh its products' search vectors.
create function public.categories_rename_refresh_search()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update public.products p set name = p.name where p.category_id = new.id;
  return null;
end;
$$;

create trigger categories_rename_refresh_search
  after update of name on public.categories
  for each row when (old.name is distinct from new.name)
  execute function public.categories_rename_refresh_search();

create table public.promos (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  vendor_id    uuid not null references public.vendors (id) on delete cascade,
  category_id  uuid not null,
  discount_pct int not null check (discount_pct between 1 and 90),
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  check (ends_at > starts_at),
  foreign key (category_id, vendor_id) references public.categories (id, vendor_id) on delete cascade,
  -- At most one promo per category at any moment: time ranges may not overlap.
  constraint promos_no_overlap exclude using gist (
    category_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  )
);
create index promos_vendor_idx on public.promos (vendor_id, ends_at);

-- ---------------------------------------------------------------------------
-- Buyers, conversations, messages
-- ---------------------------------------------------------------------------
create table public.buyers (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  vendor_id       uuid not null references public.vendors (id) on delete cascade,
  channel         text not null check (channel in ('whatsapp', 'instagram', 'messenger')),
  channel_user_id text not null,  -- WhatsApp number or IG/Messenger scoped id
  display_name    text,
  unique (id, vendor_id),
  unique (vendor_id, channel, channel_user_id)
);

create table public.conversations (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  vendor_id       uuid not null references public.vendors (id) on delete cascade,
  buyer_id        uuid not null,
  channel         text not null check (channel in ('whatsapp', 'instagram', 'messenger')),
  last_message_at timestamptz,
  paused_until    timestamptz,  -- hand-off: agent is silent until this time
  unique (id, vendor_id),
  unique (vendor_id, buyer_id),
  foreign key (buyer_id, vendor_id) references public.buyers (id, vendor_id) on delete cascade
);
create index conversations_vendor_recent_idx on public.conversations (vendor_id, last_message_at desc);

-- vendor_id is copied onto messages so RLS and Realtime (task A-10) need no join.
create table public.messages (
  id                 uuid primary key default gen_random_uuid(),
  created_at         timestamptz not null default now(),
  vendor_id          uuid not null references public.vendors (id) on delete cascade,
  conversation_id    uuid not null,
  direction          text not null check (direction in ('in', 'out')),
  kind               text not null check (kind in ('text', 'audio', 'image', 'product_card')),
  body               text,
  transcript         text,
  -- For outgoing messages; null for incoming.
  status             text check (status in ('draft', 'sent', 'rejected', 'failed')),
  channel_message_id text,
  foreign key (conversation_id, vendor_id) references public.conversations (id, vendor_id) on delete cascade
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);
-- Ignore duplicate webhook deliveries (task A-03).
create unique index messages_channel_message_id_key
  on public.messages (vendor_id, channel_message_id) where channel_message_id is not null;

-- ---------------------------------------------------------------------------
-- Orders and payments
-- ---------------------------------------------------------------------------
create table public.orders (
  id                 uuid primary key default gen_random_uuid(),
  created_at         timestamptz not null default now(),
  vendor_id          uuid not null references public.vendors (id) on delete cascade,
  buyer_id           uuid not null,
  conversation_id    uuid,
  product_id         uuid not null,
  size               text,
  colour             text,
  qty                int not null default 1 check (qty > 0),
  unit_price_kobo    bigint not null check (unit_price_kobo > 0),
  discount_pct       int not null default 0 check (discount_pct between 0 and 90),
  amount_kobo        bigint not null check (amount_kobo > 0),
  status             text not null default 'held'
                     check (status in ('held', 'awaiting_payment', 'paid', 'cancelled', 'expired')),
  hold_expires_at    timestamptz,
  gateway            text check (gateway in ('opay')),
  gateway_reference  text,
  pay_account_number text,
  pay_bank_name      text,
  paid_at            timestamptz,
  check (status <> 'paid' or (paid_at is not null and gateway_reference is not null)),
  unique (id, vendor_id),
  unique (gateway, gateway_reference),
  foreign key (buyer_id, vendor_id) references public.buyers (id, vendor_id),
  foreign key (conversation_id, vendor_id) references public.conversations (id, vendor_id),
  foreign key (product_id, vendor_id) references public.products (id, vendor_id)
);
create index orders_vendor_status_idx on public.orders (vendor_id, status, created_at desc);
create index orders_hold_expiry_idx on public.orders (hold_expires_at)
  where status in ('held', 'awaiting_payment');

-- Raw gateway notifications. Not visible to vendors; api/ only.
create table public.payment_events (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  order_id     uuid references public.orders (id) on delete cascade,  -- null if reference unknown
  gateway      text not null check (gateway in ('opay')),
  event_id     text not null,
  payload      jsonb not null,
  signature_ok boolean not null,
  status_check text,  -- result of the status re-query to the gateway
  received_at  timestamptz not null default now(),
  unique (gateway, event_id)  -- idempotency: each event is processed once
);
create index payment_events_order_idx on public.payment_events (order_id);

-- ---------------------------------------------------------------------------
-- Alerts and usage
-- ---------------------------------------------------------------------------
create table public.alerts (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  vendor_id  uuid not null references public.vendors (id) on delete cascade,
  kind       text not null check (kind in ('paid', 'unconfirmed_claim', 'low_stock', 'draft_waiting')),
  order_id   uuid,
  sent_at    timestamptz,
  foreign key (order_id, vendor_id) references public.orders (id, vendor_id) on delete cascade
);
create index alerts_vendor_idx on public.alerts (vendor_id, created_at desc);

create table public.usage_counters (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  vendor_id    uuid not null references public.vendors (id) on delete cascade,
  month        date not null check (extract(day from month) = 1),  -- first day of the month
  channel      text not null check (channel in ('whatsapp', 'instagram', 'messenger')),
  messages_out int not null default 0 check (messages_out >= 0),
  unique (vendor_id, month, channel)
);

-- ---------------------------------------------------------------------------
-- Privileges. Explicit, so we do not depend on the project's default grants.
-- anon gets nothing. authenticated gets only what the dashboard needs.
-- service_role (api/) bypasses RLS and must always filter by vendor_id itself.
-- ---------------------------------------------------------------------------
revoke all on
  public.vendors, public.channel_accounts, public.gateway_accounts, public.categories,
  public.products, public.promos, public.buyers, public.conversations, public.messages,
  public.orders, public.payment_events, public.alerts, public.usage_counters
from anon, authenticated;

grant all on
  public.vendors, public.channel_accounts, public.gateway_accounts, public.categories,
  public.products, public.promos, public.buyers, public.conversations, public.messages,
  public.orders, public.payment_events, public.alerts, public.usage_counters
to service_role;

grant select, insert, update on public.vendors to authenticated;
grant select, insert, update, delete on public.categories, public.products, public.promos to authenticated;
grant select on
  public.channel_accounts, public.gateway_accounts, public.buyers, public.conversations,
  public.messages, public.orders, public.alerts, public.usage_counters
to authenticated;
-- payment_events: no grant to authenticated.

-- ---------------------------------------------------------------------------
-- Row level security
-- (select ...) wrappers let Postgres evaluate the function once per query.
-- ---------------------------------------------------------------------------
alter table public.vendors          enable row level security;
alter table public.channel_accounts enable row level security;
alter table public.gateway_accounts enable row level security;
alter table public.categories       enable row level security;
alter table public.products         enable row level security;
alter table public.promos           enable row level security;
alter table public.buyers           enable row level security;
alter table public.conversations    enable row level security;
alter table public.messages         enable row level security;
alter table public.orders           enable row level security;
alter table public.payment_events   enable row level security;  -- no policies: api only
alter table public.alerts           enable row level security;
alter table public.usage_counters   enable row level security;

-- vendors: a user sees and edits only their own row, and can create it once (onboarding).
create policy vendors_select_own on public.vendors
  for select to authenticated using (auth_user_id = (select auth.uid()));
create policy vendors_insert_own on public.vendors
  for insert to authenticated with check (auth_user_id = (select auth.uid()));
create policy vendors_update_own on public.vendors
  for update to authenticated
  using (auth_user_id = (select auth.uid()))
  with check (auth_user_id = (select auth.uid()));

-- Catalogue: full read and write on own rows.
create policy categories_own on public.categories
  for all to authenticated
  using (vendor_id = (select public.current_vendor_id()))
  with check (vendor_id = (select public.current_vendor_id()));
create policy products_own on public.products
  for all to authenticated
  using (vendor_id = (select public.current_vendor_id()))
  with check (vendor_id = (select public.current_vendor_id()));
create policy promos_own on public.promos
  for all to authenticated
  using (vendor_id = (select public.current_vendor_id()))
  with check (vendor_id = (select public.current_vendor_id()));

-- Read-only from the dashboard; api/ writes these.
create policy channel_accounts_select_own on public.channel_accounts
  for select to authenticated using (vendor_id = (select public.current_vendor_id()));
create policy gateway_accounts_select_own on public.gateway_accounts
  for select to authenticated using (vendor_id = (select public.current_vendor_id()));
create policy buyers_select_own on public.buyers
  for select to authenticated using (vendor_id = (select public.current_vendor_id()));
create policy conversations_select_own on public.conversations
  for select to authenticated using (vendor_id = (select public.current_vendor_id()));
create policy messages_select_own on public.messages
  for select to authenticated using (vendor_id = (select public.current_vendor_id()));
create policy orders_select_own on public.orders
  for select to authenticated using (vendor_id = (select public.current_vendor_id()));
create policy alerts_select_own on public.alerts
  for select to authenticated using (vendor_id = (select public.current_vendor_id()));
create policy usage_counters_select_own on public.usage_counters
  for select to authenticated using (vendor_id = (select public.current_vendor_id()));
