# Progress report

## Date and task
9 December 2026. D-01 Scaffold the dashboard.

## Done
- `web/` is now a Next.js 16 app (App Router, TypeScript strict, Tailwind CSS 4, ESLint).
- Inter font loads through `next/font`. Brand colours are Tailwind tokens: `brand` (orange #C2410C), `brand-dark` (hover #9A3412, from the prototype), `accent` (teal #0F766E), `ink` (#111827), `cream` (#FBFAF7 background).
- Landing page at `/` with a "Sign in to your dashboard" button linking to `/login`. `/login` is a simple placeholder until D-04 builds magic-link sign-in.
- Vitest with React Testing Library is set up. One test checks that the landing page renders and links to `/login`.
- `web/README.md` covers the folder layout, brand tokens, local commands and Vercel deploy steps.
- Checked: `npm test` passes (1/1), `npm run lint` is clean, `npm run build` succeeds (all routes static), and `npm run dev` serves `/` and `/login` with status 200.

## Files changed
- `web/app/layout.tsx`: root layout with Inter, page metadata, brand background and text colours.
- `web/app/globals.css`: Tailwind import and brand `@theme` tokens; removed the template's dark mode.
- `web/app/page.tsx`: landing page linking to `/login`.
- `web/app/login/page.tsx`: placeholder sign-in page.
- `web/app/favicon.ico`: default Next.js favicon (to replace with a Chat2Shop icon later).
- `web/tests/home.test.tsx`: Vitest test for the landing page.
- `web/vitest.config.mts`: Vitest config (jsdom, React plugin, `@/*` alias).
- `web/package.json`, `web/package-lock.json`: Next 16.5.1, React 19.3, Tailwind 4.3; dev deps vitest, @vitejs/plugin-react, jsdom, @testing-library/react, @testing-library/dom, @types/node 24; scripts `test` (runs once) and `test:watch`.
- `web/next.config.ts`, `web/tsconfig.json`, `web/eslint.config.mjs`, `web/.gitignore`: from `create-next-app`, unchanged (`strict: true` already set).
- `web/AGENTS.md`: written by Next.js itself; committed so `next dev` doesn't keep re-creating it.
- `web/README.md`: rewritten with run and Vercel deploy steps.
- `docs/ROADMAP.md`: D-01 ticked.
- `PROGRESS.md`: this report.

## How to test
Needs Node.js 24.15 or later (`node -v`). In PowerShell or MSYS2:
```
cd web
npm install
npm test           # 1 passed
npm run build      # succeeds; routes /, /login
npm run dev        # open http://localhost:3000, click "Sign in to your dashboard"
```

## Not done or broken
- Nothing failing.
- The Vercel deploy itself is D-11. D-01 only documents the steps.
- `components/` and `lib/` are not created yet, because git doesn't keep empty folders. They will appear with their first files (`lib/money.ts` in D-03).
- The prototype uses Space Grotesk for headings. I used Inter only, as CLAUDE.md says.

## Decisions needed
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open from the specs.
- Should headings use Space Grotesk like the prototype, or stay Inter-only? (Inter-only for now.)

## Suggested next task
D-02 Database schema. This needs a free Supabase project; please create one, or say if I should write the migration first and you apply it.
