import { expect, test } from "vitest";
import { loginErrorMessage } from "../lib/login-errors";

test.each([
  [{ status: 422, code: "otp_disabled" }, /not been invited/],
  [{ status: 429, code: "over_email_send_rate_limit" }, /Too many sign-in emails/],
  [{ status: 429 }, /Too many sign-in emails/],
  [{ status: 400, code: "email_address_not_authorized" }, /closed pilot/],
  [{ status: 500, code: "unexpected_failure" }, /could not send/],
  [{}, /could not send/],
])("%o -> %s", (error, message) => {
  expect(loginErrorMessage(error)).toMatch(message);
});
