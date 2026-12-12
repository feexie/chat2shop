// Supabase settings for web/. NEXT_PUBLIC_* values are inlined at build time,
// so they must be read with their full literal names.
// NEXT_PUBLIC_SUPABASE_ANON_KEY holds the project's publishable key
// (sb_publishable_...), which Supabase accepts in place of the legacy anon key.
// Never put the service role key in web/.

export function supabaseEnv(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in web/.env.local",
    );
  }
  return { url, key };
}
