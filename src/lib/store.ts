import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";

import { applyCollectionChanges, collectPages, diffCollection, type WithId } from "@/lib/collectionChanges";
import { isHosted, supabase } from "@/lib/supabaseClient";

export { todayId } from "@/lib/dates";

const PAGE_SIZE = 1000;
type Snapshot<T> = { collection: string; owner: string | null; items: T[] };
type CollectionUpdate<T> = (prev: T[]) => T[];

class CollectionConflictError extends Error {
  constructor() {
    super("The record changed in another tab or on another device.");
  }
}

export const CollectionLoadErrors = createContext<(key: string, error: string | null) => void>(() => {});

function apiUrl(collection: string) {
  return `/api/collections/${collection}`;
}

async function currentUserId(client: NonNullable<typeof supabase>): Promise<string> {
  // Let the SDK refresh an expired access token before querying.
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("Your session expired — sign in again.");
  return data.session.user.id;
}

export async function loadCollection<T>(collection: string): Promise<Snapshot<T>> {
  if (!supabase) {
    const res = await fetch(apiUrl(collection));
    if (!res.ok) throw new Error(`Read failed (${res.status}).`);
    const items = await res.json() as T[];
    if (!Array.isArray(items)) throw new Error("Invalid collection data.");
    return { collection, owner: null, items };
  }

  const client = supabase;
  const owner = await currentUserId(client);
  type Row = { updated_at: string; id: string; data: unknown };
  // updated_at is the schema's insertion timestamp. Data-only upserts
  // preserve it, and id breaks ties when several rows were inserted together.
  const rows = await collectPages<Row>(async (last) => {
    let query = client.from("records").select("updated_at,id,data").eq("user_id", owner).eq("collection", collection)
      .order("updated_at").order("id").limit(PAGE_SIZE);
    if (last) {
      const id = `"${last.id.replace(/["\\]/g, "\\$&")}"`;
      query = query.or(`updated_at.gt.${last.updated_at},and(updated_at.eq.${last.updated_at},id.gt.${id})`);
    }
    const { data, error } = await query;
    if (error) throw error;
    if (!data) throw new Error("No collection data received.");
    return data;
  });
  if (owner !== await currentUserId(client)) throw new Error("Your account changed while loading.");
  return { collection, owner, items: rows.map((row) => row.data as T) };
}

export async function readCollection<T>(collection: string): Promise<T[]> {
  return (await loadCollection<T>(collection)).items;
}

export async function writeCollection<T extends WithId>(snapshot: Snapshot<T>, next: T[], ifUnchangedId?: string, removeFirst = false): Promise<T[]> {
  const { collection, owner, items } = snapshot;
  const changes = diffCollection(items, next);
  if (!changes.upserts.length && !changes.removedIds.length) return items;

  let expected: T | null | undefined;
  if (ifUnchangedId !== undefined) {
    if (changes.upserts.length !== 1 || changes.upserts[0].id !== ifUnchangedId || changes.removedIds.length) {
      throw new Error("A conditional save can only change one record.");
    }
    expected = items.find((item) => item.id === ifUnchangedId) ?? null;
  }

  if (isHosted) {
    if (!supabase || !owner || owner !== await currentUserId(supabase)) throw new Error("Your account changed — reload before saving.");
    const client = supabase;
    if (expected !== undefined) {
      const item = changes.upserts[0];
      if (expected === null) {
        const { error } = await supabase.from("records").insert({ user_id: owner, collection, id: item.id, data: item });
        if (error?.code === "23505") throw new CollectionConflictError();
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("records").update({ data: item })
          .eq("user_id", owner).eq("collection", collection).eq("id", item.id)
          .eq("data", JSON.stringify(expected)).select("id").maybeSingle();
        if (error) throw error;
        if (!data) throw new CollectionConflictError();
      }
      return applyCollectionChanges(items, changes);
    }
    const remove = async () => {
      for (let i = 0; i < changes.removedIds.length; i += 100) {
        const { error } = await client.from("records").delete().eq("user_id", owner).eq("collection", collection)
          .in("id", changes.removedIds.slice(i, i + 100));
        if (error) throw error;
      }
    };
    // Sleep replacements remove obsolete fragments before inserting their
    // replacement, so a failed second request cannot leave extra old hours.
    if (removeFirst) await remove();
    for (let i = 0; i < changes.upserts.length; i += 500) {
      const { error } = await supabase.from("records").upsert(
        changes.upserts.slice(i, i + 500).map((item) => ({ user_id: owner, collection, id: item.id, data: item })),
        { onConflict: "user_id,collection,id" },
      );
      if (error) throw error;
    }
    if (!removeFirst) await remove();
    return applyCollectionChanges(items, changes);
  }

  const res = await fetch(apiUrl(collection), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...changes, expected }),
  });
  if (res.status === 409 && expected !== undefined) throw new CollectionConflictError();
  if (!res.ok) throw new Error(`Save failed (${res.status}).`);
  return await res.json() as T[];
}

export function errorDetail(error: unknown): string {
  return typeof error === "object" && error !== null && "message" in error ? String(error.message) : "Check your connection and try again.";
}

/** Apply each update to the last successful snapshot, outside React's state
 * updater so re-renders and StrictMode cannot replay network writes. */
export function useCollection<T extends WithId>(collection: string) {
  const [loaded, setLoaded] = useState<Snapshot<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const snapshot = useRef<Snapshot<T> | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const refreshing = useRef(false);
  const reportLoadError = useContext(CollectionLoadErrors);
  const errorKey = useId();

  useEffect(() => {
    if (!loadError) return;
    reportLoadError(errorKey, loadError);
    return () => reportLoadError(errorKey, null);
  }, [errorKey, loadError, reportLoadError]);

  const refresh = useCallback(() => {
    refreshing.current = true;
    const task = queue.current.then(async () => {
      setLoading(true);
      try {
        snapshot.current = await loadCollection<T>(collection);
        setLoaded(snapshot.current);
        setLoadError(null);
        setSyncError(null);
        return snapshot.current.items;
      } catch (err) {
        snapshot.current = null;
        setLoaded(null);
        setLoadError(`Couldn't load ${collection.replaceAll("_", " ")}. ${errorDetail(err)}`);
        return null;
      } finally {
        if (queue.current === task) {
          refreshing.current = false;
          setLoading(false);
        }
      }
    });
    queue.current = task;
    return task;
  }, [collection]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setItems = useCallback((update: CollectionUpdate<T>, options?: { ifUnchanged?: string; removeFirst?: boolean }): Promise<boolean> => {
    if (refreshing.current || snapshot.current?.collection !== collection) {
      setSyncError("This data hasn't loaded. Reload before saving.");
      return Promise.resolve(false);
    }
    const task = queue.current.then(async () => {
      const before = snapshot.current;
      if (before?.collection !== collection) return false;
      try {
        const saved = await writeCollection(before, update(before.items), options?.ifUnchanged, options?.removeFirst);
        if (saved !== before.items) {
          snapshot.current = { ...before, items: saved };
          setLoaded(snapshot.current);
          setSyncError(null);
        }
        return true;
      } catch (err) {
        if (err instanceof CollectionConflictError) {
          try {
            const latest = await loadCollection<T>(collection);
            if (latest.owner !== before.owner) throw new Error("Your account changed.");
            snapshot.current = latest;
            setLoaded(latest);
            setSyncError(`${err.message} Review the updated version and try again.`);
          } catch {
            setSyncError(`${err.message} Couldn't load the updated version. Try again when connected.`);
          }
          return false;
        }
        setSyncError(`Couldn't save ${collection.replaceAll("_", " ")}. ${errorDetail(err)}`);
        return false;
      }
    });
    queue.current = task;
    return task;
  }, [collection]);

  const ready = !loading && loaded?.collection === collection;
  return { items: loaded?.collection === collection ? loaded.items : [], setItems, loading, ready, refresh, syncError };
}

export function makeId() {
  return crypto.randomUUID();
}
