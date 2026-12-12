// Route rules shared by proxy.ts, the auth callback and the pages.

/** Pages that need a signed-in user. Everything under these is protected too. */
export const PROTECTED_PREFIXES = ["/dashboard", "/onboarding"] as const;

/** Where a signed-in user goes by default. */
export const HOME_AFTER_SIGN_IN = "/dashboard";

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Return `next` only if it is a path on this site, else the default.
 * Stops open redirects such as ?next=https://evil.example or ?next=//evil.example.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return HOME_AFTER_SIGN_IN;
  }
  try {
    const parsed = new URL(next, "http://localhost");
    if (parsed.origin !== "http://localhost") return HOME_AFTER_SIGN_IN;
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return HOME_AFTER_SIGN_IN;
  }
}
