import assert from "node:assert/strict";
import { rankGateCandidates } from "../public/js/gate-allocation.js";
import { resolveTaxiwayReservations, taxiwayEdgeKey, taxiwayNodeKey } from "../public/js/taxiway-control.js";

function point(x, y) {
  return { x, y, distanceTo(other) { return Math.hypot(this.x - other.x, this.y - other.y); } };
}
const near = point(0, 0);
const gates = [
  { id: "far", term: "T2", door: point(30, 0) },
  { id: "west", term: "T1", door: point(-5, 0) },
  { id: "east", term: "T2", door: point(5, 0) },
  { id: "tie-later", term: "T2", door: point(0, 5) },
  { id: "tie-first", term: "T1", door: point(0, -5) },
];
const ranked = rankGateCandidates(gates, near);
assert.deepEqual(ranked.map((g) => g.id), ["west", "tie-first", "tie-later", "east", "far"]);
assert.deepEqual(gates.map((g) => g.id), ["far", "west", "east", "tie-later", "tie-first"], "Ranking must not mutate the source gate list");
const repeat = rankGateCandidates(gates, near);
assert.deepEqual(repeat.map((g) => g.id), ranked.map((g) => g.id), "Gate ordering must remain stable across repeated allocations");
console.log("Ground operations audit passed: nearest-first gate allocation is stable and non-mutating.");
