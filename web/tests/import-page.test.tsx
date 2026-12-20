import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { ImportFile } from "@/app/dashboard/products/import/import-file";

afterEach(cleanup);

function show() {
  render(
    <ImportFile
      industry="retail_food"
      industryLabel="Retail and food"
      existing={{ categories: ["Gowns"], products: [{ name: "Old gown", category: "Gowns" }] }}
    />,
  );
}

const choose = (text: string, name = "products.csv") =>
  fireEvent.change(screen.getByLabelText(/^Choose (a|another) file$/), { target: { files: [new File([text], name)] } });

const HEAD = "name,category,price,stock\n";

test("says the limits before a file is chosen", () => {
  show();
  expect(screen.getByText(/up to 5 MB and 200 products/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Download the Excel file" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Continue" })).toBeNull();
});

test("shows counts, words for each status, the cell with the problem and new categories", async () => {
  show();
  choose(`${HEAD}Red gown,gowns,15k,2\nBag,Bags,4000,1\nBad gown,Gowns,call me,1\nold GOWN,Gowns,5000,1`);
  await screen.findByRole("heading", { name: "3. Check your products" });

  expect(screen.getByRole("status").textContent).toBe("products.csv: 2 ready, 0 with a note, 1 cannot be saved, 1 skipped.");
  expect(screen.getByText("Ready").parentElement?.textContent).toBe("Ready2");
  expect(screen.getByText("New categories that will be created:").parentElement?.textContent).toMatch(/Bags/);

  const row = (n: number) => within(screen.getByText(`Row ${n}`).closest("li")!);
  expect(row(2).getByText("OK")).toBeTruthy();
  expect(row(2).getByText(/₦15,000/).textContent).toBe("₦15,000 · you wrote 15k");
  expect(row(4).getByText("Error")).toBeTruthy();
  expect(row(4).getByText("C4 (price):")).toBeTruthy();
  expect(row(5).getByText("Skipped")).toBeTruthy();
  expect(row(5).getByText(/Already in your catalogue/)).toBeTruthy();
});

test("Continue is disabled and says why", async () => {
  show();
  choose(`${HEAD}Red gown,Gowns,15000,2`);
  const button = (await screen.findByRole("button", { name: "Continue" })) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  const why = document.getElementById(button.getAttribute("aria-describedby")!);
  expect(why?.textContent).toMatch(/Saving is coming in the next update\. Nothing has been saved/);
});

test("first 50 rows, then all of them", async () => {
  show();
  choose(HEAD + Array.from({ length: 60 }, (_, i) => `Gown ${i},Gowns,5000,1`).join("\n"));
  fireEvent.click(await screen.findByRole("button", { name: /Show all 60 rows/ }));
  expect(screen.getAllByText(/^Row \d+$/)).toHaveLength(60);
  fireEvent.click(screen.getByRole("button", { name: "Show only the first 50" }));
  expect(screen.getAllByText(/^Row \d+$/)).toHaveLength(50);
});

test("a file that cannot be read replaces the preview with the reason", async () => {
  show();
  choose(`${HEAD}Red gown,Gowns,15000,2`);
  await screen.findByRole("button", { name: "Continue" });
  choose("x", "photo.jpg");
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toMatch(/photo\.jpg.*This file type does not work here/);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Continue" })).toBeNull());
});
