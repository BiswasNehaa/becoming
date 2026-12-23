export type WithId = { id: string };

export type CollectionChanges<T> = { upserts: T[]; removedIds: string[] };

function canonicalJson(value: unknown): string | undefined {
  return JSON.stringify(value, (_key, field: unknown) => {
    if (field === null || typeof field !== "object" || Array.isArray(field)) return field;
    return Object.fromEntries(Object.entries(field).sort(([a], [b]) => a.localeCompare(b)));
  });
}

export function diffCollection<T extends WithId>(before: T[], after: T[]): CollectionChanges<T> {
  const previous = new Map(before.map((item) => [item.id, item]));
  const next = new Map(after.map((item) => [item.id, item]));
  return {
    upserts: [...next.values()].filter((item) => {
      const old = previous.get(item.id);
      return item !== old && canonicalJson(item) !== canonicalJson(old);
    }),
    removedIds: [...previous.keys()].filter((id) => !next.has(id)),
  };
}

export function applyCollectionChanges<T extends WithId>(items: T[], { upserts, removedIds }: CollectionChanges<T>): T[] {
  const pending = new Map(upserts.map((item) => [item.id, item]));
  const removed = new Set(removedIds);
  const kept = items.filter((item) => !removed.has(item.id)).map((item) => {
    const replacement = pending.get(item.id);
    pending.delete(item.id);
    return replacement ?? item;
  });
  return [...kept, ...pending.values()];
}

export async function collectPages<T>(readPage: (last: T | undefined) => Promise<T[]>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const page = await readPage(rows.at(-1));
    if (!page.length) return rows;
    rows.push(...page);
  }
}
