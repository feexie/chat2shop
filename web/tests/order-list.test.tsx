import { afterEach, expect, test, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { OrderList, StatusChips, type OrderView } from "../app/dashboard/orders/order-list";

afterEach(cleanup);

const order = (overrides: Partial<OrderView>): OrderView => ({
  id: "e2000000-0000-4000-8000-000000001043",
  buyerName: "Musa",
  item: { qty: 4, productName: "Classic Loafer", size: "43", colour: null },
  channel: "whatsapp",
  amountKobo: 7200000,
  badge: { label: "Verified by OPay", tone: "ok" },
  whenLabel: "Sat 12 Dec, 10:05",
  ...overrides,
});

test("a row shows reference, buyer, item, channel, amount and badge, as in the prototype", () => {
  render(
    <OrderList
      orders={[
        order({}),
        order({
          id: "e2000000-0000-4000-8000-000000001038",
          buyerName: "Emeka",
          channel: "messenger",
          item: { qty: 1, productName: "Street Sneaker", size: "44", colour: null },
          amountKobo: 2100000,
          badge: { label: "Claimed, not paid", tone: "bad" },
        }),
      ]}
    />,
  );
  const [first, second] = screen.getAllByRole("listitem");
  expect(within(first).getByText("#001043 · Musa")).toBeDefined();
  expect(first.textContent).toContain("4 × Classic Loafer (43) · WhatsApp");
  expect(within(first).getByText("₦72,000")).toBeDefined();
  expect(within(first).getByText("Verified by OPay").className).toMatch(/bg-green-100/);
  expect(second.textContent).toContain("Street Sneaker (44) · Facebook");
  expect(within(second).getByText("Claimed, not paid").className).toMatch(/bg-red-100/);
});

test("long names wrap or truncate instead of widening the page", () => {
  render(<OrderList orders={[order({ buyerName: "A".repeat(80) })]} />);
  const name = screen.getByText(/#001043 · A+/);
  expect(name.className).toMatch(/truncate/);
  expect(name.parentElement?.className).toMatch(/min-w-0/);
});

test("status chips keep the other filters and mark the current one", () => {
  render(<StatusChips filters={{ status: "paid", date: "7d", channel: "instagram" }} />);
  const paid = screen.getByRole("link", { name: "Paid" });
  expect(paid.getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("link", { name: "All" }).getAttribute("href")).toBe(
    "/dashboard/orders?date=7d&channel=instagram",
  );
  expect(screen.getByRole("link", { name: "Flagged" }).getAttribute("href")).toBe(
    "/dashboard/orders?status=flagged&date=7d&channel=instagram",
  );
  // The chip row scrolls sideways on a phone instead of wrapping the page.
  expect(screen.getByRole("navigation").className).toMatch(/overflow-x-auto/);
});
