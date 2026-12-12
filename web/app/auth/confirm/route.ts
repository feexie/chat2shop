import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/routes";

// Magic-link landing page. Handles both link styles Supabase can send:
// - token_hash + type: the recommended email template for server-side auth
//   (works even when the link is opened on another device).
//   Docs: https://supabase.com/docs/guides/auth/server-side/email-based-auth-with-pkce-flow-for-ssr
// - code: Supabase's default template with the PKCE flow (same browser only).
//   Docs: https://supabase.com/docs/reference/javascript/auth-exchangecodeforsession
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;
  const code = params.get("code");

  const supabase = await createClient();
  let failed = true;

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    failed = Boolean(error);
    if (error) console.error("verifyOtp failed", { status: error.status, code: error.code });
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    failed = Boolean(error);
    if (error) console.error("exchangeCodeForSession failed", { status: error.status, code: error.code });
  }

  redirect(failed ? "/login?error=link" : next);
}
