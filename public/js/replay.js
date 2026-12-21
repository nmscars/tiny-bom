// "Replay the last hour": plays back the positions the server kept (see
// api/_history.js) about 30 times faster than real time, with the same plane
// models and paint as the live view. The live planes are hidden meanwhile and
// come back when the replay ends.

import * as THREE from "three";
import { buildAircraft } from "./aircraft.js";
import { airlineFor } from "./info.js";
import { toWorld } from "./planes.js";

const FT = 0.3048;
const SPEED = 30; // one hour in two minutes

function rowToAc(r) {
  return { hex: r[0], lat: r[1], lon: r[2], alt_baro: r[3] === "g" ? "ground" : r[3], track: r[4], gs: r[5], flight: r[6] || undefined, t: r[7] || undefined, r: r[8] || undefined };
}
const yOf = (ac) => (ac.alt_baro === "ground" ? 0 : Math.max(0, ac.alt_baro * FT + 25));
const angDiff = (a, b) => { let d = b - a; while (d > 180) d -= 360; while (d < -180) d += 360; return d; };

export function createReplay({ scene, fleet, camera, ui }) {
  let snaps = [], t = 0, t0 = 0, t1 = 0, playing = false, active = false;
  const ghosts = new Map(); // hex -> { group, ac }
  const tracks = new Map(); // hex -> [{ t, ac }]

  function ghostFor(ac) {
    let g = ghosts.get(ac.hex);
    if (!g) {
      const m = buildAircraft(ac, airlineFor(ac.flight));
      const group = new THREE.Group(); group.add(m.group);
      if (m.gear) m.gear.visible = true;
      scene.add(group);
      g = { group, model: m, ac };
      ghosts.set(ac.hex, g);
    }
    return g;
  }

  function place(time) {
    const seen = new Set();
    for (const [hex, list] of tracks) {
      // the two fixes either side of this moment; planes are shown only while the record has them
      let i = list.findIndex((f) => f.t > time);
      if (i === 0 || (i < 0 && time - list[list.length - 1].t > 45e3)) continue;
      if (i < 0) i = list.length - 1;
      const a = list[Math.max(0, i - 1)], b = list[i];
      if (b.t - a.t > 90e3 && time - a.t > 45e3) continue; // a long gap: the plane wasn't heard
      const k = b.t > a.t ? THREE.MathUtils.clamp((time - a.t) / (b.t - a.t), 0, 1) : 0;
      const wa = toWorld(a.ac.lat, a.ac.lon), wb = toWorld(b.ac.lat, b.ac.lon);
      const g = ghostFor(b.ac);
      g.group.position.set(wa.x + (wb.x - wa.x) * k, yOf(a.ac) + (yOf(b.ac) - yOf(a.ac)) * k, wa.z + (wb.z - wa.z) * k);
      const track = a.ac.track + angDiff(a.ac.track, b.ac.track) * k;
      g.group.rotation.y = ((90 - track) * Math.PI) / 180;
      // drawn larger far away, as in the live view
      g.group.scale.setScalar(THREE.MathUtils.clamp(camera.position.distanceTo(g.group.position) / 4500, 1, 3));
      if (g.model.gear) g.model.gear.visible = g.group.position.y < 900;
      g.group.visible = true;
      seen.add(hex);
    }
    for (const [hex, g] of ghosts) if (!seen.has(hex)) g.group.visible = false;
  }

  function hideLive(hidden) {
    for (const p of fleet.planes.values()) {
      if (hidden) { p.group.visible = false; if (p.trail) p.trail.visible = false; if (p.label) p.label.style.display = "none"; }
      else { p.group.visible = p.shown !== false; if (p.trail) p.trail.visible = true; if (p.label) p.label.style.display = ""; }
    }
  }

  async function start() {
    ui.status("Loading the last hour…");
    const q = new URLSearchParams(location.search).get("fakeHistory") ? "?fake=1" : "";
    let d;
    try { d = await fetch("/api/history" + q).then((r) => r.json()); } catch { d = null; }
    snaps = d?.snaps || [];
    if (snaps.length < 3) { ui.status("Nothing recorded yet. Plane positions are saved only while someone has the site open, so try again in a few minutes."); ui.done(); return false; }
    tracks.clear();
    for (const s of snaps) for (const r of s.a) {
      const ac = rowToAc(r);
      if (!tracks.has(ac.hex)) tracks.set(ac.hex, []);
      tracks.get(ac.hex).push({ t: s.t, ac });
    }
    t0 = snaps[0].t; t1 = snaps[snaps.length - 1].t; t = t0;
    active = playing = true;
    hideLive(true);
    ui.open(t0, t1);
    return true;
  }

  function stop() {
    active = playing = false;
    for (const g of ghosts.values()) { scene.remove(g.group); g.group.traverse((o) => o.geometry?.dispose?.()); }
    ghosts.clear(); tracks.clear();
    hideLive(false);
    ui.done();
  }

  function tick(dt) {
    if (!active) return;
    hideLive(true); // the live view keeps updating underneath; keep it out of sight
    if (playing) {
      t += dt * 1000 * SPEED;
      if (t >= t1) { t = t1; playing = false; ui.paused(true); }
    }
    place(t);
    ui.time(t, t0, t1);
  }

  return {
    start, stop, tick,
    get visible() { return [...ghosts.values()].filter((g) => g.group.visible).map((g) => g.group.position); },
    get active() { return active; },
    toggle() { if (t >= t1) t = t0; playing = !playing; ui.paused(!playing); },
    seek(frac) { t = t0 + (t1 - t0) * frac; },
  };
}
