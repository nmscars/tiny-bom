import assert from "node:assert/strict";
import { createTurnaround, advanceTurnaround, turnaroundSnapshot, TURNAROUND_STAGES } from "../public/js/turnaround.js";

const narrow = createTurnaround("narrow-1", 1000, { span: 36 });
assert.equal(turnaroundSnapshot(narrow).id, "baggage");
advanceTurnaround(narrow, 30, { parked: true });
assert.equal(turnaroundSnapshot(narrow).progress, 30 / 75);
advanceTurnaround(narrow, 45, { parked: true });
assert.equal(turnaroundSnapshot(narrow).id, "fuel");
advanceTurnaround(narrow, 50, { parked: false });
assert.equal(turnaroundSnapshot(narrow).id, "fuel", "Turnaround must pause when the aircraft is not parked");
advanceTurnaround(narrow, 105, { parked: true });
assert.equal(turnaroundSnapshot(narrow).id, "catering");
advanceTurnaround(narrow, 55 + 150, { parked: true });
assert.equal(turnaroundSnapshot(narrow).id, "ready");
assert.equal(turnaroundSnapshot(narrow).ready, true);
assert.equal(turnaroundSnapshot(narrow).progress, 1);

const wide = createTurnaround("wide-1", 2000, { span: 70 });
assert.ok(wide.sizeFactor > narrow.sizeFactor, "Wide-body turnaround should use a longer estimated service cycle");
advanceTurnaround(wide, TURNAROUND_STAGES[0].seconds, { parked: true });
assert.equal(turnaroundSnapshot(wide).id, "baggage", "Wide-body service stage should not finish as quickly as a narrow-body stage");
advanceTurnaround(wide, 1000, { parked: true, departing: true });
assert.equal(turnaroundSnapshot(wide).id, "baggage", "Departure must stop the turnaround clock");
console.log("Turnaround audit passed: staged progression, pause, ready state and aircraft-size scaling.");
