## Date and task
2026-12-20: X-02a: Excel/CSV import, part 1 (template, reading, checks and preview)

## Done
- **Import page:** Products → **Import from Excel**.
- **Template:** downloads an `.xlsx` for the vendor's industry, with a Products sheet (two example rows) and an Instructions sheet. Example rows are never imported.
- **Reading:** `.xlsx` or `.csv`, up to 5 MB and 200 products. The file is read in the browser and never sent anywhere.
- **Preview:** one card per row, marked OK, Warning, Error or Skipped, with the reason and the cell, such as "C7 (price)". Counts at the top, new categories listed, first 50 rows with "Show all".
- **Prices:** read through `lib/money.ts` and always shown. `15k` shows as "₦15,000 · you wrote 15k". A price that cannot be read is an error.
- **Same rules as the product form:** each row goes through the form's own checks.
- **Nothing is saved.** Continue is disabled and says why. Reloading clears the preview.

**Library:** `read-excel-file` 9.3.30 and `write-excel-file` 4.1.21.
- Free (MIT), released this week, and `npm audit` finds 0 problems.
- About 21 KB each (compressed), loaded only when a file is read or made.
- Not chosen: `xlsx` (SheetJS), because the fixed versions are not published on npm; and `exceljs`, with no release since 2024 and about four times the install size of these two together.
- CSV is read by a small file of ours, so there is no third library.

**Tested:**
- `npm test` (529) and `npm run build` pass in `web/`; `pytest` (215) and `ruff` pass in `api/`. No `api/` change.
- The templates open in real Microsoft Excel. I filled them in there, saved them, and they preview with no errors.
- All four industries ran in Chrome at phone width (360 px) with a local stand-in for Supabase: download, valid file, messy file, Tab key. No writes were sent.
- **Speed:** a 200-row, 30-column file in Chrome with the processor slowed 6 times (roughly a mid-range phone): preview in 0.7 s, longest freeze 0.1 s, and 0.2 s for "Show all". Slowed 10 times: 1.4 s, longest freeze 0.4 s. My first version froze for 1.4 s, so reading now runs in the background. Chrome slows the page more than the background work, so a real phone may take longer to show the preview.
- **Not tested on a real phone.**

## Files changed
- `web/app/dashboard/products/import/`: `page.tsx`, `import-file.tsx`, `import-preview.tsx` (new)
- `web/lib/import/`: `columns.ts`, `csv.ts`, `read-file.ts`, `preview.ts`, `template-file.ts`, `read-and-check.ts`, `preview-file.ts`, `import.worker.ts` (new)
- `web/lib/money.ts`: `parseShorthandNairaToKobo` for `15k` and `1.5m`
- `web/lib/products.ts`: `listProductKeys` reads the vendor's product names (signed-in client, RLS)
- `web/lib/industry-templates/index.ts`: `status` is a reserved heading
- `web/app/dashboard/products/page.tsx`: the Import link
- `web/package.json`, `web/package-lock.json`: the two libraries
- `web/tests/import-preview.test.ts`, `web/tests/import-page.test.tsx`, `web/tests/fixtures/import/` (new)
- `docs/ROADMAP.md`, `web/README.md`

## How to test
There is nothing to run on Supabase. Run `git push` and wait until the Vercel project `chat2shop` is Ready. Then, on your phone:

1. Products → **Import from Excel** → **Download the Excel file**. Open it in Excel or Google Sheets.
2. Add four rows under the examples:
   - a normal product, with price `15k`
   - one with price `call me`
   - one with the name and category of a product you already have
   - one with a Google Drive link in `photo_1`
3. Save as `.xlsx`, go back to the page, tap **Choose a file** and pick it.
4. Expect 1 ready, 2 errors and 3 skipped (your existing product and the two examples). The first shows ₦15,000.
5. Reload the page: the preview is gone. Products: nothing was added.

## Not done or broken
- Saving, the ZIP of photos and updating existing products are X-02b. A product you already have is always skipped for now.
- A broken Excel formula (such as `#DIV/0!`) is read as an empty cell; the library gives no way to tell. In a needed column that is still an error. In an optional column it passes without a note.
- Excel's plain "CSV" format turns ₦ into "?", so that price is an error. `.xlsx` and "CSV UTF-8" are fine.
- X-01 is ticked; its four open phone checks are in `docs/ROADMAP.md` under "X-01 open checks" and in Gate 1b.

## Decisions needed
1. **Photos:** the product form needs a photo for a new product. Should import allow products without one? The preview allows it and shows "No photos".
2. **Sizes and colours for cars and property:** your column list puts them in every template, so the cars file has both `colours` and the detail `Colour`. Remove `sizes` and `colours` from those two?
3. **Empty cells:** I chose empty `stock` = error, `status` = active, `negotiable` = no, and `price_mode` = the industry's usual one (with a warning if that could be wrong). Is that right?
4. **From X-01:** is the ₦10 billion price limit for cars and property right, and is it fine that the 5 MB photo cap applies after shrinking?

## Suggested next task
X-02b: confirm and save, ZIP photos, updating existing products and safe re-upload.
