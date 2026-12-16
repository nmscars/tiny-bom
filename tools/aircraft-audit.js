import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../public/js/aircraft.js", import.meta.url), "utf8");
const fixedWingTypes = ["A319","A320","A21N","B738","B739","B38M","B788","B789","B77W","A359","A388","AT76","DH8D","E190","E295","BCS1"];
for (const code of fixedWingTypes) {
  assert.ok(source.includes(code + ":"), "Missing fixed-wing specification: " + code);
}

const helicopterBlock = source.match(/const HELI_SPECS = \{([\s\S]*?)\n\};/);
assert.ok(helicopterBlock, "Helicopter specification table is missing");
const helicopterRows = [...helicopterBlock[1].matchAll(/^\s*(\w+):\{heli:true,L:([\d.]+),span:([\d.]+),bodyL:([\d.]+),bodyW:([\d.]+),bodyH:([\d.]+),boomL:([\d.]+),rotorD:([\d.]+),rotorBlades:(\d+)/gm)];
assert.ok(helicopterRows.length >= 12, "Expected at least 12 individually specified helicopter types");
for (const row of helicopterRows) {
  const values = row.slice(2).map(Number);
  assert.ok(values.every((value) => Number.isFinite(value) && value > 0), "Invalid helicopter dimensions for " + row[1]);
}
assert.ok(new Set(helicopterRows.map((row) => row[1])).size === helicopterRows.length, "Duplicate helicopter type codes");
assert.ok(source.includes("function buildHeli(liv, spec)"), "Helicopter builder must consume type specifications");
assert.ok(source.includes('HELI:${ac.t || ac.category || "unknown"}'), "Helicopter geometry cache must be type-specific");
assert.ok(source.includes("ownedResources"), "Per-aircraft resources need explicit ownership");
console.log("Aircraft audit passed: " + fixedWingTypes.length + " fixed-wing entries and " + helicopterRows.length + " helicopter specifications.");
