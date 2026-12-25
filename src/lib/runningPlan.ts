import { shiftDate } from "@/lib/dates";
import { isRunActivity, type ExerciseEntry } from "@/lib/health";

export type RunningPlan = {
  id: "default";
  startDate: string;
  /** Each occurrence adds one copy of that program week. Order records which repeat to undo. */
  repeatedWeeks: readonly number[];
  /** Week 8 repeats requested after the plan ended start on their requested dates or later. */
  finalWeekStarts?: readonly string[];
};

export const DEFAULT_RUNNING_PLAN: RunningPlan = {
  id: "default",
  startDate: "2026-12-24",
  repeatedWeeks: [],
};

const PROGRAM = [
  { runIntervalMin: 1, walkIntervalMin: 2, repeats: 6 },
  { runIntervalMin: 1, walkIntervalMin: 2, repeats: 8 },
  { runIntervalMin: 2, walkIntervalMin: 2, repeats: 6 },
  { runIntervalMin: 3, walkIntervalMin: 2, repeats: 5 },
  { runIntervalMin: 4, walkIntervalMin: 2, repeats: 4 },
  { runIntervalMin: 5, walkIntervalMin: 2, repeats: 4 },
  { runIntervalMin: 7, walkIntervalMin: 2, repeats: 3 },
  { runIntervalMin: 8, walkIntervalMin: 2, repeats: 3 },
] as const;

export const PLAN_WEEKS = PROGRAM.length;
export const WALK_MINUTES_BEFORE_AND_AFTER = 5;
const DAYS_PER_WEEK = 7;
const LAST_SUPPORTED_DATE = "9999-12-31";

type PlanWeek = { week: number; repeat: number; weekStart: string; nextWeekStart: string };
type PlanDay = PlanWeek & { day: number };
type RepeatSlot = { key: "repeatedWeeks" | "finalWeekStarts"; index: number };
type ScheduledWeek = PlanWeek & { intervals: (typeof PROGRAM)[number]; slot?: RepeatSlot };

export type PlanForDate =
  | { type: "invalid-start" }
  | { type: "before-start" }
  | { type: "complete" }
  | { type: "cycle-rest" }
  | (PlanDay & { type: "walk" | "rest" })
  | (PlanDay & { type: "run"; intervals: (typeof PROGRAM)[number]; totalMinutes: number });

export function latestPlanStartDate(plan: RunningPlan): string {
  const regularRepeats = plan.repeatedWeeks.filter((week) => Number.isInteger(week) && week >= 1 && week <= PLAN_WEEKS).length;
  const weeks = PLAN_WEEKS + regularRepeats + (plan.finalWeekStarts?.length ?? 0);
  return shiftDate(LAST_SUPPORTED_DATE, -weeks * DAYS_PER_WEEK);
}

export function isPlanStartDate(date: string, plan = DEFAULT_RUNNING_PLAN): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > latestPlanStartDate(plan)) return false;
  try {
    if (shiftDate(date, 0) !== date) return false;
    const starts = plan.finalWeekStarts ?? [];
    // Each restart must leave room for itself and every restart after it.
    return starts.every((start, index) =>
      /^\d{4}-\d{2}-\d{2}$/.test(start) && shiftDate(start, 0) === start
      && start <= shiftDate(LAST_SUPPORTED_DATE, -(starts.length - index) * DAYS_PER_WEEK),
    );
  } catch {
    return false;
  }
}

function* scheduledWeeks(plan: RunningPlan): Generator<ScheduledWeek> {
  let weekStart = plan.startDate;
  for (const [index, intervals] of PROGRAM.entries()) {
    const week = index + 1;
    const copies = plan.repeatedWeeks.flatMap((repeated, index) => repeated === week ? [index] : []);
    let nextWeekStart = shiftDate(weekStart, DAYS_PER_WEEK);
    yield { week, repeat: 0, weekStart, nextWeekStart, intervals };
    weekStart = nextWeekStart;
    for (const [copy, index] of copies.entries()) {
      nextWeekStart = shiftDate(weekStart, DAYS_PER_WEEK);
      yield { week, repeat: copy + 1, weekStart, nextWeekStart, intervals, slot: { key: "repeatedWeeks", index } };
      weekStart = nextWeekStart;
    }
  }

  const regularRepeats = plan.repeatedWeeks.filter((week) => week === PLAN_WEEKS).length;
  for (const [index, requestedStart] of (plan.finalWeekStarts ?? []).entries()) {
    if (requestedStart > weekStart) weekStart = requestedStart;
    const nextWeekStart = shiftDate(weekStart, DAYS_PER_WEEK);
    yield {
      week: PLAN_WEEKS, repeat: regularRepeats + index + 1, weekStart, nextWeekStart,
      intervals: PROGRAM[PLAN_WEEKS - 1], slot: { key: "finalWeekStarts", index },
    };
    weekStart = nextWeekStart;
  }
}

/*
 * Rest days (from cycle tracking) pause the plan: each one on or after the
 * start date pushes every later session back by a day. The stored plan keeps
 * its dates in "plan time", where rest days don't exist, so these helpers
 * convert between real dates and plan time at the edges.
 */
type RestDays = readonly string[];

function restDaysFor(plan: RunningPlan, restDays: RestDays): string[] {
  return [...new Set(restDays)].filter((date) => date >= plan.startDate).sort();
}

/** The plan-time date for a real date (a rest day maps to the next session). */
function toPlanDate(date: string, rests: string[]): string {
  return shiftDate(date, -rests.filter((rest) => rest < date).length);
}

/** The first real date that isn't a rest day for a plan-time date. */
function toRealDate(planDate: string, rests: string[]): string {
  let real = planDate;
  for (const rest of rests) {
    if (rest <= real) real = shiftDate(real, 1);
    else break;
  }
  return real;
}

/** Look up a tracking date without reading the clock or mutating the plan. */
export function planForDate(plan: RunningPlan, date: string, restDays: RestDays = []): PlanForDate {
  const rests = restDaysFor(plan, restDays);
  if (!rests.length || date < plan.startDate) return planForPlanDate(plan, date);
  const found = planForPlanDate(plan, toPlanDate(date, rests));
  if (!("week" in found)) return found;
  if (rests.includes(date)) return { type: "cycle-rest" };
  return { ...found, weekStart: toRealDate(found.weekStart, rests), nextWeekStart: toRealDate(found.nextWeekStart, rests) };
}

function planForPlanDate(plan: RunningPlan, date: string): PlanForDate {
  if (!isPlanStartDate(plan.startDate, plan)) return { type: "invalid-start" };
  if (date < plan.startDate) return { type: "before-start" };

  for (const { week, repeat, weekStart, nextWeekStart, intervals } of scheduledWeeks(plan)) {
    if (date < weekStart) break;
    if (date >= nextWeekStart) continue;
    let day = 1;
    while (shiftDate(weekStart, day) <= date) day++;

    const planDay = { week, repeat, weekStart, nextWeekStart, day };
    if (day === DAYS_PER_WEEK) return { ...planDay, type: "rest" };
    if (day % 2 !== 0) return { ...planDay, type: "walk" };
    const { runIntervalMin, walkIntervalMin, repeats } = intervals;
    const totalMinutes = WALK_MINUTES_BEFORE_AND_AFTER * 2 + (runIntervalMin + walkIntervalMin) * repeats;
    return { ...planDay, type: "run", intervals, totalMinutes };
  }
  return { type: "complete" };
}

export function repeatRunningPlanWeek(plan: RunningPlan, realDate: string, restDays: RestDays = []): RunningPlan {
  const rests = restDaysFor(plan, restDays);
  if (rests.includes(realDate)) return plan;
  const date = toPlanDate(realDate, rests);
  if (!isPlanStartDate(plan.startDate, plan) || date < plan.startDate) return plan;
  let next = plan;
  let appendStart = date;
  for (const week of scheduledWeeks(plan)) {
    if (date < week.weekStart) {
      // Insert into the break before the next restart; subsequent repeats
      // remain ordered and can move later, but never earlier.
      const starts = [...(plan.finalWeekStarts ?? [])];
      starts.splice(week.slot?.index ?? starts.length, 0, date);
      next = { ...plan, finalWeekStarts: starts };
      break;
    }
    if (date < week.nextWeekStart && week.slot?.key !== "finalWeekStarts") {
      next = { ...plan, repeatedWeeks: [...plan.repeatedWeeks, week.week] };
      break;
    }
    if (week.nextWeekStart > appendStart) appendStart = week.nextWeekStart;
  }
  if (next === plan) next = { ...plan, finalWeekStarts: [...(plan.finalWeekStarts ?? []), appendStart] };
  return isPlanStartDate(next.startDate, next) ? next : plan;
}

export function undoRunningPlanRepeat(plan: RunningPlan, realDate: string, loggedExercise: ExerciseEntry[], restDays: RestDays = []): RunningPlan {
  if (!isPlanStartDate(plan.startDate, plan)) return plan;
  const rests = restDaysFor(plan, restDays);
  const date = toPlanDate(realDate, rests);
  const exercise = rests.length ? loggedExercise.map((entry) => ({ ...entry, date: toPlanDate(entry.date, rests) })) : loggedExercise;
  let latest: RepeatSlot | undefined;
  let wouldShiftLoggedWeek = false;
  for (const { weekStart, nextWeekStart, slot } of [...scheduledWeeks(plan)].reverse()) {
    if (weekStart < date) break;
    wouldShiftLoggedWeek ||= exercise.some((entry) => entry.date >= weekStart && entry.date < nextWeekStart);
    if (slot && !wouldShiftLoggedWeek && (!latest || (latest.key === slot.key && slot.index > latest.index))) {
      latest = slot;
    }
    // An earlier removal cannot pull an independently scheduled restart
    // before its requested date.
    if (slot?.key === "finalWeekStarts" && weekStart === plan.finalWeekStarts?.[slot.index]) {
      wouldShiftLoggedWeek = false;
    }
  }
  if (!latest) return plan;
  const { key, index } = latest;
  return key === "repeatedWeeks"
    ? { ...plan, repeatedWeeks: plan.repeatedWeeks.filter((_, position) => position !== index) }
    : { ...plan, finalWeekStarts: plan.finalWeekStarts?.filter((_, position) => position !== index) };
}

export function countRunDays(exercise: ExerciseEntry[], { weekStart, nextWeekStart }: Pick<PlanWeek, "weekStart" | "nextWeekStart">): number {
  const dates = new Set(
    exercise.filter((entry) => entry.date >= weekStart && entry.date < nextWeekStart && isRunActivity(entry.activity))
      .map((entry) => entry.date),
  );
  return dates.size;
}
