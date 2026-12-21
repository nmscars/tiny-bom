import assert from "node:assert/strict";
import { describeGroundOperation, matchesGroundOperationFilter } from "../public/js/ground-operation-status.js";

const now = 1_800_000_000_000;
assert.equal(describeGroundOperation(null, now), null);
assert.equal(describeGroundOperation({ onGround: false, mover: { phase: "approach" } }, now), null);

assert.deepEqual(describeGroundOperation({
  onGround: true, mover: { phase: "taxi", done: false }, runwayHoldReason: "occupied",
}, now), { label: "Runway occupied", kind: "held", simulated: true });
assert.equal(describeGroundOperation({
  onGround: true, mover: { phase: "taxi", done: false }, runwayHoldReason: "wake-separation",
}, now).label, "Wake separation");

for (const [reason, label] of [
  ["taxiway-reservation", "Taxiway reservation"],
  ["opposing-traffic", "Opposing traffic"],
  ["aircraft-overlap", "Aircraft overlap"],
  ["aircraft-conflict", "Clearance hold"],
]) {
  const result = describeGroundOperation({ onGround: true, groundHoldReason: reason }, now);
  assert.equal(result.label, label);
  assert.equal(result.kind, "held");
  assert.equal(result.simulated, true);
}

assert.equal(describeGroundOperation({ onGround: true, mover: { hold: true, phase: "taxi" } }, now).label, "Holding position");
assert.deepEqual(describeGroundOperation({
  onGround: true, mover: { hold: true, phase: "taxi" }, groundHoldReason: "aircraft-conflict", holdElapsed: 17.8,
}, now), {
  label: "Clearance hold", kind: "held", simulated: true, waitSeconds: 17,
});
assert.equal(describeGroundOperation({
  onGround: true, mover: { hold: true, phase: "taxi" }, holdElapsed: 2.9,
}, now).waitSeconds, undefined);
assert.equal(describeGroundOperation({
  onGround: true, mover: { hold: true, phase: "taxi" }, runwayHoldReason: "occupied", holdElapsed: 125,
}, now).waitSeconds, 125);
assert.equal(describeGroundOperation({
  onGround: true, mover: { hold: true, phase: "taxi" }, holdElapsed: -2,
}, now).waitSeconds, undefined);
for (const [phase, label] of [
  ["pushback", "Pushback"],
  ["taxi", "Taxiing"],
  ["lineup", "Runway lineup"],
  ["takeoff", "Take-off roll"],
  ["rollout", "Landing rollout"],
  ["parked", "At stand"],
]) {
  const result = describeGroundOperation({ onGround: true, mover: { phase, done: phase === "parked" } }, now);
  assert.equal(result.label, label);
  assert.equal(result.simulated, true);
}
assert.equal(describeGroundOperation({ onGround: true, mover: { phase: "parked", done: true } }, now).kind, "parked");

assert.deepEqual(describeGroundOperation({
  onGround: true,
  mover: { phase: "parked", done: true },
  turnaround: { id: "fuel", label: "Refuelling", progress: 0.427, ready: false, nextEventSeconds: 755 },
}, now), {
  label: "Refuelling", kind: "servicing", simulated: true, progressPercent: 43, stageRemainingSeconds: 755,
});
assert.deepEqual(describeGroundOperation({
  onGround: true,
  mover: { phase: "parked", done: true },
  turnaround: { id: "ready", label: "Ready for departure", progress: 1, ready: true, nextEventSeconds: 240 },
}, now), {
  label: "Ready for departure", kind: "ready", simulated: true, progressPercent: 100, pushbackInSeconds: 240,
});
const pushbackWait = {
  onGround: true,
  mover: { phase: "parked", done: true },
  turnaround: { id: "ready", label: "Ready for departure", progress: 1, ready: true, nextEventSeconds: 0 },
  pushbackWaitReason: "pushback lane occupied",
  pushbackWaitBlockedBy: "abc123",
  pushbackWaitSince: now - 125_000,
};
assert.deepEqual(describeGroundOperation(pushbackWait, now), {
  pushbackWaitLabel: "Pushback lane blocked by another aircraft",
  pushbackWaitSeconds: 125,
  label: "Ready for departure", kind: "ready", simulated: true, progressPercent: 100, pushbackInSeconds: 0,
});
assert.equal(matchesGroundOperationFilter(pushbackWait, "pushback", now), true);
assert.equal(matchesGroundOperationFilter({
  ...pushbackWait, pushbackWaitReason: null,
}, "pushback", now), false);
assert.equal(describeGroundOperation({
  onGround: true,
  mover: { phase: "parked", done: true },
  turnaround: { id: "fuel", label: "Refuelling", progress: 0.5 },
  pushbackWaitReason: "turnaround incomplete",
}, now).pushbackWaitLabel, "Ground handling incomplete");
assert.deepEqual(describeGroundOperation({
  onGround: true,
  mover: { phase: "parked", done: true },
  turnaround: { id: "idle", label: "Parked, waiting for its next flight", progress: 1, ready: false },
}, now), {
  label: "Parked, waiting for its next flight", kind: "parked", simulated: true,
});
assert.equal(describeGroundOperation({
  onGround: true,
  mover: { phase: "parked", done: true },
  turnaround: { id: "catering", label: "Catering", progress: 2, ready: false },
}, now).progressPercent, 100);
assert.equal(describeGroundOperation({
  onGround: true,
  mover: { phase: "parked", done: true },
  turnaround: { id: "fuel", label: "Refuelling", progress: -1, ready: false },
}, now).progressPercent, 0);
assert.equal(describeGroundOperation({
  onGround: true,
  mover: { phase: "parked", done: true },
  turnaround: { id: "ready", label: "Ready for departure", ready: true, nextEventSeconds: -20 },
}, now).pushbackInSeconds, 0);
assert.equal(describeGroundOperation({
  onGround: true,
  mover: { phase: "parked", done: true },
  turnaround: { id: "boarding", label: "Boarding", progress: 0.9, nextEventSeconds: null },
}, now).stageRemainingSeconds, undefined);
assert.equal(describeGroundOperation({
  onGround: true,
  mover: { phase: "parked", done: true },
  turnaround: { id: "fuel", label: "Refuelling", progress: 0.5 },
  runwayHoldReason: "occupied",
}, now).kind, "held");

assert.deepEqual(describeGroundOperation({ onGround: true, fix: { t: now - 5_000 } }, now), {
  label: "Live ground report", kind: "live", simulated: false, ageSeconds: 5,
});
assert.deepEqual(describeGroundOperation({ onGround: true, fix: { t: now - 20_000 } }, now), {
  label: "Last confirmed report", kind: "stale", simulated: false, ageSeconds: 20,
});
assert.equal(describeGroundOperation({ onGround: true }, now).kind, "unknown");
console.log("Ground operation list status tests passed");
