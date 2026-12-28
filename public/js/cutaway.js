// "Know more": one plane in a dark studio, cut open to show its seats and cockpit, then
// taken apart. It draws with the airport's own renderer, so phones never run two at once.
import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";
import { buildAircraft, knownType, requestAircraftModel, environmentMap } from "./aircraft.js";
import { cabinFor, factsFor, cockpitFacts, CLASS_NAMES, CLASS_COLOURS } from "./cabin-data.js";

const CUT = 0xe8743b;                                   // the colour of a cut edge
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (k) => k * k * (3 - 2 * k);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ slicing
// Splits a shape along a flat plane (nx,ny,nz,d) into what is above it and what is below.
export function splitGeometry(geo, [nx, ny, nz, d]) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const names = Object.keys(g.attributes), at = names.map((n) => g.attributes[n]);
  const out = [names.map(() => []), names.map(() => [])];
  const P = g.attributes.position, n = P.count;
  const read = (i) => at.map((a) => { const v = []; for (let k = 0; k < a.itemSize; k++) v.push(a.array[i * a.itemSize + k]); return v; });
  const mix = (a, b, k) => a.map((v, i) => v.map((x, j) => x + (b[i][j] - x) * k));
  const put = (side, v) => v.forEach((c, i) => { for (const x of c) out[side][i].push(x); });
  for (let i = 0; i < n; i += 3) {
    const dist = [0, 1, 2].map((k) => P.getX(i + k) * nx + P.getY(i + k) * ny + P.getZ(i + k) * nz - d);
    const up = dist.map((x) => x >= 0), ups = up.filter(Boolean).length;
    if (ups === 3 || ups === 0) { for (let k = 0; k < 3; k++) put(ups ? 0 : 1, read(i + k)); continue; }
    const lone = up.findIndex((u) => u === (ups === 1));
    const [a, b, c] = [0, 1, 2].map((k) => read(i + ((lone + k) % 3)));
    const [da, db, dc] = [0, 1, 2].map((k) => dist[(lone + k) % 3]);
    const ab = mix(a, b, da / (da - db)), ac = mix(a, c, da / (da - dc)), s = up[lone] ? 0 : 1;
    [a, ab, ac].forEach((v) => put(s, v));
    [ab, b, c, ab, c, ac].forEach((v) => put(1 - s, v));
  }
  return out.map((lists) => {
    if (!lists[names.indexOf("position")].length) return null;
    const q = new THREE.BufferGeometry();
    names.forEach((name, i) => q.setAttribute(name, new THREE.BufferAttribute(new Float32Array(lists[i]), at[i].itemSize)));
    return q;
  });
}
function takeRange(geo, start, count) {
  const q = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) q.setAttribute(name, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize));
  return q;
}
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// ------------------------------------------------------------------ seats
// Where every seat goes: rows from front to back, as many as the seat count needs.
export function planSeats(seats, x0, x1) {
  const PITCH = { f: 2.1, j: 1.75, w: 0.98, y: 0.79 };
  const blocks = seats.map((s) => {
    const groups = s.ab.split("-").map(Number), across = groups.reduce((a, b) => a + b, 0);
    const pitch = s.k === "j" && across > 3 && groups.length === 2 ? 1.0 : s.k === "j" && s.ab === "1-2" ? 0.95 : PITCH[s.k];
    return { ...s, groups, across, rows: Math.ceil(s.n / across), pitch };
  });
  const GAP = 1.5, need = blocks.reduce((a, b) => a + b.rows * b.pitch, 0) + GAP * (blocks.length - 1);
  const k = (x1 - x0) / need;
  let x = x1;
  return blocks.map((b) => {
    const from = x, step = b.pitch * k;
    const rows = Array.from({ length: b.rows }, (_, i) => ({ x: from - step * (i + 0.5), n: Math.min(b.across, b.n - i * b.across) }));
    x = from - step * b.rows;
    const to = x;
    x -= GAP * k;
    return { ...b, from, to, step, rows, squeeze: k };
  });
}
// Centres across the cabin for one row, as fractions of the half width.
export function seatAcross(groups, aisle = 0.62) {
  const across = groups.reduce((a, b) => a + b, 0), total = across + aisle * (groups.length - 1), out = [];
  let z = -total / 2;
  groups.forEach((g, i) => { for (let k = 0; k < g; k++) { out.push((z + 0.5) / (total / 2)); z += 1; } if (i < groups.length - 1) z += aisle; });
  return { at: out, width: 2 / total };
}
function seatGeometry(kind) {
  // one unit wide, facing +x; y in metres
  const parts = kind === "pod"
    ? [box(1.1, 0.42, 0.62, -0.05, 0.24, 0), box(0.2, 0.72, 0.62, -0.5, 0.66, 0), box(1.5, 1.05, 0.07, -0.05, 0.53, 0.45), box(1.5, 1.05, 0.07, -0.05, 0.53, -0.45), box(0.07, 1.12, 0.96, -0.8, 0.56, 0), box(0.42, 0.6, 0.62, 0.62, 0.3, 0)]
    : [box(0.46, 0.14, 0.86, 0, 0.42, 0), box(0.13, 0.62, 0.84, -0.27, 0.76, 0), box(0.11, 0.17, 0.5, -0.3, 1.14, 0), box(0.4, 0.05, 0.09, -0.02, 0.62, 0.46), box(0.4, 0.05, 0.09, -0.02, 0.62, -0.46), box(0.32, 0.34, 0.1, 0, 0.18, 0.3), box(0.32, 0.34, 0.1, 0, 0.18, -0.3)];
  return mergeGeometries(parts);
}

// ------------------------------------------------------------------ cockpit
function screenTexture() {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 192;
  const g = c.getContext("2d");
  g.fillStyle = "#05070a"; g.fillRect(0, 0, 1024, 192);
  const w = 158, xs = [8, 176, 350, 516, 690, 858];
  xs.forEach((x, i) => {
    g.save(); g.beginPath(); g.rect(x, 10, w, 172); g.clip();
    g.fillStyle = "#0a0f16"; g.fillRect(x, 10, w, 172);
    if (i === 0 || i === 5) {                              // horizon
      g.fillStyle = "#2f8fe0"; g.fillRect(x + 32, 34, 92, 56); g.fillStyle = "#8a5526"; g.fillRect(x + 32, 90, 92, 56);
      g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 32, 90); g.lineTo(x + 124, 90); for (const y of [62, 76, 104, 118]) { g.moveTo(x + 62, y); g.lineTo(x + 94, y); } g.stroke();
      g.fillStyle = "#ffcf3a"; g.fillRect(x + 46, 88, 20, 5); g.fillRect(x + 90, 88, 20, 5);
      g.fillStyle = "#39424d"; g.fillRect(x + 6, 30, 20, 120); g.fillRect(x + 130, 30, 20, 120);
    } else if (i === 1 || i === 4) {                       // map
      g.strokeStyle = "#dfe6ee"; g.lineWidth = 2; g.beginPath(); g.arc(x + w / 2, 160, 118, Math.PI * 1.2, Math.PI * 1.8); g.stroke();
      g.strokeStyle = "#4be08a"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + w / 2, 160); g.lineTo(x + w / 2 + 8, 96); g.lineTo(x + w / 2 - 22, 46); g.stroke();
      g.fillStyle = "#ffcf3a"; g.beginPath(); g.moveTo(x + w / 2, 148); g.lineTo(x + w / 2 - 9, 170); g.lineTo(x + w / 2 + 9, 170); g.fill();
    } else {                                               // engines and systems
      g.lineWidth = 4;
      for (const [cx, cy] of [[44, 52], [112, 52], [44, 116], [112, 116]]) { g.strokeStyle = "#dfe6ee"; g.beginPath(); g.arc(x + cx, cy + 6, 24, Math.PI * 0.8, Math.PI * 1.9); g.stroke(); g.strokeStyle = "#4be08a"; g.beginPath(); g.moveTo(x + cx, cy + 6); g.lineTo(x + cx + 15, cy - 9); g.stroke(); }
    }
    g.restore();
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
function switchTexture() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const g = c.getContext("2d"); g.fillStyle = "#4a525c"; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const lit = (x * 7 + y * 5) % 9 === 0; g.fillStyle = lit ? "#ffb84d" : (x + y * 3) % 5 === 0 ? "#dfe4ea" : "#20262d";
    g.fillRect(12 + x * 30, 12 + y * 30, 17, 13);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
// Everything the pilots use. x = 0 is the instrument panel, looking forward along +x; y = 0 the floor.
function buildCockpit(half, control, keep) {
  const g = new THREE.Group();
  const mat = (color, more = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...more }));
  const dark = mat(0x3b434d), seat = mat(0x4c6a8c), wool = mat(0xc9b795), metal = mat(0xb9c1c9, { metalness: 0.5, roughness: 0.35 }), grip = mat(0x15181c);
  const add = (geo, m, x = 0, y = 0, z = 0, rz = 0) => { keep(geo); const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.z = rz; g.add(q); return q; };
  const w = half * 2 * 0.86, k = clamp(half / 1.5, 0.5, 1.15), sz = Math.min(0.56 * k + 0.05, half * 0.5);
  // instrument panel, with the screens facing the pilots
  add(new THREE.BoxGeometry(0.2, 0.66, w), dark, 0.05, 0.8, 0, -0.16);
  const scr = add(new THREE.PlaneGeometry(w * 0.94, w * 0.94 * 0.1875 * 1.15), keep(new THREE.MeshBasicMaterial({ map: keep(screenTexture()), toneMapped: false })), -0.062, 0.8, 0);
  scr.rotation.set(0, -Math.PI / 2, 0); scr.rotateX(-0.16);
  add(new THREE.BoxGeometry(0.5, 0.05, w * 1.02), grip, 0.12, 1.15, 0);                   // glareshield
  add(new THREE.BoxGeometry(0.06, 0.09, w * 0.42), dark, -0.14, 1.19, 0);                  // autopilot panel
  for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 10), metal, -0.18, 1.19, (i - 2.5) * w * 0.062, Math.PI / 2);
  // centre pedestal and thrust levers
  const pw = Math.min(0.42, sz * 0.62);
  add(new THREE.BoxGeometry(1.15, 0.56, pw), dark, -0.72, 0.28, 0);
  const sw = add(new THREE.PlaneGeometry(0.62, pw * 0.9), keep(new THREE.MeshStandardMaterial({ map: keep(switchTexture()), roughness: 0.8 })), -1.0, 0.565, 0); sw.rotation.set(-Math.PI / 2, 0, 0);
  for (const z of [-0.055, 0.055]) { add(new THREE.BoxGeometry(0.035, 0.24, 0.03), metal, -0.52, 0.67, z, -0.25); add(new THREE.BoxGeometry(0.06, 0.05, 0.085), grip, -0.49, 0.79, z); }
  for (const side of [-1, 1]) {
    const z = side * sz;
    add(new THREE.BoxGeometry(0.5, 0.13, 0.46 * k), seat, -0.95, 0.46, z);
    add(new THREE.BoxGeometry(0.12, 0.7, 0.46 * k), seat, -1.22, 0.85, z, 0.12);
    add(new THREE.BoxGeometry(0.44, 0.03, 0.4 * k), wool, -0.94, 0.535, z);
    add(new THREE.BoxGeometry(0.1, 0.18, 0.26 * k), seat, -1.29, 1.27, z, 0.12);
    add(new THREE.BoxGeometry(0.4, 0.38, 0.2), dark, -0.98, 0.2, z);
    for (const a of [-1, 1]) add(new THREE.BoxGeometry(0.36, 0.05, 0.05), dark, -1.0, 0.68, z + a * 0.26 * k);
    for (const a of [-0.1, 0.1]) add(new THREE.BoxGeometry(0.03, 0.16, 0.09), metal, -0.2, 0.2, z + a, 0.4);      // rudder pedals
    if (control === "stick") {
      const o = side * Math.min(half * 0.84, sz + 0.42 * k);
      add(new THREE.BoxGeometry(0.62, 0.5, 0.2), dark, -0.72, 0.31, o);
      add(new THREE.CylinderGeometry(0.02, 0.03, 0.2, 10), grip, -0.62, 0.66, o, -0.15); add(new THREE.SphereGeometry(0.036, 12, 8), grip, -0.605, 0.77, o);
    } else {
      add(new THREE.CylinderGeometry(0.03, 0.036, 0.62, 10), dark, -0.44, 0.5, z, 0.12);
      const horn = control === "horn";
      const ring = add(new THREE.TorusGeometry(horn ? 0.15 : 0.16, 0.022, 8, 26, Math.PI * (horn ? 1.0 : 1.25)), grip, -0.49, 0.86, z); ring.rotation.set(0, Math.PI / 2, horn ? 0 : Math.PI * 0.875);
      add(new THREE.BoxGeometry(0.05, 0.05, 0.27), grip, -0.49, 0.84, z);
    }
  }
  if (half > 1.15) { add(new THREE.BoxGeometry(0.4, 0.1, 0.4), seat, -2.0, 0.48, 0.12); add(new THREE.BoxGeometry(0.08, 0.6, 0.4), seat, -2.22, 0.78, 0.12); add(new THREE.BoxGeometry(0.3, 0.42, 0.3), dark, -2.0, 0.22, 0.12); }
  const over = add(new THREE.PlaneGeometry(0.85, w * 0.36), keep(new THREE.MeshStandardMaterial({ map: keep(switchTexture()), roughness: 0.8, side: THREE.DoubleSide })), -0.62, 1.78, 0); // overhead switches
  over.rotation.set(Math.PI / 2, 0, 0);
  add(new THREE.BoxGeometry(0.9, 0.06, w * 0.38), dark, -0.62, 1.815, 0);
  const top = add(over.geometry, over.material, -0.62, 1.85, 0); top.rotation.set(-Math.PI / 2, 0, 0);
  g.userData.points = { screens: [-0.1, 0.86, -sz * 0.9], control: control === "stick" ? [-0.6, 0.78, Math.min(half * 0.84, sz + 0.42 * k)] : [-0.49, 0.92, sz], thrust: [-0.49, 0.82, 0], overhead: [-0.62, 1.78, 0], seats: [-1.25, 1.2, -sz], autopilot: [-0.18, 1.21, 0.1] };
  g.userData.overhead = over;
  return g;
}

// ------------------------------------------------------------------ engine core
function buildCore(R, L, keep) {
  const g = new THREE.Group();
  const m = (color, more) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.55, envMap: environmentMap(), envMapIntensity: 0.8, ...more }));
  const steel = m(0xaab3bc), blue = m(0x6f8fb4), hot = m(0xd8622a, { emissive: 0x7a2606, metalness: 0.2 }), black = m(0x3a4048);
  const disc = (x, r, t, mat) => { const geo = keep(new THREE.CylinderGeometry(r, r, t, 28)); const q = new THREE.Mesh(geo, mat); q.rotation.z = Math.PI / 2; q.position.x = x; g.add(q); };
  for (let i = 0; i < 7; i++) disc(-L * (0.2 + i * 0.04), R * (0.56 - i * 0.035), L * 0.018, i % 2 ? steel : blue);
  disc(-L * 0.33, R * 0.2, L * 0.3, black);
  disc(-L * 0.52, R * 0.38, L * 0.1, hot);
  for (let i = 0; i < 5; i++) disc(-L * (0.61 + i * 0.045), R * (0.34 + i * 0.035), L * 0.02, i % 2 ? steel : black);
  const cone = new THREE.Mesh(keep(new THREE.ConeGeometry(R * 0.3, L * 0.22, 24)), steel); cone.rotation.z = Math.PI / 2; cone.position.x = -L * 0.93; g.add(cone);
  return g;
}

// ------------------------------------------------------------------ the whole exploded plane
const TIP_FROM = 0.945;
function buildModel(ac, airline, keep) {
  const built = buildAircraft(ac, airline), T = built.template;
  const { frame: f, lift, ranges } = T, R = f.R, spec = built.spec;
  const root = new THREE.Group(), pieces = {};
  const piece = (name) => (pieces[name] ||= (() => { const g = new THREE.Group(); root.add(g); return g; })());
  const mats = new Map();
  const own = (m) => {
    if (Array.isArray(m)) return m.map(own);
    if (!mats.has(m)) { const q = keep(m.clone()); if (q.envMap) q.envMapIntensity = 0.75; mats.set(m, q); }
    return mats.get(m);
  };
  const put = (name, geo, m) => { if (!geo) return null; keep(geo); const q = new THREE.Mesh(geo, own(m)); q.castShadow = !q.material.transparent; piece(name).add(q); return q; };

  const high = spec.wing === "high", glassBox = new THREE.Box3().setFromBufferAttribute(T.cockpit.attributes.position);
  const cabin = cabinFor(ac.t, airline, { freighter: !!ac.freighter, spec });
  const uDeck = cabin.seats.some((s) => s.deck === "u");
  const mid = f.at(0), cy = mid.cy + lift;
  const wide = R > 2.3, floorY = cy - R * (uDeck ? 0.38 : wide ? 0.16 : R > 1.6 ? 0.3 : 0.52);
  const xNoseTip = f.L / 2, xAft = -f.L / 2 + Math.max(f.tailLen * 0.62, f.L * 0.13);
  const farY = cy + (uDeck ? mid.rTop * 0.86 : R * 0.74), nearZ = mid.rz, farZ = -mid.rz * 0.62, nearY = floorY + 0.03 * R;
  const len = Math.hypot(nearZ - farZ, farY - nearY), tilt = [0, (nearZ - farZ) / len, (farY - nearY) / len, 0];
  tilt[3] = tilt[1] * nearY + tilt[2] * nearZ;

  // body skin: tail cone / lid / belly / the wall that stays
  const hull = (geo, m) => {
    let [front, back] = splitGeometry(geo, [1, 0, 0, xAft]);
    put("tail", back, m);
    if (!front) return;
    const [over, rest] = splitGeometry(front, tilt);
    // the bulge where the wing joins sits outside the cut, so it stays below
    const [lid, low] = over ? splitGeometry(over, [0, 1, 0, nearY]) : [];
    put("lid", lid, m); put("belly", low, m);
    if (!rest) return;
    const [wall, belly] = splitGeometry(rest, [0, 1, 0, floorY]);
    put("wall", wall, m); put("belly", belly, m);
  };
  // some propeller planes have blades drawn as part of the wing: they belong with the engine
  let drawnBlades = false;
  const wingCut = (whole, m) => {
    let geo = whole;
    if (spec.engPos === "prop" && built.props.length) {
      const [ahead, rest] = splitGeometry(whole, [1, 0, 0, Math.min(...built.props.map((q) => q.position.x)) - 0.45]);
      if (ahead) { const [n, fr] = splitGeometry(ahead, [0, 0, 1, 0]); put("engNP", n, m); put("engFarP", fr, m); drawnBlades = true; }
      geo = rest || whole;
    }
    for (const [side, g] of splitGeometry(geo, [0, 0, 1, 0]).entries()) {
      if (!g) continue;
      const s = side ? -1 : 1, edge = spec.span / 2 * TIP_FROM;
      if (spec.tip === "none" || !spec.tip) { put(side ? "wingF" : "wingN", g, m); continue; }
      const [a, b] = splitGeometry(g, [0, 0, s, edge]);
      put(side ? "tipF" : "tipN", a, m); put(side ? "wingF" : "wingN", b, m);
    }
  };
  // engines: nearest inner one on the camera's side gets opened up
  const spots = (built.fanRotors.length ? built.fanRotors : built.props).map((r) => r.position);
  const near = spots.filter((p) => p.z > 0.2).sort((a, b) => a.z - b.z)[0] || spots[0] || null;
  const eR = near ? (T.fanRotors[0]?.radius || spec.engR || 1) : 1;
  const eL = f.engines?.[0]?.L || spec.engL || 4;
  const isNear = (x, z) => near && Math.abs(z - near.z) < eR * 1.7 && (spec.engPos === "wing" || x < near.x + eL);
  const showCore = near && built.fanRotors.length > 0 && spec.engPos !== "prop";

  const body = built.group.children[0];
  let at = 0;
  const skin = [];
  for (const r of ranges) {
    const g = takeRange(body.geometry, at, r.count); at += r.count;
    g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new THREE.Vector3());
    if (r.role === "hull") hull(g, body.material);
    else if (r.role === "tail") put("tail", g, body.material);
    else if (["wing", "canoe", "winglet"].includes(r.role) || (r.role === "pylon" && spec.engPos === "wing")) wingCut(g, body.material);
    else skin.push([r.role, g, c]);
  }
  for (const [role, g] of skin) {
    if (role === "spinner" && showCore) { }
    for (const [side, h] of splitGeometry(g, [0, 0, 1, near && spec.eng === 4 && near.z > 0 ? 0 : 0]).entries()) {
      if (!h) continue;
      // four engines: tell the inner one from the outer one on this side
      const between = spots.filter((p) => p.z > 0.2).sort((a, b) => a.z - b.z);
      const groups = !side && between.length > 1 ? splitGeometry(h, [0, 0, 1, (between[0].z + between[1].z) / 2]) : [null, h];
      if (groups[0]) put("engF", groups[0], body.material);
      const q = groups[1]; if (!q) continue;
      if (side || !near) { put("engFar", q, body.material); continue; }
      if (showCore && ["nacelle", "lip", "intake"].includes(role)) {
        const [top, bottom] = splitGeometry(q, [0, 1, 0, near.y]);
        put("cowl", top, body.material); put("engN", bottom, body.material);
      } else put("engN", q, body.material);
    }
  }
  for (const mesh of built.group.children.slice(1)) {
    if (!mesh.isMesh) continue;
    if (built.fanRotors.includes(mesh) || mesh.geometry.type === "SphereGeometry") continue;
    if (mesh.userData.part === "tail") put("tail", mesh.geometry.clone(), mesh.material);
    else if (mesh.geometry === T.wingBody) wingCut(mesh.geometry, mesh.material);
    else hull(mesh.geometry, mesh.material);
  }
  const fanPiece = (p) => (isNear(p.x, p.z) && p.z > 0 ? "engN" : p.z > 0 ? "engF" : "engFar");
  for (const rotor of built.fanRotors) { const m = put(fanPiece(rotor.position), rotor.geometry.clone(), rotor.material); m.position.copy(rotor.position); m.userData.spin = 1; }
  for (const p of built.props) { p.parent?.remove(p); if (drawnBlades) continue; piece(fanPiece(p.position) + "P").add(p); p.traverse((o) => { if (o.isMesh) o.material = own(o.material); }); }
  if (showCore) { const core = buildCore(eR, eL, keep); core.position.copy(near); piece("engN").add(core); core.traverse((o) => { o.castShadow = true; }); pieces.core = core; }
  // wheels
  const gear = built.gear; gear.parent?.remove(gear);
  built.wheels.far.visible = false; built.wheels.near.visible = true;
  gear.traverse((o) => { if (o.isMesh) o.material = own(o.material); });
  piece("gear").add(gear);

  // ---- inside: lining, floor, cut edges
  const std = (color, more = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...more }));
  const cream = std(0xe9e6df, { side: THREE.DoubleSide }), floorMat = std(0x5b626c, { side: THREE.DoubleSide }), edge = keep(new THREE.MeshBasicMaterial({ color: CUT, side: THREE.DoubleSide, toneMapped: false }));
  const sect = (x) => { const s = f.at(x); return { ...s, x, cy: s.cy + lift }; };
  const point = (s, a, k) => { 
    // follow the real skin where it is measured, but never outside the smooth shape
    const c = Math.cos(a), n = Math.sin(a), ry = c >= 0 ? s.rTop : s.rBot, round = Math.hypot(ry * c, s.rz * n);
    const skin = f.hull ? f.hull(s.x, Math.abs(a)) : 0, r = skin ? Math.min(skin / round, 1.01) * (k < 1 ? k - 0.012 : k) : k;
    return [s.cy + ry * c * r, s.rz * n * r];
  };
  const over = ([y, z]) => tilt[1] * y + tilt[2] * z > tilt[3];
  const halfAt = (x, y) => { const s = sect(x), dy = y - s.cy, r = dy >= 0 ? s.rTop : s.rBot; return s.rz * Math.sqrt(Math.max(0, 1 - (dy / r) ** 2)) * 0.95; };
  // where the slanted cut meets the skin on either side of a station (angle from the top, near +)
  const meet = (x, side) => {
    const s = sect(x); let lo = 0, hi = Math.PI;
    if (!over(point(s, 0, 1))) return null;
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (over(point(s, side * m, 1))) lo = m; else hi = m; }
    return side * lo;
  };
  const strip = (rows, m, name) => {
    const pos = [], idx = [], n = rows[0].length;
    rows.forEach((row) => row.forEach((p) => pos.push(...p)));
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; idx.push(a, a + 1, a + n, a + n, a + 1, a + n + 1); }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const q = new THREE.Mesh(g, m); piece(name).add(q); q.receiveShadow = true; return q;
  };
  const N = 90, xEnd = xNoseTip - f.noseLen * 0.05, stations = Array.from({ length: N + 1 }, (_, i) => lerp(xAft, xEnd, 1 - (1 - i / N) ** 1.25)).filter((x) => meet(x, 1) != null);
  const M = 16, farLine = [], nearLine = [], lining = [], bellyIn = [];
  for (const x of stations) {
    const s = sect(x), aF = meet(x, -1), aN = meet(x, 1), aFloor = Math.acos(clamp((floorY - s.cy) / (floorY > s.cy ? s.rTop : s.rBot), -1, 1));
    const aEnd = Math.max(-aF, Math.min(aFloor, Math.PI));
    lining.push(Array.from({ length: M + 1 }, (_, j) => { const [y, z] = point(s, -lerp(-aF, aEnd, j / M), 0.955); return [x, y, z]; }));
    for (const [line, a] of [[farLine, aF], [nearLine, aN]]) { const o = point(s, a, 1.002), i = point(s, a, 0.965); line.push([[x, o[0], o[1]], [x, i[0], i[1]]]); }
    bellyIn.push(Array.from({ length: M + 1 }, (_, j) => { const [y, z] = point(s, lerp(aFloor, Math.PI * 2 - aFloor, j / M), 0.955); return [x, y, z]; }));
  }
  strip(lining, cream, "wall"); strip(bellyIn, std(0x9aa3ad, { side: THREE.DoubleSide }), "belly");
  const cuts = [strip(farLine, edge, "wall"), strip(nearLine, edge, "wall")];
  // the lid's own underside and edge
  const lidIn = stations.map((x) => { const s = sect(x), a = meet(x, -1), b = meet(x, 1); return Array.from({ length: M + 1 }, (_, j) => { const [y, z] = point(s, lerp(a, b, j / M), 0.955); return [x, y, z]; }); });
  strip(lidIn, cream, "lid"); cuts.push(strip(farLine, edge, "lid"), strip(nearLine, edge, "lid"));
  // the rear bulkhead, and the ring where the tail was cut
  { const s = sect(xAft), ring = Array.from({ length: 41 }, (_, j) => { const a = (j / 40) * Math.PI * 2, o = point(s, a, 1.002), i = point(s, a, 0.95); return [[xAft, o[0], o[1]], [xAft, i[0], i[1]]]; });
    cuts.push(strip(ring, edge, "tail"));
    const q = new THREE.Mesh(keep(new THREE.CircleGeometry(1, 36)), std(0xb9b9a8, { side: THREE.DoubleSide })); q.rotation.y = Math.PI / 2; q.scale.set(s.rz * 0.95, (s.rTop + s.rBot) / 2 * 0.95, 1); q.position.set(xAft - 0.02, s.cy + (s.rTop - s.rBot) / 2, 0); piece("tail").add(q); }
  const deckFloor = (y, a, b, name) => strip(Array.from({ length: 41 }, (_, i) => { const x = lerp(a, b, i / 40), h = halfAt(x, y); return [[x, y, -h], [x, y, h]]; }), floorMat, name);
  let xf = xEnd; while (halfAt(xf, floorY) < 0.25 && xf > 0) xf -= 0.1;
  deckFloor(floorY, xAft, xf, "wall");

  // cockpit: under the windscreen
  const gx = glassBox.max.x, small = R < 1.25, sitDrop = small ? 0.72 : 1.0;
  const ckY = Math.abs(glassBox.min.y - sitDrop - floorY) < 0.7 ? floorY : glassBox.min.y - sitDrop;
  let px = gx - 0.25; const fit = small ? 0.8 : 1, frontHalf = (x) => Math.min(halfAt(x, ckY + 0.75 * fit), halfAt(x + 0.36 * fit, ckY + 1.16 * fit) * 1.08);
  while (frontHalf(px) < Math.min(R * 0.55, 0.95) && px > gx - 2.6) px -= 0.1;
  const ck = buildCockpit(clamp(frontHalf(px) / fit, 0.42, 1.55), cockpitFacts(ac.t).control, keep);
  if (small) ck.scale.setScalar(0.8);
  const ckLen = (small ? 1.6 : R > 1.6 ? 2.5 : 1.9);
  ck.position.set(px, ckY + 0.01, 0); ck.traverse((o) => { o.castShadow = true; });
  piece("ck").add(ck);
  if (ckY !== floorY) strip([0, 1].map((i) => { const x = lerp(px - ckLen, px + 0.15, i), h = Math.max(0.4, halfAt(x, ckY)); return [[x, ckY, -h], [x, ckY, h]]; }), floorMat, "ck");
  const wallX = px - ckLen, raised = ckY - floorY > 1.4;       // 747 and A380: the cockpit is a floor up

  // ---- cabin contents
  const cabinFront = raised ? Math.min(f.xNose + f.noseLen * 0.25, xf - 1) : wallX - 0.05, cabinBack = xAft + (small ? 0.4 : 1.2);
  const dummy = new THREE.Object3D(), info = { classes: [], hold: null };
  const inside = [];                                                // hidden while the plane is whole
  const instanced = (geo, m, list, name) => { if (!list.length) return; keep(geo); const q = new THREE.InstancedMesh(geo, m, list.length); list.forEach((p, i) => { dummy.position.set(p[0], p[1], p[2]); dummy.scale.set(p[3] ?? 1, p[4] ?? 1, p[5] ?? 1); dummy.updateMatrix(); q.setMatrixAt(i, dummy.matrix); }); q.castShadow = q.receiveShadow = true; piece(name).add(q); inside.push(q); return q; };
  const block = (x, w, y, name, h = 1.95, mid2 = 0.3) => {         // galley or toilet: a unit either side of the aisle
    const half = halfAt(x, y + 0.9); if (half < 0.6) return;
    const hh = Math.min(h, sect(x).cy + sect(x).rTop * 0.85 - y);
    instanced(new THREE.BoxGeometry(1, 1, 1), std(0xc7ccd2), [[x, y + hh / 2, -(half + mid2) / 2, w, hh, half - mid2]], name);
    instanced(new THREE.BoxGeometry(1, 1, 1), std(0xc7ccd2), [[x, y + 0.5, (half + mid2) / 2, w, 1.0, half - mid2]], name);
  };
  const layDeck = (seats, y, x0, x1, name) => {
    const service = small ? 0.3 : 1.25;
    if (!small) { block(x1 - 0.5, 0.85, y, name === "upper" ? "galleyU" : "galley"); block(x0 + 0.4, 0.85, y, name); }
    for (const b of planSeats(seats, x0 + service, x1 - service)) {
      const pod = (b.k === "f" || b.k === "j") && b.pitch > 1.5, colour = CLASS_COLOURS[b.k];
      const list = [], carpet = [];
      const rowScale = clamp(b.step / (pod ? 1.75 : 0.79), 0.62, 1.25);
      const { at: zs, width } = seatAcross(b.groups, pod ? 0.55 : wide ? 0.75 : 0.72);
      const order = zs.map((_, i) => i);
      for (const row of b.rows) {
        const half = halfAt(row.x, y + 0.5) * 0.97;
        for (const i of row.n === zs.length ? order : order.slice(0, row.n)) list.push([row.x, y, zs[i] * half, rowScale * (cabin.kind === "private" ? 0.7 : 1), small ? 0.8 : 1, width * half * 0.93]);
      }
      instanced(seatGeometry(pod ? "pod" : "seat"), std(new THREE.Color(colour).getHex(), { roughness: 0.7 }), list, name);
      const cx = (b.from + b.to) / 2, h = Math.min(halfAt(b.from, y), halfAt(b.to, y));
      carpet.push([cx, y + 0.012, 0, b.from - b.to, 0.012, h * 1.94]);
      instanced(new THREE.BoxGeometry(1, 1, 1), std(new THREE.Color(colour).multiplyScalar(0.36).getHex()), carpet, name);
      info.classes.push({ ...b, y, x: cx, piece: name, count: list.length });
    }
  };
  const windows = (y, a, b, name) => { const list = [], step = small ? 1.5 : 1.02; for (let x = a; x < b; x += step) { const s = sect(x), z = -s.rz * Math.sqrt(Math.max(0, 1 - ((y - s.cy) / s.rTop) ** 2)) * 0.945; if (!over([y + 0.25, z])) list.push([x, y, z + 0.02, 0.27, 0.38, 0.03]); } instanced(new THREE.BoxGeometry(1, 1, 1), keep(new THREE.MeshBasicMaterial({ color: 0xbfe0f5 })), list, name); };

  const lowDeck = cabin.seats.filter((s) => s.deck !== "u"), topDeck = cabin.seats.filter((s) => s.deck === "u");
  if (cabin.kind === "cargo") {
    const list = []; const h = Math.min(R * 1.05, 2.4), step = wide ? 3.3 : 2.4;
    for (let x = cabinFront - step * 0.8; x > cabinBack + step * 0.3; x -= step) { const half = halfAt(x, floorY + h * 0.6) * 0.92; if (wide) for (const z of [-0.5, 0.5]) list.push([x, floorY + h / 2, z * half, step * 0.9, h, half * 0.93]); else list.push([x, floorY + h / 2, 0, step * 0.9, h, half * 1.8]); }
    instanced(new THREE.BoxGeometry(1, 1, 1), std(0xb7c0c8, { metalness: 0.35, roughness: 0.45 }), list, "wall");
    info.cargo = { x: list[Math.floor(list.length / 2)]?.[0] || 0, y: floorY + h, n: list.length };
  } else {
    layDeck(lowDeck, floorY, cabinBack, cabinFront, "wall");
    windows(floorY + (small ? 0.75 : 1.05), cabinBack, cabinFront, "wall");
  }
  if (topDeck.length) {
    const upY = floorY + 2.55, start = spec.upperDeck ? f.L / 2 - f.L * spec.upperDeck : f.L / 2 - f.L * (typeof spec.hump === "number" && spec.hump < 1 ? spec.hump : 0.75);
    const b = Math.max(xAft + 1, Math.min(start, px - 9)), a = wallX - 0.2;
    deckFloor(upY, b, a, "upper"); layDeck(topDeck, upY, b, a, "upper"); windows(upY + 1.0, b, a, "wall");
  }
  // cockpit door wall
  { const h = halfAt(wallX, ckY + 0.9); instanced(new THREE.BoxGeometry(1, 1, 1), std(0xaeb4bb), [[wallX, ckY + 0.85, -(h + 0.35) / 2, 0.07, small ? 1.2 : 1.7, h - 0.35], [wallX, ckY + 0.45, (h + 0.35) / 2, 0.07, 0.9, h - 0.35]], "ck"); }
  // hold: containers in wide bodies, loose bags in narrow ones
  if (!small && R > 1.3) {
    const depth = floorY - (cy - mid.rBot), list = [], h = depth * (wide ? 0.62 : 0.5), gear0 = spec.gearX ?? 0;
    const zones = [[f.L * 0.12, f.xNose - f.noseLen * 0.05], [xAft + f.L * 0.05, -f.L * 0.12]];
    for (const [a, b] of zones) for (let x = a; x < b; x += wide ? 1.75 : 1.0) for (const s of [-1, 1]) {
      const half = halfAt(x, floorY - depth * 0.55), jitter = wide ? 1 : 0.7 + (Math.abs(Math.sin(x * 9 + s)) * 0.45);
      list.push([x, floorY - depth * 0.1 - h / 2 - (wide ? 0 : h * (1 - jitter) / 2), s * half * 0.45, wide ? 1.55 : 0.8, h * jitter, half * 0.8]);
    }
    instanced(new THREE.BoxGeometry(1, 1, 1), std(wide ? 0xa9b6c4 : 0x8a6f58, wide ? { metalness: 0.4, roughness: 0.45 } : {}), list, "belly");
    if (list.length) info.hold = { x: zones[0][0] + (zones[0][1] - zones[0][0]) * 0.35, y: floorY - depth * 0.4 };
  }
  root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  built.group.clear();
  return { cuts: [...cuts, ...inside], known: knownType(ac.t), noseX: T.gear.noseX, root, pieces, info, cabin, f, R, L: f.L, spec, high, lift, floorY, cy, xAft, tip: T.wingTipLights?.[0], semi: spec.span / 2, near, eR, eL, showCore, ck, ckY, px, uDeck, farZ, top: T.top, props: built.props, owned: built.group.userData.ownedResources || [] };
}

// ------------------------------------------------------------------ the view
export function createCutaway({ renderer, stage, labels, reduced = false, mobile = false }) {
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 900);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enabled = false; controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.56;
  controls.enablePan = false;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0e1218);
  scene.add(new THREE.HemisphereLight(0xdfe8f5, 0x40352c, 1.0));
  const key = new THREE.DirectionalLight(0xfff1de, 1.75); key.castShadow = !mobile; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.05; scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x9dbcf0, 0.6); rim.position.set(-60, 40, -80); scene.add(rim);
  let floor = null, model = null, view = "open", open = 0, apart = 0, on = false, bin = [], glide = null, chips = [], saved = null, token = 0, rect = { x: 0, y: 0, w: 1, h: 1 };

  const keep = (r) => { bin.push(r); return r; };
  function drop() { if (model) scene.remove(model.root); for (const r of [...bin, ...(model?.owned || [])]) r.dispose?.(); bin = []; model = null; labels.replaceChildren(); chips = []; }
  function makeFloor(L) {
    if (!floor) {
      const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"), q = g.createRadialGradient(128, 128, 6, 128, 128, 128);
      q.addColorStop(0, "rgba(74,84,98,1)"); q.addColorStop(0.55, "rgba(38,45,55,.75)"); q.addColorStop(1, "rgba(14,18,24,0)"); g.fillStyle = q; g.fillRect(0, 0, 256, 256);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      floor = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    }
    floor.scale.setScalar(L * 1.5);
  }
  function pose() {
    const m = model, p = m.pieces, R = m.R, o = smooth(open), a = smooth(apart), up = a * R * 2.6;
    m.root.position.y = up;
    const set = (n, x, y, z) => p[n]?.position.set(x, y, z);
    const lidY = o * R * (m.uDeck ? 3.9 : 2.5) + a * R * 0.9, lidZ = -o * R * 1.5;
    set("lid", 0, lidY, lidZ);
    if (p.galley) p.galley.visible = view !== "cockpit";
    if (p.galleyU) p.galleyU.visible = view !== "cockpit" || m.ckY - m.floorY < 1.4;
    set("galleyU", 0, o * R * 1.15 + a * R * 0.5, 0);
    set("upper", 0, o * R * 1.15 + a * R * 0.5, 0);
    if (Math.abs(m.ckY - m.floorY) > 1.4) set("ck", a * R * 1.2, o * R * (m.uDeck ? 1.15 : 0) + a * R * 0.5, 0);
    const wy = m.high ? lidY + o * R * 2.1 : 0, wz = a * m.semi * 0.17, wzl = m.high ? lidZ : 0;
    set("wingN", 0, wy, wz + wzl); set("wingF", 0, wy, -wz + wzl);
    set("tipN", 0, wy + a * R * 0.4, wz + wzl + a * m.semi * 0.09); set("tipF", 0, wy + a * R * 0.4, -wz + wzl - a * m.semi * 0.09);
    const rear = m.spec.engPos !== "wing" && m.spec.engPos !== "prop", ex = a * (rear ? m.eL * 0.9 : m.eL * 1.9), ey = wy - (rear ? 0 : a * m.eR * 0.9), ez = rear ? a * R * 1.8 : wz;
    set("engN", ex, ey, ez + wzl + (rear ? 0 : a * m.eR * 1.6)); set("engF", ex, ey, ez + wzl); set("engFar", ex, ey, -ez + wzl);
    set("engNP", ex, ey, ez + wzl + (rear ? 0 : a * m.eR * 1.6)); set("engFP", ex, ey, ez + wzl); set("engFarP", ex, ey, -ez + wzl);
    if (p.cowl) p.cowl.position.set(ex, ey + a * m.eR * 1.9, ez + wzl + (rear ? 0 : a * m.eR * 1.6));
    if (m.pieces.core) m.pieces.core.visible = a > 0.02;
    set("belly", 0, -a * R * 1.05, 0); set("gear", 0, -a * R * 1.75, 0);
    set("tail", -a * m.L * 0.12, a * R * 0.15, 0);
    for (const c of m.cuts) c.visible = o > 0;
    p.ck.visible = o > 0;
    if (m.ck) m.ck.userData.overhead.visible = o > 0.3;
  }
  const world = (name, v) => { const q = new THREE.Vector3(...v); const g = model.pieces[name]; return (g ? g.localToWorld(q) : q); };

  // ---- camera stops
  function stop(which) {
    const m = model, a = rect.w / Math.max(1, rect.h), tall = a < 1, half = Math.tan((camera.fov * Math.PI) / 360);
    if (which === "cockpit") {
      const up = m.ckY - m.floorY > 1.4 && m.uDeck ? m.R * 1.15 : 0, s = m.ck.scale.x, t = new THREE.Vector3(m.px - 0.55 * s, m.ckY + 0.9 * s + up, 0), d = (tall ? 6.4 : 4.6) * s;
      return { to: new THREE.Vector3(-0.78, 0.5, 0.5).normalize().multiplyScalar(d).add(t), at: t };
    }
    const dir = (tall ? new THREE.Vector3(0.95, 0.78, 0.5) : which === "apart" ? new THREE.Vector3(0.6, 0.55, 1) : new THREE.Vector3(0.62, 0.62, 1)).normalize();
    // back off until every corner of the plane, as it will stand, fits the free part of the screen
    const lo = which === "apart" ? m.R * 0.3 : 0, hi = which === "apart" ? m.top + m.R * (m.high ? 5.4 : 2.9) : which === "open" ? Math.max(m.top, m.cy + m.R * (m.uDeck ? 4.2 : m.high ? 5.2 : 3.1)) : m.top;
    const ends = [m.L / 2 + 0.5, -m.L / 2 - (which === "apart" ? m.L * 0.12 : 0)], reach = m.semi * (which === "apart" ? (mobile ? 0.7 : 1.24) : mobile ? 0.45 : 0.98), aft = m.tip?.x || 0;
    const body = [[ends[0], m.cy + (which === "apart" ? m.R * 2.6 : 0)], [ends[1], hi], [m.L * 0.3, which === "whole" ? m.top * 0.7 : hi], [0, lo]].map(([x, y]) => new THREE.Vector3(x, y, 0));
    body.push(new THREE.Vector3(aft, m.cy, reach), new THREE.Vector3(aft, m.cy, -m.semi * (tall ? 0.2 : 0.45)), new THREE.Vector3(ends[1], m.top, m.semi * (tall ? 0.15 : 0.3)));
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), upv = dir.clone().cross(right), t = new THREE.Vector3();
    const xs = body.map((q) => q.dot(right)), ys = body.map((q) => q.dot(upv)), mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
    t.addScaledVector(right, mx).addScaledVector(upv, my);
    let d = 0; for (const q of body) { const v = q.clone().sub(t); d = Math.max(d, Math.abs(v.dot(right)) / (half * a * 0.93) + v.dot(dir), Math.abs(v.dot(upv)) / (half * 0.8) + v.dot(dir)); }
    return { to: dir.multiplyScalar(d).add(t), at: t };
  }
  function fly(s, ms = 1100) {
    if (reduced || !ms) { camera.position.copy(s.to); controls.target.copy(s.at); glide = null; return; }
    glide = { from: camera.position.clone(), fromAt: controls.target.clone(), ...s, t: 0, ms };
  }
  function setView(v, ms) {
    view = v; fly(stop(v), ms); chipsFor(v); pose();
    if (reduced || ms === 0) { open = v === "whole" ? 0 : 1; apart = v === "apart" ? 1 : 0; pose(); }
  }

  // ---- pointers
  let words = {};
  function chipsFor(v) {
    const m = model, list = [];
    const add = (text, piece, p, more = {}) => text && list.push({ text, piece, p, ...more });
    if (v === "cockpit") { const q = m.ck.userData.points, s = m.ck.scale.x; for (const k of ["overhead", "screens", "autopilot", "thrust", "control", "seats"]) add(words[k], "ck", q[k].map((n, i) => n * s + [m.px, m.ckY, 0][i])); }
    else {
      const tipP = [m.tip?.x || 0, (m.tip?.y || m.cy), m.semi * 0.985], eng = m.near && [m.near.x - (m.showCore ? m.eL * 0.2 : 0), m.near.y + m.eR * (v === "apart" ? 0.4 : 0.9), m.near.z];
      if (v !== "whole") {
        for (const c of m.info.classes) add(words.cls(c), c.piece, [c.x, c.y + 1.1, 0], { colour: CLASS_COLOURS[c.k] });
        if (m.info.cargo) add(words.cargo, "wall", [m.info.cargo.x, m.info.cargo.y, 0]);
        add(words.cockpit, "ck", [m.px - 0.7, m.ckY + 1.2, 0], { go: "cockpit" });
      }
      if (eng) add(words.engine, m.spec.engPos === "prop" && v !== "whole" ? "engNP" : "engN", eng);
      if (v !== "open" || !mobile) add(m.known && words.tip, m.spec.tip && m.spec.tip !== "none" ? "tipN" : "wingN", tipP);
      if (v === "apart") {
        if (m.pieces.core && !mobile) add(words.hot, "engN", [m.near.x - m.eL * 0.52, m.near.y + m.eR * 0.36, m.near.z]);
        if (m.info.hold) add(words.hold, "belly", [m.info.hold.x, m.info.hold.y, m.R * 0.5]);
        if (!mobile) add(words.tail, "tail", [-m.L * 0.45, m.top * 0.8, 0]);
        if (!mobile) add(words.fuel, "wingN", [m.tip ? m.tip.x * 0.45 : 0, m.high ? m.cy + m.R : m.cy - m.R * 0.25, m.semi * 0.42]);
        if (!mobile) add(words.gear, "gear", [m.noseX, 0.6, 0.3]);
      }
    }
    labels.replaceChildren();
    chips = list.map((c) => {
      const el = document.createElement(c.go ? "button" : "span"), line = document.createElement("i"), dot = document.createElement("b");
      el.className = "k-chip"; el.textContent = c.text; line.className = "k-line"; dot.className = "k-dot"; if (c.colour) { dot.style.background = c.colour; el.style.setProperty("--dot", c.colour); }
      if (c.go) el.addEventListener("click", () => onGo?.(c.go));
      labels.append(line, dot, el);
      return { ...c, el, line, dot, w: 0 };
    });
    for (const c of chips) { c.w = c.el.offsetWidth; c.h = c.el.offsetHeight; }
  }
  let onGo = null;
  const v3 = new THREE.Vector3();
  function drawChips() {
    const show = !glide && Math.abs(open - (view === "whole" ? 0 : 1)) < 0.02 && Math.abs(apart - (view === "apart" ? 1 : 0)) < 0.02;
    labels.classList.toggle("show", show);
    if (!show) return;
    const placed = [];
    for (const c of chips) {
      v3.copy(world(c.piece, c.p)).project(camera);
      c.sx = rect.x + (v3.x * 0.5 + 0.5) * rect.w; c.sy = rect.y + (0.5 - v3.y * 0.5) * rect.h;
      c.hide = v3.z > 1 || c.sx < rect.x + 4 || c.sx > rect.x + rect.w - 4 || c.sy < rect.y + 4 || c.sy > rect.y + rect.h - 4;
    }
    // each label floats above or below its spot, moved along until it covers no other
    const midY = rect.y + rect.h * 0.52;
    for (const c of [...chips].sort((a, b) => a.sy - b.sy)) {
      for (const e of [c.el, c.line, c.dot]) e.hidden = c.hide;
      if (c.hide) continue;
      const x = clamp(c.sx - c.w / 2, rect.x + 8, rect.x + rect.w - c.w - 8);
      const dirs = c.sy < midY ? [-1, 1] : [1, -1];
      let best = null;
      for (let step = 0; step < 14 && best == null; step++) for (const dir of dirs) {
        const y = c.sy + dir * (30 + step * 17) - c.h / 2;
        if (y < rect.y + 6 || y + c.h > rect.y + rect.h - 6) continue;
        if (placed.some((q) => x < q.x + q.w + 8 && x + c.w + 8 > q.x && y < q.y + q.h + 5 && y + c.h + 5 > q.y) || chips.some((q) => q !== c && !q.hide && q.sx > x - 4 && q.sx < x + c.w + 4 && q.sy > y - 4 && q.sy < y + c.h + 4)) continue;
        best = y; break;
      }
      if (best == null) { for (const e of [c.el, c.line, c.dot]) e.hidden = true; continue; }
      placed.push({ x, y: best, w: c.w, h: c.h });
      const ty = best > c.sy ? best : best + c.h, dy = ty - c.sy;
      c.el.style.transform = `translate(${x}px,${best}px)`; c.dot.style.transform = `translate(${c.sx}px,${c.sy}px)`;
      c.line.style.transform = `translate(${c.sx}px,${Math.min(c.sy, ty)}px)`; c.line.style.height = `${Math.abs(dy)}px`;
    }
  }
  function measure() {
    const b = stage.getBoundingClientRect(); rect = { x: b.left, y: b.top, w: b.width, h: b.height };
    camera.aspect = rect.w / Math.max(1, rect.h); camera.updateProjectionMatrix();
  }

  return {
    get on() { return on; }, get view() { return view; }, set onGo(fn) { onGo = fn; },
    get debug() { return { model, scene, camera, controls, open, apart }; },
    async show(ac, airline, say) {
      const mine = ++token;
      const type = String(ac.t || "").toUpperCase();
      drop();
      if (!on) { saved = { auto: renderer.shadowMap.autoUpdate, exposure: renderer.toneMappingExposure }; on = true; }
      measure();
      await Promise.race([requestAircraftModel(type), new Promise((r) => setTimeout(r, 6000))]); // its detailed shape, if there is one
      if (mine !== token || !on) return null;
      model = buildModel(ac, airline, keep); scene.add(model.root); makeFloor(model.L);
      words = say(model);
      const s = Math.max(model.L, model.semi * 2) * 0.72; Object.assign(key.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: s * 5 }); key.shadow.camera.updateProjectionMatrix();
      key.position.set(s * 0.6, s * 1.9, s * 1.15);
      controls.minDistance = 1.6; controls.maxDistance = model.L * 5; controls.enabled = true;
      open = apart = 0; pose(); setView("whole", 0); setView("open", 1500);
      return model;
    },
    setView,
    measure() { if (on) { measure(); if (model) setView(view, 0); } },
    close() { token++; on = false; controls.enabled = false; drop(); if (saved) { renderer.shadowMap.autoUpdate = saved.auto; renderer.toneMappingExposure = saved.exposure; saved = null; } },
    tick(dt) {
      const size = renderer.getSize(new THREE.Vector2());
      renderer.toneMappingExposure = 1; renderer.shadowMap.autoUpdate = !mobile;
      if (model) {
        const go = (v, to, s) => (Math.abs(to - v) <= dt / s ? to : v + Math.sign(to - v) * (dt / s));
        const o = go(open, view === "whole" ? 0 : 1, 1.3), a = go(apart, view === "apart" ? 1 : 0, 1.5);
        if (o !== open || a !== apart) { open = o; apart = a; pose(); }
        if (!reduced) for (const p of ["engN", "engF", "engFar"]) model.pieces[p]?.children.forEach((c) => { if (c.userData.spin) c.rotation.x += dt * 0.9; });
        if (!reduced) for (const p of model.props) p.rotation.x += dt * 0.6;
      }
      if (glide) { glide.t = Math.min(1, glide.t + (dt * 1000) / glide.ms); const k = smooth(glide.t); camera.position.lerpVectors(glide.from, glide.to, k); controls.target.lerpVectors(glide.fromAt, glide.at, k); camera.lookAt(controls.target); if (glide.t >= 1) glide = null; }
      else controls.update();
      camera.near = Math.max(0.05, camera.position.distanceTo(controls.target) * 0.01); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); scene.updateMatrixWorld();
      renderer.setViewport(rect.x, size.y - rect.y - rect.h, rect.w, rect.h);
      renderer.render(scene, camera);
      renderer.setViewport(0, 0, size.x, size.y);
      if (model) drawChips();
    },
  };
}
