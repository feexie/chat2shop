# web/: vendor dashboard

Next.js (App Router, TypeScript strict, Tailwind CSS) dashboard where vendors manage their catalogue, promos, orders, conversations and settings. It talks to Supabase directly (Auth, database with row-level security, Storage) and calls `api/` only for AI actions and channel connection steps.

**Status:** not scaffolded yet. Roadmap task **D-01** creates the app here.

## Run it (after D-01)

Requires Node.js LTS. Commands work in PowerShell and the MSYS2 UCRT64 terminal.

```bash
cd web
npm install
npm run dev      # http://localhost:3000
npm test         # Vitest
npm run build
```

Copy the root `.env.example` to `web/.env.local` and fill in the `NEXT_PUBLIC_*` values. Never put `SUPABASE_SERVICE_ROLE_KEY` in `web/`.

Deploy steps for Vercel will be added in D-01.
