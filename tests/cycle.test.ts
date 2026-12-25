import assert from "node:assert/strict";
import { test } from "node:test";

import { cycleDayId, cycleSummary, isCycleEnabled, periodStarts, restDayDates, upsertCycleDay, type CycleDay } from "../src/lib/cycle";
import { shiftDate } from "../src/lib/dates";
import type { ExerciseEntry } from "../src/lib/health";
import { buildPracticeDays } from "../src/lib/practiceActivity";
import { DEFAULT_RUNNING_PLAN, planForDate, repeatRunningPlanWeek, undoRunningPlanRepeat } from "../src/lib/runningPlan";
import { computeCategoryStreak, computeOverallDayStreak } from "../src/lib/streaks";
import type { TimeEntry } from "../src/lib/types";

const start = DEFAULT_RUNNING_PLAN.startDate;
const day = (offset: number) => shiftDate(start, offset);
const flowDay = (date: string, flow: CycleDay["flow"] = "medium"): CycleDay => ({ id: cycleDayId(date), date, flow });

test("cycle tracking is off until turned on, and empty days are removed", () => {
  assert.equal(isCycleEnabled([]), false);
  assert.equal(isCycleEnabled([{ id: "default", enabled: true }]), true);
  const saved = upsertCycleDay([], { id: cycleDayId(day(0)), date: day(0), restDay: true, flow: undefined });
  assert.deepEqual(saved, [{ id: cycleDayId(day(0)), date: day(0), restDay: true }]);
  assert.deepEqual(upsertCycleDay(saved, { id: cycleDayId(day(0)), date: day(0), restDay: false }), []);
  assert.deepEqual(restDayDates([...saved, ...saved, flowDay(day(1))]), [day(0)]);
});

test("period starts, period day, cycle day and the next expected start", () => {
  const days = [
    flowDay("2026-10-01"), flowDay("2026-10-02"), flowDay("2026-10-03", "light"),
    flowDay("2026-10-29"), flowDay("2026-10-30"),
    flowDay("2026-11-20", "spotting"),
    flowDay("2026-11-26"), flowDay("2026-11-27"),
  ];
  assert.deepEqual(periodStarts(days), ["2026-10-01", "2026-10-29", "2026-11-26"]);
  assert.deepEqual(cycleSummary(days, "2026-11-27"), { periodDay: 2, cycleDay: 2, averageLength: 28, nextStart: "2026-12-24" });
  assert.deepEqual(cycleSummary(days, "2026-12-05"), { periodDay: null, cycleDay: 10, averageLength: 28, nextStart: "2026-12-24" });
  assert.deepEqual(cycleSummary([flowDay("2026-12-01")], "2026-12-03"), { periodDay: null, cycleDay: 3, averageLength: null, nextStart: null });
  assert.deepEqual(cycleSummary([], "2026-12-03"), { periodDay: null, cycleDay: null, averageLength: null, nextStart: null });
});

test("a rest day pauses the running plan and moves every later session back a day", () => {
  const plan = DEFAULT_RUNNING_PLAN;
  const rests = [day(1)];
  assert.deepEqual(planForDate(plan, day(1), rests), { type: "cycle-rest" });
  // Without the rest day, day(1) was the first run; now it falls on day(2).
  const moved = planForDate(plan, day(2), rests);
  assert.equal(moved.type, "run");
  assert("week" in moved);
  assert.equal(moved.day, 2);
  assert.equal(moved.weekStart, day(0));
  assert.equal(moved.nextWeekStart, day(8));
  const lastDay = planForDate(plan, day(8 * 7), rests);
  assert.equal(lastDay.type, "rest");
  assert.equal(planForDate(plan, day(8 * 7 + 1), rests).type, "complete");
  assert.equal(planForDate(plan, day(8 * 7)).type, "complete");
  // Rest days before the plan starts don't move anything.
  assert.deepEqual(planForDate(plan, day(1), [day(-3)]), planForDate(plan, day(1)));
  assert.equal(planForDate(plan, day(-1), rests).type, "before-start");
});

test("repeating and undoing a week work in paused time", () => {
  const plan = DEFAULT_RUNNING_PLAN;
  const rests = [day(1), day(2)];
  assert.equal(repeatRunningPlanWeek(plan, day(1), rests), plan);
  const repeated = repeatRunningPlanWeek(plan, day(8), rests);
  assert.deepEqual(repeated.repeatedWeeks, [1]);
  const week = planForDate(repeated, day(9), rests);
  assert("week" in week);
  assert.deepEqual([week.week, week.repeat, week.weekStart], [1, 1, day(9)]);
  const run: ExerciseEntry = { id: "r", date: day(10), activity: "Run", durationMin: 20, caloriesBurned: 0 };
  assert.equal(undoRunningPlanRepeat(repeated, day(9), [run], rests), repeated);
  assert.deepEqual(undoRunningPlanRepeat(repeated, day(9), [], rests).repeatedWeeks, []);
});

test("rest days keep streaks going without counting as active days", () => {
  const entry = (date: string): TimeEntry => ({ id: date, date, categoryId: "run", startMin: 600, durationMin: 20 } as TimeEntry);
  const ending = "2026-12-24";
  const activity = buildPracticeDays(["2026-12-20", "2026-12-21", "2026-12-23"].map(entry));
  assert.equal(computeCategoryStreak("run", activity, 30, ending).current, 1);
  const protectedDays = new Set(["2026-12-22"]);
  assert.equal(computeCategoryStreak("run", activity, 30, ending, protectedDays).current, 3);
  assert.deepEqual(computeOverallDayStreak(["run"], activity, 30, ending), { current: 1, best: 2 });
  assert.deepEqual(computeOverallDayStreak(["run"], activity, 30, ending, protectedDays), { current: 3, best: 3 });
  // Today being a rest day doesn't break or add to the streak either.
  assert.equal(computeCategoryStreak("run", activity, 30, "2026-12-24", new Set(["2026-12-22", "2026-12-24"])).current, 3);
});
