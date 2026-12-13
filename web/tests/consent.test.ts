import { expect, test } from "vitest";
import { CONSENT_NOTICE_POINTS, CONSENT_VERSION, DATA_REQUEST_EMAIL } from "../lib/consent";

test("the data notice gives yusuf.axora@gmail.com as the contact, as version 3", () => {
  expect(DATA_REQUEST_EMAIL).toBe("yusuf.axora@gmail.com");
  expect(CONSENT_VERSION).toBe("3");
  const text = CONSENT_NOTICE_POINTS.join("\n");
  expect(text).toContain("email yusuf.axora@gmail.com.");
  expect(text).not.toContain("ecityenergy");
});

test("the version is digits only, as the database check requires", () => {
  expect(CONSENT_VERSION).toMatch(/^[0-9]+$/);
});
