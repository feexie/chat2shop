import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

// Next.js 16 Proxy (formerly Middleware): node_modules/next/dist/docs/app/getting-started/proxy.md
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Every route except Next.js internals and static files.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
