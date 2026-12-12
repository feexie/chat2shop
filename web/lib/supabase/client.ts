import { createBrowserClient } from "@supabase/ssr";
import { supabaseEnv } from "./env";

// Browser client for Client Components (used for photo uploads to Storage).
// It reads the same session cookies the server sets.
// Docs: https://supabase.com/docs/guides/auth/server-side/nextjs?router=app
export function createClient() {
  const { url, key } = supabaseEnv();
  return createBrowserClient(url, key);
}
