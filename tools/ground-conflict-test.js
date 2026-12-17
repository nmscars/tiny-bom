import assert from "node:assert/strict";
import { aircraftConflict, aircraftFootprintsOverlap } from "../public/js/ground-conflict.js";

const plane = (x, z, heading = 0, length = 38, span = 36, speed = 0) => ({
  pos: { x, z }, trackDeg: heading, len: length, span,
  onGround: true, ac: { gs: speed },
});

// Nose-to-nose and wingtip overlaps must be detected.
assert.equal(aircraftFootprintsOverlap(plane(0, 0), plane(0, -30)), true);
assert.equal(aircraftFootprintsOverlap(plane(0, 0), plane(30, 0)), true);

// Parallel aircraft with safe lateral separation must not be blocked.
assert.equal(aircraftFootprintsOverlap(plane(0, 0), plane(50, 0)), false);

// Rotated footprints must be tested on both aircraft's axes.
assert.equal(aircraftFootprintsOverlap(plane(0, 0, 0, 70, 60), plane(0, -62, 90, 70, 60)), true);
assert.equal(aircraftFootprintsOverlap(plane(0, 0, 0, 70, 60), plane(100, 0, 90, 70, 60)), false);

// The larger aircraft requires more clearance than a light aircraft.
assert.equal(aircraftFootprintsOverlap(plane(0, 0, 0, 70, 60), plane(0, -60, 0, 70, 60)), true);
assert.equal(aircraftFootprintsOverlap(plane(0, 0, 0, 18, 18), plane(0, -30, 0, 18, 18)), false);

// Predictive checks stop a taxiing aircraft before its footprint reaches a parked aircraft.
const moving = plane(0, 0, 0, 38, 36, 20);
const parked = plane(0, -70); // ac.gs is knots, converted to metres per second by the predictor
assert.equal(aircraftConflict(moving, parked, { lookAheadSeconds: 3, margin: 5 }), true);\n\n// A longer predictive window catches a fast taxi conflict before the braking zone.\nconst fastTaxi = plane(0, 0, 0, 70, 60, 35);\nconst standAircraft = plane(0, -170, 0, 70, 60);\nassert.equal(aircraftConflict(fastTaxi, standAircraft, { lookAheadSeconds: 8, margin: 8 }), true);
assert.equal(aircraftConflict(plane(0, 0), plane(0, -100), { lookAheadSeconds: 3 }), false);

console.log("Ground conflict audit passed: oriented aircraft footprints and predictive clearance.");
