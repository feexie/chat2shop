# web/: vendor dashboard

Next.js (App Router, TypeScript strict, Tailwind CSS 4) dashboard where vendors manage their catalogue, promos, orders, conversations and settings. It talks to Supabase directly (Auth, database with row-level security, Storage) and calls `api/` only for AI actions and channel connection steps.

## Folder layout

```
web/
  app/            # routes (App Router): / landing, /login, /auth/confirm,
                  #   /onboarding, /dashboard (layout with nav), /dashboard/categories,
                  #   /dashboard/products (catalogue), /dashboard/products/new,
                  #   /dashboard/products/[id] (view) and /dashboard/products/[id]/edit,
                  #   /dashboard/products/import (Excel import preview),
                  #   /dashboard/orders, /dashboard/promos, /dashboard/settings
  components/     # shared UI: form fields, wordmark
  lib/            # helpers; money.ts formats every naira amount (see below)
  tests/          # Vitest tests (*.test.ts / *.test.tsx)
  vitest.config.mts
  proxy.ts        # refreshes the Supabase session; signed-out visitors to
                  #   /dashboard or /onboarding go to /login
  AGENTS.md       # written by Next.js itself; keep it committed
```

## Brand

Colours and font are set once in `app/globals.css` (Tailwind `@theme`) and `app/layout.tsx` (Inter for body text and Space Grotesk for headings, via `next/font`; `h1` to `h3` use the heading font automatically, or add `font-heading`). Use the tokens, not raw hex values:

| Token | Hex | Example classes |
| --- | --- | --- |
| `brand` | `#C2410C` (orange) | `bg-brand`, `text-brand` |
| `brand-dark` | `#9A3412` (orange hover) | `hover:bg-brand-dark` |
| `accent` | `#0F766E` (teal) | `text-accent`, `bg-accent` |
| `ink` | `#111827` | `text-ink` |
| `cream` | `#FBFAF7` | `bg-cream` |

## Sign-in

Supabase email magic link (`@supabase/ssr`, cookie sessions):

1. `/login` sends the link (`app/login/actions.ts`).
2. The link opens `/auth/confirm`, which starts the session and goes to `/dashboard`, or to the page the vendor first asked for.
3. `/dashboard` sends anyone without a vendor row to `/onboarding`. There they give a business name, WhatsApp number (stored as `234XXXXXXXXXX`), city and NDPA consent (`consent_at`).

Sign-up is invite-only (`shouldCreateUser: false`): see "Inviting a vendor" in `supabase/README.md`. Onboarding stores `consent_version` from `lib/consent.ts`; raise `CONSENT_VERSION` whenever the notice text changes.

Pages check the user with `lib/auth.ts` (`requireUserId`, `requireVendor`). Row-level security protects the data itself. To protect a new section, add its path to `PROTECTED_PREFIXES` in `lib/routes.ts`. Email template and sending limits: see `supabase/README.md`.

## Request-time data (Cache Components)

`cacheComponents` and Partial Prefetching are on, so anything that reads cookies, the clock or random values must stay out of prerendering:
- Every server-side Supabase call goes through `createClient()` in `lib/supabase/server.ts`, which starts with `await io()`. supabase-js reads `Date.now()` when it checks the session. Never create a server client anywhere else; `tests/supabase-server-io.test.ts` enforces both.
- Pages read the session inside `<Suspense>`.
- `next build` and the unit tests can't see Next's prerender validation, because it only runs for real browser page loads in `next dev`. After changing a page, open it signed in during `npm run dev`, then run `npm run check:dev-log` (or `-- --since HH:MM:SS` to skip older lines; times count from when dev started).

## Product photos

`/dashboard/products/new` and `/dashboard/products/[id]/edit` share `product-form.tsx`. What it shows comes from the vendor's industry template (`lib/industry-templates/`). It takes up to 10 JPG, PNG or WebP photos and resizes each in the browser (`lib/image-resize.ts`) to at most 1600 px as a JPEG (5 MB at most), plus a 400 px thumbnail. It uploads both straight to the Storage bucket `product-photos` with the browser Supabase client. Then the server action `save-product.ts` checks everything again and calls the database function `save_product` (migration 008), which writes the product, its photos and its details together and sets `photo_path` to the main photo. Files of removed photos are deleted after the save. `lib/validation/product.ts` holds the rules for both sides.
- The upload happens only after the form passes validation, and the photos are removed again if saving fails.
- Paths and URLs: `lib/photos.ts`. Bucket and policies: `supabase/migrations/003_product_photos.sql`.
- Photos are shown with plain `<img>` (already resized), so Vercel's image optimisation quota isn't used.

## Catalogue

`/dashboard/products` (D-07) lists up to 200 products, newest first, from one products query (with the category name embedded) plus one query for promos running now (`lib/products.ts`).
- Filters live in the URL (`?q=&category=&status=`). The status filter uses what buyers see (`shownStatus` in `lib/catalogue.ts`): hidden first, then sold out when the status is sold_out or stock is 0.
- Deal prices come from `dealPriceKobo` for the category's running promo (`starts_at <= now < ends_at`).
- Quick edit changes price and stock with the same rules as the product form (`checkPrice`, `checkStock`).
- To try it with 50 products, see `supabase/tests/catalogue_load_add.sql` and `catalogue_load_remove.sql`.

## Promos

`/dashboard/promos` (D-08): one discount (1 to 90%) per category at a time, with start and end in Nigeria time.
- Times are typed and shown as WAT, a fixed UTC+1 (Nigeria has no daylight saving), and stored as UTC `timestamptz` (`lib/promos.ts`).
- A promo runs while `starts_at <= now < ends_at`, the same half-open range as the database constraint `promos_no_overlap`. Back-to-back promos are allowed.
- Saving checks for an overlap first, to name the clashing promo. The constraint (error 23P01) still decides if two saves race.
- "End now" sets a running promo's `ends_at` to now, keeping it as history. "Cancel" deletes a scheduled one. Ended promos are never listed or priced.

## Orders

`/dashboard/orders` (D-09) is read-only: only `api/` writes orders (RLS policy `orders_select_own`).
- It lists the newest 200 (`lib/order-list.ts`), with status chips (All, Paid, Awaiting, Flagged, Cancelled or expired) and date and channel filters, all in the URL.
- "Flagged" means an `unconfirmed_claim` alert on an order that is not paid. Badges come from `orderBadge` in `lib/orders.ts`, and Paid always wins.
- Dates count in Nigeria days (`lib/time.ts`).
- Until Phase 3, `supabase/seed.sql` has 8 demo orders for the demo vendor. `supabase/tests/demo_orders_add.sql` adds 8 to your own shop, and `demo_orders_remove.sql` takes them out again.

## Settings

`/dashboard/settings` (D-10) saves reply mode, business hours, delivery note and low-stock threshold.
- These four columns are the only ones `updateSettings` writes, and RLS `vendors_update_own` limits it to the vendor's own row.
- New vendors get `reply_mode = 'draft'` from the column default; onboarding never sets it, and a test checks that.
- The delivery note is text only. Its hint says delivery fees will have their own field: the agent never quotes a ₦ amount from the note (`docs/AGENT_SPEC.md` section 3), and `delivery_fee_kobo` comes in roadmap A-06a.
- The business hours format is described in `lib/settings.ts`. Connections show status only, read from `channel_accounts` and `gateway_accounts`.

## Forms with server actions (React 19)

React resets a form after its action runs, and the reset puts each `<select>` (and any changed radio or checkbox) back to how it was mounted.
- Forms that must keep values after an error remount after each submission, with `key` = a counter kept in the action state.
- Keep the counter in the action state, not a separate `useState`. A separate setter fires early, with the old values.
- See `settings-form.tsx`, `promo-forms.tsx` and `product-form.tsx`. Each has a test that a failed save keeps the chosen values.

## Excel import (X-02a and X-02b)

`/dashboard/products/import` makes a template file, previews a filled one, and saves new products. Files are read in the browser; nothing is sent before the vendor taps Save.

- `lib/import/columns.ts`: columns, limits, example rows and instructions. `template-file.ts` turns them into an `.xlsx`.
- `lib/import/read-file.ts` (with `csv.ts`): file to cells. `preview.ts`: cells to checked rows. Product rules come from `validateProduct`, so they are the product form's own.
- `lib/import/preview-file.ts` runs both in a web worker (`import.worker.ts`). On the page's own thread, a 200-row file froze a slow phone for over a second.
- `lib/import/photo-zip.ts` reads the ZIP (`unzipit`, MIT), one photo at a time. `match-photos.ts` matches its names to the rows.
- `lib/import/save-import.ts` is the order of work: a product's photos first, then its batch of 10. Photos are shrunk and named by the product form's `preparePhoto`. `import/save-batch.ts` (server action) checks every product again and calls `import_products` (migration 009).
- Libraries: `read-excel-file` and `write-excel-file` (MIT), loaded only when a file is read or made.
- `tests/fixtures/import/`: made-up files. The `.xlsx` ones were saved by Microsoft Excel from the templates.

## Money

All money is integer kobo. Show amounts only with `formatNaira(kobo)`, read typed prices only with `parseNairaToKobo(text)` or, in the import, `parseShorthandNairaToKobo(text)`, which also reads `15k` and `1.5m`, and work out deal prices only with `dealPriceKobo(priceKobo, discountPct)`, all from `lib/money.ts`. `tests/money-guard.test.ts` fails if any file under `app/`, `components/` or `lib/` writes `₦`, `NGN`, `toLocaleString`, `Intl.NumberFormat` or `toFixed`. The shared cases in `docs/money_cases.json` are the contract for the Python copy in `api/`.

## Run it locally

Requires Node.js 24 LTS (24.15 or later, needed by Vitest 5). Commands are the same in PowerShell and the MSYS2 UCRT64 terminal.

```bash
cd web
npm install
npm run dev          # http://localhost:3000
npm test             # Vitest, runs once
npm run test:watch   # Vitest in watch mode
npm run lint
npm run build        # production build
npm run check:dev-log  # while `npm run dev` runs: fail on prerender errors it logged
```

Environment variables: copy the root `.env.example` to `web/.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the project's publishable key, `sb_publishable_...`). They are required: without them every page errors with "Supabase is not configured". `npm test` does not need them. Never put `SUPABASE_SERVICE_ROLE_KEY` in `web/`.

## Deploy to Vercel (free Hobby plan)

Live since D-11 at https://chat2shop-seven.vercel.app (project `chat2shop`). The steps used:

1. Sign in at https://vercel.com with GitHub and choose the free **Hobby** plan.
2. **Add New → Project**, import `feexie/chat2shop`.
3. Set **Root Directory** to `web`. Vercel detects Next.js; keep the default build command (`npm run build`) and output settings.
4. Under **Environment Variables**, add for Production and Preview:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_API_URL` (the Render URL of `api/`, once it exists)
5. Click **Deploy**. Every push to `main` then deploys to production, and every other branch or pull request gets a preview URL.
6. In Supabase (Authentication → URL Configuration), add the Vercel URL as the Site URL and as a redirect URL so magic links work (needed from D-04).

The static prototype at the repo root stays on GitHub Pages. Setting the Root Directory to `web` keeps Vercel from touching it.
