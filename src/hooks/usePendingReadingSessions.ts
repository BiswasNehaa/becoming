import { useContext, useRef, useState } from "react";

import { AccountScope } from "@/hooks/useAuth";
import { applyCollectionChanges } from "@/lib/collectionChanges";
import type { ReadingSession } from "@/lib/reading";

function readPending(key: string): ReadingSession[] | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "[]") as ReadingSession[];
    return Array.isArray(value)
      ? value.filter((entry) => entry && typeof entry.id === "string" && typeof entry.date === "string"
        && typeof entry.bookId === "string" && Number.isFinite(entry.pagesRead))
      : null;
  } catch {
    return null;
  }
}

/** Keep the session's original id, date and page count until its save is confirmed. */
export function usePendingReadingSessions() {
  const scope = useContext(AccountScope);
  const key = `becoming:pending-reading-sessions:${scope}`;
  const [pending, setPending] = useState(() => readPending(key) ?? []);
  const inMemory = useRef(pending);
  const storageAvailable = useRef(true);

  function updatePending(update: (current: ReadingSession[]) => ReadingSession[]) {
    const current = storageAvailable.current ? readPending(key) ?? inMemory.current : inMemory.current;
    const next = update(current);
    inMemory.current = next;
    setPending(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      storageAvailable.current = true;
    } catch {
      storageAvailable.current = false;
    }
  }

  function keepPending(batch: ReadingSession[]) {
    updatePending((current) => applyCollectionChanges(current, { upserts: batch, removedIds: [] }));
  }

  function clearPending(batch: ReadingSession[]) {
    const saved = new Set(batch.map(({ id }) => id));
    updatePending((current) => current.filter(({ id }) => !saved.has(id)));
  }

  return { pending, keepPending, clearPending };
}
