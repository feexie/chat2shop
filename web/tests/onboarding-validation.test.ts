import { describe, expect, test } from "vitest";
import {
  isPlausibleEmail,
  normalizeNigerianWhatsApp,
  validateOnboarding,
} from "../lib/validation/onboarding";

describe("normalizeNigerianWhatsApp", () => {
  test.each([
    ["08031234567", "2348031234567"],
    ["0803 123 4567", "2348031234567"],
    ["0803-123-4567", "2348031234567"],
    ["(0803) 123.4567", "2348031234567"],
    ["8031234567", "2348031234567"],
    ["2348031234567", "2348031234567"],
    ["+2348031234567", "2348031234567"],
    ["+234 803 123 4567", "2348031234567"],
    ["  07012345678 ", "2347012345678"],
    ["09161234567", "2349161234567"],
    ["08121234567", "2348121234567"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeNigerianWhatsApp(input)).toBe(expected);
  });

  test.each([
    ["", "empty"],
    ["0803123456", "too short"],
    ["080312345678", "too long"],
    ["01234567890", "landline-style prefix"],
    ["06031234567", "not a mobile prefix"],
    ["+4407911123456", "UK number"],
    ["+1 202 555 0143", "US number"],
    ["0803abc4567", "letters"],
    ["++2348031234567", "double plus"],
    ["2340803123456", "234 followed by the trunk 0"],
  ])("rejects %s (%s)", (input) => {
    expect(normalizeNigerianWhatsApp(input)).toBeNull();
  });

  test("output always matches the database check ^234[0-9]{10}$", () => {
    for (const input of ["08031234567", "+234 701 234 5678", "9011234567"]) {
      expect(normalizeNigerianWhatsApp(input)).toMatch(/^234[0-9]{10}$/);
    }
  });
});

describe("validateOnboarding", () => {
  const good = {
    businessName: "  Amaka   Couture ",
    whatsapp: "0803 123 4567",
    city: " Abuja ",
    industry: "cars",
    consent: true,
  };

  test("valid input is cleaned for the database", () => {
    expect(validateOnboarding(good)).toEqual({
      ok: true,
      value: { business_name: "Amaka Couture", whatsapp_phone: "2348031234567", city: "Abuja", industry: "cars" },
    });
  });

  test("consent is required", () => {
    const result = validateOnboarding({ ...good, consent: false });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors)).toEqual(["consent"]);
  });

  test("every field reports its own error", () => {
    const result = validateOnboarding({ businessName: " ", whatsapp: "123", city: "", industry: "", consent: false });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(["businessName", "city", "consent", "industry", "whatsapp"]);
    }
  });

  test("overlong names and cities are rejected", () => {
    const result = validateOnboarding({ ...good, businessName: "x".repeat(81), city: "y".repeat(61) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(["businessName", "city"]);
  });
});

describe("isPlausibleEmail", () => {
  test.each(["amaka@example.com", " vendor.shop@mail.co.ng "])("accepts %s", (email) => {
    expect(isPlausibleEmail(email)).toBe(true);
  });
  test.each(["", "amaka", "amaka@", "@example.com", "a b@example.com", "amaka@example"])(
    "rejects %s",
    (email) => {
      expect(isPlausibleEmail(email)).toBe(false);
    },
  );
});
