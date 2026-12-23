import assert from "node:assert/strict";
import { test } from "node:test";

import { emptyReflection, hasReflectionContent } from "../src/lib/reflections";

test("a day counts as reflected once any answer is given, including energy alone", () => {
  const day = emptyReflection("2026-12-24");
  assert.equal(hasReflectionContent(undefined), false);
  assert.equal(hasReflectionContent(day), false);
  assert.equal(hasReflectionContent({ ...day, energy: 2 }), true);
  assert.equal(hasReflectionContent({ ...day, productivity: 4 }), true);
  assert.equal(hasReflectionContent({ ...day, checks: { read: true } }), true);
  const legacy = { id: "2026-01-01", date: "2026-01-01", mood: null, checks: {}, learned: "", improveTomorrow: "" };
  assert.equal(hasReflectionContent(legacy), false);
});
