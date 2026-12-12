import { describe, expect, test, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

// Regression guard for the "unstable value Date.now() while prerendering"
// error: supabase-js reads the clock, so the server client must call
// `await io()` before it touches cookies or Supabase.
const calls = vi.hoisted(() => [] as string[]);
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ io: vi.fn(async () => void calls.push("io")) }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => {
    calls.push("cookies");
    return { getAll: () => [], set: () => {} };
  }),
}));
vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => {
    calls.push("createServerClient");
    return {};
  }),
}));

describe("lib/supabase/server createClient", () => {
  test("awaits io() before reading cookies or creating the client", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "sb_publishable_test");
    const { createClient } = await import("../lib/supabase/server");
    await createClient();
    expect(calls).toEqual(["io", "cookies", "createServerClient"]);
    vi.unstubAllEnvs();
  });
});

test("server code creates Supabase clients only through lib/supabase/server.ts", () => {
  // proxy.ts runs in Proxy (never prerendered) and needs request cookies.
  const allowed = new Set(["lib/supabase/server.ts", "lib/supabase/proxy.ts"]);
  const webRoot = join(__dirname, "..");
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return files(path);
      return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
    });
  const offenders = ["app", "lib", "components"]
    .flatMap((dir) => {
      try {
        return files(join(webRoot, dir));
      } catch {
        return [];
      }
    })
    .map((file) => relative(webRoot, file).split(sep).join("/"))
    .filter((rel) => !allowed.has(rel))
    .filter((rel) => /createServerClient/.test(readFileSync(join(webRoot, rel), "utf8")));
  expect(offenders).toEqual([]);
});
