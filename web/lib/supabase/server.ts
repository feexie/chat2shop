import "server-only";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { supabaseEnv } from "./env";

// Server client for Server Components, Server Actions and Route Handlers.
// Docs: https://supabase.com/docs/guides/auth/server-side/nextjs?router=app
// Create a new client for every request; never share one across requests.
//
// Every server-side Supabase call goes through here, so this is where the
// data access layer marks itself as request-time work. supabase-js reads the
// clock (Date.now() when it checks the session's expiry in getClaims), and
// with cacheComponents and Partial Prefetching, cookies() can resolve during
// a prerender, so that read would be flagged ("blocking-prerender-current-time").
// `await io()` keeps everything after it out of every prerender; during a
// real request, in Server Actions and in Route Handlers it resolves at once.
// Docs: node_modules/next/dist/docs/app/api-reference/functions/io.md
//       node_modules/next/dist/docs/messages/blocking-prerender-current-time.md
export async function createClient() {
  await io();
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
