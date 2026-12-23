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

export function computeCategoryStreak(categoryId: string, activity: PracticeDays, lookbackDays = 30, ending = todayId()): CategoryStreak {
  const days = lastDateIds(lookbackDays, ending);
  const today = days[days.length - 1];

  const minutesByDate = activity.get(categoryId);

  let idx = days.length - 1;
  if (days[idx] === today && !minutesByDate?.has(today)) {
    idx--; // today not logged yet — don't count it as a break
  }
  let current = 0;
  for (; idx >= 0; idx--) {
    if (minutesByDate?.has(days[idx])) current++;
    else break;
  }

  const last7 = days.slice(-7);
  const last7Count = last7.filter((d) => minutesByDate?.has(d)).length;
  const last7Minutes = last7.reduce((sum, d) => sum + (minutesByDate?.get(d) ?? 0), 0);

  return { categoryId, current, last7Count, last7Minutes };
}

/** Streak across several category ids at once — folds them into one id so
 * the single-category logic above can be reused unchanged. */
export function computeGroupStreak(ids: string[], entries: TimeEntry[]): CategoryStreak {
  const set = new Set(ids);
  const grouped = entries.filter((entry) => set.has(entry.categoryId)).map((entry) => ({ ...entry, categoryId: "group" }));
  return computeCategoryStreak("group", buildPracticeDays(grouped));
}

/** Consecutive-day counts of "at least one of these practices happened" —
 * an overall-consistency streak rather than any single practice's. `best`
 * is the longest such run within the lookback window, not just the
 * current one. */
export function computeOverallDayStreak(practiceIds: string[], activity: PracticeDays, lookbackDays = 90, ending = todayId()): { current: number; best: number } {
  const days = lastDateIds(lookbackDays, ending);
  const today = days[days.length - 1];
  const activeDates = new Set<string>();
  for (const id of practiceIds) {
    for (const date of activity.get(id)?.keys() ?? []) activeDates.add(date);
  }

  let idx = days.length - 1;
  if (days[idx] === today && !activeDates.has(today)) idx--;
  let current = 0;
  for (; idx >= 0; idx--) {
    if (activeDates.has(days[idx])) current++;
    else break;
  }

  let best = 0;
  let run = 0;
  for (const day of days) {
    if (activeDates.has(day)) {
      run++;
      best = Math.max(best, run);
    } else {
      run = 0;
    }
  }

  return { current, best: Math.max(best, current) };
}
