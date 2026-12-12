# web/: vendor dashboard

Next.js (App Router, TypeScript strict, Tailwind CSS 4) dashboard where vendors manage their catalogue, promos, orders, conversations and settings. It talks to Supabase directly (Auth, database with row-level security, Storage) and calls `api/` only for AI actions and channel connection steps.

## Folder layout

```
web/
  app/            # routes (App Router): / landing, /login (placeholder until D-04)
  components/     # shared UI (added as needed)
  lib/            # helpers; money.ts formats every naira amount (see below)
  tests/          # Vitest tests (*.test.ts / *.test.tsx)
  vitest.config.mts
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

## Money

All money is integer kobo. Show amounts only with `formatNaira(kobo)` and work out deal prices only with `dealPriceKobo(priceKobo, discountPct)`, both from `lib/money.ts`. `tests/money-guard.test.ts` fails if any file under `app/`, `components/` or `lib/` writes `₦`, `NGN`, `toLocaleString`, `Intl.NumberFormat` or `toFixed`. The shared cases in `docs/money_cases.json` are the contract for the Python copy in `api/`.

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
```

Environment variables: copy the root `.env.example` to `web/.env.local` and fill in the `NEXT_PUBLIC_*` values once Supabase is set up (D-02). Never put `SUPABASE_SERVICE_ROLE_KEY` in `web/`. The app runs without any variables until then.

## Deploy to Vercel (free Hobby plan)

The live deploy happens in roadmap task D-11. Steps:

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
