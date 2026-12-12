import { describe, expect, test } from "vitest";
import { overlapMessage, promoState, validatePromo } from "../lib/promos";
import { formatLagos, parseLagosInput, startOfLagosDay, toLagosInput } from "../lib/time";

const CAT = "c0000000-0000-4000-8000-000000000001";
// Sat 12 Dec 2026, 12:00:30 in Nigeria (11:00:30 UTC).
const NOW = new Date("2026-12-12T11:00:30Z");

describe("Nigeria time inputs", () => {
  test("parses as WAT (UTC+1)", () => {
    expect(parseLagosInput("2026-12-12T10:00")?.toISOString()).toBe("2026-12-12T09:00:00.000Z");
  });
  test("crosses midnight correctly", () => {
    expect(parseLagosInput("2027-01-01T00:30")?.toISOString()).toBe("2026-12-31T23:30:00.000Z");
  });
  test.each(["", "2026-02-30T10:00", "2026-13-01T10:00", "2026-12-12 10:00", "2026-12-12T25:00", "12/12/2026"])(
    "rejects %j",
    (text) => expect(parseLagosInput(text)).toBeNull(),
  );
  test("toLagosInput round-trips", () => {
    expect(toLagosInput(NOW)).toBe("2026-12-12T12:00");
    expect(parseLagosInput(toLagosInput(new Date("2026-06-30T23:15:00Z")))?.toISOString()).toBe(
      "2026-06-30T23:15:00.000Z",
    );
  });
  test("formatLagos", () => {
    expect(formatLagos(new Date("2026-12-12T09:00:00Z"), NOW)).toBe("Sat 12 Dec, 10:00");
    expect(formatLagos(new Date("2026-12-31T23:30:00Z"), NOW)).toBe("Fri 1 Jan 2027, 00:30");
  });
});

test("startOfLagosDay", () => {
  expect(startOfLagosDay(NOW).toISOString()).toBe("2026-12-11T23:00:00.000Z");
  expect(startOfLagosDay(NOW, 6).toISOString()).toBe("2026-12-05T23:00:00.000Z");
  // 00:30 in Lagos is still the previous day in UTC.
  expect(startOfLagosDay(new Date("2026-12-12T23:30:00Z")).toISOString()).toBe("2026-12-12T23:00:00.000Z");
});

describe("promoState (expired promos stop showing)", () => {
  const promo = { starts_at: "2026-12-12T10:00:00Z", ends_at: "2026-12-12T18:00:00Z" };
  test.each([
    ["2026-12-12T09:59:59Z", "scheduled"],
    ["2026-12-12T10:00:00Z", "active"],
    ["2026-12-12T17:59:59Z", "active"],
    ["2026-12-12T18:00:00Z", "ended"],
  ])("at %s: %s", (now, state) => expect(promoState(promo, new Date(now))).toBe(state));
});

describe("validatePromo", () => {
  const ok = { categoryId: CAT, discount: "15", startsAt: "2026-12-13T09:00", endsAt: "2026-12-14T21:00" };
  const run = (input: Partial<typeof ok>) => validatePromo({ ...ok, ...input }, NOW, [CAT]);

  test("a valid promo", () => {
    const result = run({});
    expect(result).toEqual({
      ok: true,
      promo: {
        categoryId: CAT,
        discountPct: 15,
        startsAt: new Date("2026-12-13T08:00:00Z"),
        endsAt: new Date("2026-12-14T20:00:00Z"),
      },
    });
  });
  test("accepts '15%'", () => {
    expect(run({ discount: " 15 % " }).ok).toBe(true);
  });
  test("a past or empty start means now (to the minute)", () => {
    for (const startsAt of ["2026-12-01T09:00", ""]) {
      const result = run({ startsAt });
      expect(result.ok && result.promo.startsAt.toISOString()).toBe("2026-12-12T11:00:00.000Z");
    }
  });
  test.each([
    [{ categoryId: "" }, "categoryId", "Choose a category."],
    [{ categoryId: "c0000000-0000-4000-8000-000000000009" }, "categoryId", "no longer exists"],
    [{ discount: "" }, "discount", "Enter the discount."],
    [{ discount: "0" }, "discount", "1 to 90"],
    [{ discount: "91" }, "discount", "1 to 90"],
    [{ discount: "12.5" }, "discount", "1 to 90"],
    [{ discount: "-5" }, "discount", "1 to 90"],
    [{ startsAt: "2026-02-30T10:00" }, "startsAt", "real date"],
    [{ endsAt: "" }, "endsAt", "Enter when"],
    [{ endsAt: "2026-12-12T11:00" }, "endsAt", "already passed"],
    [{ endsAt: "2026-12-13T09:00" }, "endsAt", "end after it starts"],
    [{ endsAt: "2026-12-13T08:00" }, "endsAt", "end after it starts"],
    [{ endsAt: "2027-12-13T09:00" }, "endsAt", "at most 90 days"],
  ] as const)("%j -> %s error", (input, field, message) => {
    const result = run(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[field]).toContain(message);
  });
});

test("overlapMessage names the other promo when known", () => {
  expect(overlapMessage("Gowns", { starts_at: "2026-12-12T09:00:00Z", ends_at: "2026-12-13T09:00:00Z" }, NOW)).toBe(
    "Gowns already has a promo from Sat 12 Dec, 10:00 to Sun 13 Dec, 10:00. Change the dates, or end that promo first.",
  );
  expect(overlapMessage("Gowns", null, NOW)).toContain("during part of that time");
});
