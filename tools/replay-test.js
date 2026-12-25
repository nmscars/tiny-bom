// The replay turns once-a-minute positions into a full landing / take-off.
import fs from "node:fs";
import assert from "node:assert";
import { Airport } from "../public/js/ground.js";
import { buildSequence, moverAt, movementsIn, tracksFrom } from "../public/js/replay-plan.js";

const LAT0 = 19.0887, LON0 = 72.8679, at = (x, y) => [LAT0 + y / 110650, LON0 + x / 105250];
const MIN = 60e3, snaps = [];
const put = (min, x, y, alt, track, kt) => snaps.push({ t: min * MIN, a: [["abc123", ...at(x, y), alt, track, kt, "IGO123", "A20N", "VT-TST"]] });
// in from the east to runway 27, 40 minutes at a stand, then out to the west
put(0, 15000, 40, 2700, 270, 160); put(1, 10200, 30, 1750, 270, 145); put(2, 5800, 25, 900, 270, 138);
put(6, -900, 260, "g", 0, 5); put(8, -1480, 330, "g", 0, 0); put(40, -1480, 330, "g", 0, 0);
put(50, -2600, 20, 700, 268, 160); put(51, -8000, 0, 2300, 268, 230); put(52, -14500, -1500, 4400, 240, 250);

const rows = tracksFrom(snaps).get("abc123"), moves = movementsIn(rows);
assert.deepEqual(moves.map((m) => m.kind), ["arr", "dep"], "one landing and one take-off");
assert.equal(movementsIn(rows.filter((r) => r.ft !== null && r.ft > 2600)).length, 0, "a plane that only passes by is not a movement");

const ap = new Airport(JSON.parse(fs.readFileSync(new URL("../public/data/bom.json", import.meta.url))));
const busy = ap.gates.filter((g) => g.busy).length;
const plane = { airline: "IGO", intl: false, priv: false, span: 35.8, len: 37.6 };
const seq = buildSequence(ap, moves, plane);
assert.equal(ap.gates.filter((g) => g.busy).length, busy, "a replay never occupies a real stand");
assert.deepEqual(seq.legs.map((l) => l.kind), ["arr", "dep"]);
assert.ok(seq.legs.every((l) => l.plan.runway === "27"), "runway worked out from the recorded track");
assert.equal(seq.legs[0].plan.gate.door, seq.legs[1].plan.gate.door, "lands at and leaves from the same stand");
const names = seq.legs.map((l) => l.phases.map((p) => p.name));
for (const n of ["approach", "rollout", "taxi", "parked"]) assert.ok(names[0].includes(n), `landing has ${n}`);
for (const n of ["gate", "pushback", "taxi", "takeoff", "climb"]) assert.ok(names[1].includes(n), `take-off has ${n}`);

for (const leg of seq.legs) {
  let last = null;
  for (let t = 0; t < leg.dur; t += 1) {
    const m = moverAt(leg, t), p = m.position(m.pts[0].clone());
    if (last) assert.ok(p.distanceTo(last) < 160, `${leg.kind}: no jumps (second ${t}: ${p.distanceTo(last).toFixed(0)} m)`);
    assert.ok(p.y >= 0);
    last = p;
  }
}
// the recorded positions are on the path, at about the recorded time
const arr = seq.legs[0], t2 = (2 * MIN - arr.startsAt) / 1000, m2 = moverAt(arr, t2), p2 = m2.position(m2.pts[0].clone());
assert.ok(Math.hypot(p2.x - 5800, p2.z + 25) < 60, "passes through the recorded position");
// jumping about gives the same place as playing through
const a = moverAt(arr, 100.5), b = moverAt(arr, 0); for (let i = 0; i < 402; i++) b.step(0.25);
assert.ok(Math.abs(a.s - b.s) < 0.5, "seeking matches playing");
console.log("replay sequence: ok");
