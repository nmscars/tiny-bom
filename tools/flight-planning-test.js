import assert from "node:assert/strict";
import { buildHoldingCircuit, resolveRunwayDesignation, scheduledPushbackAt } from "../public/js/flight-planning.js";

const ends = ["09", "27", "14", "32"];
assert.equal(resolveRunwayDesignation("RWY 27", ends), "27");
assert.equal(resolveRunwayDesignation("RWY27", ends), "27");
assert.equal(resolveRunwayDesignation("27L", ["27", "09"]), "27");
assert.equal(resolveRunwayDesignation("Runway 09", ends), "09");
assert.equal(resolveRunwayDesignation("09/27", ends, "27"), "27");
assert.equal(resolveRunwayDesignation("14L", ["14", "32"]), "14");
assert.equal(resolveRunwayDesignation("38", ends), null);
assert.equal(resolveRunwayDesignation(null, ends), null);
assert.equal(scheduledPushbackAt("dep", 2_000_000, 1_900_000, null), 1_400_000);
assert.equal(scheduledPushbackAt("dep", null, 1_900_000, null), 1_300_000);
assert.equal(scheduledPushbackAt("dep", 2_000_000, 1_900_000, 2_100_000, 2_200_000), null);
assert.equal(scheduledPushbackAt("dep", 2_000_000, 1_900_000, 2_100_000, 1_800_000), 1_400_000);
assert.equal(scheduledPushbackAt("arr", 2_000_000, 1_900_000, null, 1_500_000), null);

const fix = { x: 1200, z: -8500 };
const circuit = buildHoldingCircuit(fix, { x: 0, z: -1 }, {
  radius: 750, legLength: 3200, altitude: 1100, speed: 75, arcSegments: 8,
});
assert.equal(circuit[0].holdingStart, true);
assert.equal(circuit.at(-1).holdingEnd, true);
assert.equal(circuit.length, 19);
assert.deepEqual(
  { x: circuit[0].x, z: circuit[0].z },
  { x: circuit.at(-1).x, z: circuit.at(-1).z },
);
assert.ok(circuit.every((p) => p.y === 1100 && p.v === 75));
const xs = circuit.map((p) => p.x), zs = circuit.map((p) => p.z);
assert.ok(Math.max(...xs) - Math.min(...xs) >= 1400, "Holding circuit should have two parallel tracks");
assert.ok(Math.max(...zs) - Math.min(...zs) >= 3000, "Holding circuit should include a meaningful outbound leg");
console.log("Flight-planning audit passed: runway board parsing and finite arrival racetrack geometry.");
