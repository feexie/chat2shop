## Date and task
2026-12-20: X-01a follow-up: negotiable mark instead of the "asking" mode, and code made safe for the new price modes

## Done
- Migration 007 (edited in place, not run anywhere real): price modes are now `fixed`, `per_period` and `on_request`. A separate `negotiable` mark can go with the first two. The database refuses it with `on_request`.
- Templates: cars and property for sale are fixed and negotiable; rent is per year and negotiable; retail and food, and other, are fixed and not negotiable.
- Catalogue: shows "Price on request", "₦3,500,000 a year" and "Negotiable". Quick edit of a product without a price changes only the stock.
- Agent: quotes only `fixed` prices. Other products reach the model with no price, and the code blocks any price slot for them. If the buyer asks the price, the reply says "The vendor will confirm the price for you" and the conversation is marked for hand-over, even if the model forgets. A null price cannot reach a buyer.
- 007 was tested on a local throwaway Postgres (PGlite, with stand-ins for Supabase's auth and storage): on a fresh database and on one at 006 with products and photos. All five check scripts pass on both. Nothing was run against live Supabase for this follow-up.
- `npm test` (410) and `npm run build` pass in `web/`; `pytest` (215) and `ruff` pass in `api/`.

## Files changed
- `supabase/migrations/007_industry_photos_details.sql`: `asking` removed, `negotiable` added with its check
- `supabase/tests/industry_photos_details_check.sql`: new checks for the mark and for `asking` being refused
- `web/lib/industry-templates/`: `default_negotiable` in every template and in the validation; `other_price_modes` removed (nothing needs it now); a `negotiable` Excel column for cars and property
- `web/lib/price.ts`: new, `priceLabel` (words the price; the amount comes from `formatNaira`)
- `web/lib/catalogue.ts`, `web/lib/products.ts`: null price, period and negotiable mark
- `web/app/dashboard/products/` (`product-card.tsx`, `actions.ts`, `new/page.tsx`): use them
- `web/tests/`: new cases, and new `quick-edit-action.test.ts`
- `api/app/agent/` (`catalogue.py`, `guard.py`, `prompts.py`, `reply.py`): only fixed prices can be quoted
- `api/tests/test_agent.py`: per_period, on_request and negotiable cases
- `docs/PRD.md`, `docs/ARCHITECTURE.md`, `docs/AGENT_SPEC.md`, `docs/ROADMAP.md`, `supabase/README.md`: updated to match

## How to test
**Run 007 before you push.** The new code reads the new columns. If it is deployed first, the catalogue page fails and the auto-reply answers every message with "a person will follow up" until 007 is run. The code that is live now keeps working after 007.

1. Open https://supabase.com/dashboard, choose **chat2shop**, then **SQL Editor** and **+ New query**.
2. Open `supabase/migrations/007_industry_photos_details.sql` in VS Code, press Ctrl+A then Ctrl+C, and paste it into the editor.
3. Click **Run**. If Supabase warns about destructive operations, click **Run this query**. Expect "Success. No rows returned".
4. New query: paste all of `supabase/tests/industry_photos_details_check.sql`, click **Run** and confirm the warning. Expect `All industry, photo and detail checks passed`.
5. New query: do the same with `supabase/tests/rls_check.sql`. Expect `All RLS checks passed`.
6. Push: `git push`. When both Vercel projects are Ready, open the catalogue: products and prices look the same as before.

If step 3 shows an error, nothing was changed; send me the message.

Tests, in PowerShell: `cd web; npm test; npm run build`, then `cd ..\api; .venv\Scripts\python.exe -m pytest`.

## Not done or broken
- 007 is not run on live Supabase, and the commits are not pushed.
- The new prompt was tested with a mocked model, not with Groq.
- The check for a price question looks for words such as "how much", "price" and "cost". For other phrasings the hand-over depends on the model; the price itself still cannot be sent.
- A hand-over marks the conversation but alerts nobody until A-09.
- No dashboard form yet for industry, details, several photos, price mode or the negotiable mark. New products save only `photo_path`, so the dashboard part must repeat the 007 backfill.

## Decisions needed
- **Negotiable fixed price:** the agent quotes the stored price and does not say it is negotiable (that wording is X-03). Is that right for now?
- **Deals on rent:** a category promo also lowers a per-year price in the catalogue. Should promos apply only to `fixed` prices?
- **Still open from the last report:** Sizes and Colours for retail saved in the existing product columns; the "other" template (1 photo, labels Brand and Condition).

## Suggested next task
Run 007 and push, then the live test of A-07 and A-09 Hand-off. The rest of X-01 (dashboard) can run alongside.
