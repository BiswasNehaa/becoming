export type RunDetails = {
  distanceKm?: number;
  effort?: number;
  runIntervalMin?: number;
  walkIntervalMin?: number;
  repeats?: number;
  /** Where the run was recorded. Free text so a future sync can add its own values. */
  source?: string;
};

export const RUN_SOURCES = ["Nike Run Club", "Strava", "Other"] as const;

export type RunNumberField = Exclude<keyof RunDetails, "source">;

/** Build the stored run details from form text; empty fields are left out. */
export function runDetailsFrom(fields: Partial<Record<RunNumberField, string>>, source: string): RunDetails | undefined {
  const run: RunDetails = {};
  for (const [key, value] of Object.entries(fields) as [RunNumberField, string | undefined][]) {
    if (value && value.trim() !== "" && Number.isFinite(Number(value))) run[key] = Number(value);
  }
  if (source.trim()) run.source = source.trim();
  return Object.keys(run).length ? run : undefined;
}

/** One workout/activity logged for a day — calories burned is a manual
 * estimate (same trust model as food calories: you know your effort better
 * than a generic formula would), not computed from a MET table. */
export type ExerciseEntry = {
  id: string;
  date: string;
  activity: string;
  durationMin: number;
  caloriesBurned: number;
  notes?: string;
  run?: RunDetails;
};

export type ExerciseDraft = Pick<ExerciseEntry, "id" | "date" | "activity" | "durationMin" | "run">;

export const COMMON_ACTIVITIES = ["Walk", "Run", "Gym", "Yoga", "Cycling", "Swimming", "Sports"];

export function isRunActivity(activity: string): boolean {
  return /\b(?:run|running|jog|jogging)\b/i.test(activity);
}

export function formatRunPace(durationMin: number, distanceKm?: number): string | null {
  if (!Number.isFinite(durationMin) || durationMin <= 0 || !distanceKm || !Number.isFinite(distanceKm) || distanceKm <= 0) return null;
  const secondsPerKm = Math.round(durationMin * 60 / distanceKm);
  if (!Number.isFinite(secondsPerKm) || secondsPerKm === 0) return null;
  const minutes = Math.floor(secondsPerKm / 60);
  const seconds = String(secondsPerKm % 60).padStart(2, "0");
  return `${minutes}:${seconds} /km`;
}

export function totalCaloriesBurned(entries: ExerciseEntry[]): number {
  return entries.reduce((sum, e) => sum + e.caloriesBurned, 0);
}

export function totalExerciseMinutes(entries: ExerciseEntry[]): number {
  return entries.reduce((sum, e) => sum + e.durationMin, 0);
}

/** One value per day, not additive like exercise — a step count is a
 * running daily total you check/update, not a series of small events. `id`
 * is the date itself so saving today's count again just overwrites it. */
export type StepsLog = {
  id: string;
  date: string;
  steps: number;
};

export type HealthTargets = {
  /** Always "default" — same single-doc-per-user pattern as NutritionTargets. */
  id: "default";
  stepsGoal: number;
};

export const DEFAULT_HEALTH_TARGETS: HealthTargets = {
  id: "default",
  stepsGoal: 8000,
};
