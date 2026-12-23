import { applyCollectionChanges } from "@/lib/collectionChanges";
import { dayIdAt, shiftDate } from "@/lib/dates";
import { lastDateIds } from "@/lib/streaks";
import { calendarDateForBlock, MINUTES_IN_DAY, rangesOverlap, splitCalendarBlock } from "@/lib/timeMath";
import type { TimeEntry } from "@/lib/types";

export type SleepSession = {
  id: string;
  wakeDay: string;
  bedtime: number;
  wakeTime: number;
  minutes: number;
  nap: boolean;
  note?: string;
  blocks: TimeEntry[];
};

export function isNap(bedtime: number): boolean {
  return bedtime >= 12 * 60 && bedtime < 18 * 60;
}

export function sleepDuration(bedtime: number, wakeTime: number): number {
  return (wakeTime - bedtime + MINUTES_IN_DAY) % MINUTES_IN_DAY;
}

export function sleepBlocks(id: string, wakeDay: string, bedtime: number, wakeTime: number, note: string) {
  const minutes = sleepDuration(bedtime, wakeTime);
  if (!minutes) return { error: "Wake-up time must be different from bedtime." } as const;
  if (minutes > 16 * 60) return { error: "A sleep entry can’t be longer than 16 hours." } as const;

  const wakeDate = calendarDateForBlock(wakeDay, wakeTime, wakeTime);
  const date = bedtime > wakeTime ? shiftDate(wakeDate, -1) : wakeDate;
  return {
    blocks: splitCalendarBlock({
      id, date, startMin: bedtime, endMin: bedtime + minutes, categoryId: "sleep",
      note: note.trim() || undefined, sleep: { groupId: id, wakeDay },
    }, () => `${id}:after-midnight`),
  } as const;
}

export function sleepSessions(entries: TimeEntry[]): SleepSession[] {
  const groups = new Map<string, TimeEntry[]>();
  for (const entry of entries) {
    if (entry.categoryId !== "sleep") continue;
    const id = entry.sleep?.groupId ?? entry.id;
    const group = groups.get(id);
    if (group) group.push(entry);
    else groups.set(id, [entry]);
  }
  const legacy = entries.filter((entry) => entry.categoryId === "sleep" && !entry.sleep)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin || a.id.localeCompare(b.id));
  for (const first of legacy) {
    if (!groups.has(first.id)) continue;
    const group = groups.get(first.id)!;
    let last = first;
    while (last.endMin === MINUTES_IN_DAY) {
      const nextDate = shiftDate(last.date, 1);
      const candidates = legacy.filter((entry) => entry.date === nextDate && entry.startMin === 0);
      const preceding = legacy.filter((entry) => entry.date === last.date && entry.endMin === MINUTES_IN_DAY);
      // Ambiguous overlapping legacy rows must not be silently merged.
      if (candidates.length !== 1 || preceding.length !== 1 || !groups.has(candidates[0].id)) break;
      last = candidates[0];
      group.push(last);
      groups.delete(last.id);
    }
  }
  return Array.from(groups, ([id, blocks]) => {
    blocks.sort((a, b) => a.date.localeCompare(b.date) || a.startMin - b.startMin);
    const first = blocks[0];
    const last = blocks[blocks.length - 1];
    return {
      id, wakeDay: first.sleep?.wakeDay ?? dayIdAt(last.date, last.endMin),
      bedtime: first.startMin, wakeTime: last.endMin % MINUTES_IN_DAY,
      minutes: blocks.reduce((total, block) => total + block.endMin - block.startMin, 0),
      nap: isNap(first.startMin), note: [...new Set(blocks.flatMap((block) => block.note ? [block.note] : []))].join("\n") || undefined, blocks,
    };
  }).sort((a, b) => a.bedtime - b.bedtime);
}

export function sleepOverlaps(entries: TimeEntry[], id: string, blocks: TimeEntry[]): TimeEntry[] {
  const ownIds = new Set(sleepSessions(entries).find((session) => session.id === id)?.blocks.map((block) => block.id));
  return entries.filter((entry) => entry.categoryId === "sleep" && !ownIds.has(entry.id)
    && blocks.some((block) => entry.date === block.date && rangesOverlap(entry.startMin, entry.endMin, block.startMin, block.endMin)));
}

export function replaceSleepSession(entries: TimeEntry[], id: string, blocks: TimeEntry[]): TimeEntry[] {
  const retainedIds = new Set(blocks.map((block) => block.id));
  const removedIds = (sleepSessions(entries).find((session) => session.id === id)?.blocks ?? [])
    .filter((entry) => !retainedIds.has(entry.id)).map((entry) => entry.id);
  return applyCollectionChanges(entries, { upserts: blocks, removedIds });
}

/** Count elapsed night minutes once, while preserving every stored entry. */
export function nightMinutesByDay(sessions: SleepSession[]): Map<string, number> {
  const days = new Map<string, Map<string, TimeEntry[]>>();
  for (const session of sessions) {
    if (session.nap) continue;
    const dates = days.get(session.wakeDay) ?? new Map<string, TimeEntry[]>();
    days.set(session.wakeDay, dates);
    for (const block of session.blocks) {
      const entries = dates.get(block.date) ?? [];
      entries.push(block);
      dates.set(block.date, entries);
    }
  }
  return new Map(Array.from(days, ([day, dates]) => {
    let minutes = 0;
    for (const entries of dates.values()) {
      let end = 0;
      for (const block of [...entries].sort((a, b) => a.startMin - b.startMin)) {
        minutes += Math.max(0, block.endMin - Math.max(end, block.startMin));
        end = Math.max(end, block.endMin);
      }
    }
    return [day, minutes];
  }));
}

/** For totals only: merge linked sleep blocks that overlap on the same wake
 * day and calendar date, so shared minutes are counted once. Stored rows and
 * timelines are unaffected. */
export function mergeOverlappingSleep(entries: TimeEntry[]): TimeEntry[] {
  const groups = new Map<string, TimeEntry[]>();
  const others: TimeEntry[] = [];
  for (const entry of entries) {
    if (entry.categoryId !== "sleep" || !entry.sleep) {
      others.push(entry);
      continue;
    }
    const key = `${entry.sleep.wakeDay}|${entry.date}`;
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  const merged: TimeEntry[] = [];
  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => a.startMin - b.startMin);
    let current: TimeEntry = sorted[0];
    for (const block of sorted.slice(1)) {
      if (block.startMin <= current.endMin) {
        current = { ...current, endMin: Math.max(current.endMin, block.endMin) };
      } else {
        merged.push(current);
        current = block;
      }
    }
    merged.push(current);
  }
  return [...others, ...merged];
}

export function sleepSummary(sessions: SleepSession[], wakeDay: string) {
  const nights = nightMinutesByDay(sessions);
  const logged = lastDateIds(7, wakeDay).flatMap((date) => nights.has(date) ? [nights.get(date)!] : []);
  return {
    nightMinutes: nights.get(wakeDay) ?? null,
    averageMinutes: logged.length ? logged.reduce((a, b) => a + b, 0) / logged.length : null,
  };
}
