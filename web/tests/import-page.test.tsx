import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { BatchItem, BatchResult } from "@/lib/import/save-import";

const { saveBatch } = vi.hoisted(() => ({ saveBatch: vi.fn() }));
vi.mock("../app/dashboard/products/import/save-batch", () => ({ saveBatch }));

import { ImportFile } from "@/app/dashboard/products/import/import-file";

const created = async (items: BatchItem[]): Promise<BatchResult> => ({ ok: true, results: items.map(() => "created") });

beforeEach(() => {
  saveBatch.mockReset().mockImplementation(created);
});
afterEach(cleanup);

function show() {
  render(
    <ImportFile
      vendorId="b0000000-0000-4000-8000-000000000001"
      industry="retail_food"
      industryLabel="Retail and food"
      existing={{ categories: ["Gowns"], products: [{ name: "Old gown", category: "Gowns" }] }}
    />,
  );
}

const choose = (text: string, name = "products.csv") =>
  fireEvent.change(screen.getByLabelText(/^Choose (a|another) file$/), { target: { files: [new File([text], name)] } });
const button = (name: RegExp | string) => screen.getByRole("button", { name }) as HTMLButtonElement;

const HEAD = "name,category,price,stock\n";

test("says the limits before a file is chosen", () => {
  show();
  expect(screen.getByText(/up to 5 MB and 200 products/)).toBeTruthy();
  expect(screen.getByText(/up to 50 MB and 600 photos/)).toBeTruthy();
  expect(button("Download the Excel file")).toBeTruthy();
  expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
});

test("shows counts, words for each status, the cell with the problem and new categories", async () => {
  show();
  choose(`${HEAD}Red gown,gowns,15k,2\nBag,Bags,4000,1\nBad gown,Gowns,call me,1\nold GOWN,Gowns,5000,1`);
  await screen.findByRole("heading", { name: "4. Check your products" });

  expect(screen.getByText(/^products\.csv:/).textContent).toBe("products.csv: 0 ready, 2 with a note, 1 cannot be saved, 1 skipped.");
  expect(screen.getByText("Warnings").parentElement?.textContent).toBe("Warnings2");
  expect(screen.getByText("New categories that will be created:").parentElement?.textContent).toMatch(/Bags/);

  const row = (n: number) => within(screen.getByText(`Row ${n}`).closest("li")!);
  expect(row(2).getByText("Warning")).toBeTruthy();
  expect(row(2).getByText("No photos: you can add them later.")).toBeTruthy();
  expect(row(2).getByText(/₦15,000/).textContent).toBe("₦15,000 · you wrote 15k");
  expect(row(4).getByText("Error")).toBeTruthy();
  expect(row(4).getByText("C4 (price):")).toBeTruthy();
  expect(row(5).getByText("Skipped")).toBeTruthy();

  const save = button("Save 2 products");
  expect(save.disabled).toBe(false);
  expect(document.getElementById(save.getAttribute("aria-describedby")!)?.textContent).toBe(
    "2 products, 1 new category, 0 photos. Rows with errors and skipped rows are not saved.",
  );
  expect(saveBatch).not.toHaveBeenCalled();
});

test("nothing to save: the button is disabled and says why", async () => {
  show();
  choose(`${HEAD}Bad gown,Gowns,call me,1`);
  expect(((await screen.findByRole("button", { name: "Save 0 products" })) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText("There is nothing to save in this file.")).toBeTruthy();
});

test("first 50 rows, then all of them", async () => {
  show();
  choose(HEAD + Array.from({ length: 60 }, (_, i) => `Gown ${i},Gowns,5000,1`).join("\n"));
  fireEvent.click(await screen.findByRole("button", { name: /Show all 60 rows/ }));
  expect(screen.getAllByText(/^Row \d+$/)).toHaveLength(60);
  fireEvent.click(button("Show only the first 50"));
  expect(screen.getAllByText(/^Row \d+$/)).toHaveLength(50);
});

test("a file that cannot be read replaces the preview with the reason", async () => {
  show();
  choose(`${HEAD}Red gown,Gowns,15000,2`);
  await screen.findByRole("button", { name: "Save 1 product" });
  choose("x", "photo.jpg");
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toMatch(/photo\.jpg.*This file type does not work here/);
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull());
});

test("a bad ZIP shows the reason and keeps the preview", async () => {
  show();
  choose(`${HEAD}Red gown,Gowns,15000,2`);
  await screen.findByRole("button", { name: "Save 1 product" });
  fireEvent.change(screen.getByLabelText("Choose a ZIP"), { target: { files: [new File(["x"], "photos.rar")] } });
  expect((await screen.findByRole("alert")).textContent).toMatch(/photos\.rar.*not a ZIP file/);
  expect(button("Save 1 product").disabled).toBe(false);
});

test("a double tap saves once; progress and the final counts are shown", async () => {
  const answers: (() => void)[] = [];
  saveBatch.mockImplementation((items: BatchItem[]) => new Promise((done) => answers.push(() => void created(items).then(done))));
  show();
  choose(HEAD + Array.from({ length: 12 }, (_, i) => `Gown ${i},Gowns,5000,1`).join("\n") + "\nOld gown,Gowns,5000,1");
  const save = await screen.findByRole("button", { name: "Save 12 products" });
  fireEvent.click(save);
  fireEvent.click(save);

  await waitFor(() => expect(answers).toHaveLength(1));
  expect(button("Saving…").disabled).toBe(true);
  expect((screen.getByLabelText("Choose another file") as HTMLInputElement).disabled).toBe(true);
  expect(screen.getByText("Saved 0 of 12")).toBeTruthy();
  answers[0]();
  await screen.findByText("Saved 10 of 12");
  await waitFor(() => expect(answers).toHaveLength(2));
  answers[1]();

  const heading = await screen.findByRole("heading", { name: "Import finished" });
  expect(document.activeElement).toBe(heading);
  expect(saveBatch).toHaveBeenCalledTimes(2);
  expect(screen.getByText("Saved").parentElement?.textContent).toBe("Saved12");
  expect(screen.getByText("Skipped").parentElement?.textContent).toBe("Skipped1");
  fireEvent.click(button("Import another file"));
  expect(screen.getByLabelText("Choose a file")).toBeTruthy();
});

test("failed rows are listed with the reason and how to retry", async () => {
  saveBatch.mockResolvedValue({ ok: false, error: "We could not save this group." });
  show();
  choose(`${HEAD}Red gown,Gowns,15000,2`);
  fireEvent.click(await screen.findByRole("button", { name: "Save 1 product" }));
  await screen.findByRole("heading", { name: /some products were not saved/ });
  expect(screen.getByText("Row 2: Red gown").parentElement?.textContent).toMatch(/We could not save this group/);
  expect(screen.getByText(/import the same file and ZIP once more/)).toBeTruthy();
});
