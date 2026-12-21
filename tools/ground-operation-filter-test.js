import assert from "node:assert/strict";
import {
  describeGroundOperation,
  GROUND_OPERATION_FILTERS,
  matchesGroundOperationFilter,
} from "../public/js/ground-operation-status.js";

const now = 1_800_000_000_000;
const moving = { onGround: true, mover: { phase: "taxi", done: false } };
const holding = { onGround: true, mover: { phase: "taxi", hold: true }, groundHoldReason: "aircraft-conflict" };
const parked = { onGround: true, mover: { phase: "parked", done: true } };
const reported = { onGround: true, fix: { t: now - 4_000 } };
const stale = { onGround: true, fix: { t: now - 30_000 } };
const noReport = { onGround: true };
const airborne = { onGround: false, mover: { phase: "approach" } };

assert.deepEqual(GROUND_OPERATION_FILTERS.map(({ id }) => id), ["all", "moving", "holding", "parked", "reported"]);
for (const plane of [moving, holding, parked, reported, stale, noReport]) {
  assert.equal(matchesGroundOperationFilter(plane, "all", now), true);
}
assert.equal(matchesGroundOperationFilter(moving, "moving", now), true);
assert.equal(matchesGroundOperationFilter(moving, "holding", now), false);
assert.equal(matchesGroundOperationFilter(holding, "holding", now), true);
assert.equal(matchesGroundOperationFilter(holding, "moving", now), false);
assert.equal(matchesGroundOperationFilter(parked, "parked", now), true);
assert.equal(matchesGroundOperationFilter(reported, "reported", now), true);
assert.equal(matchesGroundOperationFilter(stale, "reported", now), true);
assert.equal(matchesGroundOperationFilter(noReport, "reported", now), false);
assert.equal(matchesGroundOperationFilter(moving, "unknown", now), false);
assert.equal(matchesGroundOperationFilter(airborne, "all", now), false);
assert.equal(matchesGroundOperationFilter(null, "all", now), false);
assert.equal(describeGroundOperation(stale, now).kind, "stale");
console.log("Ground operation filter tests passed");
