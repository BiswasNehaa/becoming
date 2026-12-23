import type { TimeEntry } from "@/lib/types";
import { shiftDate } from "@/lib/dates";

export type SleepFormDraft = { wakeDay: string; bedtime: string; wakeTime: string; note: string };
export type PendingSleepDraft = {
  id: string;
  form: SleepFormDraft;
  original: TimeEntry[];
  attempted: { before: TimeEntry[]; blocks: TimeEntry[] } | null;
};

export function sleepDraftKey(scope: string) {
  return `becoming:pending-sleep-drafts:${scope}`;
}

function validBlocks(value: unknown): value is TimeEntry[] {
  return Array.isArray(value) && value.every((block) => block && typeof block.id === "string"
    && typeof block.date === "string" && block.categoryId === "sleep"
    && Number.isFinite(block.startMin) && Number.isFinite(block.endMin));
}

export function readSleepDrafts(storage: Pick<Storage, "getItem">, scope: string): PendingSleepDraft[] {
  try {
    const value = JSON.parse(storage.getItem(sleepDraftKey(scope)) ?? "[]") as PendingSleepDraft[];
    if (!Array.isArray(value)) return [];
    return value.filter((draft) => draft && typeof draft.id === "string" && draft.form
      && /^\d{4}-\d{2}-\d{2}$/.test(draft.form.wakeDay) && shiftDate(draft.form.wakeDay, 0) === draft.form.wakeDay
      && typeof draft.form.bedtime === "string" && typeof draft.form.wakeTime === "string"
      && typeof draft.form.note === "string" && validBlocks(draft.original)
      && (draft.attempted === null || (draft.attempted && validBlocks(draft.attempted.before) && validBlocks(draft.attempted.blocks))));
  } catch {
    return [];
  }
}

export function keepSleepDraft(storage: Storage, scope: string, draft: PendingSleepDraft) {
  const others = readSleepDrafts(storage, scope).filter((item) => item.id !== draft.id);
  storage.setItem(sleepDraftKey(scope), JSON.stringify([draft, ...others]));
}

export function clearSleepDraft(storage: Storage, scope: string, id: string) {
  const others = readSleepDrafts(storage, scope).filter((item) => item.id !== id);
  if (others.length) storage.setItem(sleepDraftKey(scope), JSON.stringify(others));
  else storage.removeItem(sleepDraftKey(scope));
}
