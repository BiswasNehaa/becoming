import assert from "node:assert/strict";
import { test } from "node:test";

import { applyCollectionChanges, collectPages, diffCollection, matchesExpectedRecord } from "../src/lib/collectionChanges";

test("a stale tab changes only its edited and explicitly deleted rows", () => {
  const before = [{ id: "keep", value: 1 }, { id: "edit", value: 1 }, { id: "delete", value: 1 }];
  const after = [{ id: "keep", value: 1 }, { id: "edit", value: 2 }, { id: "new", value: 1 }];
  const latest = [{ id: "keep", value: 2 }, before[1], before[2], { id: "another-tab", value: 3 }];
  const changes = diffCollection(before, after);

  assert.deepEqual(changes, { upserts: [after[1], after[2]], removedIds: ["delete"] });
  const saved = applyCollectionChanges(latest, changes);
  assert.deepEqual(saved, [latest[0], after[1], latest[3], after[2]]);
  assert.deepEqual(applyCollectionChanges(saved, changes), saved);
});

test("a no-op creates no writes or deletions", () => {
  const before = [{ id: "item", value: 1 }];
  assert.deepEqual(diffCollection(before, [{ value: 1, id: "item" }]), { upserts: [], removedIds: [] });
});

test("patching a collection preserves unrelated legacy rows that share an id", () => {
  const old = [{ id: "legacy", value: 1 }, { id: "legacy", value: 2 }, { id: "edit", value: 3 }];
  const change = { upserts: [{ id: "edit", value: 4 }], removedIds: [] };
  assert.deepEqual(applyCollectionChanges(old, change), [...old.slice(0, 2), change.upserts[0]]);
});

test("a conditional write checks the record contents, including whether it already exists", () => {
  const current = [{ id: "default", startDate: "2026-12-24", repeatedWeeks: [1, 2] }];
  assert(matchesExpectedRecord(current, "default", { repeatedWeeks: [1, 2], startDate: "2026-12-24", id: "default" }));
  assert(!matchesExpectedRecord(current, "default", { ...current[0], startDate: "2026-12-23" }));
  assert(!matchesExpectedRecord(current, "default", { ...current[0], repeatedWeeks: [2, 1] }));
  assert(!matchesExpectedRecord(current, "default", null));
  assert(matchesExpectedRecord([], "default", null));
});

test("pagination keeps all rows in order even when a page is short", async () => {
  const rows = Array.from({ length: 1203 }, (_, id) => ({ id }));
  assert.deepEqual(await collectPages<{ id: number }>(async (last) => {
    const start = last ? last.id + 1 : 0;
    return rows.slice(start, start + 500);
  }), rows);
});

test("a failed later page rejects the whole read", async () => {
  await assert.rejects(collectPages<number>(async (last) => {
    if (last !== undefined) throw new Error("offline");
    return [1, 2];
  }), /offline/);
});
