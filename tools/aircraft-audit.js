import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const source = readFileSync(new URL("../public/js/aircraft.js", import.meta.url), "utf8");
const airlineSource = readFileSync(new URL("../public/js/info.js", import.meta.url), "utf8");
const fixedWingTypes = ["A319","A320","A21N","B738","B739","B38M","B788","B789","B77W","A359","A388","AT76","DH8D","E190","E295","BCS1"];
for (const code of fixedWingTypes) {
  assert.ok(source.includes(code + ":"), "Missing fixed-wing specification: " + code);
}

const internationalAirlines = [
  "ANA","JAL","KAL","CPA","BAW","UAE","QTR","SIA","QFA","DLH","AFR","KLM","THY",
  "UAL","DAL","SWA","RYR","EZY","JBU","EIN","TAP","WZZ","ICE","NAX","AEE","CFG",
  "NKS","FFT","ASA","GLO","AZU","AVA","AMX","EVA","CAL"
];
for (const code of internationalAirlines) {
  assert.match(source, new RegExp("^\\s*" + code + ":\\s*\\{", "m"), "Missing international livery: " + code);
  assert.match(airlineSource, new RegExp("^\\s*" + code + ":\\s*\\{", "m"), "Missing airline lookup entry: " + code);
}
for (const signature of ["ana","jal","lufthansa","cathay","qantas","qatar","emirates","british","singapore","airfrance","klm","turkish","korean","united","delta","airnewzealand","royalmaroc","brussels","vueling","airbaltic"]) {
  assert.ok(source.includes('signature: "' + signature + '"'), "Missing signature tail artwork: " + signature);
}

const doorStart = source.indexOf("function doorTexture(spec) {");
const doorEnd = source.indexOf("\n}\n// A curved strip", doorStart);
assert.ok(doorStart >= 0 && doorEnd > doorStart, "Door outline renderer is missing");
const doorRenderer = source.slice(doorStart, doorEnd);
assert.equal((doorRenderer.match(/roundRect\(/g) || []).length, 1, "Door renderer must contain only one perimeter outline");
assert.ok(!doorRenderer.includes("g.fill(") && !doorRenderer.includes("g.fillRect(") && !doorRenderer.includes("g.strokeRect("), "Door renderer must not fill or add inset marks");

for (const code of ["ANZ","RAM","RWD","SFR","BEL","EWG","VLG","TRA","EXS","PGT","BTI","ASL","AEA","CMP","ARG","LAN","LAM","TUI"]) {
  assert.ok(source.includes("\n  " + code + ": {"), "Missing added airline livery: " + code);
  assert.ok(airlineSource.includes("\n  " + code + ": {"), "Missing added airline lookup: " + code);
}
assert.ok(source.includes("airfoilPanelGeometry"), "Wings should be lofted from cambered airfoil sections");
assert.ok(source.includes("fanShape.bezierCurveTo"), "Turbofan blades should be curved");
assert.ok(source.includes("cv.width = 256; cv.height = 32"), "Cabin window texture should use the high-resolution tile");
assert.ok(source.includes("exhaustLip"), "Turbofan exhaust should have a defined nozzle lip");
assert.ok(source.includes("r * 1.35, track"), "Main gear should include a diagonal brace");
assert.ok(source.includes("beaconPoints") && source.includes("landingLightPoints"), "Aircraft should define beacon and landing light locations");
assert.ok(source.includes("closeDetailMeshes"), "Aircraft should expose close-range detail meshes for LOD");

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
console.log("Aircraft audit passed: " + fixedWingTypes.length + " fixed-wing entries, " + helicopterRows.length + " helicopter specifications and " + internationalAirlines.length + " international airline liveries.");
