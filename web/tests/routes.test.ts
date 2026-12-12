import { describe, expect, test } from "vitest";
import { HOME_AFTER_SIGN_IN, isProtectedPath, safeNextPath } from "../lib/routes";

describe("isProtectedPath", () => {
  test.each(["/dashboard", "/dashboard/products", "/onboarding", "/onboarding/step"])(
    "%s needs sign-in",
    (path) => expect(isProtectedPath(path)).toBe(true),
  );
  test.each(["/", "/login", "/auth/confirm", "/dashboardx", "/onboarding-help"])(
    "%s is public",
    (path) => expect(isProtectedPath(path)).toBe(false),
  );
});

describe("safeNextPath", () => {
  test.each([
    ["/dashboard", "/dashboard"],
    ["/onboarding", "/onboarding"],
    ["/dashboard/products?page=2#top", "/dashboard/products?page=2#top"],
  ])("keeps %s", (input, expected) => expect(safeNextPath(input)).toBe(expected));

  test.each([
    [null],
    [undefined],
    [""],
    ["dashboard"],
    ["https://evil.example/dashboard"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["javascript:alert(1)"],
  ])("falls back to the dashboard for %s", (input) => {
    expect(safeNextPath(input)).toBe(HOME_AFTER_SIGN_IN);
  });
});
