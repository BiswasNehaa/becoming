import { isRunActivity, type ExerciseEntry } from "@/lib/health";
import type { Practice } from "@/lib/practices";
import { formatDuration } from "@/lib/timeMath";
import type { TimeEntry } from "@/lib/types";

/** Category id → tracking date → credited minutes. A date can be logged
 * without minutes, for example when a run was recorded with no duration. */
export type PracticeDays = ReadonlyMap<string, ReadonlyMap<string, number>>;

export function buildPracticeDays(
  entries: TimeEntry[],
  practices: Pick<Practice, "id" | "label">[] = [],
  exercise: ExerciseEntry[] = [],
): PracticeDays {
  const daysByCategory = new Map<string, Map<string, number>>();
  for (const entry of entries) {
    const days = daysByCategory.get(entry.categoryId) ?? new Map<string, number>();
    days.set(entry.date, (days.get(entry.date) ?? 0) + Math.max(0, entry.endMin - entry.startMin));
    daysByCategory.set(entry.categoryId, days);
  }

  const physicalActivity = practices.filter((practice) => practice.label.trim().toLowerCase() === "physical activity");
  if (!physicalActivity.length) return daysByCategory;

  const runDays = new Map<string, number>();
  for (const entry of exercise) {
    if (!isRunActivity(entry.activity)) continue;
    const minutes = Number.isFinite(entry.durationMin) ? Math.max(0, entry.durationMin) : 0;
    runDays.set(entry.date, (runDays.get(entry.date) ?? 0) + minutes);
  }

  for (const practice of physicalActivity) {
    const days = daysByCategory.get(practice.id) ?? new Map<string, number>();
    for (const [date, minutes] of runDays) {
      // Runs have no clock times to match against a manual block. Credit
      // the higher daily total so the same workout isn't counted twice.
      days.set(date, Math.max(days.get(date) ?? 0, minutes));
    }
    daysByCategory.set(practice.id, days);
  }
  return daysByCategory;
}

export function focusStatus(minutes: number | undefined, targetMinutes?: number) {
  if (!targetMinutes) {
    const done = minutes !== undefined;
    return done ? { done, label: "logged", tone: "text-[var(--sage)]" } : { done, label: "not started", tone: "text-muted-foreground" };
  }
  if (minutes === undefined) return { done: false, label: "not started", tone: "text-muted-foreground" };
  if (minutes >= targetMinutes) return { done: true, label: "complete", tone: "text-[var(--sage)]" };
  return { done: false, label: `${formatDuration(targetMinutes - minutes)} to go`, tone: "text-[var(--amber)]" };
}
