import { describe, expect, test } from "vitest";
import cases from "../../docs/money_cases.json";
import { dealPriceKobo, formatNaira, koboToNairaInput, parseNairaToKobo } from "../lib/money";

// Shared cases: api/app/money.py must pass the same file.
describe("formatNaira (shared cases)", () => {
  test.each(cases.format_naira)("$kobo kobo -> $expected ($note)", ({ kobo, expected }) => {
    expect(formatNaira(kobo)).toBe(expected);
  });

  test.each(cases.format_naira_invalid)("rejects $kobo ($note)", ({ kobo }) => {
    expect(() => formatNaira(kobo)).toThrow(RangeError);
  });
});

describe("dealPriceKobo (shared cases)", () => {
  test.each(cases.deal_price_kobo)(
    "$price_kobo at $discount_pct% -> $expected ($note)",
    ({ price_kobo, discount_pct, expected }) => {
      expect(dealPriceKobo(price_kobo, discount_pct)).toBe(expected);
    },
  );

  test.each(cases.deal_price_kobo_invalid)(
    "rejects $price_kobo at $discount_pct% ($note)",
    ({ price_kobo, discount_pct }) => {
      expect(() => dealPriceKobo(price_kobo, discount_pct)).toThrow(RangeError);
    },
  );
});

describe("parseNairaToKobo (shared cases)", () => {
  test.each(cases.parse_naira)("$input -> $expected ($note)", ({ input, expected }) => {
    expect(parseNairaToKobo(input)).toBe(expected);
  });

  test.each(cases.parse_naira_invalid)("rejects $input ($note)", ({ input }) => {
    expect(parseNairaToKobo(input)).toBeNull();
  });

  test("round-trips with formatNaira", () => {
    for (const kobo of [0, 1, 50, 2400000, 2400050, 123456789]) {
      expect(parseNairaToKobo(formatNaira(kobo))).toBe(kobo);
    }
  });
});

describe("koboToNairaInput", () => {
  test.each([
    [0, "0"],
    [1, "0.01"],
    [50, "0.50"],
    [2400000, "24000"],
    [2400050, "24000.50"],
    [999999999999900, "9999999999999"],
  ])("%i -> %s", (kobo, expected) => expect(koboToNairaInput(kobo)).toBe(expected));

  test("round-trips through parseNairaToKobo", () => {
    for (const kobo of [1, 99, 100, 12345, 2400050, 5_000_000_000]) {
      expect(parseNairaToKobo(koboToNairaInput(kobo))).toBe(kobo);
    }
  });

  test.each([-1, 1.5, NaN])("rejects %s", (kobo) => {
    expect(() => koboToNairaInput(kobo)).toThrow(RangeError);
  });
});

// Inputs JSON cannot hold.
describe("non-finite inputs", () => {
  test.each([NaN, Infinity, -Infinity])("formatNaira rejects %s", (value) => {
    expect(() => formatNaira(value)).toThrow(RangeError);
  });

  test.each([NaN, Infinity])("dealPriceKobo rejects %s as price or discount", (value) => {
    expect(() => dealPriceKobo(value, 10)).toThrow(RangeError);
    expect(() => dealPriceKobo(2400000, value)).toThrow(RangeError);
  });
});

// Properties that must hold for every price and discount, not just the listed ones.
describe("dealPriceKobo properties", () => {
  const prices = [1, 99, 100, 101, 5000, 14000, 99999, 250000, 2400000, 1234567, 987654321];

  test("for 1 to 90% off: whole kobo, above zero, below the price (unless 1 kobo)", () => {
    for (const price of prices) {
      for (let pct = 1; pct <= 90; pct++) {
        const deal = dealPriceKobo(price, pct);
        expect(Number.isSafeInteger(deal)).toBe(true);
        expect(deal).toBeGreaterThanOrEqual(1);
        if (price > 1) expect(deal).toBeLessThan(price);
      }
    }
  });

  test("from ₦500 up (90% off still leaves ₦50), the result is always a multiple of ₦50", () => {
    for (const price of [50000, 99900, 100000, 250000, 1234500, 2400000, 7999900, 5000000000]) {
      for (let pct = 1; pct <= 90; pct++) {
        expect(dealPriceKobo(price, pct) % 5000).toBe(0);
      }
    }
  });

  test("never above the exact discounted price, and less than ₦50 below it", () => {
    for (const price of prices.filter((p) => p >= 100)) {
      for (let pct = 1; pct <= 90; pct++) {
        const deal = BigInt(dealPriceKobo(price, pct)) * 100n;
        const exact = BigInt(price) * BigInt(100 - pct); // exact price x 100
        expect(deal <= exact).toBe(true);
        expect(exact - deal < 5000n * 100n).toBe(true);
      }
    }
  });

  test("a bigger discount never gives a higher price", () => {
    for (const price of prices) {
      let previous = dealPriceKobo(price, 0);
      for (let pct = 1; pct <= 90; pct++) {
        const deal = dealPriceKobo(price, pct);
        expect(deal).toBeLessThanOrEqual(previous);
        previous = deal;
      }
    }
  });
});
