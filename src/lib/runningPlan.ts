import { shiftDate } from "@/lib/dates";
import { isRunActivity, type ExerciseEntry } from "@/lib/health";

export type RunningPlan = {
  id: "default";
  startDate: string;
  /** Each occurrence adds one copy of that program week. Order records which repeat to undo. */
  repeatedWeeks: readonly number[];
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

/** Look up a tracking date without reading the clock or mutating the plan. */
export function planForDate(plan: RunningPlan, date: string): PlanForDate {
  if (!isPlanStartDate(plan.startDate)) return { type: "invalid-start" };
  if (date < plan.startDate) return { type: "before-start" };

  let weekStart = plan.startDate;
  for (const [index, intervals] of PROGRAM.entries()) {
    const week = index + 1;
    const copies = plan.repeatedWeeks.filter((repeated) => repeated === week).length;
    for (let repeat = 0; repeat <= copies; repeat++) {
      const nextWeekStart = shiftDate(weekStart, DAYS_PER_WEEK);
      if (date < nextWeekStart) {
        let day = 1;
        while (shiftDate(weekStart, day) <= date) day++;

        const planDay = { week, repeat, weekStart, nextWeekStart, day };
        if (day === DAYS_PER_WEEK) return { ...planDay, type: "rest" };
        if (day % 2 !== 0) return { ...planDay, type: "walk" };
        const { runIntervalMin, walkIntervalMin, repeats } = intervals;
        const totalMinutes = WALK_MINUTES_BEFORE_AND_AFTER * 2 + (runIntervalMin + walkIntervalMin) * repeats;
        return { ...planDay, type: "run", intervals, totalMinutes };
      }
      weekStart = nextWeekStart;
    }
  }
  return { type: "complete" };
}

export function countRunDays(exercise: ExerciseEntry[], { weekStart, nextWeekStart }: Pick<PlanWeek, "weekStart" | "nextWeekStart">): number {
  const dates = new Set(
    exercise.filter((entry) => entry.date >= weekStart && entry.date < nextWeekStart && isRunActivity(entry.activity))
      .map((entry) => entry.date),
  );
  return dates.size;
}
