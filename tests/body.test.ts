import assert from "node:assert/strict";
import { test } from "node:test";

import { daysBetween } from "../src/lib/dates";
import { bodyLogId, checkInDue, parseBodyDraft, trendPoints, upsertBodyLog, type BodyLog } from "../src/lib/body";

const today = "2026-12-24";
const draft = (fields: Partial<{ date: string; weight: string; waist: string; note: string }>) =>
  ({ date: today, weight: "", waist: "", note: "", ...fields });

test("a check-in needs at least one measurement within sensible limits", () => {
  assert.deepEqual(parseBodyDraft(draft({ weight: "61.24" }), today), { log: { id: bodyLogId(today), date: today, weightKg: 61.2 } });
  assert.deepEqual(parseBodyDraft(draft({ waist: "72", note: " after run " }), today), { log: { id: bodyLogId(today), date: today, waistCm: 72, note: "after run" } });
  assert.match((parseBodyDraft(draft({}), today) as { error: string }).error, /weight, a waist/);
  assert.match((parseBodyDraft(draft({ weight: "5" }), today) as { error: string }).error, /between 20 and 300/);
  assert.match((parseBodyDraft(draft({ waist: "abc" }), today) as { error: string }).error, /between 30 and 250/);
  assert.match((parseBodyDraft(draft({ weight: "60", date: "2026-12-25" }), today) as { error: string }).error, /today or an earlier/);
  assert.match((parseBodyDraft(draft({ weight: "60", date: "" }), today) as { error: string }).error, /Choose a date/);
});

test("saving replaces the same date and, when editing, the entry it came from", () => {
  const a: BodyLog = { id: bodyLogId("2026-12-10"), date: "2026-12-10", weightKg: 62 };
  const b: BodyLog = { id: bodyLogId("2026-12-17"), date: "2026-12-17", weightKg: 61.5 };
  const sameDay: BodyLog = { ...b, waistCm: 71 };
  assert.deepEqual(upsertBodyLog([a, b], sameDay), [a, sameDay]);
  const moved: BodyLog = { id: bodyLogId("2026-12-11"), date: "2026-12-11", weightKg: 62 };
  assert.deepEqual(upsertBodyLog([a, b], moved, a.id), [b, moved]);
});

test("the weekly nudge appears before the first check-in and after seven days", () => {
  assert.deepEqual(checkInDue([], today), { due: true, daysSince: null });
  const log = (date: string): BodyLog => ({ id: bodyLogId(date), date, weightKg: 60 });
  assert.deepEqual(checkInDue([log("2026-12-20")], today), { due: false, daysSince: 4 });
  assert.deepEqual(checkInDue([log("2026-12-10"), log("2026-12-17")], today), { due: true, daysSince: 7 });
  assert.equal(daysBetween("2026-12-28", "2027-01-03"), 6);
});

test("trend points are in date order, skip missing values, and keep the latest twelve", () => {
  const logs: BodyLog[] = Array.from({ length: 14 }, (_, i) => ({ id: `${i}`, date: `2026-10-${String(i + 1).padStart(2, "0")}`, weightKg: 60 + i, waistCm: i % 2 ? 70 : undefined }));
  const weights = trendPoints(logs.reverse(), "weightKg");
  assert.equal(weights.length, 12);
  assert.equal(weights[0].date, "2026-10-03");
  assert.equal(weights[11].value, 73);
  assert.equal(trendPoints(logs, "waistCm").length, 7);
});
