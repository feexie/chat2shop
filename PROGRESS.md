# Progress report

## Date and task
12 December 2026. D-06 Add product from photo. D-05 Categories is ticked after Yusuf's phone-width test.

## Done
- **New "Add product" page** at `/dashboard/products/new`, also in the dashboard nav and on the home page.
- **Photo.** "Take or choose a photo" opens the camera or gallery on a phone.
  - In the browser, the photo is resized to at most 1600 px as a JPEG, plus a 400 px thumbnail so the D-07 catalogue grid loads fast. Portrait phone photos stay upright, and transparent PNGs get a white background.
  - A preview shows straight away. A non-photo file, a photo over 25 MB, or one the browser can't read gets a plain message.
- **Upload only when the form is valid.** The form checks every field in the browser first, so a bad form never uploads anything. Then both images go straight to the Supabase Storage bucket `product-photos`, under `<vendor_id>/<random id>.jpg`, and the server action saves the product. If saving fails, the uploaded photos are deleted again.
- **Fields:**
  - name, and a category (pre-selected when there's only one; with no categories, a "Go to Categories" prompt)
  - price in naira, with a live "Buyers see ₦24,000" preview
  - stock (default 1), status (Active, Hidden, Sold out)
  - optional sizes and colours (comma-separated, trimmed, repeats removed whatever their case) and an optional description
- **Price is stored as integer kobo.** The new `parseNairaToKobo` in `lib/money.ts` accepts `24000`, `24,000`, `24 000`, `₦24,000`, `N24000` and `24000.50`, using string maths only, no decimals.
  - It rejects `24k`, `-500`, `24,00` and three decimal places. Zero is refused, and so is anything over 50 million naira ("Check the number of zeros").
  - Its 25 shared cases are in `docs/money_cases.json` for the Python side. I checked them against a separate Python version; all matched.
- **The server checks everything again** before saving:
  - the photo must sit in this vendor's own folder
  - the category must belong to the vendor (database foreign key)
  - the insert goes through row-level security
- **After saving**, the page shows a "Saved" card with the thumbnail, name, price and stock, then a fresh empty form for the next product.
- **Migration `003_product_photos.sql`** creates the bucket: public read, 5 MB per file, JPEG/PNG/WebP only. Three policies let a vendor upload, see and delete only inside their own folder.
- **Checked:**
  - `npm test`: 199 tests pass. New ones cover price parsing, product validation (including a photo in another vendor's folder), list parsing, photo paths and URLs, and resize sizes. The form test proves an incomplete form shows clear errors and uploads nothing.
  - `npm run lint`, `tsc` and `npm run build` pass. The money guard caught a stray ₦ in a code comment, which I fixed.
  - **Local Postgres (PGlite) with migrations 001, 002 and 003 and a stand-in for Supabase's storage schema:**
    - The bucket is created with the right limits, and running the bucket insert twice is harmless.
    - Vendor A can upload to its own folder, but not to B's folder, outside any folder, or to another bucket.
    - A sees only its own files, can't delete B's photo, and can delete its own (the cleanup after a failed save).
    - A product with a photo saves. Using B's category, or creating a product for B, is blocked.
    - `rls_check.sql` still passes.

## Files changed
- `supabase/migrations/003_product_photos.sql`: new. Bucket and Storage policies.
- `web/app/dashboard/products/new/page.tsx`, `product-form.tsx`, `actions.ts`: new. Page, client form (resize, upload, cleanup) and `createProduct` server action.
- `web/lib/photos.ts`: new. Bucket name, sizes, paths, folder check, public URL, `fitWithin`.
- `web/lib/image-resize.ts`: new. Canvas resize to JPEG in the browser.
- `web/lib/supabase/client.ts`: new. Browser Supabase client.
- `web/lib/validation/product.ts`: new. Product rules, `parseList`, `readProductForm`, `formValues`.
- `web/lib/money.ts`: `NAIRA_SIGN`, `parseNairaToKobo`.
- `docs/money_cases.json`: `parse_naira` and `parse_naira_invalid` cases.
- `web/tests/money.test.ts`: parse cases and round-trip.
- `web/tests/product-validation.test.ts`, `web/tests/product-form.test.tsx`: new.
- `web/app/dashboard/layout.tsx`, `page.tsx`: "Add product" nav link and home link.
- `docs/ARCHITECTURE.md`: photo paths in the products table; `parse_naira` in section 5.
- `supabase/README.md`: how to run 003.
- `web/README.md`: product photos section; money helpers list.
- `docs/ROADMAP.md`: D-05 ticked.
- `PROGRESS.md`: this report.

## How to test
1. **Run migration 003 first** (Supabase → SQL Editor → New query): paste all of `supabase/migrations/003_product_photos.sql` and click **Run**. You should see "Success. No rows returned".
   - Storage should show a **Public** bucket `product-photos`, with 3 policies under Storage → Policies.
   - Without this, saving a product fails at the photo upload.
2. `cd web`, then `npm run dev`. Sign in and tap **Add product**.
3. **Validation:** tap **Save product** with everything empty. You should see "Add a photo of the product.", "Enter the product name.", "Choose a category." if you have several, and "Enter the price.". Nothing appears in Storage.
4. **From the phone camera:** open the page on your phone (sign in on the phone, see "Not done" below), tap **Take or choose a photo**, choose the camera, and take a portrait photo.
   - The preview should be upright.
   - Fill in Name `Navy Ankara Midi`, Price `24,000` (the hint shows "Buyers see ₦24,000"), Sizes `10, 12, 14`, Colours `Navy`, then **Save product**.
   - The "Saved" card should show the thumbnail, "₦24,000 · 1 in stock", and an empty form.
5. **Check the data:**
   - Table Editor → `products`: the new row has `price_kobo` = `2400000`, `sizes` = `{10,12,14}`, and a `photo_path` like `<your vendor id>/<id>.jpg`.
   - Storage → `product-photos` → your vendor id folder: two files, `<id>.jpg` (about 100 to 400 KB) and `<id>-thumb.jpg`.
6. Try price `24k`. You should get "Enter the price in naira, for example 24000 or 24,000."
7. `npm test` should show 199 passed.

## Not done or broken
- **D-06 is not ticked yet.** "Works from a phone camera" and "saved with photo" need migration 003 on your project and a real phone, which I can't do. Every other part is tested. Tell me once steps 1 to 6 pass and I'll tick it.
- **Signing in on the phone:** Supabase only redirects magic links to `http://localhost:3000/**`. Add `http://<your PC's IP>:3000/**` to Authentication → URL Configuration → Redirect URLs, open `http://<your PC's IP>:3000/login` on the phone, and open the email link on the phone too.
- **There's no products list yet.** You see a product right after saving, and in the Table Editor. The catalogue grid with edit is D-07.
- **iPhone HEIC photos:** iOS normally hands the browser a JPEG. If a phone sends a format the browser can't decode, the vendor sees "We could not read this photo" and can retake it.
- If the browser closes in the instant between upload and save, two unused files can remain in Storage. They're harmless and small; a cleanup job can come later if it ever matters.

## Decisions needed
- **Public photo bucket: is that OK?** I made `product-photos` public-read, because product photos are marketing images and the channels (A-04) will send their links to buyers. Links contain random ids and the bucket can't be listed. Only the owning vendor can upload or delete. If you'd rather keep it private, we'd switch to signed links that expire; it's a small change now, harder after A-04.
- Monthly price to test in the pilot (₦5,000 is the working figure). Still open.

## Suggested next task
After you confirm the phone test: tick D-06, then D-07 Catalogue.
