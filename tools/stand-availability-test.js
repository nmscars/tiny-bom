import assert from "node:assert/strict";
import { describeStandAssignment, summarizeStandAvailability } from "../public/js/stand-availability.js";

const gates = [
  { term: "T1", bridge: true, busy: "ABC123" },
  { term: "T1", bridge: true, busy: null },
  { term: "T1", remote: true, busy: null },
  { term: "T2", bridge: true, busy: "DEF456" },
  { term: "T2", remote: true, busy: "GHI789" },
  { term: "GA", apron: true, busy: null },
];

const summary = summarizeStandAvailability(gates);
assert.deepEqual(
  { total: summary.total, occupied: summary.occupied, available: summary.available },
  { total: 6, occupied: 3, available: 3 },
);
assert.deepEqual(summary.groups.map(({ label, total, occupied, available }) => ({
  label, total, occupied, available,
})), [
  { label: "T1 contact stand", total: 2, occupied: 1, available: 1 },
  { label: "T1 remote stand", total: 1, occupied: 0, available: 1 },
  { label: "T2 contact stand", total: 1, occupied: 1, available: 0 },
  { label: "T2 remote stand", total: 1, occupied: 1, available: 0 },
  { label: "GA apron", total: 1, occupied: 0, available: 1 },
]);
assert.deepEqual(describeStandAssignment({ term: "T2", bridge: true }), {
  key: "T2|contact", terminal: "T2", type: "contact", label: "T2 contact stand",
});
assert.deepEqual(describeStandAssignment({ term: "T1", remote: true }), {
  key: "T1|remote", terminal: "T1", type: "remote", label: "T1 remote stand",
});
assert.deepEqual(describeStandAssignment({ term: "GA", apron: true }), {
  key: "GA|apron", terminal: "GA", type: "apron", label: "GA apron",
});
assert.equal(describeStandAssignment(null), null);
assert.deepEqual(summarizeStandAvailability(null), { total: 0, occupied: 0, available: 0, groups: [] });
assert.deepEqual(summarizeStandAvailability([]), { total: 0, occupied: 0, available: 0, groups: [] });
assert.deepEqual(gates.map((gate) => gate.busy), ["ABC123", null, null, "DEF456", "GHI789", null],
  "Stand summaries must not mutate occupancy state");

console.log("Stand availability tests passed.");
