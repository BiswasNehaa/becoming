import { shiftDate, todayId } from "@/lib/dates";
import { loadCollection, writeCollection } from "@/lib/store";
import type { TimeEntry } from "@/lib/types";

const RETENTION_DAYS = 60;

/** Date-stamped daily logs only — practices/books/learning topics aren't
 * per-day records themselves (only their point-in-time values, like
 * currentPage, are "current"), so they're never touched here. */
export const PRUNABLE_COLLECTIONS = ["time_entries", "food_entries", "water_entries", "reading_sessions", "steps_logs", "exercise_entries", "reflections"] as const;

export type PrunableCollection = (typeof PRUNABLE_COLLECTIONS)[number];

type DatedRecord = Pick<TimeEntry, "id" | "date" | "sleep">;

export function cutoffDate(): string {
  return shiftDate(todayId(), -RETENTION_DAYS);
}

export type PruneScan = { collection: PrunableCollection; owner: string | null; oldIds: string[] };

/** Read-only pass: how much WOULD be removed, without touching anything —
 * so the cleanup action can show a real number before asking for
 * confirmation, instead of deleting blind. */
export async function scanPrunableData(): Promise<PruneScan[]> {
  const cutoff = cutoffDate();
  const results: PruneScan[] = [];
  for (const collection of PRUNABLE_COLLECTIONS) {
    const { owner, items } = await loadCollection<DatedRecord>(collection);
    results.push({ collection, owner, oldIds: items.filter((i) => (i.sleep?.wakeDay ?? i.date) < cutoff).map((item) => item.id) });
  }
  return results;
}

/** Actually deletes anything older than the retention window. Only ever
 * called after the person has seen the scan result and explicitly
 * confirmed — never runs on its own. */
export async function pruneOldData(scan: PruneScan[]): Promise<number> {
  const cutoff = cutoffDate();
  const loaded = await Promise.all(scan.filter(({ oldIds }) => oldIds.length).map(async ({ collection, owner, oldIds }) => {
    const snapshot = await loadCollection<DatedRecord>(collection);
    if (snapshot.owner !== owner) throw new Error("Your account changed after the cleanup preview.");
    return { snapshot, oldIds: new Set(oldIds) };
  }));
  let removed = 0;
  for (const { snapshot, oldIds } of loaded) {
    const keep = (item: DatedRecord) => (item.sleep?.wakeDay ?? item.date) >= cutoff || !oldIds.has(item.id);
    const protectedGroups = new Set(snapshot.items.filter(keep).map((item) => item.sleep?.groupId));
    const kept = snapshot.items.filter((item) => keep(item) || (item.sleep && protectedGroups.has(item.sleep.groupId)));
    await writeCollection(snapshot, kept);
    removed += snapshot.items.length - kept.length;
  }
  return removed;
}
