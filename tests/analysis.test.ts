import assert from "node:assert/strict";
import { test } from "node:test";

import { computeDomainStats, type AnalysisData } from "../src/lib/analysis";
import { sleepBlocks, sleepSessions } from "../src/lib/sleep";
import { lastDateIds } from "../src/lib/streaks";

test("daily sleep appears in Health details but never increases active Health days", () => {
  const days = lastDateIds(7, "2026-12-24");
  const entries = days.flatMap((day) => {
    const result = sleepBlocks(`night:${day}`, day, 1380, 360, "");
    assert(result.blocks);
    return result.blocks;
  });
  const data: AnalysisData = {
    entries, sleep: sleepSessions(entries), practices: [], practiceDays: new Map(),
    food: [], water: [], books: [], readingSessions: [], exercise: [], steps: [], reflections: [],
  };
  const health = computeDomainStats(days, data).find((stat) => stat.key === "health");
  assert.equal(health?.daysActive, 0);
  assert.equal(health?.totalDays, 7);
  assert.equal(health?.detail, "0 kcal burned · 49h sleep");
  data.steps = [{ id: days[0], date: days[0], steps: 200 }];
  assert.equal(computeDomainStats(days, data).find((stat) => stat.key === "health")?.daysActive, 1);
});
