import test from "node:test";
import assert from "node:assert/strict";
import { plan, percentile, similarity } from "../src/router.mjs";
for (const [text, id] of [
  ["Hi", "swift"],
  ["Compare two cars", "core"],
  ["Write SQL", "code"],
  ["a".repeat(200), "core"],
  ["Write a Python function", "code"],
])
  test(text.slice(0, 20), () => assert.equal(plan(text).order[0], id));
test("failover and manual override", () => {
  assert.deepEqual(plan("hi", "code", 120, ["code"]).order, ["core", "swift"]);
  assert.equal(plan("SQL", "swift").order[0], "swift");
});
test("nearest-rank p95 and unit vector similarity", () => {
  assert.equal(percentile([1, 3, 2]), 3);
  assert.equal(similarity([1, 0], [0, 1]), 0);
});
