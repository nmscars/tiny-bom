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

// Clock-driven stages: what a parked plane shows depends on its real arrival and next departure.
{
  const { scheduledTurnaround } = await import("../public/js/turnaround.js");
  const M = 60000, now = 10 * 3600 * M;
  const wide = (arr, dep) => scheduledTurnaround({ arrivedAt: arr, departsAt: dep, now, span: 60 }).id;
  assert.equal(wide(now - 76 * M, now + 12 * M), "boarding", "A widebody leaving in 12 minutes should be boarding, not unloading");
  assert.equal(wide(now - 76 * M, now + 3 * M), "ready");
  assert.equal(scheduledTurnaround({ arrivedAt: now - 76 * M, departsAt: now + 3 * M, now }).ready, true);
  assert.equal(wide(now - 10 * M, now + 300 * M), "baggage", "Just landed: unloading");
  assert.equal(wide(now - 90 * M, now + 600 * M), "idle", "Long wait: parked, no service");
  assert.equal(wide(now - 10 * M, null), "baggage");
  assert.equal(wide(now - 120 * M, null), "idle");

  const baggage = scheduledTurnaround({ arrivedAt: now - 10 * M, departsAt: now + 4 * 60 * M, now, span: 36 });
  assert.equal(baggage.id, "baggage");
  assert.equal(baggage.nextEventSeconds, 20 * 60, "Baggage stage should count down to its scheduled end");
  assert.equal(baggage.nextEventAt, now + 20 * M);

  const boarding = scheduledTurnaround({ arrivedAt: now - 76 * M, departsAt: now + 12 * M, now, span: 60 });
  assert.equal(boarding.id, "boarding");
  assert.equal(boarding.nextEventSeconds, 17 * 60, "Boarding should count down to the ready-for-departure milestone");

  const ready = scheduledTurnaround({ arrivedAt: now - 76 * M, departsAt: now + 3 * M, now });
  assert.equal(ready.id, "ready");
  assert.equal(ready.nextEventSeconds, 3 * 60, "Ready stage should count down to scheduled pushback");

  const due = scheduledTurnaround({ arrivedAt: now - 76 * M, departsAt: now - 1 * M, now });
  assert.equal(due.id, "ready");
  assert.equal(due.nextEventSeconds, 0, "Past scheduled pushback must not produce a negative countdown");

  const idle = scheduledTurnaround({ arrivedAt: now - 120 * M, departsAt: now + 600 * M, now });
  assert.equal(idle.id, "idle");
  assert.equal(idle.nextEventSeconds, undefined, "Idle parking has no invented countdown");

  console.log("Turnaround audit passed: stages follow the real arrival and departure times, with next-event countdowns.");
}
