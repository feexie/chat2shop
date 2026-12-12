"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/routes";
import { isPlausibleEmail } from "@/lib/validation/onboarding";
import { loginErrorMessage } from "@/lib/login-errors";

export type LoginState =
  | { status: "idle" }
  | { status: "sent"; email: string }
  | { status: "error"; message: string; email: string };

// Sends a magic link with Supabase Auth.
// Docs: https://supabase.com/docs/guides/auth/auth-email-passwordless
export async function sendMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const next = safeNextPath(String(formData.get("next") ?? ""));

  if (!isPlausibleEmail(email)) {
    return { status: "error", message: "Enter a valid email address.", email };
  }

  // The link must come back to the site the vendor is using (localhost now,
  // the Vercel URL later). Supabase only accepts URLs in its Redirect URLs list.
  const requestHeaders = await headers();
  const origin =
    requestHeaders.get("origin") ??
    `${requestHeaders.get("x-forwarded-proto") ?? "http"}://${requestHeaders.get("host")}`;

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(next)}`,
      // Invite-only: only users Yusuf has invited (or created) in Supabase
      // can get a link. See supabase/README.md "Inviting a vendor".
      shouldCreateUser: false,
    },
  });

  if (error) {
    // Never log the email address itself (NDPA): status code only.
    console.error("signInWithOtp failed", { status: error.status, code: error.code });
    const message = loginErrorMessage(error);
    return { status: "error", message, email };
  }

  return { status: "sent", email };
}
