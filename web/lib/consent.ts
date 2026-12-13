// Data notice shown at onboarding (Nigeria Data Protection Act 2023).
// The vendor must tick the box before a vendors row is created; the time is
// stored in vendors.consent_at and the version in vendors.consent_version.
//
// Whenever this text changes, raise CONSENT_VERSION and note the change here
// and in the latest migration's comment. If the change is meaningful (new
// data, new use), existing vendors should be asked to agree again.
//   1: first notice (D-04)
//   2: adds the contact for data requests
//   3: data request contact changed to yusuf.axora@gmail.com (same data and
//      uses, so vendors who agreed to 2 need not agree again)

export const CONSENT_VERSION = "3";

/** Where vendors send requests for a copy or deletion of their data. */
export const DATA_REQUEST_EMAIL = "yusuf.axora@gmail.com";

export const CONSENT_NOTICE_TITLE = "How we use your data";

export const CONSENT_NOTICE_POINTS = [
  "We store your business name, WhatsApp number and city to run your sales assistant.",
  "We store your buyers' messages, orders and payment confirmations so the assistant can answer them and confirm payments.",
  "We use this data only to provide Chat2Shop. We do not sell it, and each vendor's data is kept separate.",
  "You can ask for a copy of your data, or for it to be deleted, at any time.",
  `For data requests or questions, email ${DATA_REQUEST_EMAIL}.`,
] as const;

export const CONSENT_CHECKBOX_LABEL =
  "I agree to Chat2Shop storing and using this data as described, in line with the Nigeria Data Protection Act 2023.";
