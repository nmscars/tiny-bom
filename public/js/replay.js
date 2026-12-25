import * as THREE from "three";
import { Plane } from "./planes.js";
import { buildSequence, mergeTrack, moverAt, movementsIn, tracksFrom, goAround, pacing } from "./replay-plan.js";

// Plays one aircraft's landing and/or take-off again. It draws its own copy of the
// plane; the live traffic carries on underneath, hidden until the replay is closed.
export const CHAPTER = {
  arr: { approach: "Approach", holding: "Approach", rollout: "Landing", taxi: "Taxi in", parked: "At the gate" },
  dep: { gate: "At the gate", pushback: "Pushback", taxi: "Taxi out", lineup: "Take-off", takeoff: "Take-off", climb: "Climb" },
};
const squash = (v) => String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function createReplay({ scene, airport, bridges }) {
  let tracks = null, moves = new Map(), at = 0, loading = null;
  const r = { active: false, plane: null, seq: null, t: 0, playing: false, rate: 1, leg: null, title: "" };

  // The last three hours of positions, asked for at most once a minute.
  async function load() {
    if (tracks && Date.now() - at < 60e3) return moves;
    loading ||= fetch("/api/history").then((x) => (x.ok ? x.json() : null)).then((d) => {
      if (!d?.snaps?.length) return;
      tracks = tracksFrom(d.snaps); at = Date.now(); moves = new Map();
      for (const [hex, rows] of tracks) { const m = movementsIn(rows); if (m.length) moves.set(hex, m); }
    }).catch(() => {}).finally(() => { loading = null; });
    await loading;
    return moves;
  }
  // This aircraft's movements: by its transponder, else its registration or call-sign.
  function find({ hex, reg, flight } = {}) {
    if (moves.has(hex)) return { hex, list: moves.get(hex) };
    const a = squash(reg), b = squash(flight);
    for (const [h, list] of moves) if ((a && squash(list[0].reg) === a) || (b && list.some((m) => squash(m.flight) === b))) return { hex: h, list };
    return null;
  }

  // The finer track for one landing or take-off, worked into the same shape as find()'s
  // answer. Gives back what we already had if it can't be fetched in time.
  const fetched = new Map();
  async function detail(hex, kind, at, have = null, ms = 4500) {
    const min = Math.round(at / 60e3), key = `${hex}:${min}`;
    if (!fetched.has(key)) fetched.set(key, fetch(`/api/track?hex=${hex}&at=${min}`).then((x) => (x.ok ? x.json() : null)).catch(() => null));
    const d = await Promise.race([fetched.get(key), new Promise((done) => setTimeout(done, ms))]);
    if (d && !d.final) setTimeout(() => fetched.delete(key), 90e3);
    if (!d?.rows?.length) return have;
    const list = movementsIn(mergeTrack(tracks?.get(hex), d.rows, d));
    const m = list.filter((q) => q.kind === kind && Math.abs(q.at - at) < 8 * 60e3).sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0];
    return m ? { hex, list, m, min } : have;
  }

  function start(found, { pick, ac, knownGate = null, intl = false, title = "" }) {
    stop();
    const m = pick || found.list[found.list.length - 1];
    const quiet = { airport: null, tryEstimate() {}, snapUntil: 0 };
    const p = new Plane({ category: "A3", ...ac, hex: `replay-${found.hex}`, t: ac?.t || m.type, r: ac?.r || m.reg, flight: ac?.flight || m.flight }, scene, quiet);
    p.intl = intl; p.scheduled = true; p.first = false; p.replay = true;
    p.ac = { flight: m.flight, t: ac?.t || m.type, r: ac?.r || m.reg, hex: found.hex };
    const seq = p.heli ? null : buildSequence(airport(), found.list, p, { knownGate, pick: m });
    if (!seq) { p.dispose(); return false; }
    Object.assign(r, { active: true, plane: p, seq, playing: true, rate: "auto", pace: pacing(seq), leg: null, taxiHeard: seq.legs.reduce((n, l) => n + (l.taxiHeard || 0), 0), title, link: `${found.hex}-${found.min ?? Math.round(m.at / 60e3)}-${m.kind[0]}`, fine: seq.legs.some((l) => l.fine) });
    const own = seq.legs.find((l) => l.kind === m.kind) || seq.legs[0];
    seek(own.from);
    return true;
  }
  function stop() {
    if (!r.active) return;
    bridges()?.reset(r.leg?.plan.gate);
    r.plane.dispose();
    Object.assign(r, { active: false, plane: null, seq: null, leg: null, playing: false });
  }

  // how many times faster than life it is playing
  const speed = () => (r.rate === "auto" ? r.pace(r.t) : r.rate);
  const legAt = (t) => r.seq.legs.find((l) => t < l.from + l.dur) || r.seq.legs[r.seq.legs.length - 1];
  function setLeg(leg, t) {
    const p = r.plane;
    r.leg = leg;
    p.mover = moverAt(leg, Math.min(t - leg.from, leg.dur));
    p.moverStart = Date.now();
    p.plan = leg.plan;
    p.ac.flight = leg.flight || p.ac.flight;
    p.turnaroundState = p.turnaround = p.parkedWallAt = p.parkedAt = null;
    sync();
  }
  function sync() {
    const p = r.plane, dep = r.leg.kind === "dep";
    p.atGate = dep && p.mover.wait > 11.5;
    p.departing = dep && !p.atGate;
  }
  function seek(t) {
    r.t = THREE.MathUtils.clamp(t, 0, r.seq.dur);
    const leg = legAt(r.t), p = r.plane;
    if (r.leg) bridges()?.reset(r.leg.plan.gate);
    setLeg(leg, r.t);
    const m = p.mover;
    m.position(p.pos);
    p.trackDeg = m.track(); p.heading = p.targetHeading(); p.bank = 0;
    p.onGround = !["approach", "holding", "climb"].includes(m.phase);
    p.pitch = p.targetPitch = p.estimatedAttitude(m.phase);
    p.gearExtension = p.onGround || (leg.kind === "arr" ? p.pos.y < 700 : p.pos.y < 100) ? 1 : 0;
    p.trailPts = []; p.trailGeo.setDrawRange(0, 0);
    // jumping to a plane that has stood there a while finds its bridge already in place
    p.bridgeSeen = !(p.atGate || (m.done && r.t - leg.from > (leg.phases[leg.phases.length - 1].t + 11)));
  }

  // Move on by dt seconds of real time and draw. Returns seconds of replay time passed.
  function tick(dt, camera) {
    if (!r.active) return 0;
    let step = r.playing ? dt * speed() : 0;
    if (r.t + step >= r.seq.dur) { step = Math.max(0, r.seq.dur - r.t); r.playing = false; }
    r.t += step;
    const leg = legAt(r.t);
    if (leg !== r.leg) { const seen = r.plane.bridgeSeen; setLeg(leg, r.t); r.plane.bridgeSeen = seen; r.plane.heading = r.plane.heading ?? 0; }
    sync();
    const now = Date.now(), p = r.plane;
    if (step > 0) {
      const n = Math.ceil(step / 0.2);
      for (let i = 0; i < n; i++) p.tick(now, step / n, camera, false);
    } else { const k = p.mover; p.mover = Object.assign(Object.create(k), { step() {} }); p.tick(now, 0, camera, false); p.mover = k; }
    return step;
  }

  const info = () => {
    const leg = r.leg, local = r.t - leg.from, ph = [...leg.phases].reverse().find((q) => q.t <= local + 0.01) || leg.phases[0];
    const p = r.plane;
    return { speed: speed(), phase: ph.name, toEvent: leg.event === null ? Infinity : leg.event - local, chapter: CHAPTER[leg.kind][ph.name] || "", clock: leg.startsAt + local * 1000, ft: p.onGround ? 0 : Math.round(p.pos.y / 0.3048 / 50) * 50, kmh: Math.round(p.mover.speed * 3.6), t: r.t, dur: r.seq.dur };
  };
  // Jump points, one for each stage of the sequence.
  const chapters = () => {
    const out = [];
    for (const l of r.seq.legs) for (const ph of l.phases) {
      const name = CHAPTER[l.kind][ph.name];
      if (!name || out[out.length - 1]?.name === name || (l.kind === "arr" && out.some((c) => c.leg === l && c.name === name))) continue;
      out.push({ name, t: l.from + ph.t, leg: l });
    }
    return out;
  };
  // Flights worth a look among everything recorded: [{ what, hex, m, list, note }].
  function moments({ sizeOf, kmOf, isAirline, big = 65 }) {
    const all = [...moves].flatMap(([hex, list]) => list.map((m) => ({ hex, m, list }))).filter((q) => isAirline(q.m)).sort((a, b) => b.m.at - a.m.at);
    const used = new Set(), out = [];
    const add = (what, q, note = 0) => { if (!q || used.has(q.m)) return; used.add(q.m); out.push({ what, ...q, note }); };
    const top = (score, least) => all.filter((q) => !used.has(q.m)).reduce((b, q) => { const s = score(q); return s > least && s > (b?.s || 0) ? { q, s } : b; }, null);
    for (const q of all) if (q.m.kind === "arr" && goAround(q.m.air)) add("Called-off landing", q);
    const size = top((q) => sizeOf(q.m), big - 0.5); if (size) add("Biggest plane", size.q);
    const far = top((q) => kmOf(q.m), 3000); if (far) add("Longest flight", far.q, Math.round(far.s));
    const quick = all.reduce((b, q) => {
      const next = q.m.kind === "arr" && q.list[q.list.indexOf(q.m) + 1], gap = next && next.kind === "dep" ? (next.at - q.m.at) / 60e3 : 0;
      return gap > 15 && gap < 75 && gap < (b?.gap || 999) && !used.has(next) ? { q: { ...q, m: next }, gap } : b;
    }, null);
    if (quick) add("Quickest turnaround", quick.q, Math.round(quick.gap));
    return out.slice(0, 5);
  }
  // The newest landings and take-offs, for the Board tab.
  const recent = (n = 8) => [...moves].flatMap(([hex, list]) => list.map((m) => ({ hex, m, list }))).sort((a, b) => b.m.at - a.m.at).slice(0, n * 3);
  return { state: r, load, find, detail, start, stop, seek, tick, info, chapters, recent, moments, get ready() { return !!tracks; } };
}
