# Chat2Shop: instructions for Claude Code

Chat2Shop is an AI sales assistant for Nigerian vendors who sell on WhatsApp, Instagram and Facebook. It answers buyers from the vendor's real catalogue (English or Pidgin, text or voice note), holds items, sends a one-time payment account per order from the vendor's own payment gateway account, and confirms the order only when the gateway confirms the money. The owner is Yusuf (solo founder, building part-time).

We are building the **MVP** for a 10-vendor pilot. Read these before any task:

- `docs/PRD.md`: what we are building and why
- `docs/ARCHITECTURE.md`: stack, folders, data model, endpoints
- `docs/AGENT_SPEC.md`: how the sales agent must behave
- `docs/ROADMAP.md`: the ordered task list with acceptance criteria
- `PROGRESS.md`: the latest progress report

## How to work

1. Take the **first unchecked task** in `docs/ROADMAP.md`, unless Yusuf names a different task ID.
2. Do one task per session. If it is too big, finish a clear part and say what is left.
3. Before writing code, state your plan in a few lines.
4. Meet every acceptance criterion of the task. Add or update tests where the task says so.
5. Tick the task in `docs/ROADMAP.md` (`- [x]`) only when all its criteria pass.
6. Write the progress report (below), then commit.

If a requirement is unclear, or a choice would be costly to undo (a paid service, a schema change to live data, a new third-party provider), stop and ask. Put open questions under "Decisions needed" in `PROGRESS.md`.

## Progress reporting (always)

After you finish each task, and before you end your turn:

1. Replace the whole contents of `PROGRESS.md` with a fresh report. Do not append; keep only the latest. Git history keeps the old ones.
2. Use exactly these headings:
   - `## Date and task`: today's date and the task ID and title
   - `## Done`: what now works, in plain words
   - `## Files changed`: each path, one line on what changed
   - `## How to test`: the steps or commands for Yusuf to check it himself
   - `## Not done or broken`: anything unfinished, failing or skipped, and why
   - `## Decisions needed`: questions only Yusuf can answer
   - `## Suggested next task`: the next task ID and title from the roadmap
3. Commit `PROGRESS.md` together with the code. Commit message format: `<TASK-ID>: <short summary>`.

## Rules that must never be broken

- **The AI never writes a price, total or amount.** Money comes only from the database and is inserted into replies by code. Any reply containing a ₦ amount that did not come from the database must be blocked. See `docs/AGENT_SPEC.md`.
- **Money is stored as integer kobo** (`price_kobo`, `amount_kobo`). Format for display with the one shared helper. Never use floats for money.
- **Chat2Shop never holds or moves vendor money.** Payments settle into the vendor's own gateway account. We only receive confirmations.
- **An order is paid only when the gateway confirms it**: verified webhook signature, then a status re-query to the gateway API, then amount and reference match. A buyer's screenshot or message never marks an order paid.
- **Secrets live only in `.env`** (never committed). Keep `.env.example` up to date with every variable name and a comment.
- **Free tiers first.** Do not add a paid service or plan without asking Yusuf.
- **Check external APIs against official docs** (WhatsApp Cloud API, Instagram Messaging, Messenger Platform, OPay, Groq, Supabase). Do not guess endpoints or payload shapes. Put the doc URL in a comment above each integration.
- **Personal data (Nigeria Data Protection Act 2023):** store only what a feature needs, never log full message contents or phone numbers to third-party logging, and respect each vendor's data separation (row-level security).
- **The static prototype** at the repo root (`index.html`, `tour.html`, `find.html`, `chat.html`, `dashboard.html`, `vendor.html`, `delivery.html`, `accessibility.html`, `copilot.html`, `posts.html`) is the public product tour, served by GitHub Pages. It is the design reference for the real app in `web/` and `api/`. Keep its labels honest: Working today, Next up or Later, and only the vendor survey facts that are true (Abuja only, 10 vendors). Edit it only when asked.

## Environment

- Yusuf develops on **Windows** (MSYS2 UCRT64 terminal and PowerShell). Give commands that work there; note when a command differs.
- Node.js LTS for `web/`, Python 3.12 for `api/`.
- Git remote: `https://github.com/feexie/chat2shop.git`, branch `main`.

## Style

- TypeScript strict in `web/`; type hints and `ruff` formatting in `api/`.
- Small, readable modules. No new framework or library without a reason stated in the plan.
- UI copy in plain English. Agent replies follow `docs/AGENT_SPEC.md` (English or Pidgin, matching the buyer).
- Brand: orange `#C2410C`, teal `#0F766E`, ink `#111827`, cream background `#FBFAF7`, Inter font. Match the prototype's look.
