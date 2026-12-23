import assert from "node:assert/strict";
import { test } from "node:test";

import { formatRunPace, runDetailsFrom, type ExerciseEntry } from "../src/lib/health";
import { buildPracticeDays, focusStatus } from "../src/lib/practiceActivity";
import { computeCategoryStreak, computeOverallDayStreak } from "../src/lib/streaks";
import type { TimeEntry } from "../src/lib/types";

test("pace uses the whole workout, rounds across minute boundaries, and needs positive inputs", () => {
  assert.equal(formatRunPace(30, 5), "6:00 /km");
  assert.equal(formatRunPace(20.99, 3), "7:00 /km");
  assert.equal(formatRunPace(19.5, 3), "6:30 /km");
  assert.equal(formatRunPace(30), null);
  assert.equal(formatRunPace(30, 0), null);
  assert.equal(formatRunPace(0, 5), null);
});

const practice = { id: "user-defined-id", label: " Physical Activity " };
const log = (id: string, date: string, durationMin: number, activity = "Run"): ExerciseEntry => ({
  id, date, activity, durationMin, caloriesBurned: 0,
});

test("a legacy run counts on its tracking date toward the named practice and untimed focus", () => {
  const date = "2026-12-24";
  const activity = buildPracticeDays([], [practice, { id: "run-practice", label: "Run" }], [
    log("legacy", date, 0, "Running"), log("walk", "2026-12-23", 30, "Walk"),
  ]);

  assert.deepEqual([...activity.get(practice.id)!], [[date, 0]]);
  assert.equal(activity.has("run-practice"), false);
  assert.equal(focusStatus(activity.get(practice.id)?.get(date)).done, true);
  assert.equal(focusStatus(activity.get(practice.id)?.get(date), 20).done, false);
  assert.equal(computeCategoryStreak(practice.id, activity, 30, date).current, 1);
  assert.deepEqual(computeOverallDayStreak([practice.id], activity, 90, date), { current: 1, best: 1 });
});

test("multiple runs and a manual block count as one day without double-counting the workout", () => {
  const date = "2026-12-24";
  const block: TimeEntry = { id: "same-workout", date, startMin: 480, endMin: 515, categoryId: practice.id };
  const runs = [log("morning", date, 20), log("evening", date, 25, "treadmill run")];
  const activity = buildPracticeDays([block], [practice], runs);
  assert.deepEqual(computeCategoryStreak(practice.id, activity, 30, date), {
    categoryId: practice.id, current: 1, last7Count: 1, last7Minutes: 45,
  });
  assert.equal(focusStatus(activity.get(practice.id)?.get(date), 40).done, true);
  assert.equal(buildPracticeDays([block], [practice], runs.slice(0, 1)).get(practice.id)?.get(date), 35);
  assert.equal(block.endMin, 515);
});

test("run source is optional, kept when set, and dropped when cleared", () => {
  assert.deepEqual(runDetailsFrom({ distanceKm: "5", effort: "" }, "Strava"), { distanceKm: 5, source: "Strava" });
  assert.deepEqual(runDetailsFrom({ distanceKm: "5" }, ""), { distanceKm: 5 });
  assert.equal(runDetailsFrom({}, ""), undefined);
  assert.deepEqual(runDetailsFrom({}, "Nike Run Club"), { source: "Nike Run Club" });
  assert.deepEqual(runDetailsFrom({ repeats: "abc" }, "  "), undefined);
});
