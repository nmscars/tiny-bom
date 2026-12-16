import assert from "node:assert/strict";
import { rankGateCandidates } from "../public/js/gate-allocation.js";
import { resolveTaxiwayReservations, taxiwayEdgeKey, taxiwayNodeKey } from "../public/js/taxiway-control.js";

function point(x, z) {
  return { x, z, distanceTo(other) { return Math.hypot(this.x - other.x, this.z - other.z); } };
}

// Deterministic, nearest-first stand allocation.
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
assert.deepEqual(rankGateCandidates(gates, near).map((g) => g.id), ranked.map((g) => g.id), "Stand ranking must be repeatable");

// Taxiway edge keys are direction-independent and junction keys tolerate noise.
const a = point(0, 0), b = point(100, 0), c = point(100, 100), d = point(0, 100);
assert.equal(taxiwayEdgeKey(a, b), taxiwayEdgeKey(b, a));
assert.equal(taxiwayNodeKey(b), taxiwayNodeKey(point(100.01, 0.01)));
const edgeAB = taxiwayEdgeKey(a, b);
const nodeA = taxiwayNodeKey(a), nodeB = taxiwayNodeKey(b);
const nodeC = taxiwayNodeKey(c), nodeD = taxiwayNodeKey(d);

// Head-on traffic and a second route entering an occupied junction must yield.
const blocked = resolveTaxiwayReservations([
  { id: "A", startedAt: 10, edgeKey: edgeAB, startNodeKey: nodeA, nodeKey: nodeB },
  { id: "B", startedAt: 20, edgeKey: edgeAB, startNodeKey: nodeB, nodeKey: nodeA },
  { id: "C", startedAt: 30, edgeKey: taxiwayEdgeKey(b, c), startNodeKey: nodeB, nodeKey: nodeC },
]);
assert.deepEqual([...blocked].sort(), ["B", "C"]);

// If a candidate is held, it does not reserve the next junction for itself.
const independent = resolveTaxiwayReservations([
  { id: "A", startedAt: 10, edgeKey: edgeAB, startNodeKey: nodeA, nodeKey: nodeB },
  { id: "B", startedAt: 20, edgeKey: edgeAB, startNodeKey: nodeB, nodeKey: nodeA },
  { id: "D", startedAt: 30, edgeKey: taxiwayEdgeKey(c, d), startNodeKey: nodeC, nodeKey: nodeD },
]);
assert.deepEqual([...independent], ["B"]);

// Equal start times use a stable aircraft ID tie-break.
const tie = resolveTaxiwayReservations([
  { id: "Z", startedAt: 1, edgeKey: edgeAB, startNodeKey: nodeA, nodeKey: nodeB },
  { id: "A", startedAt: 1, edgeKey: edgeAB, startNodeKey: nodeB, nodeKey: nodeA },
]);
assert.deepEqual([...tie], ["Z"]);
console.log("Ground operations audit passed: deterministic stands and taxiway reservations.");
