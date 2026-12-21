import assert from "node:assert/strict";
import { summarizeGroundTraffic } from "../public/js/ground-traffic-summary.js";

const planes = [
  { onGround: true, pos: { y: 0 }, mover: { done: false, hold: false } },
  { onGround: true, pos: { y: 0 }, mover: { done: false, hold: true }, runwayHoldReason: "occupied" },
  { onGround: true, pos: { y: 0 }, mover: { done: false, hold: true }, groundHoldReason: "aircraft-conflict" },
  { onGround: true, pos: { y: 0 }, mover: { done: false, hold: true } },
  { onGround: false, pos: { y: 80 }, mover: { done: false, hold: false } },
  { onGround: true, pos: { y: 0 }, mover: { done: true, hold: false } },
  { onGround: true, pos: { y: 0 } },
  { onGround: true, pos: { y: 0 }, mover: { done: false, hold: false } },
];

assert.deepEqual(summarizeGroundTraffic(planes), {
  active: 4,
  moving: 1,
  holding: 3,
  runwayHolds: 1,
  taxiwayHolds: 1,
  otherHolds: 1,
});
assert.deepEqual(summarizeGroundTraffic([]), {
  active: 0, moving: 0, holding: 0, runwayHolds: 0, taxiwayHolds: 0, otherHolds: 0,
});
assert.deepEqual(summarizeGroundTraffic(null), {
  active: 0, moving: 0, holding: 0, runwayHolds: 0, taxiwayHolds: 0, otherHolds: 0,
});
console.log("Ground traffic summary tests passed");
