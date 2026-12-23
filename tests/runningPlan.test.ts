import assert from "node:assert/strict";
import { test } from "node:test";

import { shiftDate, todayId } from "../src/lib/dates";
import type { ExerciseEntry } from "../src/lib/health";
import { countRunDays, DEFAULT_RUNNING_PLAN, isPlanStartDate, latestPlanStartDate, planForDate, repeatRunningPlanWeek, undoRunningPlanRepeat } from "../src/lib/runningPlan";

const start = DEFAULT_RUNNING_PLAN.startDate;
const lookup = (offset: number, repeatedWeeks: number[] = []) =>
  planForDate({ ...DEFAULT_RUNNING_PLAN, repeatedWeeks }, shiftDate(start, offset));

test("all eight program weeks use the prescribed days, intervals, and total minutes", () => {
  const days = ["walk", "run", "walk", "run", "walk", "run", "rest"];
  const weeks = [
    [1, 2, 6, 28],
    [1, 2, 8, 34],
    [2, 2, 6, 34],
    [3, 2, 5, 35],
    [4, 2, 4, 34],
    [5, 2, 4, 38],
    [7, 2, 3, 37],
    [8, 2, 3, 40],
  ];
  for (const [weekIndex, [runIntervalMin, walkIntervalMin, repeats, totalMinutes]] of weeks.entries()) {
    for (const [dayIndex, type] of days.entries()) {
      const scheduled = lookup(weekIndex * 7 + dayIndex);
      assert.equal(scheduled.type, type);
      assert("week" in scheduled);
      assert.equal(scheduled.week, weekIndex + 1);
      assert.equal(scheduled.day, dayIndex + 1);
      if (scheduled.type === "run") {
        assert.deepEqual(scheduled.intervals, { runIntervalMin, walkIntervalMin, repeats });
        assert.equal(scheduled.totalMinutes, totalMinutes);
      }
    }
  }
});

test("the day before the plan and the day after the last rest day are out of the schedule", () => {
  assert.deepEqual(lookup(-1), { type: "before-start" });
  assert.equal(lookup(55).type, "rest");
  assert.deepEqual(lookup(56), { type: "complete" });
});

test("unsupported saved dates do not crash the dashboard's schedule lookup", () => {
  for (const date of ["9999-12-31", "10000-01-01", "2026-02-30", "2026-13-01", "0000-01-01"]) {
    assert(!isPlanStartDate(date));
    assert.deepEqual(planForDate({ ...DEFAULT_RUNNING_PLAN, startDate: date }, start), { type: "invalid-start" });
  }
  assert(isPlanStartDate("2028-02-29"));
});

test("the date limit leaves room for existing repeats and rejects new repeats that would overflow", () => {
  const plan = { ...DEFAULT_RUNNING_PLAN, repeatedWeeks: [1], finalWeekStarts: ["9999-12-24"] };
  const latest = latestPlanStartDate(plan);
  const atLimit = { ...plan, startDate: latest };
  const beyondLimit = { ...plan, startDate: shiftDate(latest, 1) };
  assert.equal(planForDate(atLimit, "9999-12-30").type, "rest");
  assert.equal(planForDate(atLimit, "9999-12-31").type, "complete");
  assert.equal(planForDate(beyondLimit, start).type, "invalid-start");
  assert.strictEqual(undoRunningPlanRepeat(beyondLimit, start, []), beyondLimit);
  assert.strictEqual(repeatRunningPlanWeek(atLimit, latest), atLimit);
  assert.strictEqual(repeatRunningPlanWeek(atLimit, "9999-12-31"), atLimit);
});

test("repeating the same week once and twice shifts later weeks; removing the last repeat undoes it", () => {
  const repeats = [1, 1];
  assert.deepEqual(lookup(8, repeats.slice(0, 1)), {
    type: "run", week: 1, day: 2, repeat: 1, weekStart: "2026-12-31", nextWeekStart: "2027-01-07",
    intervals: { runIntervalMin: 1, walkIntervalMin: 2, repeats: 6 }, totalMinutes: 28,
  });
  assert.deepEqual(lookup(15, repeats), {
    type: "run", week: 1, day: 2, repeat: 2, weekStart: "2027-01-07", nextWeekStart: "2027-01-14",
    intervals: { runIntervalMin: 1, walkIntervalMin: 2, repeats: 6 }, totalMinutes: 28,
  });
  const later = lookup(22, repeats);
  assert(later.type === "run");
  assert.equal(later.week, 2);
  assert.equal(lookup(69, repeats).type, "rest");
  assert.equal(lookup(70, repeats).type, "complete");
  const undone = lookup(15, repeats.slice(0, -1));
  assert(undone.type === "run");
  assert.equal(undone.week, 2);
  assert.equal(undone.weekStart, "2027-01-07");
  assert.deepEqual(repeats, [1, 1]);
});

test("undo removes an unused repeat without moving a repeat that has started or been logged", () => {
  const plan = { ...DEFAULT_RUNNING_PLAN, repeatedWeeks: [1, 1] };
  const firstRepeat = shiftDate(start, 7);
  const secondRepeat = shiftDate(start, 14);
  const undone = undoRunningPlanRepeat(plan, shiftDate(firstRepeat, 1), []);
  assert.deepEqual(undone.repeatedWeeks, [1]);
  assert.strictEqual(undoRunningPlanRepeat(undone, shiftDate(firstRepeat, 1), []), undone);
  assert.strictEqual(undoRunningPlanRepeat(plan, firstRepeat, [
    exercise("used-first", firstRepeat, "Walk"),
    exercise("used-second", secondRepeat),
  ]), plan);
});

test("undo keeps earlier repeats when removing them would shift a later logged week", () => {
  const plan = { ...DEFAULT_RUNNING_PLAN, repeatedWeeks: [1, 2, 3] };
  const laterRepeat = exercise("logged-repeat", shiftDate(start, 22));
  const laterProgramWeek = exercise("logged-program-week", shiftDate(start, 29));
  const date = shiftDate(start, 5);
  const undone = undoRunningPlanRepeat(plan, date, [laterRepeat, laterProgramWeek]);
  assert.deepEqual(undone.repeatedWeeks, [1, 2]);
  assert.deepEqual(planForDate(undone, laterRepeat.date), planForDate(plan, laterRepeat.date));
  assert.deepEqual(planForDate(undone, laterProgramWeek.date), planForDate(plan, laterProgramWeek.date));
  assert.strictEqual(undoRunningPlanRepeat(undone, date, [laterRepeat, laterProgramWeek]), undone);
});

test("a logged restart with an independent start date does not block undoing an earlier repeat", () => {
  const restart = "2027-03-10";
  const plan = { ...DEFAULT_RUNNING_PLAN, repeatedWeeks: [1], finalWeekStarts: [restart] };
  const logged = exercise("logged-restart", shiftDate(restart, 1));
  const undone = undoRunningPlanRepeat(plan, start, [logged]);
  assert.deepEqual(undone.repeatedWeeks, []);
  assert.deepEqual(planForDate(undone, logged.date), planForDate(plan, logged.date));
});

test("Week 8 can restart long after completion without rewriting the completed part of the plan", () => {
  const restartedOn = "2027-03-10";
  const finished = planForDate(DEFAULT_RUNNING_PLAN, shiftDate(start, 55));
  const restarted = repeatRunningPlanWeek(DEFAULT_RUNNING_PLAN, restartedOn);
  assert.deepEqual(planForDate(restarted, shiftDate(start, 55)), finished);
  assert.equal(planForDate(restarted, shiftDate(restartedOn, -1)).type, "complete");
  const first = planForDate(restarted, restartedOn);
  const run = planForDate(restarted, shiftDate(restartedOn, 1));
  assert(first.type === "walk" && run.type === "run");
  assert.equal(first.week, 8);
  assert.equal(first.day, 1);
  assert.equal(first.repeat, 1);
  assert.equal(run.totalMinutes, 40);
  assert.deepEqual(undoRunningPlanRepeat(restarted, restartedOn, []).finalWeekStarts, []);
  assert.strictEqual(undoRunningPlanRepeat(restarted, restartedOn, [exercise("walk", restartedOn, "Walk")]), restarted);
  const extended = repeatRunningPlanWeek(restarted, shiftDate(restartedOn, 2));
  assert.deepEqual(extended.finalWeekStarts, [restartedOn, shiftDate(restartedOn, 7)]);
});

function exercise(id: string, date: string, activity = "Run"): ExerciseEntry {
  return { id, date, activity, durationMin: 28, caloriesBurned: 0 };
}

test("a 2 AM run counts once on the previous tracking day and stays in its plan week", () => {
  const early = todayId(new Date("2026-12-31T02:00:00+05:30"));
  assert.equal(early, "2026-12-30");
  const day = planForDate(DEFAULT_RUNNING_PLAN, early);
  assert(day.type === "rest");
  assert.equal(day.week, 1);
  assert.equal(countRunDays([
    exercise("early", early),
    exercise("same-day", early, "Running"),
    exercise("walk", start, "Walk"),
    exercise("next-week", "2026-12-31"),
    exercise("before-plan", "2026-12-23"),
  ], day), 1);
});

test("changing the start date reassigns the schedule and counts without rewriting exercise or repeats", () => {
  const plan = { ...DEFAULT_RUNNING_PLAN, repeatedWeeks: [2] };
  const date = "2026-12-27";
  const logged = [exercise("saved", "2026-12-25")];
  const before = planForDate(plan, date);
  const changed = { ...plan, startDate: "2026-12-26" };
  const after = planForDate(changed, date);
  assert(before.type === "run" && after.type === "run");
  assert.equal(before.day, 4);
  assert.equal(after.day, 2);
  assert.equal(countRunDays(logged, before), 1);
  assert.equal(countRunDays(logged, after), 0);
  assert.deepEqual(logged, [exercise("saved", "2026-12-25")]);
  assert.deepEqual(changed.repeatedWeeks, [2]);
});
