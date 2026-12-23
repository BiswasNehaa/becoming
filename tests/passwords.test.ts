import assert from "node:assert/strict";
import { test } from "node:test";

import { isResetPasswordPath, MIN_PASSWORD_LENGTH, newPasswordProblem, resetPasswordRedirect } from "../src/lib/passwords";

test("reset links come back to one fixed path on the same site", () => {
  assert.equal(resetPasswordRedirect("https://example.test"), "https://example.test/reset-password");
  assert(isResetPasswordPath("/reset-password"));
  assert(isResetPasswordPath("/reset-password/"));
  assert(!isResetPasswordPath("/"));
  assert(!isResetPasswordPath("/reset-password-x"));
});

test("new passwords need a minimum length, a matching repeat and a change from the current one", () => {
  const ok = "a".repeat(MIN_PASSWORD_LENGTH);
  assert.match(newPasswordProblem("short", "short") ?? "", /at least/);
  assert.match(newPasswordProblem(ok, `${ok}x`) ?? "", /match/);
  assert.match(newPasswordProblem(ok, ok, ok) ?? "", /different/);
  assert.equal(newPasswordProblem(ok, ok), null);
  assert.equal(newPasswordProblem(ok, ok, "older-password"), null);
});
