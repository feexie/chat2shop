import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  INDUSTRIES,
  INDUSTRY_TEMPLATES,
  PRICE_MODES,
  PRICE_PERIODS,
  parseTemplate,
  templateFor,
} from "@/lib/industry-templates";
import cars from "@/lib/industry-templates/cars.json";
import property from "@/lib/industry-templates/property.json";

describe("the templates", () => {
  test("there is exactly one per industry, with unique ids", () => {
    const ids = INDUSTRY_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...INDUSTRIES].sort());
  });

  test.each(INDUSTRY_TEMPLATES.map((t) => [t.id, t] as const))("%s validates, with valid price defaults", (id, t) => {
    expect(parseTemplate(JSON.parse(JSON.stringify(t)))).toEqual(t);
    expect(templateFor(id)).toBe(t);
    for (const source of [t, ...(t.listing_types ?? [])]) {
      expect(PRICE_MODES).toContain(source.default_price_mode);
      if (source.default_price_mode === "per_period") expect(PRICE_PERIODS).toContain(source.default_price_period);
      else expect(source.default_price_period).toBeNull();
    }
  });

  test("no template contains an amount of money", () => {
    expect(JSON.stringify(INDUSTRY_TEMPLATES)).not.toMatch(/₦|NGN|naira/i);
  });

  test("retail and food, other: fixed price, not negotiable; retail needs one photo", () => {
    const t = templateFor("retail_food");
    for (const { default_price_mode, default_negotiable } of [t, templateFor("other")]) {
      expect([default_price_mode, default_negotiable]).toEqual(["fixed", false]);
    }
    expect(t.photo_guidance.recommended_count).toBe(1);
  });

  test("cars: fixed and negotiable, 6 photos", () => {
    const t = templateFor("cars");
    expect([t.default_price_mode, t.default_negotiable]).toEqual(["fixed", true]);
    expect(t.photo_guidance.recommended_count).toBe(6);
    expect(t.suggested_detail_labels).toEqual([
      "Year", "Make", "Model", "Mileage", "Transmission", "Fuel", "Condition", "Colour",
    ]);
  });

  test("property: sale is fixed, rent is per year, both negotiable, 8 photos", () => {
    const t = templateFor("property");
    expect(t.photo_guidance.recommended_count).toBe(8);
    expect([t.default_price_mode, t.default_negotiable]).toEqual(["fixed", true]);
    expect(t.listing_types?.map((l) => [l.id, l.default_price_mode, l.default_price_period, l.default_negotiable])).toEqual([
      ["sale", "fixed", null, true],
      ["rent", "per_period", "year", true],
    ]);
  });

  test.each(["cars", "property"] as const)("%s: the AI makes no ownership claims and hands over viewings", (id) => {
    const rules = templateFor(id).ai_rules.join("\n");
    expect(rules).toMatch(/never state ownership, title status or accident history.*unless the vendor entered it as a detail/i);
    expect(rules).toMatch(/viewing.*inspection.*go to the vendor/i);
    expect(rules).toMatch(/negotiation goes to the vendor/i);
  });
});

describe("parseTemplate rejects", () => {
  test.each<[string, unknown, RegExp]>([
    ["something that is not an object", null, /not an object/],
    ["an unknown id", { ...cars, id: "boats" }, /unknown id/],
    ["the old asking mode", { ...cars, default_price_mode: "asking" }, /unknown default_price_mode/],
    ["a missing default_negotiable", { ...cars, default_negotiable: undefined }, /default_negotiable/],
    ["negotiable with on_request", { ...cars, default_price_mode: "on_request" }, /cannot be negotiable/],
    ["per_period without a period", { ...cars, default_price_mode: "per_period" }, /needs a default_price_period/],
    ["a period with another mode", { ...cars, default_price_period: "year" }, /default_price_period null/],
    ["11 recommended photos", { ...cars, photo_guidance: { recommended_count: 11, shots: ["Front"] } }, /recommended_count/],
    ["a repeated label", { ...cars, suggested_detail_labels: ["Year", "year"] }, /repeated/],
    ["a label over 40 characters", { ...cars, suggested_detail_labels: ["x".repeat(41)] }, /longer than 40/],
    ["no AI rules", { ...cars, ai_rules: [] }, /ai_rules/],
    ["a label with no Excel column", { ...cars, excel_columns: cars.excel_columns.filter((c) => c !== "Year") }, /missing "Year"/],
    ["an unknown Excel column", { ...cars, excel_columns: [...cars.excel_columns, "Milage"] }, /"Milage"/],
    [
      "a listing type with a bad price mode",
      { ...property, listing_types: [{ ...property.listing_types[0], default_price_mode: "haggle" }] },
      /listing type sale/,
    ],
  ])("%s", (_name, raw, message) => {
    expect(() => parseTemplate(raw)).toThrow(message);
  });
});

test("industries, price modes and periods match the checks in migration 007", () => {
  const sql = readFileSync(join(__dirname, "../../supabase/migrations/007_industry_photos_details.sql"), "utf8");
  const allowed = (column: string) =>
    [...(new RegExp(`check \\(${column} in \\(([^)]*)\\)`).exec(sql)?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]);
  expect(allowed("industry")).toEqual([...INDUSTRIES]);
  expect(allowed("price_mode")).toEqual([...PRICE_MODES]);
  expect(allowed("price_period")).toEqual([...PRICE_PERIODS]);
});
