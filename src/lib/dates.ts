export const TIME_ZONE = "Asia/Kolkata";
export const DAY_START_MIN = 4 * 60;
const DAY_MS = 24 * 60 * 60 * 1000;

const clockFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function kolkataClock(now = new Date()): { date: string; minute: number } {
  const parts = Object.fromEntries(clockFormat.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

export function calendarDateId(now = new Date()): string {
  return kolkataClock(now).date;
}

function midnight(date: string): Date {
  return new Date(`${date}T00:00:00+05:30`);
}

export function shiftDate(date: string, days: number): string {
  return calendarDateId(new Date(midnight(date).getTime() + days * DAY_MS));
}

/** Whole days from one date id to another (negative if `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  const dayNumber = (date: string) => {
    const [y, m, d] = date.split("-").map(Number);
    return Date.UTC(y, m - 1, d) / DAY_MS;
  };
  return Math.round(dayNumber(to) - dayNumber(from));
}

export function dayIdAt(date: string, minute: number): string {
  return minute < DAY_START_MIN ? shiftDate(date, -1) : date;
}

/** The tracking day changes at 4 AM in Kolkata. */
export function todayId(now = new Date()): string {
  const { date, minute } = kolkataClock(now);
  return dayIdAt(date, minute);
}

export function formatDateId(date: string, options: Intl.DateTimeFormatOptions): string {
  return midnight(date).toLocaleDateString(undefined, { ...options, timeZone: TIME_ZONE });
}

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const weekdayFormat = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, weekday: "short" });

export function weekdayOfDate(date: string): number {
  return weekdays.indexOf(weekdayFormat.format(midnight(date)));
}

export function millisecondsToRollover(now: Date, calendar: boolean): number {
  const start = calendar ? 0 : DAY_START_MIN * 60_000;
  const next = midnight(calendar ? calendarDateId(now) : todayId(now)).getTime() + DAY_MS + start;
  return next - now.getTime();
}
