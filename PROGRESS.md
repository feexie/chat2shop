# Progress report

## Date and task
9 December 2026. S-01 Repo setup.

## Done
- The repo now has the MVP folders: `web/` (dashboard), `api/` (backend) and `supabase/migrations/` (database), each with a short README saying what goes there, which roadmap task builds it, and how it will be run.
- The root README explains both the prototype and the MVP, shows the folder layout, and gives run commands for each part (PowerShell and MSYS2 notes included).
- `.gitignore` covers Node, Python and `.env` files, plus a few extra build and test artifacts.
- Prototype pages (`index.html`, `dashboard.html`, `chat.html`, `vendor.html`) are untouched.

## Files changed
- `README.md`: rewritten with folder layout, links to each part's README, and run steps per part.
- `.gitignore`: added `next-env.d.ts`, `npm-debug.log*`, `coverage/`, `.mypy_cache/`, `*.egg-info/`, `.coverage`, `htmlcov/`.
- `web/README.md`: new stub (dashboard purpose, run steps after D-01).
- `api/README.md`: new stub (service purpose, run steps after A-01).
- `supabase/README.md`: new stub (migrations and seed, filled in by D-02).
- `supabase/migrations/.gitkeep`: keeps the empty folder in git.
- `docs/ROADMAP.md`: S-01 ticked.
- `PROGRESS.md`: this report.

## How to test
1. `git status` shows a clean tree.
2. `git diff HEAD~1 --stat` lists no prototype `.html` files.
3. Open `README.md` on GitHub and check the layout and run steps read clearly.

## Not done or broken
Nothing. `web/` and `api/` hold only READMEs until D-01 and A-01.

## Decisions needed
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open from the specs.

## Suggested next task
D-01 Scaffold the dashboard.
