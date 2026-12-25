// Fine tracks, bridges on the boarding side, the coastline and the sound levels.
import fs from "node:fs";
import assert from "node:assert";
import * as THREE from "three";
import { Airport } from "../public/js/ground.js";
import { buildJetBridges } from "../public/js/jet-bridges.js";
import { buildSequence, goAround, mergeTrack, movementsIn, pacing } from "../public/js/replay-plan.js";
import { naturalCoast, shoreStrip } from "../public/js/coast.js";
import { powerOf } from "../public/js/sound.js";
import { pathBetween, viewFor } from "../public/js/route-map.js";
import { join, rowsFromTrace } from "../api/_track.js";

const LAT0 = 19.0887, LON0 = 72.8679, at = (x, y) => [LAT0 + y / 110650, LON0 + x / 105250];
const data = JSON.parse(fs.readFileSync(new URL("../public/data/bom.json", import.meta.url))), ap = new Airport(data);

// ---- a readsb trace, one position a second, call sign only now and then
const T0 = 1_800_000_000, trace = [];
for (let k = 0; k <= 170; k++) { const x = 13500 - k * 72, far = Math.max(0, x - 1300); trace.push([k, ...at(x, 30), Math.round((15 + far * 0.0524 - 25) / 0.3048 / 25) * 25, 140, 270, 0, -700, k % 20 === 10 ? { flight: "IGO77   " } : null]); }
trace.push([400, ...at(-900, 260), "ground", 8, null, 0, 0, null], [401, null, null, "ground", 0, null, 0, 0, null]);
const rows = rowsFromTrace({ timestamp: T0, trace }, 0, Infinity);
assert.ok(rows.length > 40 && rows.length < 75, `thinned to a few seconds apart (${rows.length})`);
assert.ok(rows.every((r) => r[6] === "IGO77"), "call sign filled in throughout");
assert.equal(join(rows, rows).length, rows.length, "joining the same rows twice adds nothing");
assert.equal(rowsFromTrace(null, 0, 1).length, 0);

const coarse = [{ t: T0 * 1000 + 60e3, x: 9999, z: 0, ft: 1500, track: 270, kt: 140, flight: "IGO77", type: "A20N", reg: "" }, { t: T0 * 1000 + 900e3, x: -1480, z: -330, ft: null, track: 0, kt: 0, flight: "IGO77", type: "A20N", reg: "" }];
const merged = mergeTrack(coarse, rows, { type: "A20N", reg: "VT-TST" });
assert.ok(!merged.some((r) => r.x === 9999), "the fine track replaces the coarse one where both exist");
assert.ok(merged.some((r) => r.x === -1480), "and the coarse one fills the gaps");
const moves = movementsIn(merged);
assert.deepEqual(moves.map((m) => m.kind), ["arr"]);
const seq = buildSequence(ap, moves, { airline: "IGO", intl: false, priv: false, span: 35.8, len: 37.6 });
assert.ok(seq.legs[0].fine, "marked as finely recorded");
assert.ok(seq.legs[0].event > 60, "touchdown time known");

// ---- the film: long stretches shortened, landing itself at real speed, nothing skipped
const pace = pacing(seq), touch = seq.legs[0].event;
let watched = 0, t = 0;
while (t < seq.dur && watched < 2000) { const k = pace(t); assert.ok(k >= 1 && k <= 20); if (Math.abs(t - touch) < 12) assert.equal(k, 1, "touchdown at real speed"); t += k / 30; watched += 1 / 30; }
assert.ok(watched < seq.dur * 0.72, `a ${Math.round(seq.dur)} s visit plays in ${Math.round(watched)} s`);


// ---- a go-around: down, up, round the circuit and down again
const E = ap.resolveRunway("27"), put = (along, side) => ({ x: E.thr.x + E.dir.x * along - E.dir.y * side, z: E.thr.y + E.dir.y * along + E.dir.x * side });
const fly = [], leg = (n, a0, a1, s0, s1, f0, f1, track) => { for (let k = 0; k < n; k++) { const u = k / n; fly.push({ t: 1.8e12 + fly.length * 10e3, ...put(a0 + (a1 - a0) * u, s0 + (s1 - s0) * u), ft: f0 + (f1 - f0) * u, track, kt: 150, flight: "IGO77", type: "A20N", reg: "" }); } };
leg(16, -13000, -1500, 0, 0, 2600, 350, 270); leg(8, -1500, 5000, 0, 0, 350, 3000, 270); leg(5, 5000, 5000, 0, 5000, 3000, 3000, 0); leg(24, 5000, -13000, 5000, 5000, 3000, 2800, 90); leg(6, -13000, -13000, 5000, 0, 2800, 2600, 180); leg(17, -13000, -700, 0, 0, 2600, 150, 270);
const round = movementsIn([...fly, { ...fly.at(-1), t: fly.at(-1).t + 300e3, ft: null, kt: 0, ...put(2500, 300) }]);
assert.equal(round.length, 1); assert.ok(goAround(round[0].air), "spotted");
assert.equal(goAround(moves[0].air), null, "an ordinary landing isn't one");
const again = buildSequence(ap, round, { airline: "IGO", intl: false, priv: false, span: 35.8, len: 37.6 });
const low = again.legs[0].plan.pts.findIndex((q) => q.y < 150), high = again.legs[0].plan.pts.findIndex((q, i) => i > low && q.y > 800);
assert.ok(low > 0 && high > low, "the replay climbs away and comes back");
assert.ok(again.legs[0].event > 400);

// ---- every bridge meets the left side of a parked plane
const B = buildJetBridges(data.bridgeArms), L = 37.6;
for (const g of ap.gates.filter((q) => q.bridge)) {
  const c = g.door.clone().addScaledVector(g.out, ap.standDist(g, L)), h = Math.atan2(g.out.y, -g.out.x);
  B.tick(0.1, [{ plan: { gate: g }, onGround: true, mover: { done: true }, doors: [{ x: L * 0.36, y: 3.4, r: 2 }], len: L, heading: h, pos: new THREE.Vector3(c.x, 0, c.y), scheduled: true }]);
  const arm = B.list.find((b) => b.k === 1 && b.dock);
  assert.ok(arm, `a bridge reaches the stand at ${Math.round(g.door.x)}, ${Math.round(g.door.y)}`);
  assert.ok((arm.dock.at.x - c.x) * Math.sin(h) + (arm.dock.at.y - c.y) * Math.cos(h) < 0, "on the left");
  B.reset(g); B.tick(0.1, []);
}

// ---- coast: natural but close to the map, with no broken numbers
const shape = [[-9000, -9000], [-9000, 9000], [-3000, 9000], [-4000, 2000], [-3000, -9000]];
const coast = naturalCoast(shape, (a, b) => a[0] === -9000 || b[0] === -9000);
assert.ok(coast.length > 60 && coast.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)));
assert.ok(coast.filter((q) => !q.sea).every((q) => q.x > -4300 && q.x < -2700), "never strays far from the mapped shore");
const strip = shoreStrip(coast, false);
assert.ok(strip.index.count > 100 && Math.max(...strip.index.array) < strip.attributes.position.count);

assert.equal(powerOf({ mover: { phase: "parked", done: true, speed: 0 }, onGround: true }), 0, "parked planes are silent");
assert.ok(powerOf({ mover: { phase: "takeoff", speed: 40 }, onGround: true }) > powerOf({ mover: { phase: "approach", speed: 70 } }));
// ---- the card's map: every route stays whole and north stays up, even over the pole or the date line
for (const [n, far, km] of [["LHR", [51.47, -0.45], 7210], ["SFO", [37.62, -122.38], 13520], ["SYD", [-33.95, 151.18], 10160], ["PNQ", [18.58, 73.92], 125]]) {
  const B = [19.0887, 72.8679], line = pathBetween(B, far), see = viewFor(B, far), flat = line.map(see);
  const len = line.slice(1).reduce((s, q, i) => s + Math.acos(Math.min(1, q[0] * line[i][0] + q[1] * line[i][1] + q[2] * line[i][2])) * 6371, 0);
  assert.ok(Math.abs(len - km) < km * 0.03 + 3, `${n} ${Math.round(len)} km`);
  const steps = flat.slice(1).map((q, i) => Math.hypot(q[0] - flat[i][0], q[1] - flat[i][1]));
  assert.ok(Math.max(...steps) < 2.2 * Math.min(...steps), `${n} is one unbroken line`);
}
const shores = JSON.parse(fs.readFileSync(new URL("../public/data/land.json", import.meta.url)));
assert.ok(shores.rings.length > 200 && shores.rings.every((r) => r.length % 2 === 0));

console.log("route map, fine tracks, bridges, coast, sound: ok");
