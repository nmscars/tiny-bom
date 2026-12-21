// "Replay the last three hours": plays back the positions the server kept (see
// api/_history.js) about 60 times faster than real time, with the same plane
// models and paint as the live view. The live planes are hidden meanwhile and
// come back when the replay ends.

import * as THREE from "three";
import { buildAircraft } from "./aircraft.js";
import { airlineFor, prettyFlight } from "./info.js";
import { toWorld } from "./planes.js";

const FT = 0.3048;
const SPEED = 60; // three hours in three minutes

function rowToAc(r) {
  return { hex: r[0], lat: r[1], lon: r[2], alt_baro: r[3] === "g" ? "ground" : r[3], track: r[4], gs: r[5], flight: r[6] || undefined, t: r[7] || undefined, r: r[8] || undefined };
}
const yOf = (ac) => (ac.alt_baro === "ground" ? 0 : Math.max(0, ac.alt_baro * FT + 25));
const angDiff = (a, b) => { let d = b - a; while (d > 180) d -= 360; while (d < -180) d += 360; return d; };

export function createReplay({ scene, fleet, camera, ui }) {
  let snaps = [], t = 0, t0 = 0, t1 = 0, playing = false, active = false;
  const ghosts = new Map(); // hex -> { group, ac }
  const tracks = new Map(); // hex -> [{ t, ac }]
  // Name tags and short trails, so the replayed planes can be picked out from
  // the whole-airport view just like the live ones.
  const tagLayer = document.createElement("div");
  tagLayer.id = "rp-labels";
  document.body.appendChild(tagLayer);
  const v3 = new THREE.Vector3();
  const TRAIL_MS = 4 * 60e3, TRAIL_PTS = 24;

  function ghostFor(ac) {
    let g = ghosts.get(ac.hex);
    if (!g) {
      const m = buildAircraft(ac, airlineFor(ac.flight));
      const group = new THREE.Group(); group.add(m.group);
      if (m.gear) m.gear.visible = true;
      scene.add(group);
      const tag = document.createElement("div");
      tag.className = "label";
      const al = airlineFor(ac.flight);
      tag.style.setProperty("--c", al?.color || "#6b7785");
      tag.innerHTML = `<span></span><small></small>`;
      tagLayer.appendChild(tag);
      const trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(TRAIL_PTS * 3), 3));
      const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: al?.color || "#6b7785", transparent: true, opacity: 0.55, depthWrite: false }));
      trail.frustumCulled = false;
      scene.add(trail);
      g = { group, model: m, ac, tag, trail };
      ghosts.set(ac.hex, g);
    }
    return g;
  }

  // Interpolated world position of a plane at a moment, or null outside its record.
  function posAt(list, time) {
    if (!list.length || time < list[0].t || time > list[list.length - 1].t + 45e3) return null;
    let i = list.findIndex((f) => f.t > time);
    if (i < 0) i = list.length - 1;
    const a = list[Math.max(0, i - 1)], b = list[i];
    if (b.t - a.t > 90e3) return null; // not heard in between: don't draw a straight line across the gap
    const k = b.t > a.t ? THREE.MathUtils.clamp((time - a.t) / (b.t - a.t), 0, 1) : 0;
    const wa = toWorld(a.ac.lat, a.ac.lon), wb = toWorld(b.ac.lat, b.ac.lon);
    return { x: wa.x + (wb.x - wa.x) * k, y: yOf(a.ac) + (yOf(b.ac) - yOf(a.ac)) * k, z: wa.z + (wb.z - wa.z) * k };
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
      // trail: where this plane was over the last few minutes
      const arr = g.trail.geometry.attributes.position.array;
      let at = g.group.position, broken = false;
      for (let n = 0; n < TRAIL_PTS; n++) {
        // once the record has a gap, the rest of the trail stays where it broke off
        const q = broken ? null : posAt(list, time - TRAIL_MS * (n / (TRAIL_PTS - 1)));
        if (q && Math.hypot(q.x - at.x, q.z - at.z) < 4000) at = q; else if (n) broken = true;
        arr[n * 3] = at.x; arr[n * 3 + 1] = at.y + 2; arr[n * 3 + 2] = at.z;
      }
      g.trail.geometry.attributes.position.needsUpdate = true;
      g.trail.visible = true;
      // name tag above the plane
      v3.copy(g.group.position); v3.y += 18 * g.group.scale.x;
      v3.project(camera);
      if (v3.z > 1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1) { g.tag.style.display = "none"; continue; }
      g.tag.style.display = "";
      const ac = b.ac, alt = ac.alt_baro === "ground" ? "on ground" : `${Math.round(ac.alt_baro / 100) * 100} ft`;
      const name = prettyFlight(ac.flight) || ac.r || ac.hex;
      if (g.tagText !== name + alt) { g.tag.firstChild.textContent = name; g.tag.lastChild.textContent = alt; g.tagText = name + alt; }
      g.tag.style.transform = `translate(${((v3.x + 1) / 2) * innerWidth}px, ${((1 - v3.y) / 2) * innerHeight}px) translate(-50%, -100%)`;
    }
    for (const [hex, g] of ghosts) if (!seen.has(hex)) { g.group.visible = false; g.trail.visible = false; g.tag.style.display = "none"; }
  }

  function hideLive(hidden) {
    for (const p of fleet.planes.values()) {
      if (hidden) { p.group.visible = false; if (p.trail) p.trail.visible = false; if (p.label) p.label.style.display = "none"; }
      else { p.group.visible = p.shown !== false; if (p.trail) p.trail.visible = true; if (p.label) p.label.style.display = ""; }
    }
  }

  async function start() {
    ui.status("Loading the last three hours…");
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
    for (const g of ghosts.values()) {
      scene.remove(g.group); g.group.traverse((o) => o.geometry?.dispose?.());
      scene.remove(g.trail); g.trail.geometry.dispose(); g.trail.material.dispose(); g.tag.remove();
    }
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
