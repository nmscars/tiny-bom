import assert from "node:assert/strict";

// Feed the learner a fake board and fake sightings; no network or keys needed.
const now = Date.now();
const routes = await import("../api/routes.js");
const board = { t: now, flights: [{ dir: "dep", reg: "D-ABPI", hex: "3c4a09", gate: "73", terminal: "2", time: now + 3600e3 }] };
const { learnGates, getGateMap, getParkedSpots, __setBoardForTest } = await import("../api/_gatemap.js");
__setBoardForTest(board);
const ac = (lat, lon, extra = {}) => ({ hex: "3c4a09", r: "D-ABPI", alt_baro: "ground", gs: 0, lat, lon, ...extra });
await learnGates([ac(19.0950, 72.8700)]);
let map = await getGateMap();
assert.ok(map["T2|73"], "A parked plane with a board gate should teach us that gate");
assert.equal(map["T2|73"].n, 1);
await learnGates([ac(19.0950, 72.8700)]);
assert.equal((await getGateMap())["T2|73"].n, 1, "The same plane is counted once per 10 minutes");
await learnGates([{ ...ac(19.0960, 72.8710), hex: "abc123", r: "X-TEST" }]);
assert.equal((await getGateMap())["T2|73"].n, 1, "A plane not on the board teaches nothing");
await learnGates([{ ...ac(19.0950, 72.8700), hex: "zzz", r: "Y", gs: 12 }]);
const spots = await getParkedSpots();
assert.ok(spots.DABPI && Math.abs(spots.DABPI.lat - 19.095) < 1e-6, "A plane heard standing still is remembered by registration");
assert.ok(spots.XTEST, "Any parked plane is remembered, even one not on the board");
assert.ok(!spots.Y, "A moving plane is not remembered as parked");
board.flights.push({ dir: "dep", reg: "VT-BUS", gate: "45C1", terminal: "2", time: now + 3600e3 }, { dir: "dep", reg: "VT-ONE", gate: "12", terminal: "1", time: now + 3600e3 });
await learnGates([{ ...ac(19.0916, 72.8541), hex: "b1", r: "VT-BUS" }, { ...ac(19.0916, 72.8541), hex: "b2", r: "VT-ONE" }]);
map = await getGateMap();
assert.ok(!map["T2|45C1"], "A Terminal 2 gate is never learned beside Terminal 1");
assert.ok(map["T1|12"], "A Terminal 1 gate beside Terminal 1 is");
console.log("Gate learning audit passed.");
