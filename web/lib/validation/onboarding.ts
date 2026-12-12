// Onboarding form rules. Used by the server action (the source of truth)
// and safe to use in the browser for early feedback.

export type OnboardingInput = {
  businessName: string;
  whatsapp: string;
  city: string;
  consent: boolean;
};

export type OnboardingField = keyof OnboardingInput;

export type OnboardingResult =
  | { ok: true; value: { business_name: string; whatsapp_phone: string; city: string } }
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

const NAME_MIN = 2;
const NAME_MAX = 80;
const CITY_MIN = 2;
const CITY_MAX = 60;

function collapse(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function validateOnboarding(input: OnboardingInput): OnboardingResult {
  const errors: Partial<Record<OnboardingField, string>> = {};

  const businessName = collapse(input.businessName);
  if (businessName.length < NAME_MIN) errors.businessName = "Enter your business name.";
  else if (businessName.length > NAME_MAX)
    errors.businessName = `Keep the business name under ${NAME_MAX} characters.`;

  const whatsapp = normalizeNigerianWhatsApp(input.whatsapp);
  if (!whatsapp)
    errors.whatsapp = "Enter a Nigerian mobile number, for example 0803 123 4567.";

  const city = collapse(input.city);
  if (city.length < CITY_MIN) errors.city = "Enter the city you sell from.";
  else if (city.length > CITY_MAX) errors.city = `Keep the city under ${CITY_MAX} characters.`;

  if (!input.consent) errors.consent = "Please agree to the data notice to continue.";

  if (Object.keys(errors).length > 0 || !whatsapp) return { ok: false, errors };
  return { ok: true, value: { business_name: businessName, whatsapp_phone: whatsapp, city } };
}

/** Basic email check for the sign-in form; Supabase does the real check. */
export function isPlausibleEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && value.trim().length <= 254;
}
