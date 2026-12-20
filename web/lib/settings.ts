// Vendor settings rules shared by the server action, the page and the tests.
// No server-only imports: safe in the browser too.

import { isIndustry, type Industry } from "@/lib/industry-templates";
import { INDUSTRY_ERROR, validateBusinessName } from "@/lib/validation/onboarding";
//
// business_hours (vendors.business_hours, jsonb) format, read by the agent's
// get_business_info tool (docs/AGENT_SPEC.md): one key per day, Nigeria time,
// 24-hour "HH:MM", closing after opening on the same day; null = closed.
//   {"mon": {"open": "09:00", "close": "19:00"}, ..., "sun": null}
// A column that is null, or in any other shape, means "not set yet".

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Day = (typeof DAYS)[number];
export const DAY_LABELS: Record<Day, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

export type DayHours = { open: string; close: string } | null;
export type BusinessHours = Record<Day, DayHours>;

export type ReplyMode = "draft" | "auto";
export const DELIVERY_NOTE_MAX = 500;
export const LOW_STOCK_MAX = 1000;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The stored jsonb as BusinessHours, or null when unset or not in the format above. */
export function parseBusinessHours(value: unknown): BusinessHours | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const hours = {} as BusinessHours;
  for (const day of DAYS) {
    const entry = record[day];
    if (entry === null) {
      hours[day] = null;
      continue;
    }
    if (!entry || typeof entry !== "object") return null;
    const { open, close } = entry as Record<string, unknown>;
    if (typeof open !== "string" || typeof close !== "string" || !TIME.test(open) || !TIME.test(close)) return null;
    if (close <= open) return null;
    hours[day] = { open, close };
  }
  return hours;
}

/** One row of the hours form. */
export type DayForm = { open: boolean; from: string; to: string };

export type SettingsValues = {
  businessName: string;
  industry: string;
  replyMode: ReplyMode;
  hours: Record<Day, DayForm>;
  deliveryNote: string;
  lowStock: string;
};

/** Shown until the vendor saves hours: Monday to Saturday, 09:00 to 18:00. */
export const SUGGESTED_HOURS: BusinessHours = {
  mon: { open: "09:00", close: "18:00" },
  tue: { open: "09:00", close: "18:00" },
  wed: { open: "09:00", close: "18:00" },
  thu: { open: "09:00", close: "18:00" },
  fri: { open: "09:00", close: "18:00" },
  sat: { open: "09:00", close: "18:00" },
  sun: null,
};

export function hoursToForm(hours: BusinessHours): Record<Day, DayForm> {
  const form = {} as Record<Day, DayForm>;
  for (const day of DAYS) {
    const entry = hours[day];
    form[day] = entry ? { open: true, from: entry.open, to: entry.close } : { open: false, from: "09:00", to: "18:00" };
  }
  return form;
}

export type VendorSettingsRow = {
  business_name: string;
  industry: string;
  reply_mode: string;
  business_hours: unknown;
  delivery_note: string | null;
  low_stock_threshold: number;
};

/** Form values from the stored row; `hoursSet` is false while hours were never saved. */
export function settingsFromRow(row: VendorSettingsRow): { values: SettingsValues; hoursSet: boolean } {
  const hours = parseBusinessHours(row.business_hours);
  return {
    hoursSet: hours !== null,
    values: {
      businessName: row.business_name,
      industry: row.industry,
      replyMode: row.reply_mode === "auto" ? "auto" : "draft",
      hours: hoursToForm(hours ?? SUGGESTED_HOURS),
      deliveryNote: row.delivery_note ?? "",
      lowStock: String(row.low_stock_threshold),
    },
  };
}

/** Field names: business_name, industry, reply_mode, open_<day> (checkbox), from_<day>, to_<day>, delivery_note, low_stock. */
export function readSettingsForm(data: FormData): SettingsValues {
  const text = (name: string) => String(data.get(name) ?? "");
  const hours = {} as Record<Day, DayForm>;
  for (const day of DAYS) {
    hours[day] = { open: data.get(`open_${day}`) === "on", from: text(`from_${day}`), to: text(`to_${day}`) };
  }
  return {
    businessName: text("business_name"),
    industry: text("industry"),
    // Anything but "draft" or "auto" is caught by validateSettings.
    replyMode: text("reply_mode") as ReplyMode,
    hours,
    deliveryNote: text("delivery_note"),
    lowStock: text("low_stock"),
  };
}

export type SettingsErrors = Partial<Record<"businessName" | "industry" | "replyMode" | "deliveryNote" | "lowStock" | `hours_${Day}`, string>>;

export type SettingsUpdate = {
  business_name: string;
  industry: Industry;
  reply_mode: ReplyMode;
  business_hours: BusinessHours;
  delivery_note: string | null;
  low_stock_threshold: number;
};

/** The columns to update, or the errors to show. Only these six columns are ever written. */
export function validateSettings(
  values: SettingsValues,
): { ok: true; update: SettingsUpdate } | { ok: false; errors: SettingsErrors } {
  const errors: SettingsErrors = {};

  const name = validateBusinessName(values.businessName);
  if (!name.ok) errors.businessName = name.error;

  const industry = isIndustry(values.industry) ? values.industry : null;
  if (!industry) errors.industry = INDUSTRY_ERROR;

  if (values.replyMode !== "draft" && values.replyMode !== "auto") errors.replyMode = "Choose how replies are sent.";

  const hours = {} as BusinessHours;
  for (const day of DAYS) {
    const row = values.hours[day];
    if (!row.open) {
      hours[day] = null;
      continue;
    }
    const from = row.from.trim();
    const to = row.to.trim();
    if (!TIME.test(from) || !TIME.test(to)) {
      errors[`hours_${day}`] = `Enter opening and closing times for ${DAY_LABELS[day]}, for example 09:00 and 18:00.`;
    } else if (to <= from) {
      errors[`hours_${day}`] = `On ${DAY_LABELS[day]}, closing time must be after opening time.`;
    } else {
      hours[day] = { open: from, close: to };
    }
  }

  const note = values.deliveryNote.trim().replace(/\r\n/g, "\n");
  if (note.length > DELIVERY_NOTE_MAX) {
    errors.deliveryNote = `Keep the delivery note under ${DELIVERY_NOTE_MAX} characters (now ${note.length}).`;
  }

  const lowStockText = values.lowStock.trim();
  const lowStock = Number(lowStockText);
  if (!/^\d+$/.test(lowStockText) || lowStock > LOW_STOCK_MAX) {
    errors.lowStock = `Enter a whole number from 0 to ${LOW_STOCK_MAX}.`;
  }

  if (Object.keys(errors).length > 0 || !industry) return { ok: false, errors };
  return {
    ok: true,
    update: {
      business_name: name.ok ? name.value : "",
      industry,
      reply_mode: values.replyMode,
      business_hours: hours,
      delivery_note: note === "" ? null : note,
      low_stock_threshold: lowStock,
    },
  };
}

export type ConnectionStatus = "not_connected" | "pending" | "connected" | "disconnected" | "error";

export const CONNECTION_LABELS: Record<ConnectionStatus, string> = {
  not_connected: "Not connected",
  pending: "Pending",
  connected: "Connected",
  disconnected: "Disconnected",
  error: "Needs attention",
};
