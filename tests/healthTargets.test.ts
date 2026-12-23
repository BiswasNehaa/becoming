import assert from "node:assert/strict";
import { test } from "node:test";

import { currentTargets, updateTargets, type HealthTargets } from "../src/lib/health";

test("target saves write only the default record and keep its other goals", () => {
  const saved: HealthTargets[] = [{ id: "default", stepsGoal: 9000, sleepGoalHours: 7.5 }];
  assert.deepEqual(updateTargets(saved, { stepsGoal: 10000 }), [{ id: "default", stepsGoal: 10000, sleepGoalHours: 7.5 }]);
  assert.deepEqual(updateTargets([], { sleepGoalHours: 8 }), [{ id: "default", stepsGoal: 8000, sleepGoalHours: 8 }]);
});

test("an older row with another id is read but never rewritten", () => {
  const legacy = { id: "old", stepsGoal: 6000 } as unknown as HealthTargets;
  assert.equal(currentTargets([legacy])?.stepsGoal, 6000);
  const next = updateTargets([legacy], { sleepGoalHours: 7 });
  assert.deepEqual(next, [legacy, { id: "default", stepsGoal: 6000, sleepGoalHours: 7 }]);
  assert.equal(currentTargets(next)?.id, "default");
});
