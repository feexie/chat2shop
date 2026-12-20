## Date and task
2026-12-20: X-01b: dashboard for industries, price modes, photos and details (the rest of X-01)

## Done
- **Industry:** onboarding asks "What do you sell?", and Settings lets existing vendors change it. A change never touches existing products.
- **Product form (new and edit):** follows the vendor's industry. It has one price, price per night, month or year, or price on request; the negotiable mark; suggested details plus your own (20 at most); and up to 10 photos that can be reordered, deleted and made the main one. For property, choosing "For rent" sets a price per year.
- **Product page (new):** tap a product's name to see every photo, the price and the details. "Edit everything" opens the full form. Until now products could not be edited beyond price and stock.
- **Catalogue:** main photo from `product_photos`, with `photo_path` as fallback, and a "+5 photos" mark.
- **Promos:** lower fixed prices only. The promo form says so, and the product count shows only fixed-price products.
- **One save:** new migration 008 adds a database function, `save_product`, that saves a product, its photos and its details together or not at all. Separate requests could not promise that the main photo and `photo_path` always match.
- Products that have only `photo_path` get their photo row from 008, or when they are next saved.

Tested:
- `npm test` (461) and `npm run build` pass in `web/`; `pytest` (215) and `ruff` pass in `api/`. No `api/` file changed.
- Migration 008 and all six check scripts pass on a local throwaway Postgres (PGlite), both fresh and at 007 with products. The new script also proves vendor A cannot save over vendor B's product or use B's photos.
- The four acceptance products, reordering, deleting, the limits and the promo rule were run in real Chrome at phone width, against a local stand-in for Supabase. Nothing was run against live Supabase.

## Files changed
- `supabase/migrations/008_save_product.sql`, `supabase/tests/save_product_check.sql`: new
- `web/app/dashboard/products/`: `product-form.tsx`, `save-product.ts` (both moved out of `new/` and rewritten), `photo-picker.tsx`, `detail-fields.tsx`, `product-view.tsx`, `product-gone.tsx`, `[id]/page.tsx`, `[id]/edit/page.tsx` (new), `product-card.tsx`, `actions.ts`, `new/page.tsx`
- `web/components/industry-picker.tsx`: new, used by `web/app/onboarding/` and `web/app/dashboard/settings/`
- `web/app/dashboard/promos/`: the one-line rule and the fixed-price count
- `web/app/dashboard/nav-link.tsx`: the menu highlight loads separately, which the new product pages need to build
- `web/lib/`: `products.ts`, `catalogue.ts`, `photos.ts`, `price.ts`, `auth.ts`, `settings.ts`, `settings-data.ts`, `validation/product.ts`, `validation/onboarding.ts`, and a one-line `description` in each `industry-templates/` file
- `web/tests/`: new `save-product.test.ts` and `product-view.test.tsx`; others updated
- `docs/ROADMAP.md` (X-01 status, P-02 acceptance), `docs/ARCHITECTURE.md`, `docs/PRD.md`, `supabase/README.md`, `web/README.md`

## How to test
**Run 008 before you push.** If the code goes live first, "Save product" fails until 008 is run. The code that is live now keeps working after 008.

1. Open https://supabase.com/dashboard, choose **chat2shop**, then **SQL Editor** and **+ New query**.
2. Paste all of `supabase/migrations/008_save_product.sql` and click **Run**. If Supabase warns about destructive operations, click **Run this query**. Expect "Success. No rows returned".
3. New query: paste all of `supabase/tests/save_product_check.sql` and click **Run**. Expect `All save product checks passed`.
4. Push: `git push`. Wait until the Vercel project `chat2shop` is Ready.

If step 2 shows an error, nothing was changed; do not push, and send me the message.

On your phone:
1. Settings: choose **Cars**, save.
2. Add a car: **Choose photos** and pick 6 at once, then fill in 5 details and save.
3. Add another with **Take a photo**: the camera should open, and the photo should be the right way up.
4. Open the car, **Edit product**, make photo 3 the main photo, remove one, save. The catalogue shows the new main photo.
5. Settings: choose **Property**. Add a flat, Listing type **For rent**. It should show "a year" and "Negotiable".
6. Add an item with **Price on request**.
7. Settings: choose **Retail and food**. Add an item with one photo and no details.
8. Put a promo on the categories you used: only the fixed prices go down. Then end the promo.
9. Edit one of your older products and save: its photo and price stay.

Set your industry back afterwards. Buyers can be offered your test products while auto-reply is on, so set them to Hidden.

## Not done or broken
- 008 is not run on live Supabase, and nothing is pushed.
- The form was not tested on a real phone, or with real Supabase queries and uploads. The stand-in copies their answers.
- iPhones normally turn HEIC photos into JPG when you choose them. An Android phone set to save HEIC gets a "not a JPG, PNG or WebP photo" message.
- If a vendor sends photos, the save fails, and they leave the page, those photo files stay unused in Storage.
- No delete button for products; use Hidden.
- The agent does not use details, extra photos or the negotiable mark yet (X-03).
- On very narrow phones (360 px) the business hours box in Settings is slightly too wide. It was like that before.

## Decisions needed
- **Price limit:** the form refused anything above ₦50 million as a likely typo, which blocks most houses for sale. I raised it to ₦10 billion for cars and property only. Is that right?
- **Photo size:** phone photos are often over 5 MB, so the 5 MB cap applies after shrinking, as in D-06. The original can be up to 25 MB. Is that fine?
- **Still open from earlier:** the "other" template (1 photo, labels Brand and Condition).

## Suggested next task
Confirm X-01 on the live dashboard. Then the live test of A-07 and A-09 Hand-off, or X-02 Excel import.
