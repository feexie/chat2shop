// Data notice shown at onboarding (Nigeria Data Protection Act 2023).
// The vendor must tick the box before a vendors row is created; the time is
// stored in vendors.consent_at. If this text changes in a meaningful way,
// existing vendors should be asked to agree again.

export const CONSENT_NOTICE_TITLE = "How we use your data";

export const CONSENT_NOTICE_POINTS = [
  "We store your business name, WhatsApp number and city to run your sales assistant.",
  "We store your buyers' messages, orders and payment confirmations so the assistant can answer them and confirm payments.",
  "We use this data only to provide Chat2Shop. We do not sell it, and each vendor's data is kept separate.",
  "You can ask for a copy of your data, or for it to be deleted, at any time.",
] as const;

export const CONSENT_CHECKBOX_LABEL =
  "I agree to Chat2Shop storing and using this data as described, in line with the Nigeria Data Protection Act 2023.";
