import assert from "node:assert/strict";
import { test } from "node:test";

import { isNap, mergeOverlappingSleep, replaceSleepSession, sleepBlocks, sleepDuration, sleepOverlaps, sleepSessions, sleepSummary } from "../src/lib/sleep";
import { entriesByTrackingDay } from "../src/lib/timeMath";
import type { TimeEntry } from "../src/lib/types";

const wakeDay = "2026-12-24";

function blocks(id: string, date: string, bedtime: number, wakeTime: number) {
  const result = sleepBlocks(id, date, bedtime, wakeTime, "");
  assert(result.blocks);
  return result.blocks;
}

test("overnight and same-morning sleep both measure seven hours", () => {
  assert.equal(sleepDuration(23 * 60 + 30, 6 * 60 + 30), 420);
  assert.equal(sleepDuration(3 * 60, 10 * 60), 420);
});

test("bedtime before midnight creates two physical blocks credited to the wake day", () => {
  const entries = blocks("night", wakeDay, 1410, 390);
  assert.deepEqual(entries.map(({ date, startMin, endMin }) => [date, startMin, endMin]), [
    ["2026-12-23", 1410, 1440], [wakeDay, 0, 390],
  ]);
  assert(entries.every((entry) => entry.sleep?.groupId === "night"));
  assert.deepEqual(entriesByTrackingDay(entries, true).map(({ date }) => date), [wakeDay, wakeDay]);
  assert.deepEqual(entriesByTrackingDay(entries).map(({ date }) => date), ["2026-12-23", "2026-12-23", wakeDay]);
});

test("03:00 starts on the wake calendar date; an early wake still follows the 4 AM cutoff", () => {
  const [morning] = blocks("morning", wakeDay, 180, 600);
  assert.equal(morning.date, wakeDay);
  const early = blocks("early", wakeDay, 1380, 180);
  assert.deepEqual(early.map(({ date }) => date), [wakeDay, "2026-12-25"]);
  assert.equal(sleepSessions(early)[0].wakeDay, wakeDay);
  assert(early.every((entry) => entry.sleep?.wakeDay === wakeDay));
  const atFour = blocks("at-four", wakeDay, 1380, 240);
  assert.deepEqual(atFour.map(({ date }) => date), ["2026-12-23", wakeDay]);
  assert.equal(sleepSessions(atFour)[0].wakeDay, wakeDay);
});

test("the night window includes 6 PM and ends at noon; naps and missing days don't enter the average", () => {
  assert.equal(isNap(719), false);
  assert.equal(isNap(720), true);
  assert.equal(isNap(1079), true);
  assert.equal(isNap(1080), false);
  const sessions = sleepSessions([
    ...blocks("nap", wakeDay, 720, 780),
    ...blocks("night", wakeDay, 1410, 390),
    ...blocks("earlier-night", "2026-12-21", 1380, 480),
    ...blocks("older-than-week", "2026-12-17", 1380, 540),
    ...blocks("nap-only-day", "2026-12-23", 840, 900),
  ]);
  assert.deepEqual(sleepSummary(sessions, wakeDay), { nightMinutes: 420, averageMinutes: 480 });
  assert.equal(sleepSummary(sessions, "2026-12-23").nightMinutes, null);
  assert.deepEqual(sleepSummary(sessions.filter(({ nap }) => nap), wakeDay), { nightMinutes: null, averageMinutes: null });
});

test("editing across 4 AM replaces the entire group, and deleting leaves other time blocks untouched", () => {
  const other: TimeEntry = { id: "work", date: wakeDay, startMin: 600, endMin: 630, categoryId: "work" };
  const nap = blocks("nap", wakeDay, 780, 840);
  const oldEntries = [other, ...nap, ...blocks("night", wakeDay, 1380, 390)];
  const shiftedNight = blocks("night", wakeDay, 1350, 180);
  const shifted = replaceSleepSession(oldEntries, "night", shiftedNight);
  assert.deepEqual(shifted, [other, ...nap, ...shiftedNight]);
  assert.deepEqual(sleepSessions(shifted).find(({ id }) => id === "night")?.blocks.map(({ date }) => date), [wakeDay, "2026-12-25"]);
  const morning = blocks("night", wakeDay, 180, 600);
  assert.deepEqual(replaceSleepSession(shifted, "night", morning), [other, ...nap, ...morning]);
  assert.deepEqual(replaceSleepSession(shifted, "night", []), [other, ...nap]);
});

test("overlap checks ignore the current sleep group and detect overlaps across midnight", () => {
  const existing = blocks("first", wakeDay, 1380, 360);
  const proposed = blocks("second", wakeDay, 180, 600);
  assert.deepEqual(sleepOverlaps(existing, "second", proposed), existing.slice(1));
  assert.deepEqual(sleepOverlaps(existing, "first", existing), []);
  assert.deepEqual(sleepOverlaps(existing, "later", blocks("later", wakeDay, 360, 600)), []);
});

test("equal times and more than 16 hours are rejected", () => {
  assert.match(sleepBlocks("equal", wakeDay, 60, 60, "").error ?? "", /different/);
  assert.match(sleepBlocks("too-long", wakeDay, 600, 599, "").error ?? "", /16 hours/);
  assert(sleepBlocks("exact-limit", wakeDay, 1080, 600, "").blocks);
});

test("overlapping and nested nights count elapsed minutes once without merging their records", () => {
  const entries = [
    ...blocks("first", wakeDay, 360, 420),
    ...blocks("second", wakeDay, 390, 480),
    ...blocks("nested", wakeDay, 400, 410),
    ...blocks("other-day", "2026-12-23", 360, 420),
    ...blocks("nap", wakeDay, 780, 840),
  ];
  const sessions = sleepSessions(entries);
  assert.equal(sessions.length, 5);
  assert.deepEqual(sleepSummary(sessions, wakeDay), { nightMinutes: 120, averageMinutes: 90 });
});

test("overlapping midnight splits are deduplicated by their actual calendar date", () => {
  const sessions = sleepSessions([
    ...blocks("first", wakeDay, 1380, 360),
    ...blocks("second", wakeDay, 1410, 390),
  ]);
  assert.deepEqual(sleepSummary(sessions, wakeDay), { nightMinutes: 450, averageMinutes: 450 });
});

test("older midnight-split sleep blocks form one session and edit or delete together", () => {
  const legacy: TimeEntry[] = [
    { id: "early", date: wakeDay, startMin: 0, endMin: 390, categoryId: "sleep" },
    { id: "other", date: wakeDay, startMin: 720, endMin: 780, categoryId: "work" },
    { id: "late", date: "2026-12-23", startMin: 1410, endMin: 1440, categoryId: "sleep", note: "Rest" },
  ];
  const [session] = sleepSessions(legacy);
  assert.equal(sleepSessions(legacy).length, 1);
  assert.equal(session.id, "late");
  assert.equal(session.wakeDay, wakeDay);
  assert.equal(session.minutes, 420);
  assert.equal(session.nap, false);
  assert.equal(session.note, "Rest");
  assert.deepEqual(sleepOverlaps(legacy, "late", blocks("late", wakeDay, 180, 600)), []);
  assert.deepEqual(replaceSleepSession(legacy, "late", []), [legacy[1]]);
  assert.deepEqual(replaceSleepSession(legacy, "late", blocks("late", wakeDay, 180, 600)).map(({ id }) => id), ["other", "late"]);
  assert(legacy.every((entry) => !entry.sleep));
});

test("dashboard totals count overlapping linked sleep once and leave other entries alone", () => {
  const other: TimeEntry = { id: "work", date: wakeDay, startMin: 600, endMin: 660, categoryId: "work" };
  const merged = mergeOverlappingSleep([other, ...blocks("first", wakeDay, 360, 420), ...blocks("second", wakeDay, 390, 480)]);
  const sleepMinutes = merged.filter((entry) => entry.categoryId === "sleep").reduce((sum, entry) => sum + entry.endMin - entry.startMin, 0);
  assert.equal(sleepMinutes, 120);
  assert.deepEqual(merged.find(({ id }) => id === "work"), other);
  const separate = mergeOverlappingSleep([...blocks("a", wakeDay, 1380, 360), ...blocks("b", "2026-12-25", 1380, 360)]);
  assert.equal(separate.length, 4);
});
