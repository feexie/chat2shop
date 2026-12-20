// Onboarding form rules. Used by the server action (the source of truth)
// and safe to use in the browser for early feedback.

import { isIndustry, type Industry } from "@/lib/industry-templates";

export type OnboardingInput = {
  businessName: string;
  whatsapp: string;
  city: string;
  industry: string;
  consent: boolean;
};

export type OnboardingField = keyof OnboardingInput;

export type OnboardingResult =
  | { ok: true; value: { business_name: string; whatsapp_phone: string; city: string; industry: Industry } }
  | { ok: false; errors: Partial<Record<OnboardingField, string>> };

/**
 * Turn a Nigerian mobile number into the stored format 234XXXXXXXXXX
 * (international, no "+"), or return null if it is not one.
 *
 * Accepts the ways vendors usually type it: 08012345678, 8012345678,
 * 2348012345678 and +234 801 234 5678, with spaces, dashes, dots or brackets.
 * Nigerian mobile numbers start 70, 71, 80, 81, 90 or 91 after the 0 or 234.
 */
export function normalizeNigerianWhatsApp(input: string): string | null {
  const compact = input.trim().replace(/[\s\-().]/g, "");
  const digits = compact.startsWith("+") ? compact.slice(1) : compact;
  if (!/^\d+$/.test(digits)) return null;

  let national: string;
  if (digits.startsWith("234") && digits.length === 13) national = digits.slice(3);
  else if (digits.startsWith("0") && digits.length === 11) national = digits.slice(1);
  else if (digits.length === 10) national = digits;
  else return null;

  return /^[789][01]\d{8}$/.test(national) ? `234${national}` : null;
}

/** Shown by onboarding and Settings when no template is chosen. */
export const INDUSTRY_ERROR = "Choose what you sell.";

export const BUSINESS_NAME_MIN = 2;
export const BUSINESS_NAME_MAX = 80;
const CITY_MIN = 2;
const CITY_MAX = 60;

function collapse(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/**
 * The one business name rule, used by onboarding and by Settings: trimmed,
 * inner runs of spaces collapsed to one, then 2 to 80 characters.
 */
export function validateBusinessName(input: string): { ok: true; value: string } | { ok: false; error: string } {
  const value = collapse(input);
  if (value.length < BUSINESS_NAME_MIN) return { ok: false, error: "Enter your business name." };
  if (value.length > BUSINESS_NAME_MAX)
    return { ok: false, error: `Keep the business name under ${BUSINESS_NAME_MAX} characters.` };
  return { ok: true, value };
}

export function validateOnboarding(input: OnboardingInput): OnboardingResult {
  const errors: Partial<Record<OnboardingField, string>> = {};

  const name = validateBusinessName(input.businessName);
  if (!name.ok) errors.businessName = name.error;
  const businessName = name.ok ? name.value : "";

  const whatsapp = normalizeNigerianWhatsApp(input.whatsapp);
  if (!whatsapp)
    errors.whatsapp = "Enter a Nigerian mobile number, for example 0803 123 4567.";

  const city = collapse(input.city);
  if (city.length < CITY_MIN) errors.city = "Enter the city you sell from.";
  else if (city.length > CITY_MAX) errors.city = `Keep the city under ${CITY_MAX} characters.`;

  const industry = isIndustry(input.industry) ? input.industry : null;
  if (!industry) errors.industry = INDUSTRY_ERROR;

  if (!input.consent) errors.consent = "Please agree to the data notice to continue.";

  if (Object.keys(errors).length > 0 || !whatsapp || !industry) return { ok: false, errors };
  return { ok: true, value: { business_name: businessName, whatsapp_phone: whatsapp, city, industry } };
}

/** Basic email check for the sign-in form; Supabase does the real check. */
export function isPlausibleEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && value.trim().length <= 254;
}
