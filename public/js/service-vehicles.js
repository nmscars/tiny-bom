import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";

// Ground-handling vehicles that drive up to a parked plane for each stage of
// its turnaround and leave again: a belt loader with baggage carts at the rear
// hold, a fuel truck under the right wing, a catering truck whose box lifts to
// the front right door, and an apron bus at remote stands. Coordinates are in
// the plane's own frame: x towards the nose, +z its right side, y up.
const mats = {};
const mat = (k, c, r = 0.7) => mats[k] || (mats[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r }));
const box = (g, w, h, d, m, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
const wheels = (g, xs, half, r = 0.4) => {
  const geo = new THREE.CylinderGeometry(r, r, 0.25, 10); geo.rotateX(Math.PI / 2);
  for (const x of xs) for (const s of [-1, 1]) { const w = new THREE.Mesh(geo, mat("tyre", 0x22282d, 0.9)); w.position.set(x, r, s * half); g.add(w); }
};
const beacon = (g, x, y) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa91e, toneMapped: false })); b.position.set(x, y, 0); g.add(b); };

// Every vehicle is built facing +x (its front), centred on its own origin.
function fuelTruck() {
  const g = new THREE.Group(), white = mat("fw", 0xe8eaea), red = mat("fr", 0xc8332b), glass = mat("gl", 0x38515e, 0.25);
  box(g, 2.2, 2.0, 2.4, white, 3.3, 1.5, 0);
  box(g, 0.1, 0.8, 2.1, glass, 4.41, 1.9, 0);
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 6.4, 14), white); tank.rotation.z = Math.PI / 2; tank.position.set(-0.8, 1.85, 0); g.add(tank);
  box(g, 6.5, 0.18, 2.36, red, -0.8, 1.2, 0);
  box(g, 9.2, 0.4, 2.2, mat("dk", 0x2d353b, 0.6), 0, 0.7, 0);
  wheels(g, [3.2, -2.4, -3.6], 1.05, 0.5);
  beacon(g, 3.3, 2.65);
  return g;
}
function cateringTruck() {
  const g = new THREE.Group(), white = mat("cw", 0xeef0f1), grey = mat("cg", 0x8b949b), glass = mat("gl", 0x38515e, 0.25);
  box(g, 2.0, 2.0, 2.4, white, 3.4, 1.45, 0);
  box(g, 0.1, 0.8, 2.1, glass, 4.41, 1.85, 0);
  box(g, 8.6, 0.45, 2.3, mat("dk", 0x2d353b, 0.6), 0, 0.72, 0);
  const lift = new THREE.Group(); g.add(lift);
  box(lift, 5.6, 2.3, 2.5, white, -0.6, 1.15, 0);
  box(lift, 5.62, 0.25, 2.52, mat("cb", 0x2f6fb5), -0.6, 1.6, 0);
  box(lift, 1.2, 0.15, 2.6, grey, -3.9, 0, 0); // platform to the door
  const scissor = box(g, 0.2, 1, 0.2, grey, -0.6, 1, 0);
  wheels(g, [3.2, -2.8], 1.1, 0.45);
  beacon(g, 3.4, 2.55);
  g.userData.lift = lift; g.userData.scissor = scissor;
  lift.position.y = 1.0;
  return g;
}
function beltLoader(h) {
  const g = new THREE.Group(), yellow = mat("by", 0xe4b530, 0.75), dark = mat("dk", 0x2d353b, 0.6);
  box(g, 5.0, 0.5, 1.6, yellow, 0, 0.6, 0);
  const run = Math.hypot(6.5, h - 0.9), belt = box(g, run, 0.15, 0.9, dark, -0.4, (h + 0.9) / 2, 0);
  belt.rotation.z = -Math.atan2(h - 0.9, 6.5); // high end at the back (-x) where the hold door is
  // suitcases riding up the belt
  g.userData.bags = ["#8c2f39", "#2f5d8c", "#3d3d3d", "#b0793a"].map((c, i) => box(g, 0.7, 0.42, 0.5, mat("bag" + i, c), 0, 0, 0));
  g.userData.beltH = h;
  box(g, 1.2, 1.1, 1.4, yellow, 1.8, 1.4, 0);
  wheels(g, [1.7, -1.6], 0.75, 0.38);
  return g;
}
function cartTrain() {
  const g = new THREE.Group(), blue = mat("cart", 0x3d6f9e), grey = mat("cartg", 0xb9c0c5), yellow = mat("by", 0xe4b530, 0.75);
  box(g, 2.4, 1.1, 1.4, yellow, 4.6, 0.8, 0); // tug
  for (let i = 0; i < 3; i++) {
    const x = 1.8 - i * 3.0;
    box(g, 2.5, 0.25, 1.5, grey, x, 0.55, 0);
    box(g, 2.4, 1.2, 1.45, blue, x, 1.3, 0);
  }
  wheels(g, [4.6, 1.8, -1.2, -4.2], 0.65, 0.28);
  return g;
}
function apronBus() {
  const g = new THREE.Group(), white = mat("bus", 0xe6e9ec), glass = mat("gl", 0x38515e, 0.25);
  box(g, 13.5, 2.6, 2.9, white, 0, 1.75, 0);
  box(g, 13.0, 1.0, 2.94, glass, 0, 2.2, 0);
  box(g, 13.6, 0.25, 2.95, mat("busb", 0x2f6fb5), 0, 0.6, 0);
  wheels(g, [4.8, -4.8], 1.35, 0.5);
  return g;
}

// ---- ground crew: small figures in orange vests. "wave" holds two lit wands up.
const tint = (g, hex) => { const c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) c.toArray(a, i); g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g; };
const crewMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
const crewGeo = {};
function crewShape(wave) {
  const b = (w, h, d, x, y, z, c, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) { g.translate(0, h / 2, 0); g.rotateX(rx); } return tint(g.translate(x, y, z), c); };
  const parts = [
    b(0.17, 0.82, 0.17, 0, 0.41, -0.11, "#24364f"), b(0.17, 0.82, 0.17, 0, 0.41, 0.11, "#24364f"),
    b(0.27, 0.62, 0.46, 0, 1.12, 0, "#ff7a1f"), b(0.28, 0.07, 0.47, 0, 1.05, 0, "#f2f3e4"), b(0.28, 0.07, 0.47, 0, 1.27, 0, "#f2f3e4"),
    tint(new THREE.SphereGeometry(0.13, 10, 8).translate(0, 1.58, 0), "#8a5a3c"), tint(new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.6, 0), "#f0c419"),
  ];
  for (const s of [-1, 1]) {
    if (wave) { parts.push(b(0.12, 0.6, 0.12, 0.05, 1.36, s * 0.28, "#ff7a1f", s * 0.55), b(0.06, 0.55, 0.06, 0.08, 1.86, s * 0.58, "#ff4a26", s * 0.2)); }
    else parts.push(tint(new THREE.BoxGeometry(0.12, 0.6, 0.12).rotateZ(0.35).translate(0.1, 1.1, s * 0.3), "#ff7a1f"));
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}
export function crewMember(wave = false) {
  const key = wave ? "wave" : "stand";
  const m = new THREE.Mesh(crewGeo[key] ||= crewShape(wave), crewMat);
  m.castShadow = true;
  return m;
}

// park: where it stops ([x, z] in the plane's frame), face: its heading when
// parked, from: the direction it drives in from (unit [x, z]).
export function buildServiceVehicles({ L = 38, span = 36, R, doorY, doors = [], stairDoor } = {}) {
  const r = R || THREE.MathUtils.clamp(span * 0.055, 1.3, 3.5);
  const sill = doors[0]?.y || doorY || 1.8 + span * 0.045;
  const holdY = Math.max(1.4, sill - r * 0.9);
  const group = new THREE.Group();
  group.visible = false;
  const list = [];
  const add = (key, mesh, park, face, from, dist = 45) => {
    mesh.visible = false; group.add(mesh);
    list.push({ key, mesh, park, face, from, dist, k: 0 });
  };
  const aftX = -L * 0.27, fwdX = doors[0]?.x ?? L * 0.3;
  // baggage: belt loader square to the fuselage at the aft hold, carts alongside
  add("baggage", beltLoader(holdY), [aftX, r + 3.7], -Math.PI / 2, [0.3, 1]);
  add("baggage", cartTrain(), [aftX - 2, r + 11], 0, [-1, 0.25], 50);
  // two people loading: one feeding the belt, one at the carts
  add("baggage", crewMember(), [aftX + 1.1, r + 8.3], Math.PI * 0.9, [0.5, 1], 30);
  add("baggage", crewMember(), [aftX - 2.2, r + 9.2], Math.PI * 0.3, [-0.6, 1], 34);
  const fuelZ = Math.max(r + 6, span * 0.26), fuelX = -L * 0.055;
  add("fuel", crewMember(), [fuelX - 5.6, fuelZ - 0.6], Math.PI / 2, [0.6, 1], 30);
  // fuel: truck parked parallel under the right wing, pointing to the nose
  const fuel = fuelTruck();
  const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2,1.2,-1.1), new THREE.Vector3(-2.4,.35,-1.8),
    new THREE.Vector3(-2,.3,-2.8), new THREE.Vector3(-1,Math.max(1.5,sill-r*.4),-3.2),
  ]),16,.075,6,false),mat("hose",0x24282d));
  hose.visible = false;
  fuel.userData.hose = hose;
  fuel.add(hose);
  add("fuel", fuel, [fuelX, fuelZ], 0, [0.1, 1]);
  // catering: box end against the front right door
  const cat = cateringTruck();
  cat.userData.sill = sill;
  add("catering", cat, [fwdX, (doors[0]?.r ?? r) + 4.5], -Math.PI / 2, [0.2, 1]);
  // boarding at a remote stand: bus by the stairs on the left side
  add("bus", apronBus(), [(stairDoor?.x ?? fwdX) - 4.8, -(r + Math.max(12, (stairDoor?.y ?? sill) * 1.4 + 5))], 0, [1, -0.3], 60);
  return { group, list, init: false };
}

const ease = (t) => t * t * (3 - 2 * t);
// wanted: set of keys that should be at the plane now.
export function updateServiceVehicles(sv, wanted, dt, unloading = false) {
  const first = !sv.init; sv.init = true;
  // Clear departing equipment before driving the next team into the stand.
  const clearing = sv.list.some(v => v.k > 0 && !wanted.has(v.key));
  let any = false;
  for (const v of sv.list) {
    const on = wanted.has(v.key) && (!clearing || v.k > 0);
    const u = v.mesh.userData;
    const lowering = !on && u.liftT > 0;
    const k0 = v.k;
    v.k = first ? (on ? 1 : 0) : THREE.MathUtils.clamp(v.k + (on ? dt : lowering ? 0 : -dt) / 9, 0, 1);
    const m = v.mesh;
    if (!on && v.k < .001) v.k = 0;
    m.visible = v.k > 0;
    if (!m.visible) continue;
    any = true;
    const off = (1 - ease(v.k)) * v.dist;
    m.position.set(v.park[0] + v.from[0] * off, 0, v.park[1] + v.from[1] * off);
    const moving = v.k > 0 && v.k < 1;
    // drive in facing the way it travels, swing to its parked heading at the end
    const travel = Math.atan2(v.from[1], -v.from[0]);
    const heading = v.k < k0 ? travel + Math.PI : travel;
    const turn = Math.atan2(Math.sin(heading-v.face), Math.cos(heading-v.face));
    m.rotation.y = moving ? v.face + turn * ease(Math.min(1,(1-v.k)/.35)) : v.face;
    if (u.hose) u.hose.visible = on && v.k === 1;
    if (u.bags) {
      u.run = ((u.run || 0) + (v.k >= 1 && on ? dt * 0.09 : 0)) % 1;
      u.bags.forEach((b, i) => { b.visible = on && v.k === 1;
        const f = (u.run + i / u.bags.length) % 1, q = unloading ? 1-f : f, h = u.beltH; b.position.set(2.7 - q * 6.2, 0.9 + (h - 0.9) * q + 0.32, 0); b.rotation.z = -Math.atan2(h - 0.9, 6.5); });
    }
    if (u.lift) {
      u.liftT = THREE.MathUtils.clamp((u.liftT || 0) + (on && v.k === 1 ? dt / 6 : -dt / 3), 0, 1);
      const up = u.liftT;
      const y = 1.0 + (Math.max(1, u.sill) - 1.0) * ease(up);
      u.lift.position.y = y;
      u.scissor.scale.y = Math.max(0.1, y - 0.9); u.scissor.position.y = 0.9 + (y - 0.9) / 2;
    }
  }
  sv.group.visible = any;
}
