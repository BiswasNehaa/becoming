import assert from "node:assert/strict";
import { test } from "node:test";

import { calendarDateId, kolkataClock, millisecondsToRollover, shiftDate, todayId } from "../src/lib/dates";
import { lastDateIds } from "../src/lib/streaks";
import { calendarDateForBlock, entriesByTrackingDay, splitCalendarBlock, totalsByCategory, unaccountedMinutes } from "../src/lib/timeMath";

test("Kolkata midnight and 4 AM are separate boundaries", () => {
  const oneAm = new Date("2026-12-24T01:00:00+05:30");
  const beforeFour = new Date("2026-12-24T03:59:59.999+05:30");
  const four = new Date("2026-12-24T04:00:00+05:30");
  assert.deepEqual(kolkataClock(oneAm), { date: "2026-12-24", minute: 60 });
  assert.equal(calendarDateId(oneAm), "2026-12-24");
  assert.equal(todayId(oneAm), "2026-12-23");
  assert.equal(todayId(beforeFour), "2026-12-23");
  assert.equal(todayId(four), "2026-12-24");
  assert.equal(millisecondsToRollover(beforeFour, false), 1);
  assert.equal(millisecondsToRollover(oneAm, true), 23 * 60 * 60 * 1000);
  assert.deepEqual(lastDateIds(3, "2027-01-01"), ["2026-12-30", "2026-12-31", "2027-01-01"]);
  assert.equal(shiftDate("2028-03-01", -1), "2028-02-29");
});

test("4 AM splits a block for display and totals without changing the stored row", () => {
  const stored = { id: "block", date: "2026-12-24", startMin: 180, endMin: 300, categoryId: "sleep" };
  const [previous, next] = entriesByTrackingDay([stored]);
  assert.deepEqual(previous, { ...stored, date: "2026-12-23", startMin: 1620, endMin: 1680 });
  assert.deepEqual(next, { ...stored, startMin: 240 });
  assert.deepEqual(totalsByCategory([previous, next]), { sleep: 120 });
  assert.equal(unaccountedMinutes([previous, { ...previous, id: "overlap", startMin: 1640 }]), 1380);
  assert.equal(stored.startMin, 180);
  assert.equal(stored.date, "2026-12-24");
});

test("new early blocks move to the next date only if they end by 4 AM", () => {
  assert.equal(calendarDateForBlock("2026-12-23", 60, 239), "2026-12-24");
  assert.equal(calendarDateForBlock("2026-12-23", 60, 240), "2026-12-24");
  assert.equal(calendarDateForBlock("2026-12-23", 180, 241), "2026-12-23");
  assert.equal(calendarDateForBlock("2026-12-23", 180, 600), "2026-12-23");
  assert.equal(calendarDateForBlock("2026-12-23", 240, 300), "2026-12-23");
});

test("editing a block preserves the stored date when only its end time changes", () => {
  const original = { date: "2026-12-24", startMin: 180 };
  assert.equal(calendarDateForBlock("2026-12-23", 180, 600, original), "2026-12-24");
  assert.equal(calendarDateForBlock("2026-12-24", 180, 240, original), "2026-12-24");
});

test("moving an 11 PM block to 12:30 AM uses the next calendar date", () => {
  const original = { date: "2026-12-24", startMin: 23 * 60 };
  const date = calendarDateForBlock("2026-12-24", 30, 60, original);
  assert.equal(date, "2026-12-25");
  const [display] = entriesByTrackingDay([{ id: "block", date, startMin: 30, endMin: 60, categoryId: "sleep" }]);
  assert.equal(display.date, "2026-12-24");
});

test("midnight splits storage while both parts stay in the same tracking day", () => {
  const entry = { id: "first", date: "2026-12-31", startMin: 1410, endMin: 1500, categoryId: "sleep" };
  const rows = splitCalendarBlock(entry, () => "second");
  assert.deepEqual(rows, [
    { ...entry, endMin: 1440 },
    { ...entry, id: "second", date: "2027-01-01", startMin: 0, endMin: 60 },
  ]);
  const tracking = entriesByTrackingDay(rows);
  assert.deepEqual(tracking.map((row) => row.date), ["2026-12-31", "2026-12-31"]);
  assert.deepEqual(totalsByCategory(tracking), { sleep: 90 });
});

test("existing nutrition completion markers keep their original day", () => {
  const old = { id: "nutrition-auto-food-2026-12-24", categoryId: "food", date: "2026-12-24", startMin: 0, endMin: 1 };
  assert.deepEqual(entriesByTrackingDay([old]), [{ ...old, startMin: 240, endMin: 241 }]);
});
