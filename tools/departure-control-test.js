import assert from "node:assert/strict";
import { evaluatePushbackClearance, pushbackCorridor, sortPushbackQueue } from "../public/js/departure-control.js";

const gate = { busy: "A", door: { x: 0, y: 0 }, out: { x: 1, y: 0 } };
const corridor = pushbackCorridor(gate);
assert.deepEqual(corridor.start, { x: 12.16, z: 0 });
assert.deepEqual(corridor.end, { x: 67.16, z: 0 });
const candidate = { hex: "A", gate, ready: true };
assert.equal(evaluatePushbackClearance({ ...candidate, ready: false }, [], 0, 100000).reason, "turnaround incomplete");
assert.equal(evaluatePushbackClearance(candidate, [], 80000, 100000).reason, "pushback queue");
assert.equal(evaluatePushbackClearance(candidate, [{ hex: "B", onGround: true, span: 36, pos: { x: 35, z: 5 } }], 0, 100000).reason, "pushback lane occupied");
assert.equal(evaluatePushbackClearance(candidate, [{ hex: "B", onGround: true, span: 36, pos: { x: 35, z: 40 } }], 0, 100000).allowed, true);
assert.equal(evaluatePushbackClearance(candidate, [{ hex: "A", onGround: true, span: 36, pos: { x: 35, z: 0 } }], 0, 100000).allowed, true, "Ignore the candidate aircraft itself");
assert.equal(evaluatePushbackClearance({ ...candidate, gate: { ...gate, busy: "B" } }, [], 0, 100000).reason, "stand occupied");
assert.equal(evaluatePushbackClearance({ ...candidate, gate: null }, [], 0, 100000).allowed, false);
console.log("Departure control audit passed: tug corridor, turnaround readiness, queue spacing and stand-side clearance.");

const ordered = sortPushbackQueue([
  { hex: "B", pushbackAt: 300 },
  { hex: "C", pushbackAt: 200 },
  { hex: "A", pushbackAt: 200 },
]);
assert.deepEqual(ordered.map((item) => item.hex), ["A", "C", "B"], "Dispatch order must be FIFO with a stable identity tie-break");
