import assert from "node:assert/strict";
import { test } from "node:test";

import { clearSleepDraft, keepSleepDraft, readSleepDrafts, sleepDraftKey, type PendingSleepDraft } from "../src/lib/sleepDrafts";
import { sleepBlocks } from "../src/lib/sleep";

function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() { return items.size; },
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => { items.set(key, value); },
    removeItem: (key) => { items.delete(key); },
    clear: () => items.clear(),
    key: (index) => [...items.keys()][index] ?? null,
  };
}

test("sleep drafts retain their recovery state, are isolated per account, and clear individually", () => {
  const storage = memoryStorage();
  const original = sleepBlocks("night", "2026-12-24", 1380, 390, "Rest").blocks!;
  const replacement = sleepBlocks("night", "2026-12-24", 180, 600, "Rest").blocks!;
  const draft: PendingSleepDraft = {
    id: "night", form: { wakeDay: "2026-12-24", bedtime: "03:00", wakeTime: "10:00", note: "Rest" },
    original, attempted: { before: original, blocks: replacement },
  };
  keepSleepDraft(storage, "first-account", draft);
  keepSleepDraft(storage, "first-account", { ...draft, id: "another-night" });
  assert.deepEqual(readSleepDrafts(storage, "other-account"), []);
  assert.deepEqual(readSleepDrafts(storage, "first-account").find(({ id }) => id === "night"), draft);
  clearSleepDraft(storage, "first-account", "another-night");
  assert.deepEqual(readSleepDrafts(storage, "first-account"), [draft]);
  clearSleepDraft(storage, "first-account", "night");
  assert.equal(storage.getItem(sleepDraftKey("first-account")), null);
});

test("invalid stored sleep drafts do not restore", () => {
  const storage = memoryStorage();
  storage.setItem(sleepDraftKey("local"), "not JSON");
  assert.deepEqual(readSleepDrafts(storage, "local"), []);
  storage.setItem(sleepDraftKey("local"), JSON.stringify([{ id: "bad", form: {}, original: [] }]));
  assert.deepEqual(readSleepDrafts(storage, "local"), []);
});
