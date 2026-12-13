-- 002_consent_version.sql: record which data notice each vendor agreed to.
--
-- NDPA 2023: consent_at says when a vendor agreed; consent_version says to
-- what. The versions are defined in web/lib/consent.ts (CONSENT_VERSION):
--   '1'  first notice, used from D-04 (no contact line)
--   '2'  adds the contact for data requests
--   '3'  new data request contact (yusuf.axora@gmail.com); app-only change,
--        nothing to run here
-- Existing vendors agreed to version 1, so they are backfilled with '1'.
-- No default: the app must always say which version was shown.
--
-- How to run: paste into the Supabase SQL Editor and click Run, once.

begin;

alter table public.vendors add column consent_version text;

update public.vendors set consent_version = '1' where consent_version is null;

alter table public.vendors
  alter column consent_version set not null,
  add constraint vendors_consent_version_check
    check (consent_version ~ '^[0-9]+$');

comment on column public.vendors.consent_version is
  'Version of the data notice the vendor agreed to (web/lib/consent.ts CONSENT_VERSION).';

commit;
