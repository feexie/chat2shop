import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { supabaseEnv } from "./env";

// Server client for Server Components, Server Actions and Route Handlers.
// Docs: https://supabase.com/docs/guides/auth/server-side/nextjs?router=app
// Create a new client for every request; never share one across requests.
export async function createClient() {
  const cookieStore = await cookies();
  const { url, key } = supabaseEnv();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Server Components cannot set cookies. That is fine: proxy.ts
          // refreshes the session on every request.
        }
      },
    },
  });
}
