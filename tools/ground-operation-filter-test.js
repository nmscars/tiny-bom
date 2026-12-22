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
const servicing = { onGround: true, mover: { phase: "parked", done: true }, turnaround: { id: "fuel", label: "Refuelling", progress: 0.4 } };
const ready = { onGround: true, mover: { phase: "parked", done: true }, turnaround: { id: "ready", label: "Ready for departure", ready: true, progress: 1 } };
const awaitingPushback = {
  ...ready,
  pushbackWaitReason: "pushback queue",
  pushbackWaitSince: now - 30_000,
};
const reported = { onGround: true, fix: { t: now - 4_000 } };
const stale = { onGround: true, fix: { t: now - 30_000 } };
const noReport = { onGround: true };
const airborne = { onGround: false, mover: { phase: "approach" } };

const boarding = { onGround: true, mover: { phase: "parked", done: true }, turnaround: { id: "boarding", label: "Boarding", progress: 0.8 } };
const taxiingLive = { ...reported, ac: { gs: 12 } };
const groups = GROUND_OPERATION_FILTERS.map(({ id }) => id);
assert.deepEqual(groups, ["all", "moving", "boarding", "parked"]);
const expected = [[moving, "moving"], [holding, "moving"], [taxiingLive, "moving"], [boarding, "boarding"], [ready, "boarding"], [awaitingPushback, "boarding"],
  [servicing, "parked"], [parked, "parked"], [reported, "parked"], [stale, "parked"], [noReport, "parked"]];
for (const [plane, group] of expected) {
  assert.deepEqual(groups.filter((id) => matchesGroundOperationFilter(plane, id, now)), ["all", group], "Each plane belongs to All and exactly one other group");
}
assert.equal(matchesGroundOperationFilter(moving, "unknown", now), false);
assert.equal(matchesGroundOperationFilter(airborne, "all", now), false);
assert.equal(matchesGroundOperationFilter(null, "all", now), false);
assert.equal(describeGroundOperation(stale, now).kind, "stale");
console.log("Ground operation filter tests passed");
