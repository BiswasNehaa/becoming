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
export const LATEST_PLAN_START_DATE = "9999-12-31";
const DAYS_PER_WEEK = 7;

type PlanWeek = { week: number; repeat: number; weekStart: string; nextWeekStart: string };
type PlanDay = PlanWeek & { day: number };
type RepeatSlot = { key: "repeatedWeeks" | "finalWeekStarts"; index: number };
type ScheduledWeek = PlanWeek & { intervals: (typeof PROGRAM)[number]; slot?: RepeatSlot };

export type PlanForDate =
  | { type: "invalid-start" }
  | { type: "before-start" }
  | { type: "complete" }
  | (PlanDay & { type: "walk" | "rest" })
  | (PlanDay & { type: "run"; intervals: (typeof PROGRAM)[number]; totalMinutes: number });

export function isPlanStartDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  try {
    return shiftDate(date, 0) === date;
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

/** Look up a tracking date without reading the clock or mutating the plan. */
export function planForDate(plan: RunningPlan, date: string): PlanForDate {
  if (!isPlanStartDate(plan.startDate)) return { type: "invalid-start" };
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

export function repeatRunningPlanWeek(plan: RunningPlan, date: string): RunningPlan {
  if (!isPlanStartDate(plan.startDate) || date < plan.startDate) return plan;
  let appendStart = date;
  for (const week of scheduledWeeks(plan)) {
    if (date < week.weekStart) {
      // Insert into the break before the next restart; subsequent repeats
      // remain ordered and can move later, but never earlier.
      const starts = [...(plan.finalWeekStarts ?? [])];
      starts.splice(week.slot?.index ?? starts.length, 0, date);
      return { ...plan, finalWeekStarts: starts };
    }
    if (date < week.nextWeekStart && week.slot?.key !== "finalWeekStarts") {
      return { ...plan, repeatedWeeks: [...plan.repeatedWeeks, week.week] };
    }
    if (week.nextWeekStart > appendStart) appendStart = week.nextWeekStart;
  }
  return { ...plan, finalWeekStarts: [...(plan.finalWeekStarts ?? []), appendStart] };
}

export function undoRunningPlanRepeat(plan: RunningPlan, date: string, exercise: ExerciseEntry[]): RunningPlan {
  if (!isPlanStartDate(plan.startDate)) return plan;
  let latest: RepeatSlot | undefined;
  for (const { weekStart, nextWeekStart, slot } of scheduledWeeks(plan)) {
    if (!slot || weekStart < date || exercise.some((entry) => entry.date >= weekStart && entry.date < nextWeekStart)) continue;
    if (slot.key === "finalWeekStarts" || !latest || (latest.key === slot.key && slot.index > latest.index)) {
      latest = slot;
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
