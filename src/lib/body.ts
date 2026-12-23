/** Weight and waist check-ins, roughly weekly. Both values are optional per
 * entry, and there is at most one entry per date. */
export type BodyLog = {
  id: string;
  date: string;
  weightKg?: number;
  waistCm?: number;
  note?: string;
};

export type BodyMetric = "weightKg" | "waistCm";

export const BODY_LIMITS: Record<BodyMetric, { min: number; max: number; label: string; unit: string }> = {
  weightKg: { min: 20, max: 300, label: "Weight", unit: "kg" },
  waistCm: { min: 30, max: 250, label: "Waist", unit: "cm" },
};

export const CHECK_IN_EVERY_DAYS = 7;

export function bodyLogId(date: string): string {
  return `body-${date}`;
}

export type BodyDraft = { date: string; weight: string; waist: string; note: string };

/** Turn form text into a log, or explain what to fix. */
export function parseBodyDraft(draft: BodyDraft, today: string): { log: BodyLog } | { error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return { error: "Choose a date." };
  if (draft.date > today) return { error: "Choose today or an earlier date." };
  const log: BodyLog = { id: bodyLogId(draft.date), date: draft.date };
  for (const [metric, text] of [["weightKg", draft.weight], ["waistCm", draft.waist]] as const) {
    if (text.trim() === "") continue;
    const value = Number(text);
    const { min, max, label, unit } = BODY_LIMITS[metric];
    if (!Number.isFinite(value) || value < min || value > max) return { error: `${label} should be between ${min} and ${max} ${unit}.` };
    log[metric] = Math.round(value * 10) / 10;
  }
  if (log.weightKg === undefined && log.waistCm === undefined) return { error: "Enter a weight, a waist measurement, or both." };
  if (draft.note.trim()) log.note = draft.note.trim();
  return { log };
}

/** Save `log`, replacing any entry for the same date and, when editing, the entry it came from. */
export function upsertBodyLog(logs: BodyLog[], log: BodyLog, replacingId?: string): BodyLog[] {
  return [...logs.filter((item) => item.id !== log.id && item.id !== replacingId), log];
}

function dayNumber(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
}

export function daysBetween(from: string, to: string): number {
  return Math.round(dayNumber(to) - dayNumber(from));
}

/** A gentle nudge once a week has passed since the last check-in, or before the first one. */
export function checkInDue(logs: BodyLog[], today: string): { due: boolean; daysSince: number | null } {
  const past = logs.filter((log) => log.date <= today).map((log) => log.date).sort();
  if (!past.length) return { due: true, daysSince: null };
  const daysSince = daysBetween(past[past.length - 1], today);
  return { due: daysSince >= CHECK_IN_EVERY_DAYS, daysSince };
}

export function trendPoints(logs: BodyLog[], metric: BodyMetric, limit = 12): { date: string; value: number }[] {
  return logs
    .flatMap((log) => (typeof log[metric] === "number" && Number.isFinite(log[metric]) ? [{ date: log.date, value: log[metric] as number }] : []))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-limit);
}
