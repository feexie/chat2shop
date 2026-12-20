import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  DAYS,
  SUGGESTED_HOURS,
  hoursToForm,
  parseBusinessHours,
  readSettingsForm,
  settingsFromRow,
  validateSettings,
  type SettingsValues,
} from "../lib/settings";
import { validateOnboarding } from "../lib/validation/onboarding";

const week = {
  mon: { open: "09:00", close: "19:00" },
  tue: { open: "09:00", close: "19:00" },
  wed: { open: "09:00", close: "19:00" },
  thu: { open: "09:00", close: "19:00" },
  fri: { open: "09:00", close: "19:00" },
  sat: { open: "10:00", close: "16:00" },
  sun: null,
};

describe("parseBusinessHours", () => {
  test("reads the stored format", () => {
    expect(parseBusinessHours(week)).toEqual(week);
  });
  test.each([
    ["null", null],
    ["the old seed shape", { mon_sat: "09:00-19:00", sun: "closed" }],
    ["a missing day", { ...week, sun: undefined }],
    ["a bad time", { ...week, mon: { open: "9am", close: "19:00" } }],
    ["closing before opening", { ...week, mon: { open: "19:00", close: "09:00" } }],
    ["an array", []],
  ])("treats %s as not set", (_name, value) => {
    expect(parseBusinessHours(value)).toBeNull();
  });
});

describe("settingsFromRow", () => {
  test("a new vendor (column defaults) shows draft, suggested hours not yet saved, threshold 2", () => {
    const { values, hoursSet } = settingsFromRow({
      business_name: "Calabar Kitchen",
      industry: "other",
      reply_mode: "draft",
      business_hours: null,
      delivery_note: null,
      low_stock_threshold: 2,
    });
    expect(hoursSet).toBe(false);
    expect(values.replyMode).toBe("draft");
    expect(values.hours).toEqual(hoursToForm(SUGGESTED_HOURS));
    expect(values.deliveryNote).toBe("");
    expect(values.lowStock).toBe("2");
    expect(values.businessName).toBe("Calabar Kitchen");
  });
  test("saved values come back as they were", () => {
    const { values, hoursSet } = settingsFromRow({
      business_name: "Calabar Kitchen",
      industry: "other",
      reply_mode: "auto",
      business_hours: week,
      delivery_note: "Abuja 1 to 2 days.",
      low_stock_threshold: 5,
    });
    expect(hoursSet).toBe(true);
    expect(values.replyMode).toBe("auto");
    expect(values.hours.sat).toEqual({ open: true, from: "10:00", to: "16:00" });
    expect(values.hours.sun.open).toBe(false);
  });
});

function form(overrides: Record<string, string | null> = {}) {
  const data = new FormData();
  const base: Record<string, string> = { business_name: "  Calabar   Kitchen ", industry: "other", reply_mode: "auto", delivery_note: "  Abuja 1 to 2 days.\r\nElsewhere 3 to 5.  ", low_stock: "3" };
  for (const day of DAYS) {
    if (day !== "sun") base[`open_${day}`] = "on";
    base[`from_${day}`] = "09:00";
    base[`to_${day}`] = "18:00";
  }
  for (const [k, v] of Object.entries({ ...base, ...overrides })) if (v !== null) data.set(k, v);
  return data;
}

describe("validateSettings", () => {
  test("a valid form becomes exactly the six columns", () => {
    const result = validateSettings(readSettingsForm(form()));
    expect(result).toEqual({
      ok: true,
      update: {
        business_name: "Calabar Kitchen",
        industry: "other",
        reply_mode: "auto",
        business_hours: { ...Object.fromEntries(DAYS.map((d) => [d, { open: "09:00", close: "18:00" }])), sun: null },
        delivery_note: "Abuja 1 to 2 days.\nElsewhere 3 to 5.",
        low_stock_threshold: 3,
      },
    });
  });
  test("closed days ignore their (even broken) times; an empty note is stored as null", () => {
    const result = validateSettings(readSettingsForm(form({ from_sun: "", to_sun: "nonsense", delivery_note: "   " })));
    expect(result.ok && result.update.business_hours.sun).toBeNull();
    expect(result.ok && result.update.delivery_note).toBeNull();
  });
  test.each([
    [{ business_name: null }, "businessName", "Enter your business name."],
    [{ business_name: "   " }, "businessName", "Enter your business name."],
    [{ business_name: " K " }, "businessName", "Enter your business name."],
    [{ business_name: "x".repeat(81) }, "businessName", "under 80 characters"],
    [{ reply_mode: null }, "replyMode", "Choose how replies are sent."],
    [{ reply_mode: "always" }, "replyMode", "Choose how replies are sent."],
    [{ to_mon: "09:00" }, "hours_mon", "On Monday, closing time must be after opening time."],
    [{ from_tue: "" }, "hours_tue", "Enter opening and closing times for Tuesday"],
    [{ from_wed: "24:00" }, "hours_wed", "Enter opening and closing times for Wednesday"],
    [{ delivery_note: "x".repeat(501) }, "deliveryNote", "under 500 characters (now 501)"],
    [{ low_stock: "-1" }, "lowStock", "from 0 to 1000"],
    [{ low_stock: "2.5" }, "lowStock", "from 0 to 1000"],
    [{ low_stock: "1001" }, "lowStock", "from 0 to 1000"],
    [{ low_stock: "" }, "lowStock", "from 0 to 1000"],
  ] as const)("%j -> %s", (overrides, field, message) => {
    const result = validateSettings(readSettingsForm(form(overrides)));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[field as keyof typeof result.errors]).toContain(message);
  });
  test("business names of 2 and 80 characters (after trimming) are allowed", () => {
    for (const name of ["  KK  ", "x".repeat(80), ` ${"y".repeat(80)}\t`]) {
      const result = validateSettings(readSettingsForm(form({ business_name: name })));
      expect(result.ok && result.update.business_name).toBe(name.trim());
    }
  });
  test("the business name follows the same rule as onboarding", () => {
    for (const name of ["", "A", "Calabar  Kitchen", "x".repeat(81)]) {
      const settings = validateSettings(readSettingsForm(form({ business_name: name })));
      const onboarding = validateOnboarding({ businessName: name, whatsapp: "08031234567", city: "Kano", industry: "other", consent: true });
      expect(settings.ok).toBe(onboarding.ok);
      if (settings.ok && onboarding.ok) expect(settings.update.business_name).toBe(onboarding.value.business_name);
    }
  });
  test("threshold 0 and 1000 are allowed", () => {
    for (const low_stock of ["0", "1000"]) {
      expect(validateSettings(readSettingsForm(form({ low_stock }))).ok).toBe(true);
    }
  });
});

test("readSettingsForm reads unticked days as closed", () => {
  const values: SettingsValues = readSettingsForm(form());
  expect(values.hours.sun).toEqual({ open: false, from: "09:00", to: "18:00" });
  expect(values.hours.mon.open).toBe(true);
});

test("the seed's demo vendor hours are in the stored format", () => {
  const seed = readFileSync(join(__dirname, "..", "..", "supabase", "seed.sql"), "utf8");
  const literal = seed.match(/'(\{"mon": \{[\s\S]*?"sun": [^}]*\})'/)?.[1];
  expect(literal).toBeDefined();
  expect(parseBusinessHours(JSON.parse(literal!))).not.toBeNull();
});
