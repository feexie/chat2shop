import { afterEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const { createPromo, stopPromo } = vi.hoisted(() => ({
  createPromo: vi.fn<(prev: unknown, data: FormData) => Promise<PromoFormState>>(async (...args) => ({
    errors: { startsAt: "Gowns already has a promo from Sat 12 Dec, 10:00 to Sun 13 Dec, 22:00." },
    values: {
      categoryId: String(args[1].get("categoryId")),
      discount: String(args[1].get("discount")),
      startsAt: String(args[1].get("startsAt")),
      endsAt: String(args[1].get("endsAt")),
    },
  })),
  stopPromo: vi.fn(async () => ({})),
}));
vi.mock("../app/dashboard/promos/actions", () => ({ createPromo, stopPromo }));

import { NewPromoForm, PromoList, type PromoView } from "../app/dashboard/promos/promo-forms";
import type { PromoFormState } from "../app/dashboard/promos/actions";

afterEach(cleanup);
const CAT = "c0000000-0000-4000-8000-000000000001";

test("the form keeps what was typed and shows the overlap error by Starts", async () => {
  render(<NewPromoForm categories={[{ id: CAT, name: "Gowns" }]} defaultStart="2026-12-12T12:00" />);
  expect((screen.getByLabelText("Starts") as HTMLInputElement).value).toBe("2026-12-12T12:00");
  fireEvent.change(screen.getByLabelText("Category"), { target: { value: CAT } });
  fireEvent.change(screen.getByLabelText("Discount (%)"), { target: { value: "15" } });
  fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "2026-12-14T21:00" } });
  await act(async () => {
    fireEvent.submit(screen.getByRole("button", { name: "Save promo" }).closest("form")!);
  });
  expect(screen.getByRole("alert").textContent).toContain("already has a promo");
  expect((screen.getByLabelText("Discount (%)") as HTMLInputElement).value).toBe("15");
  expect((screen.getByLabelText("Ends") as HTMLInputElement).value).toBe("2026-12-14T21:00");
});

const view = (overrides: Partial<PromoView>): PromoView => ({
  id: "e1",
  categoryId: CAT,
  categoryName: "Gowns",
  discountPct: 15,
  state: "active",
  startsLabel: "Sat 12 Dec, 10:00",
  endsLabel: "Sun 13 Dec, 22:00",
  productCount: 3,
  ...overrides,
});

test("running promos show the end time, a link to deal prices, and End now asks first", async () => {
  render(<PromoList title="Running now" promos={[view({})]} empty="No promo is running." />);
  const item = screen.getByRole("listitem");
  expect(within(item).getByText("−15%")).toBeDefined();
  expect(within(item).getByText("Ends Sun 13 Dec, 22:00")).toBeDefined();
  expect(within(item).getByRole("link").getAttribute("href")).toBe(`/dashboard/products?category=${CAT}`);
  fireEvent.click(within(item).getByRole("button", { name: "End now" }));
  expect(within(item).getByText(/normal price straight away/)).toBeDefined();
  await act(async () => {
    fireEvent.submit(within(item).getByRole("button", { name: "End now" }).closest("form")!);
  });
  expect(stopPromo).toHaveBeenCalledTimes(1);
});

test("the form says which prices a promo lowers, and a promo with nothing to lower says so", () => {
  render(
    <>
      <NewPromoForm categories={[{ id: CAT, name: "Flats" }]} defaultStart="2026-12-12T12:00" />
      <PromoList title="Running now" promos={[view({ productCount: 0 })]} empty="No promo is running." />
    </>,
  );
  expect(screen.getByText(/A promo lowers fixed prices only/)).toBeDefined();
  expect(screen.getByText("No fixed-price products in this category yet")).toBeDefined();
});

test("scheduled promos show both times and offer Cancel; empty lists say so", () => {
  render(
    <>
      <PromoList title="Scheduled" promos={[view({ state: "scheduled" })]} empty="Nothing scheduled." />
      <PromoList title="Running now" promos={[]} empty="No promo is running." />
    </>,
  );
  expect(screen.getByText("Sat 12 Dec, 10:00 to Sun 13 Dec, 22:00")).toBeDefined();
  expect(screen.getByRole("button", { name: "Cancel" })).toBeDefined();
  expect(screen.getByText("No promo is running.")).toBeDefined();
});

describe("the chosen category survives a failed save (React resets forms after an action)", () => {
  const A = "c0000000-0000-4000-8000-00000000000a";
  const B = "c0000000-0000-4000-8000-00000000000b";
  const echo = (result: object) => async (_prev: unknown, data: FormData) => ({
    ...result,
    values: {
      categoryId: String(data.get("categoryId")),
      discount: String(data.get("discount")),
      startsAt: String(data.get("startsAt")),
      endsAt: String(data.get("endsAt")),
    },
  });
  const category = () => (screen.getByLabelText("Category") as HTMLSelectElement).value;
  async function save(categoryId: string, result: object) {
    createPromo.mockImplementationOnce(echo(result));
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: categoryId } });
    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: "Save promo" }).closest("form")!);
    });
  }
  const renderForm = () =>
    render(
      <NewPromoForm
        categories={[
          { id: A, name: "Gowns" },
          { id: B, name: "Shoes" },
        ]}
        defaultStart="2026-12-12T12:00"
      />,
    );

  test.each([
    ["overlap found before saving", { startsAt: "Gowns already has a promo from Sat 12 Dec, 10:00 to Sun 13 Dec, 22:00." }],
    ["database overlap rule (23P01)", { startsAt: "Gowns already has a promo during part of that time." }],
    ["other field errors", { discount: "Enter a whole number from 1 to 90, for example 15." }],
  ])("%s", async (_name, errors) => {
    renderForm();
    await save(A, { errors });
    expect(category()).toBe(A);
    expect(screen.getByRole("alert").textContent).toBe(Object.values(errors)[0]);
  });

  test("a category changed between two failed saves is the one kept", async () => {
    renderForm();
    await save(A, { errors: { startsAt: "Gowns already has a promo during part of that time." } });
    await save(B, { errors: { startsAt: "Shoes already has a promo during part of that time." } });
    expect(category()).toBe(B);
  });

  test("a successful save still clears the form", async () => {
    renderForm();
    await save(A, { errors: { startsAt: "Gowns already has a promo during part of that time." } });
    createPromo.mockImplementationOnce(async () => ({ ok: true }));
    await act(async () => {
      fireEvent.submit(screen.getByRole("button", { name: "Save promo" }).closest("form")!);
    });
    expect(screen.getByText("Promo saved.")).toBeDefined();
    expect(category()).toBe("");
  });
});
