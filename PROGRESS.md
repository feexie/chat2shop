## Date and task
2026-12-20: X-01a: migration 007 run on live Supabase

## Done
- Migration 007 was run on the live `chat2shop` Supabase project, with Yusuf's approval, through the Supabase connection. No errors.
- `industry_photos_details_check.sql`: `All industry, photo and detail checks passed`.
- `rls_check.sql`: `All RLS checks passed`.
- Compared before and after: the same 15 products, with the same names, prices, stock and photo paths. All are `fixed` and not negotiable. The 7 products with a photo now have it as their main photo in `product_photos`. No test rows were left.

## Files changed
- `docs/ROADMAP.md`: the X-01 status says 007 is live
- `PROGRESS.md`: this report
- No code changed. The X-01a code was already on GitHub.

## How to test
1. In Vercel, check that the latest deployments of both projects are Ready.
2. Open the dashboard catalogue: products, photos and prices look the same as before.
3. With auto-reply on for your test vendor, ask for the price of a product on WhatsApp. The reply quotes the catalogue price.

Do not run 007 again: it would stop with an "already exists" error and change nothing.

## Not done or broken
- The deployed catalogue page and auto-reply were not opened or tested after the migration.
- The new agent prompt was tested with a mocked model, not with Groq.
- The check for a price question looks for words such as "how much", "price" and "cost". For other phrasings the hand-over depends on the model; the price itself still cannot be sent.
- A hand-over marks the conversation but alerts nobody until A-09.
- No dashboard form yet for industry, details, several photos, price mode or the negotiable mark. New products save only `photo_path`, so the dashboard part must repeat the 007 backfill.

## Decisions needed
- **Negotiable fixed price:** the agent quotes the stored price and does not say it is negotiable (that wording is X-03). Is that right for now?
- **Deals on rent:** a category promo also lowers a per-year price in the catalogue. Should promos apply only to `fixed` prices?
- **Still open from earlier:** Sizes and Colours for retail saved in the existing product columns; the "other" template (1 photo, labels Brand and Condition).

## Suggested next task
The live test of A-07, then A-09 Hand-off. The rest of X-01 (dashboard) can run alongside.
