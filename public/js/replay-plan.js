import * as THREE from "three";
import { Mover } from "./ground.js";

// Turns the once-a-minute positions kept by /api/history into a full, smooth
// sequence for one aircraft: approach, landing, taxi in and parking, and/or
// pushback, taxi out, take-off and climb. The airborne part follows the real
// recorded positions; between them, and on the ground, the path is filled in.

const LAT0 = 19.0887, LON0 = 72.8679, MLAT = 110650, MLON = 105250, FT = 0.3048, KT = 0.514444;
const MIN = 60e3;
const hav = (r) => Math.hypot(r.x, r.z);

// snaps -> Map of hex -> [{ t, x, z, ft (null on the ground), track, kt, flight, type, reg }]
export function tracksFrom(snaps) {
  const out = new Map();
  for (const s of snaps || []) for (const r of s.a || []) {
    const [hex, lat, lon, alt, track, kt, flight, type, reg] = r;
    const q = { t: s.t, x: (lon - LON0) * MLON, z: -(lat - LAT0) * MLAT, ft: alt === "g" ? null : alt, track, kt, flight: String(flight || "").trim(), type, reg };
    if (q.ft !== null && (kt < 60 || (track === 0 && kt === 0))) continue; // half-heard positions
    if (!out.has(hex)) out.set(hex, []);
    const list = out.get(hex), last = list[list.length - 1];
    if (last && last.x === q.x && last.z === q.z && q.ft !== null && last.ft !== null) continue; // stale repeat
    list.push(q);
  }
  return out;
}

// Rows from /api/track ([t, lat, lon, ft | "g", track, kt, flight]) laid over what we had.
export function mergeTrack(rows, fine, { type = "", reg = "" } = {}) {
  const snaps = fine.map(([t, lat, lon, alt, track, kt, flight]) => ({ t, a: [["x", lat, lon, alt, track, kt, flight, type, reg]] }));
  const dense = tracksFrom(snaps).get("x") || [];
  const near = (t) => { let a = 0, b = dense.length; while (a < b) { const m = (a + b) >> 1; if (dense[m].t < t) a = m + 1; else b = m; } return [dense[a - 1], dense[a]].some((q) => q && Math.abs(q.t - t) < 25e3); };
  return [...dense, ...(rows || []).filter((r) => !near(r.t))].sort((a, b) => a.t - b.t);
}

// Every landing and take-off found in one aircraft's track, oldest first.
export function movementsIn(rows) {
  const runs = [];
  rows.forEach((r, i) => {
    if (r.ft === null) return;
    const run = runs[runs.length - 1];
    if (run && run.to === i - 1 && r.t - rows[i - 1].t < 6 * MIN) run.to = i;
    else runs.push({ from: i, to: i });
  });
  const low = (r) => r.ft < 2600 && hav(r) < 11000;
  const out = [];
  for (const { from, to } of runs) {
    const a = rows[from], b = rows[to], before = rows[from - 1], after = rows[to + 1];
    const climbing = b.ft > a.ft + 300, sinking = b.ft < a.ft - 300;
    const leftGround = before && before.ft === null && a.t - before.t < 25 * MIN;
    const metGround = after && after.ft === null && after.t - b.t < 15 * MIN;
    const flight = (list) => { const n = list.map((r) => r.flight).filter(Boolean); return n[n.length - 1] || ""; };
    if (low(a) && (climbing || (leftGround && !sinking))) {
      const ground = [];
      for (let i = from - 1; i >= 0 && rows[i].ft === null && a.t - rows[i].t < 45 * MIN; i--) ground.unshift(rows[i]);
      out.push({ kind: "dep", air: rows.slice(from, to + 1), ground, at: a.t, flight: flight(rows.slice(from, to + 1)) });
    }
    if (low(b) && (sinking || (metGround && !climbing))) {
      const ground = [];
      for (let i = to + 1; i < rows.length && rows[i].ft === null && rows[i].t - b.t < 45 * MIN; i++) ground.push(rows[i]);
      out.push({ kind: "arr", air: rows.slice(from, to + 1), ground, at: b.t, flight: flight(rows.slice(from, to + 1)) });
    }
  }
  return out.sort((p, q) => p.at - q.at).map((m) => ({ ...m, type: rows.find((r) => r.type)?.type || "", reg: rows.find((r) => r.reg)?.reg || "" }));
}

// A landing called off: low near the airport, up again, and round for another try.
export function goAround(air) {
  let found = null;
  for (let i = 1; i < air.length - 1; i++) {
    const r = air[i];
    if (r.ft > 2000 || hav(r) > 7000 || (found && r.ft >= found.ft)) continue;
    let from = 0, to = 0;
    for (let a = i - 1; a >= 0 && r.t - air[a].t < 10 * MIN; a--) from = Math.max(from, air[a].ft);
    for (let b = i + 1; b < air.length && air[b].t - r.t < 10 * MIN; b++) to = Math.max(to, air[b].ft);
    if (from > r.ft + 900 && to > r.ft + 900) found = r;
  }
  return found;
}

// How fast to play each part so that a whole visit makes a short film: the long, even
// stretches run quicker; everything worth watching keeps its real speed.
// a stage: seconds kept at real speed at its start and end, and what the middle shrinks to
const PACE = { approach: [6, 24, 9], holding: [2, 2, 3], rollout: [15, 3, 6], taxi: [6, 6, 13], pushback: [9, 7, 7], climb: [24, 4, 7], parked: [16, 2, 3] };
const RAMP = 1.6, TOP = 20; // seconds of watching to change speed
export function pacing(seq) {
  const spans = [];
  for (const l of seq.legs) l.phases.forEach((p, i) => {
    const from = l.from + p.t, to = l.from + (l.phases[i + 1]?.t ?? l.dur), last = spans[spans.length - 1];
    if (last && last.name === p.name && last.to === from) last.to = to; else spans.push({ name: p.name, from, to });
  });
  const fast = [];
  for (const s of spans) {
    const q = PACE[s.name];
    if (!q) continue;
    const from = s.from + q[0], to = s.to - q[1], k = Math.min(TOP, (to - from) / q[2]);
    if (k > 1.25) fast.push({ from, to, k });
  }
  return (t) => {
    const f = fast.find((q) => t >= q.from && t < q.to);
    if (!f) return 1;
    // speed that grows steadily with watching time is a square root of distance covered
    const grow = (f.k - 1) / RAMP, ease = (d) => Math.sqrt(1 + 2 * grow * Math.max(0, d));
    return Math.min(f.k, ease(t - f.from), ease(f.to - t));
  };
}

// ---- paths ---------------------------------------------------------------
const dirOf = (deg) => new THREE.Vector2(Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180));
const heightOf = (r) => Math.max(0, r.ft * FT + 25);

// Smooth curve through nodes { x, y, z, v, dir }, leaving and arriving along each dir.
function curve(nodes) {
  const out = [nodes[0]];
  const slope = nodes.map((n, i) => {
    const a = nodes[Math.max(0, i - 1)], b = nodes[Math.min(nodes.length - 1, i + 1)];
    return (b.y - a.y) / Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));
  });
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i], chord = new THREE.Vector2(b.x - a.x, b.z - a.z), d = chord.length();
    if (d < 1) continue;
    chord.divideScalar(d);
    const ta = a.dir && a.dir.dot(chord) > 0 ? a.dir : chord, tb = b.dir && b.dir.dot(chord) > 0 ? b.dir : chord;
    const n = Math.max(2, Math.min(24, Math.round(d / 160)));
    const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
    for (let j = 1; j <= n; j++) {
      const k = j / n, k2 = k * k, k3 = k2 * k, h1 = 2 * k3 - 3 * k2 + 1, h2 = k3 - 2 * k2 + k, h3 = -2 * k3 + 3 * k2, h4 = k3 - k2;
      const p = {
        x: h1 * a.x + h2 * ta.x * d + h3 * b.x + h4 * tb.x * d,
        z: h1 * a.z + h2 * ta.y * d + h3 * b.z + h4 * tb.y * d,
        y: THREE.MathUtils.clamp(h1 * a.y + h2 * slope[i - 1] * d + h3 * b.y + h4 * slope[i] * d, lo, hi),
        v: a.v + (b.v - a.v) * k,
      };
      out.push(j === n ? { ...b, y: p.y } : p);
    }
  }
  return out;
}

// Rounds the corners of a taxi route so the plane sweeps through its turns.
function roundCorners(pts) {
  const flagged = (p) => p.park || p.rev || p.touchdown || p.lineup || p.takeoffRoll || p.liftoff;
  const out = [];
  pts.forEach((p, i) => {
    const a = pts[i - 1], b = pts[i + 1];
    if (!a || !b || p.y > 0 || a.y > 0 || b.y > 0 || flagged(p)) return out.push(p);
    const la = Math.hypot(p.x - a.x, p.z - a.z), lb = Math.hypot(b.x - p.x, b.z - p.z), cut = Math.min(28, la * 0.48, lb * 0.48);
    if (cut < 1.5) return out.push(p);
    const s = { x: p.x + ((a.x - p.x) / la) * cut, z: p.z + ((a.z - p.z) / la) * cut }, e = { x: p.x + ((b.x - p.x) / lb) * cut, z: p.z + ((b.z - p.z) / lb) * cut };
    for (let j = 0; j <= 6; j++) {
      const k = j / 6, m = 1 - k;
      out.push({ ...p, x: m * m * s.x + 2 * m * k * p.x + k * k * e.x, z: m * m * s.z + 2 * m * k * p.z + k * k * e.z });
    }
  });
  return out;
}

const angleGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

// The runway end a landing or take-off used, from the lowest recorded position.
function runwayFor(ap, move) {
  const arr = move.kind === "arr", r = arr ? move.air[move.air.length - 1] : move.air[0], p = new THREE.Vector2(r.x, r.z);
  let best = null, score = Infinity;
  for (const e of ap.ends) {
    const rel = p.clone().sub(e.thr), along = rel.dot(e.dir), lat = Math.abs(rel.x * e.dir.y - rel.y * e.dir.x);
    if (arr ? along > e.len * 0.5 : along < 200) continue;
    const s = angleGap(r.track, e.hdg) * 40 + lat * (2500 / Math.max(2500, Math.abs(along)));
    if (s < score) { score = s; best = e; }
  }
  return score < 5200 ? best : ap.defaultEnd();
}

// The stand: where the plane was heard standing still, or a free one that suits it.
function gateFor(ap, move, plane, known) {
  if (known) return known;
  const spots = move.ground.filter((r) => r.kt <= 3);
  const spot = (move.kind === "arr" ? spots[spots.length - 1] : spots[0]) || (move.kind === "arr" ? move.ground[move.ground.length - 1] : move.ground[0]);
  const term = ap.terminalFor(plane.airline, plane.intl, plane.priv);
  const stand = (g) => g.door.clone().addScaledVector(g.out, ap.standDist(g, plane.len));
  const roomy = (g) => { const u = ap.footprint(g, plane.span, plane.len); return [-1, 1].every((k) => !ap.inBuilding(u.c.clone().addScaledVector(u.u, k * (u.hu - 2.5)))); };
  if (spot) {
    const at = new THREE.Vector2(spot.x, spot.z);
    const near = ap.gates.filter(roomy).map((g) => ({ g, d: stand(g).distanceTo(at) })).sort((a, b) => a.d - b.d)[0];
    if (near && near.d < 110) return near.g;
  }
  const pool = ap.gates.filter((g) => g.term === term && roomy(g));
  return pool.find((g) => !g.busy) || pool[0] || null;
}

// Positions a second or two apart are more than the curve needs (and their small wobbles
// would show): keep one every few hundred metres, and always the last.
function thin(nodes, apart = 260) {
  const keep = nodes.filter((n, i, all) => i === 0 || i === all.length - 1 || (n._d = Math.hypot(n.x - all[i - 1].x, n.z - all[i - 1].z)) >= 0);
  let run = 0;
  const out = keep.filter((n, i) => { if (i === 0) return true; run += n._d || 0; if (run < apart && i < keep.length - 1) return false; run = 0; return true; });
  if (out.length > 2 && Math.hypot(out.at(-1).x - out.at(-2).x, out.at(-1).z - out.at(-2).z) < apart * 0.5) out.splice(-2, 1);
  for (const n of out) delete n._d;
  nodes.splice(0, nodes.length, ...out);
}

// Where the plane was heard taxiing, oldest first: not on the runway, not on its stand.
export function heardTaxiing(ap, move, gate, e) {
  const rows = move.kind === "arr" ? move.ground.filter((r) => r.t - move.at < 25 * MIN) : move.ground.filter((r) => move.at - r.t < 30 * MIN);
  // a quick turnaround: keep only this side of the time it stood still
  const still = rows.map((r) => r.kt <= 1 && Math.hypot(r.x - gate.door.x, r.z - gate.door.y) < 110);
  const use = move.kind === "arr" ? (still.includes(true) ? rows.slice(0, still.indexOf(true)) : rows) : rows.slice(still.lastIndexOf(true) + 1);
  return use.filter((r) => {
    if (r.kt > 60 || Math.hypot(r.x - gate.door.x, r.z - gate.door.y) < 100) return false;
    const rel = new THREE.Vector2(r.x, r.z).sub(e.thr), along = rel.dot(e.dir);
    return !(along > -100 && along < e.len + 100 && Math.abs(rel.cross(e.dir)) < 45);
  });
}
const toSegment = (px, py, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, k = THREE.MathUtils.clamp(((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(px - a.x - dx * k, py - a.y - dy * k);
};
// Makes the taxiways the plane was heard on, and those between, the attractive ones.
function preferHeard(ap, heard, first, last) {
  if (!heard.length) return null;
  const line = [first, ...heard.map((r) => new THREE.Vector2(r.x, r.z)), last], on = new Set();
  for (const p of line.slice(1, -1)) {
    let best = null, bd = 40;
    ap.nodes.forEach((a, u) => { for (const [v] of ap.adj[u]) if (v > u) { const d = toSegment(p.x, p.y, a, ap.nodes[v]); if (d < bd) { bd = d; best = [a, ap.nodes[v]]; } } });
    if (best) { on.add(best[0]).add(best[1]); }
  }
  return (a, b, w) => {
    if (on.has(a) && on.has(b)) return w * 0.2;
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    let d = Infinity;
    for (let i = 1; i < line.length; i++) d = Math.min(d, toSegment(x, y, line[i - 1], line[i]));
    return w * (1 + Math.min(d, 400) / 50);
  };
}
const nearTo = (pts, heard, m = 45) => heard.filter((r) => pts.some((q, i) => i && toSegment(r.x, r.z, { x: pts[i - 1].x, y: pts[i - 1].z }, { x: q.x, y: q.z }) < m)).length;

// Straight-in final approach used when little or nothing of the real one was heard.
const FINAL_KM = 11;

function arrivalPlan(ap, move, plane, known) {
  const e = runwayFor(ap, move), gate = gateFor(ap, move, plane, known);
  if (!e || !gate) return null;
  const mine = { ...gate, len: plane.len, span: plane.span };
  const nodes = [], around = goAround(move.air), again = around ? around.t + 2.5 * MIN : 0;
  for (const r of move.air) {
    const rel = new THREE.Vector2(r.x, r.z).sub(e.thr), along = rel.dot(e.dir), d = hav(r);
    // the first try and the way round again are flown just as recorded
    if (around && r.t > around.t - 5 * MIN && (r.t < again || Math.abs(rel.cross(e.dir)) > 900)) {
      nodes.push({ x: r.x, z: r.z, y: Math.max(30, heightOf(r)), v: THREE.MathUtils.clamp(r.kt * KT, 62, 130), dir: dirOf(r.track), t: r.t, along });
      continue;
    }
    if (d > 26000 || r.ft > 9000 || along > -900) { if (!around && (d > 26000 || r.ft > 9000)) nodes.length = 0; continue; }
    const final = 15 + Math.max(0, -along) * 0.0524, u = THREE.MathUtils.clamp((-along - 3000) / 9000, 0, 1);
    nodes.push({ x: r.x, z: r.z, y: final + (heightOf(r) - final) * u, v: THREE.MathUtils.clamp(r.kt * KT, 58, 130), dir: dirOf(r.track), t: r.t, along });
  }
  thin(nodes);
  // forget anything heard before a long silence
  for (let i = nodes.length - 1; i > 0; i--) if (nodes[i].t - nodes[i - 1].t > 3.2 * MIN) { nodes.splice(0, i); break; }
  const real = nodes.length;
  if (!real || nodes[0].along > -FINAL_KM * 1000 * 0.45) {
    const back = -FINAL_KM * 1000, q = e.thr.clone().addScaledVector(e.dir, back);
    nodes.unshift({ x: q.x, z: q.y, y: 15 - back * 0.0524, v: 76, dir: e.dir });
  }
  const at = (d, y, v, extra) => { const q = e.thr.clone().addScaledVector(e.dir, d); return { x: q.x, y, z: q.y, v, dir: e.dir, ...extra }; };
  const last = nodes[nodes.length - 1];
  const lastAlong = new THREE.Vector2(last.x, last.z).sub(e.thr).dot(e.dir);
  if (lastAlong < -3500) nodes.push(at(-2600, 15 + 2600 * 0.0524, 70));
  nodes.push(at(0, 15, 69));
  const pts = curve(nodes);
  pts.push(at(200, 5.5, 68), at(330, 1.1, 66), at(430, 0, 64, { touchdown: true }));
  // roll out to the first sensible exit that leads to the stand
  const minRoll = plane.span < 30 ? 700 : 1300;
  const exits = e.exits.filter((x) => x.along > 430 + minRoll && x.along < e.len - 200);
  let taxi = null, off = null;
  const heard = heardTaxiing(ap, move, mine, e);
  if (heard.length) { // it left the runway a little before the first place it was heard taxiing
    const f = new THREE.Vector2(heard[0].x, heard[0].z), rel = f.clone().sub(e.thr), side = Math.abs(rel.cross(e.dir));
    const x = side < 450 ? exits.filter((q) => q.along < rel.dot(e.dir) + 80).sort((a, b) => ap.nodes[a.node].distanceTo(f) - ap.nodes[b.node].distanceTo(f))[0] : null;
    if (x) { taxi = ap.route(x.node, gate.access, preferHeard(ap, heard, ap.nodes[x.node], ap.nodes[gate.access])); off = taxi && x; }
  }
  if (!taxi) for (const x of exits.slice(0, 6)) { taxi = ap.route(x.node, gate.access); if (taxi) { off = x; break; } }
  if (!taxi) return null;
  pts.push(at(off.along - 60, 0, 14));
  const ground = [];
  ap.appendTaxi(ground, taxi, mine);
  const all = [...pts, ...ground].map(({ dir, t, along, ...q }) => q);
  return { plan: { pts: roundCorners(all), runway: e.name, gate: mine, home: gate }, taxiHeard: nearTo(ground, heard), realPoints: real, anchorT: real ? last.t : move.at, anchorS: last };
}

function departurePlan(ap, move, plane, known) {
  const e = runwayFor(ap, move), gate = gateFor(ap, move, plane, known);
  if (!e || !gate) return null;
  const mine = { ...gate, len: plane.len, span: plane.span };
  const taxiing = heardTaxiing(ap, move, mine, e), entry = [...e.exits].sort((a, b) => a.along - b.along)[0];
  const plan = ap.planTaxiOut(mine, e.name, "recorded take-off", entry && preferHeard(ap, taxiing, ap.nodes[gate.access], ap.nodes[entry.node]));
  if (!plan) return null;
  const lift = plan.pts.findIndex((p) => p.liftoff), rot = plan.pts[lift], made = plan.pts.slice(lift + 1);
  const r0 = new THREE.Vector2(rot.x, rot.z);
  const nodes = [];
  let prev = null;
  for (const r of move.air) {
    const along = new THREE.Vector2(r.x, r.z).sub(r0).dot(e.dir), d = Math.hypot(r.x - rot.x, r.z - rot.z);
    if (prev && r.t - prev.t > 3.2 * MIN) break;
    prev = r;
    if (!nodes.length && along < 900) continue;
    const y = heightOf(r);
    nodes.push({ x: r.x, z: r.z, y: Math.min(y, 10 + d * 0.16), v: THREE.MathUtils.clamp(r.kt * KT, 82, 150), dir: dirOf(r.track), t: r.t });
    if (y > 2300 || d > 24000) break;
  }
  const heard = nodes.length;
  thin(nodes);
  const real = nodes.length;
  const start = { ...rot, y: 0, dir: e.dir };
  const air = real ? nodes : made.map((q) => ({ ...q, dir: e.dir }));
  if (real === 1) { const n = nodes[0], q = n.dir; for (const k of [4000, 9000]) air.push({ x: n.x + q.x * k, z: n.z + q.y * k, y: n.y + k * 0.09, v: 120, dir: q }); }
  // leave the ground gently: a short float before the climb proper
  const float = { x: rot.x + e.dir.x * 260, z: rot.z + e.dir.y * 260, y: 9, v: 82, dir: e.dir };
  const climb = curve([start, float, ...air]).slice(1);
  const pts = [...plan.pts.slice(0, lift + 1), ...climb].map(({ dir, t, along, ...q }) => q);
  return { plan: { ...plan, pts: roundCorners(pts), home: gate, wait: gate.bridge ? 14 : 4 }, taxiHeard: nearTo(plan.pts.slice(0, lift), taxiing), realPoints: heard, anchorT: real ? nodes[0].t : move.at, anchorS: real ? nodes[0] : float };
}

// ---- a leg, played or scrubbed ------------------------------------------
const STEP = 0.25;
const SAVE = ["s", "speed", "done", "wait", "lineupElapsed", "lineupComplete", "arrivalHoldComplete"];
const PARK_TAIL = 24; // seconds to watch the bridge and the crew after parking

function timeLeg(kind, built) {
  const m = new Mover(built.plan), keys = [], phases = [];
  let t = 0, parked = 0, anchor = null;
  const pos = new THREE.Vector3();
  while (t < 45 * 60) {
    if (Math.abs(t - Math.round(t)) < 1e-6) keys.push(Object.fromEntries(SAVE.map((k) => [k, m[k]])));
    const ph = kind === "dep" && m.wait > 0 ? "gate" : m.phase;
    if (phases[phases.length - 1]?.name !== ph) phases.push({ name: ph, t });
    m.position(pos);
    const d = Math.hypot(pos.x - built.anchorS.x, pos.z - built.anchorS.z);
    if (!anchor || d < anchor.d) anchor = { d, t };
    if (m.done) { parked += STEP; if (kind === "dep" || parked >= PARK_TAIL) break; }
    m.step(STEP); t += STEP;
  }
  if (kind === "dep") t = Math.max(1, t - 1); // stop while it is still flying away
  return { kind, plan: built.plan, dur: t, keys, phases, startsAt: built.anchorT - anchor.t * 1000, realPoints: built.realPoints, taxiHeard: built.taxiHeard || 0, event: phases.find((p) => p.name === (kind === "arr" ? "rollout" : "climb"))?.t ?? null };
}
export function moverAt(leg, t) {
  const m = new Mover(leg.plan), i = Math.max(0, Math.min(leg.keys.length - 1, Math.floor(t)));
  Object.assign(m, leg.keys[i]);
  for (let q = i; q < t - 1e-6; q += STEP) m.step(Math.min(STEP, t - q));
  return m;
}

// The whole sequence for the latest visit: the landing and, if it has already
// left again, the take-off that followed.
export function buildSequence(ap, moves, plane, { knownGate = null, pick = null } = {}) {
  if (!moves.length) return null;
  const end = pick ? moves.indexOf(pick) : moves.length - 1;
  let use = [moves[end]];
  if (use[0].kind === "dep" && moves[end - 1]?.kind === "arr") use.unshift(moves[end - 1]);
  else if (pick && use[0].kind === "arr" && moves[end + 1]?.kind === "dep") use.push(moves[end + 1]);
  // both halves share one stand
  let gate = knownGate;
  if (!gate && use.length > 1) gate = gateFor(ap, { kind: "arr", ground: [...use[0].ground, ...use[1].ground] }, plane, null);
  const legs = [];
  let at = 0;
  for (const m of use) {
    const built = m.kind === "arr" ? arrivalPlan(ap, m, plane, gate) : departurePlan(ap, m, plane, gate);
    if (!built) continue;
    const leg = timeLeg(m.kind, built);
    leg.fine = m.air.length > 8 && (m.air.at(-1).t - m.air[0].t) / (m.air.length - 1) < 20e3;
    leg.flight = m.flight; leg.from = at; at += leg.dur;
    legs.push(leg);
  }
  return legs.length ? { legs, dur: at } : null;
}
