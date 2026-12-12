// Plain-English messages for Supabase signInWithOtp errors.
// Docs: https://supabase.com/docs/guides/auth/debugging/error-codes

export function loginErrorMessage(error: { status?: number; code?: string }): string {
  if (error.status === 429 || error.code === "over_email_send_rate_limit") {
    return "Too many sign-in emails were sent. Wait a while, then try again.";
  }
  // Invite-only: Supabase answers 422 otp_disabled ("Signups not allowed for otp")
  // for an email that has no account.
  if (error.code === "otp_disabled") {
    return "This email has not been invited yet. Check the spelling, or ask Chat2Shop for an invite.";
  }
  // Supabase's built-in email only sends to the project's team members, at
  // most 2 emails an hour, until custom SMTP is set up.
  // Docs: https://supabase.com/docs/guides/auth/auth-smtp
  if (error.code === "email_address_not_authorized") {
    return "We cannot send sign-in emails to this address yet. Chat2Shop is in a closed pilot.";
  }
  return "We could not send the sign-in link. Please try again.";
}
