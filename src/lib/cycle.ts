import { daysBetween, shiftDate } from "@/lib/dates";

/** Turned on per account; when off, logged days are kept but have no effect. */
export type CycleSettings = { id: "default"; enabled: boolean };

export const FLOWS = [
  { id: "spotting", label: "Spotting" },
  { id: "light", label: "Light" },
  { id: "medium", label: "Medium" },
  { id: "heavy", label: "Heavy" },
] as const;

export type Flow = (typeof FLOWS)[number]["id"];

/** One logged day. A period day has a flow; a rest day pauses the running
 * plan and doesn't break streaks. A day can be either or both. */
export type CycleDay = {
  id: string;
  date: string;
  flow?: Flow;
  restDay?: boolean;
};

export function cycleDayId(date: string): string {
  return `cycle-${date}`;
}

export function isCycleEnabled(settings: CycleSettings[]): boolean {
  return settings.find((item) => item.id === "default")?.enabled === true;
}

/** Save the day, or remove it when nothing is left on it. */
export function upsertCycleDay(days: CycleDay[], day: CycleDay): CycleDay[] {
  const rest = days.filter((item) => item.id !== day.id);
  const cleaned: CycleDay = { id: day.id, date: day.date };
  if (day.flow) cleaned.flow = day.flow;
  if (day.restDay) cleaned.restDay = true;
  return cleaned.flow || cleaned.restDay ? [...rest, cleaned] : rest;
}

export function restDayDates(days: CycleDay[]): string[] {
  return [...new Set(days.filter((day) => day.restDay).map((day) => day.date))].sort();
}

/** First day of each period: a flow day whose previous day had no flow. Spotting alone doesn't start one. */
export function periodStarts(days: CycleDay[]): string[] {
  const flowDates = new Set(days.filter((day) => day.flow && day.flow !== "spotting").map((day) => day.date));
  return [...flowDates].filter((date) => !flowDates.has(shiftDate(date, -1))).sort();
}

export type CycleSummary = {
  /** Day of the current period, if today is a flow day. */
  periodDay: number | null;
  /** Day of the current cycle, counted from the latest period start. */
  cycleDay: number | null;
  /** Average of the most recent cycle lengths (up to 6), if there are any. */
  averageLength: number | null;
  /** Estimated next start, from the average. */
  nextStart: string | null;
};

export function cycleSummary(days: CycleDay[], today: string): CycleSummary {
  const starts = periodStarts(days).filter((date) => date <= today);
  const latest = starts.at(-1) ?? null;
  const lengths = starts.slice(1).map((start, i) => daysBetween(starts[i], start)).filter((length) => length >= 15 && length <= 60).slice(-6);
  const averageLength = lengths.length ? Math.round(lengths.reduce((sum, n) => sum + n, 0) / lengths.length) : null;

  const flowDates = new Set(days.filter((day) => day.flow && day.flow !== "spotting").map((day) => day.date));
  let periodDay: number | null = null;
  if (flowDates.has(today)) {
    periodDay = 1;
    while (flowDates.has(shiftDate(today, -periodDay))) periodDay++;
  }

  return {
    periodDay,
    cycleDay: latest ? daysBetween(latest, today) + 1 : null,
    averageLength,
    nextStart: latest && averageLength ? shiftDate(latest, averageLength) : null,
  };
}
