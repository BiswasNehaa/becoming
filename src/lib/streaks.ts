import { shiftDate, todayId } from "@/lib/dates";
import { buildPracticeDays, type PracticeDays } from "@/lib/practiceActivity";
import type { TimeEntry } from "@/lib/types";

/** Last `count` date ids, oldest first, ending today. */
export function lastDateIds(count: number, ending = todayId()): string[] {
  return Array.from({ length: count }, (_, i) => shiftDate(ending, i - count + 1));
}

export type CategoryStreak = {
  categoryId: string;
  /** Consecutive days logged, walking back from today (today doesn't break
   * the streak if it's simply not logged yet — the day isn't over). */
  current: number;
  /** How many of the last 7 days (today inclusive) have an entry. */
  last7Count: number;
  /** Total minutes logged for this category in the last 7 days. */
  last7Minutes: number;
};

/** Days that neither extend nor break a streak (cycle rest days). */
export type ProtectedDays = ReadonlySet<string>;
const NO_PROTECTED_DAYS: ProtectedDays = new Set();

/** Count back from the end: active days add one, protected days are skipped, anything else stops. */
function currentRun(days: string[], isActive: (date: string) => boolean, protectedDays: ProtectedDays): number {
  let idx = days.length - 1;
  if (idx >= 0 && !isActive(days[idx])) idx--; // today isn't over yet, so it can't break the streak
  let current = 0;
  for (; idx >= 0; idx--) {
    if (isActive(days[idx])) current++;
    else if (!protectedDays.has(days[idx])) break;
  }
  return current;
}

export function computeCategoryStreak(
  categoryId: string,
  activity: PracticeDays,
  lookbackDays = 30,
  ending = todayId(),
  protectedDays: ProtectedDays = NO_PROTECTED_DAYS,
): CategoryStreak {
  const days = lastDateIds(lookbackDays, ending);
  const minutesByDate = activity.get(categoryId);
  const current = currentRun(days, (date) => !!minutesByDate?.has(date), protectedDays);

  const last7 = days.slice(-7);
  const last7Count = last7.filter((d) => minutesByDate?.has(d)).length;
  const last7Minutes = last7.reduce((sum, d) => sum + (minutesByDate?.get(d) ?? 0), 0);

  return { categoryId, current, last7Count, last7Minutes };
}

/** Streak across several category ids at once — folds them into one id so
 * the single-category logic above can be reused unchanged. */
export function computeGroupStreak(ids: string[], entries: TimeEntry[], protectedDays: ProtectedDays = NO_PROTECTED_DAYS): CategoryStreak {
  const set = new Set(ids);
  const grouped = entries.filter((entry) => set.has(entry.categoryId)).map((entry) => ({ ...entry, categoryId: "group" }));
  return computeCategoryStreak("group", buildPracticeDays(grouped), undefined, undefined, protectedDays);
}

/** Consecutive-day counts of "at least one of these practices happened" —
 * an overall-consistency streak rather than any single practice's. `best`
 * is the longest such run within the lookback window, not just the
 * current one. */
export function computeOverallDayStreak(
  practiceIds: string[],
  activity: PracticeDays,
  lookbackDays = 90,
  ending = todayId(),
  protectedDays: ProtectedDays = NO_PROTECTED_DAYS,
): { current: number; best: number } {
  const days = lastDateIds(lookbackDays, ending);
  const activeDates = new Set<string>();
  for (const id of practiceIds) {
    for (const date of activity.get(id)?.keys() ?? []) activeDates.add(date);
  }
  const current = currentRun(days, (date) => activeDates.has(date), protectedDays);

  let best = 0;
  let run = 0;
  for (const day of days) {
    if (activeDates.has(day)) {
      run++;
      best = Math.max(best, run);
    } else if (!protectedDays.has(day)) {
      run = 0;
    }
  }

  return { current, best: Math.max(best, current) };
}
