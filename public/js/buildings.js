// Blender-built airport buildings (tools/blender/build_t2.py -> public/models/terminal2.*)
// plus the realistic facade materials they use.
import * as THREE from "three";
import { environmentMap } from "./aircraft.js";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// T2's roof: pale metal panels with rows of round "peacock eye" skylights.
// One tile = 24 m of roof.
// Terminal 2's roof: white coffered panels with large round skylights in
// staggered rows (the "peacock feather" eyes seen from above). One tile is
// T2_ROOF_TILE metres, holding two staggered skylights about 20 m across.
const T2_ROOF_TILE = 56;
function t2Eyes(g, w, h, draw) {
  const r = (w / T2_ROOF_TILE) * 10.5;
  for (const [x, y] of [[0.25, 0.25], [0.75, 0.75], [1.25, 0.25], [-0.25, 0.75]]) draw(x * w, y * h, r);
}
function roofTexture() {
  return canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = "#e4e1d9"; g.fillRect(0, 0, w, h);
    // coffer grid
    g.strokeStyle = "rgba(120,120,112,0.16)"; g.lineWidth = 2;
    for (let i = 0; i <= 12; i++) { g.beginPath(); g.moveTo(0, (i * h) / 12); g.lineTo(w, (i * h) / 12); g.stroke(); g.beginPath(); g.moveTo((i * w) / 12, 0); g.lineTo((i * w) / 12, h); g.stroke(); }
    t2Eyes(g, w, h, (x, y, r) => {
      g.fillStyle = "#cfc9ba"; g.beginPath(); g.arc(x, y, r * 1.22, 0, 7); g.fill();      // raised white collar
      g.fillStyle = "#f4f2ec"; g.beginPath(); g.arc(x, y, r * 1.08, 0, 7); g.fill();
      const gr = g.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
      gr.addColorStop(0, "#a8bfca"); gr.addColorStop(1, "#33495a");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.strokeStyle = "rgba(240,240,236,0.75)"; g.lineWidth = 3;                          // petal ribs
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke(); }
      g.beginPath(); g.arc(x, y, r * 0.55, 0, 7); g.stroke();
    });
  });
}

// The same skylights lit from inside, for night: black roof, warm glowing eyes.
function roofGlowTexture() {
  return canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    t2Eyes(g, w, h, (x, y, r) => {
      const gr = g.createRadialGradient(x, y, 1, x, y, r);
      gr.addColorStop(0, "#ffe2a8"); gr.addColorStop(1, "#b9772c");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    });
  });
}

// Curtain-wall glass: tinted panes, slim mullions every 1.5 m, transoms every 3.5 m.
// Painted for 6 m across x 7 m up.
function glassTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, "#5d7a88"); gr.addColorStop(1, "#33495a");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = "#c9ced1";
    for (let i = 0; i < 4; i++) g.fillRect((i * w) / 4, 0, 4, h);
    for (let j = 0; j < 2; j++) g.fillRect(0, (j * h) / 2, w, 5);
  });
}

function plinthTexture() {
  return canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = "#6b6f72"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#585c5f"; for (let i = 0; i < 4; i++) g.fillRect((i * w) / 4, 0, 2, h);
  });
}

// Load a Blender-built model (<name>.json/.bin) as one group, one mesh per material.
// scales: metres per texture tile for each material's UVs, [u, v].
async function loadModel(name, mats, scales) {
  const [meta, buf] = await Promise.all([
    fetch(`/models/${name}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch(`/models/${name}.bin`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }),
  ]);
  const [cx, cy] = meta.centre, q = meta.quant;
  const out = new THREE.Group();
  for (const p of meta.parts) {
    const n = p.count;
    const src = new Int16Array(buf, p.position, n * 3), nrm = new Int8Array(buf, p.normal, n * 4);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    const uvs = p.uv != null ? new Float32Array(buf, p.uv, n * 2) : null;
    const sc = scales[p.material] || [4, 4];
    for (let i = 0; i < n; i++) {
      const x = src[i * 3] * q + cx, y = src[i * 3 + 1] * q + cy, z = src[i * 3 + 2] * q;
      pos[i * 3] = x; pos[i * 3 + 1] = z; pos[i * 3 + 2] = -y;           // map (east, north, up) -> scene
      nor[i * 3] = nrm[i * 4] / 127; nor[i * 3 + 1] = nrm[i * 4 + 2] / 127; nor[i * 3 + 2] = -nrm[i * 4 + 1] / 127;
      if (uvs) { uv[i * 2] = uvs[i * 2] / sc[0]; uv[i * 2 + 1] = uvs[i * 2 + 1] / sc[1]; }
      else { const tile = scales.worldTile?.[p.material] || 24; uv[i * 2] = x / tile; uv[i * 2 + 1] = y / tile; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    const m = new THREE.Mesh(g, mats[p.material] || mats.default);
    m.castShadow = p.material !== "soffit";
    m.receiveShadow = true;
    out.add(m);
  }
  return out;
}

function seamTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#d9d8d3"; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(110,112,112,0.22)";
    for (let i = 0; i < 16; i++) g.fillRect((i * w) / 16, 0, 2, h);
    g.fillStyle = "rgba(255,255,255,0.25)";
    for (let i = 0; i < 16; i++) g.fillRect((i * w) / 16 + 3, 0, 1, h);
  });
}
// Terminal 1's roof: mid-grey sheeting under long rows of dark solar panels
// (one tile is 24 m of roof).
function solarRoofTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#b7b9ba"; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(90,92,94,0.25)";
    for (let i = 0; i < 16; i++) g.fillRect(0, (i * h) / 16, w, 2);
    const rows = [[24, 128], [176, 280], [328, 432]];
    for (const [y0, y1] of rows) {
      g.fillStyle = "#2c3a52"; g.fillRect(10, y0, w - 20, y1 - y0);
      g.fillStyle = "rgba(150,175,210,0.35)";
      for (let x = 10; x < w - 10; x += 42) g.fillRect(x, y0, 2, y1 - y0);
      g.fillRect(10, (y0 + y1) / 2, w - 20, 2);
    }
  });
}
function corrugatedTexture(light = false) {
  return canvasTex(64, 64, (g, w, h) => {
    for (let x = 0; x < w; x++) { const k = 0.5 + 0.5 * Math.sin((x / w) * Math.PI * 2 * 4); const c = Math.round(light ? 196 + 30 * k : 150 + 34 * k); g.fillStyle = `rgb(${c - 4},${c + 4},${c + 10})`; g.fillRect(x, 0, 1, h); }
  });
}
function cladTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#dfe2e1"; g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(90,98,104,0.18)"; for (let i = 0; i < 8; i++) g.fillRect((i * w) / 8, 0, 2, h);
    g.fillStyle = "rgba(90,98,104,0.12)"; g.fillRect(0, h - 3, w, 3);
  });
}
function doorTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#7c8388"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#666d72"; for (let j = 0; j < 4; j++) g.fillRect(0, (j * h) / 4, w, 3);
    g.fillStyle = "#555b60"; g.fillRect(w - 3, 0, 3, h);
  });
}
function concreteTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#e2ded6"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) { const v = 200 + Math.floor(Math.random() * 40); g.fillStyle = `rgba(${v},${v - 4},${v - 10},0.35)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = "rgba(120,116,108,0.25)"; g.fillRect(0, h - 2, w, 2);
  });
}

function glassMaterial(env) {
  return new THREE.MeshStandardMaterial({ map: glassTexture(), roughness: 0.12, metalness: 0.45, envMap: env, envMapIntensity: 1.1, emissive: 0xffd9a0, emissiveIntensity: 0 });
}
const nightGlass = (mat, night) => { mat.emissiveIntensity = night ? 0.55 : 0; mat.envMapIntensity = night ? 0.3 : 1.1; };

export async function loadTerminal2(group, onReady) {
  const env = environmentMap();
  const glass = glassMaterial(env);
  const mats = {
    roof: new THREE.MeshStandardMaterial({ map: roofTexture(), roughness: 0.42, metalness: 0.25, envMap: env, envMapIntensity: 0.5, emissive: 0xffffff, emissiveMap: roofGlowTexture(), emissiveIntensity: 0 }),
    soffit: new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.8 }),
    fascia: new THREE.MeshStandardMaterial({ color: 0xf1f0ec, roughness: 0.35, metalness: 0.3, envMap: env, envMapIntensity: 0.5 }),
    glass, plinth: new THREE.MeshStandardMaterial({ map: plinthTexture(), roughness: 0.85 }),
  };
  const t2 = await loadModel("terminal2", mats, { glass: [6, 7], plinth: [8, 1.2], fascia: [4, 1], worldTile: { roof: T2_ROOF_TILE } });
  group.add(t2);
  if (onReady) onReady(t2);
  return { group: t2, setNight(night) {
    nightGlass(glass, night);
    mats.roof.emissiveIntensity = night ? 0.85 : 0;
    mats.roof.envMapIntensity = mats.fascia.envMapIntensity = night ? 0.06 : 0.5;
  } };
}

export async function loadTerminal1(group) {
  const env = environmentMap();
  const glass = glassMaterial(env);
  const mats = {
    roof: new THREE.MeshStandardMaterial({ map: solarRoofTexture(), roughness: 0.72, metalness: 0.1, envMap: env, envMapIntensity: 0.4 }),
    soffit: new THREE.MeshStandardMaterial({ color: 0xc9c3b8, roughness: 0.8 }),
    fascia: new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.35, metalness: 0.3, envMap: env, envMapIntensity: 0.5 }),
    glass, plinth: new THREE.MeshStandardMaterial({ map: plinthTexture(), roughness: 0.85 }),
    plant: new THREE.MeshStandardMaterial({ map: cladTexture(), roughness: 0.7 }),
    vents: new THREE.MeshStandardMaterial({ color: 0x8e959a, roughness: 0.5, metalness: 0.4 }),
  };
  const t1 = await loadModel("terminal1", mats, { glass: [6, 7], plinth: [8, 1.4], fascia: [4, 1], plant: [4, 3.2] });
  group.add(t1);
  return { group: t1, setNight(night) {
    nightGlass(glass, night);
    mats.roof.envMapIntensity = mats.fascia.envMapIntensity = night ? 0.06 : 0.5;
  } };
}

export async function loadTower(group) {
  const env = environmentMap();
  const cab = new THREE.MeshStandardMaterial({ map: glassTexture(), color: 0x9fc0cc, roughness: 0.08, metalness: 0.5, envMap: env, envMapIntensity: 1.2, emissive: 0x9fe0ff, emissiveIntensity: 0 });
  const mats = {
    concrete: new THREE.MeshStandardMaterial({ map: concreteTexture(), roughness: 0.8 }),
    fascia: new THREE.MeshStandardMaterial({ color: 0xf3f2ee, roughness: 0.35, metalness: 0.3, envMap: env, envMapIntensity: 0.5 }),
    glass: cab,
    mast: new THREE.MeshStandardMaterial({ color: 0xd04a3c, roughness: 0.5 }),
  };
  const t = await loadModel("tower", mats, { concrete: [8, 8], glass: [4, 3.5] });
  group.add(t);
  return { group: t, setNight(night) { cab.emissiveIntensity = night ? 0.5 : 0; } };
}

export async function loadHangars(group) {
  const env = environmentMap();
  const mats = {
    metal: new THREE.MeshStandardMaterial({ map: corrugatedTexture(), roughness: 0.4, metalness: 0.45, envMap: env, envMapIntensity: 0.6 }),
    clad: new THREE.MeshStandardMaterial({ map: cladTexture(), roughness: 0.7 }),
    door: new THREE.MeshStandardMaterial({ map: doorTexture(), roughness: 0.6, metalness: 0.3 }),
  };
  // the big maintenance hangars are white
  mats.metalW = mats.metal.clone(); mats.metalW.map = corrugatedTexture(true); mats.metalW.metalness = 0.15; mats.metalW.roughness = 0.5;
  mats.cladW = mats.clad.clone(); mats.cladW.color.set("#fbfbf8");
  const h = await loadModel("hangars", mats, { metal: [3, 3], clad: [4, 4], door: [6, 3.5], metalW: [3, 3], cladW: [4, 4] });
  group.add(h);
  return { group: h, setNight() {} };
}

// ---- City: every block gets a facade of windows. Low and mid-rise blocks get
// punched windows on painted walls; towers get ribbon glazing. Roofs get the
// black water tanks seen on Mumbai rooftops.
function punchedTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#e9e6e1"; g.fillRect(0, h - 10, w, 10);                // floor band
    const x0 = w * 0.22, x1 = w * 0.78, y0 = h * 0.2, y1 = h * 0.68;
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, "#7d8f9a"); gr.addColorStop(1, "#3d4a54");
    g.fillStyle = gr; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.fillStyle = "#d6d2cb"; g.fillRect(x0 - 4, y1, x1 - x0 + 8, 5);         // sill
    g.fillStyle = "rgba(255,255,255,0.55)"; g.fillRect(w / 2 - 1, y0, 2, y1 - y0); // frame
  });
}
function ribbonTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, w, h);
    const y0 = h * 0.12, y1 = h * 0.84;
    const gr = g.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, "#9db3c0"); gr.addColorStop(1, "#4b6272");
    g.fillStyle = gr; g.fillRect(0, y0, w, y1 - y0);
    g.fillStyle = "#e3e6e8"; for (const x of [0, w / 2]) g.fillRect(x, y0, 3, y1 - y0);
  });
}
function glowTexture(kind) {
  if (kind === "ribbon") { // office towers: eight floors by eight bays, some lit, some dark
    const t = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
      const s = w / 8;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++) {
        const k = hash(x * 7 + y * 31 + 5), c = k > 0.7 ? (k > 0.95 ? "#c9d4ea" : "#ffbe70") : k > 0.45 ? "#4a3820" : "#000";
        g.fillStyle = c; g.fillRect((x * s) / 2 + 1, y * s + s * 0.14, s / 2 - 2, s * 0.68);
      }
    });
    t.repeat.set(1 / 8, 1 / 8);
    return t;
  }
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffcf8a";
    g.fillRect(w * 0.22, h * 0.2, w * 0.56, h * 0.48);
  });
}

const WALLS = [0xcfc6b6, 0xc2b49d, 0xc9b98f, 0xb9a893, 0xc0a294, 0xa9a69f, 0x9ea5a6, 0xb8b2a4, 0xa99c86, 0xd3cabb, 0x9a9184];
const ROOFS = [0x8e877c, 0x807b73, 0x9a9080, 0x74716b, 0x968a78, 0x6a6660, 0x7d6455];

function hash(i) { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }

function facadeGeometry(items) {
  const pos = [], nor = [], col = [], uv = [];
  const c = new THREE.Color(), r = new THREE.Color();
  for (const { h, p, i: idx } of items) {
    let pts = [];
    for (let k = 0; k < p.length; k += 2) pts.push(new THREE.Vector2(p[k], p[k + 1]));
    if (pts.length > 2 && pts[0].distanceTo(pts[pts.length - 1]) < 0.1) pts.pop();
    if (pts.length < 3) continue;
    if (THREE.ShapeUtils.isClockWise(pts)) pts = pts.reverse();
    const tower = h > 40;
    // compound walls and slivers in the map data: no windows
    let area = 0, perim = 0;
    for (let k = 0; k < pts.length; k++) { const a = pts[k], b = pts[(k + 1) % pts.length]; area += a.x * b.y - b.x * a.y; perim += a.distanceTo(b); }
    const plain = Math.abs(area) / 2 / perim < 1.6 || h < 3.5;
    c.setHex(tower ? 0xdfe5ea : WALLS[Math.floor(hash(idx) * WALLS.length)]);
    if (!tower) c.multiplyScalar(0.9 + hash(idx + 3) * 0.1);                    // weathering
    r.setHex(ROOFS[Math.floor(hash(idx + 5) * ROOFS.length)]);
    const bay = tower ? 3 + hash(idx + 1) * 1.5 : 2.6 + hash(idx + 1) * 1.6;   // window spacing (m)
    const floor = tower ? 3.6 : 3.0 + hash(idx + 2) * 0.4;
    const n = pts.length;
    let along = 0;
    for (let k = 0; k < n; k++) {
      const a = pts[k], b = pts[(k + 1) % n];
      const ax = a.x, az = -a.y, bx = b.x, bz = -b.y;
      let nx = bz - az, nz = -(bx - ax);
      const L = Math.hypot(nx, nz) || 1;
      nx /= L; nz /= L;
      const shade = 0.88 + 0.12 * Math.max(0, nx * 0.6 - nz * 0.4);
      const u0 = along / bay, u1 = (along + L) / bay, v1 = h / floor;
      along += L;
      pos.push(ax, 0, az, bx, 0, bz, bx, h, bz, ax, 0, az, bx, h, bz, ax, h, az);
      if (plain) uv.push(0.02, 0.98, 0.02, 0.98, 0.02, 0.98, 0.02, 0.98, 0.02, 0.98, 0.02, 0.98);
      else uv.push(u0, 0, u1, 0, u1, v1, u0, 0, u1, v1, u0, v1);
      for (let q = 0; q < 6; q++) { nor.push(-nx, 0, -nz); col.push(c.r * shade, c.g * shade, c.b * shade); }
    }
    const tris = THREE.ShapeUtils.triangulateShape(pts, []);
    for (const t of tris) for (const k of t) {
      pos.push(pts[k].x, h, -pts[k].y); nor.push(0, 1, 0); col.push(r.r, r.g, r.b);
      uv.push(0.02, 0.98);                                                       // plain wall texel
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

export function buildCity(buildings, { mobile = false } = {}) {
  let items = buildings.map((b, i) => ({ h: b[0], p: b.slice(1), i }));
  // Phones: leave out the far edge of the city (mostly lost in the haze anyway),
  // and draw it without shadows or rooftop tanks, to save battery.
  if (mobile) items = items.filter((it) => Math.hypot(it.p[0], it.p[1]) < 4200 || it.h > 45);
  const env = environmentMap();
  const group = new THREE.Group();
  const mats = [];
  for (const kind of ["punched", "ribbon"]) {
    const list = items.filter((it) => (it.h > 40 || (it.h > 22 && hash(it.i + 9) > 0.6)) === (kind === "ribbon"));
    // phones get a simpler finish
    const mat = mobile ? new THREE.MeshLambertMaterial({ vertexColors: true, map: kind === "punched" ? punchedTexture() : ribbonTexture(), emissiveMap: glowTexture(kind), emissive: 0xffffff, emissiveIntensity: 0 }) : new THREE.MeshStandardMaterial({
      vertexColors: true, map: kind === "punched" ? punchedTexture() : ribbonTexture(),
      roughness: kind === "ribbon" ? 0.68 : 0.9, metalness: 0,
      envMap: env, envMapIntensity: kind === "ribbon" ? 0.4 : 0.15,
      emissiveMap: glowTexture(kind), emissive: 0xffffff, emissiveIntensity: 0,
    });
    mats.push(mat);
    // in blocks, so that what is behind you isn't drawn
    const blocks = new Map(), size = mobile ? 1100 : 2200;
    for (const it of list) { const k = `${Math.floor(it.p[0] / size)},${Math.floor(it.p[1] / size)}`; if (!blocks.has(k)) blocks.set(k, []); blocks.get(k).push(it); }
    for (const part of blocks.values()) {
      const m = new THREE.Mesh(facadeGeometry(part), mat);
      m.castShadow = m.receiveShadow = !mobile;
      group.add(m);
    }
  }
  // rooftop water tanks on many low and mid-rise blocks
  const tanks = mobile ? [] : items.filter((it) => it.h >= 7 && it.h <= 45 && hash(it.i + 11) < 0.45);
  const tankGeo = new THREE.CylinderGeometry(0.9, 0.9, 1.5, 10);
  tankGeo.translate(0, 0.75, 0);
  const tankMesh = new THREE.InstancedMesh(tankGeo, new THREE.MeshStandardMaterial({ color: 0x1f2326, roughness: 0.6 }), Math.max(1, tanks.length * 2));
  const mtx = new THREE.Matrix4();
  let k = 0;
  for (const it of tanks) {
    let x = 0, y = 0; const n = it.p.length / 2;
    for (let j = 0; j < it.p.length; j += 2) { x += it.p[j]; y += it.p[j + 1]; }
    x /= n; y /= n;
    const two = hash(it.i + 13) > 0.6 ? 2 : 1;
    for (let t = 0; t < two; t++) {
      mtx.makeTranslation(x + (t ? 2.2 : 0) + (hash(it.i + 17) - 0.5) * 2, it.h, -(y + (hash(it.i + 19) - 0.5) * 2));
      tankMesh.setMatrixAt(k++, mtx);
    }
  }
  tankMesh.count = k;
  tankMesh.castShadow = true;
  group.add(tankMesh);
  return { group, setNight(night) { mats.forEach((m, i) => { m.emissiveIntensity = night ? (i ? 0.5 : 0.35) : 0; m.envMapIntensity = night ? 0.05 : i ? 0.4 : 0.15; m.color.setHex(night && i ? 0x8a94a8 : 0xffffff); }); } };
}


// ---------------------------------------------------------------------------
// Landmarks: named buildings drawn individually instead of as city blocks.
// Terminal 1's main building: cream stone, tall columns with dark glazing
// between them, a cornice at the top and a skylight panel on the flat roof.
function landmarkFacadeTexture(glow = false) {
  return canvasTex(128, 512, (g, w, h) => {
    const y = (m) => h - (m / 22) * h;                    // metres up -> canvas y (22 m tall)
    g.fillStyle = glow ? "#000" : "#e6d9bc"; g.fillRect(0, 0, w, h);
    // tall window slot between two columns, from first floor to below the cornice
    g.fillStyle = glow ? "#ffcf84" : "#2d3a44";
    g.fillRect(w * 0.3, y(19.6), w * 0.4, y(4.6) - y(19.6));
    if (!glow) {
      g.fillStyle = "rgba(230,217,188,0.9)";              // floor spandrels across the glazing
      for (const m of [8.6, 12.6, 16.6]) g.fillRect(w * 0.3, y(m + 0.5), w * 0.4, y(m) - y(m + 0.5));
      g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(w * 0.3, y(19.6), 3, y(4.6) - y(19.6));
      g.fillStyle = "#cdbf9f"; g.fillRect(0, y(22), w, y(20.4) - y(22));  // cornice
      g.fillStyle = "#b9ab8b"; g.fillRect(0, y(20.4), w, 3);
      g.fillStyle = "#d4c6a6"; g.fillRect(w * 0.27, 0, 3, h); g.fillRect(w * 0.7, 0, 3, h); // column edges
    }
    // ground floor: glazed entrance band
    g.fillStyle = glow ? "#ffd99a" : "#3a4750"; g.fillRect(w * 0.08, y(3.8), w * 0.84, y(0.6) - y(3.8));
    if (!glow) { g.fillStyle = "#a89a7c"; g.fillRect(0, y(0.6), w, h - y(0.6)); }
  });
}

// A round building under a big ribbed glass dome (the domed hotel by T1).
function buildDome(lm) {
  const xs = lm.p.filter((_, i) => i % 2 === 0), ys = lm.p.filter((_, i) => i % 2 === 1);
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  const r = xs.reduce((s, x, i) => s + Math.hypot(x - cx, ys[i] - cy), 0) / xs.length;
  const h = lm.h, dh = lm.domeH || r * 0.4;
  const group = new THREE.Group();
  // podium: pale walls with ribbon windows, one band per floor
  const podTex = canvasTex(256, 256, (g, w, hh) => {
    g.fillStyle = "#e8e2d6"; g.fillRect(0, 0, w, hh);
    g.fillStyle = "#3d4f5c"; for (let k = 0; k < 4; k++) g.fillRect(0, (k + 0.3) * hh / 4, w, hh / 4 * 0.45);
  });
  podTex.repeat.set(Math.round((2 * Math.PI * r) / 40), 1);
  const glowTex = canvasTex(256, 256, (g, w, hh) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, hh);
    g.fillStyle = "#ffcf8a"; for (let k = 0; k < 4; k++) g.fillRect(0, (k + 0.3) * hh / 4, w, hh / 4 * 0.45);
  });
  glowTex.repeat.copy(podTex.repeat);
  const podMat = new THREE.MeshStandardMaterial({ map: podTex, roughness: 0.7, emissive: 0xffffff, emissiveMap: glowTex, emissiveIntensity: 0 });
  const pod = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 48, 1, true), podMat);
  pod.position.set(cx, h / 2, -cy); pod.castShadow = pod.receiveShadow = true; group.add(pod);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.8, r + 0.8, 1.2, 48), new THREE.MeshStandardMaterial({ color: 0xd9d2c2, roughness: 0.8 }));
  ring.position.set(cx, h + 0.6, -cy); group.add(ring);
  // the dome: green-tinted glass with white ribs and rings
  const domeTex = canvasTex(512, 256, (g, w, hh) => {
    g.fillStyle = "#4f8d86"; g.fillRect(0, 0, w, hh);
    const gr = g.createLinearGradient(0, 0, 0, hh); gr.addColorStop(0, "rgba(255,255,255,0.25)"); gr.addColorStop(1, "rgba(0,0,0,0.15)");
    g.fillStyle = gr; g.fillRect(0, 0, w, hh);
    g.fillStyle = "#e9efee"; for (let k = 0; k < 24; k++) g.fillRect((k * w) / 24, 0, 3, hh);
    for (let k = 1; k < 6; k++) g.fillRect(0, (k * hh) / 6, w, 2);
  });
  const domeMat = new THREE.MeshStandardMaterial({ map: domeTex, roughness: 0.2, metalness: 0.35, emissive: 0x9fe6d6, emissiveIntensity: 0 });
  const domeGeo = new THREE.SphereGeometry(r, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2);
  domeGeo.scale(1, dh / r, 1);
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.position.set(cx, h + 1.2, -cy); dome.castShadow = true; group.add(dome);
  // a small white lantern on top
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.08, r * 0.1, 2.5, 16), new THREE.MeshStandardMaterial({ color: 0xf1f0ea, roughness: 0.5 }));
  lantern.position.set(cx, h + 1.2 + dh + 1, -cy); group.add(lantern);
  return { group, setNight(night) { podMat.emissiveIntensity = night ? 0.8 : 0; domeMat.emissiveIntensity = night ? 0.14 : 0; } };
}

export function buildLandmark(lm) {
  if (lm.kind === "dome") return buildDome(lm);
  const h = lm.h, bay = 6.5;
  let pts = [];
  for (let k = 0; k < lm.p.length; k += 2) pts.push(new THREE.Vector2(lm.p[k], lm.p[k + 1]));
  if (pts[0].distanceTo(pts[pts.length - 1]) < 0.1) pts.pop();
  if (THREE.ShapeUtils.isClockWise(pts)) pts = pts.reverse();
  const pos = [], nor = [], uv = [];
  let along = 0;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length];
    const ax = a.x, az = -a.y, bx = b.x, bz = -b.y;
    let nx = bz - az, nz = -(bx - ax); const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
    const u0 = along / bay, u1 = (along + L) / bay; along += L;
    pos.push(ax, 0, az, bx, 0, bz, bx, h, bz, ax, 0, az, bx, h, bz, ax, h, az);
    uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
    for (let q = 0; q < 6; q++) nor.push(-nx, 0, -nz);
  }
  const walls = new THREE.BufferGeometry();
  walls.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  walls.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  walls.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  const wallMat = new THREE.MeshStandardMaterial({ map: landmarkFacadeTexture(), roughness: 0.8, emissive: 0xffffff, emissiveMap: landmarkFacadeTexture(true), emissiveIntensity: 0 });
  const group = new THREE.Group();
  const wm = new THREE.Mesh(walls, wallMat); wm.castShadow = wm.receiveShadow = true; group.add(wm);
  // flat roof, a low parapet and a skylight panel over the middle
  const shape = new THREE.Shape(pts);
  const roofGeo = new THREE.ShapeGeometry(shape); roofGeo.rotateX(-Math.PI / 2); roofGeo.scale(1, 1, -1); roofGeo.translate(0, h, 0);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xd9d3c5, roughness: 0.9, side: THREE.DoubleSide });
  const rm = new THREE.Mesh(roofGeo, roofMat); rm.receiveShadow = true; group.add(rm);
  const c = pts.reduce((s, p) => s.add(p), new THREE.Vector2()).multiplyScalar(1 / pts.length);
  const inner = pts.map((p) => p.clone().sub(c).multiplyScalar(0.45).add(c));
  const sky = new THREE.ShapeGeometry(new THREE.Shape(inner)); sky.rotateX(-Math.PI / 2); sky.scale(1, 1, -1); sky.translate(0, h + 0.6, 0);
  const skyMat = new THREE.MeshStandardMaterial({ color: 0xa9c3cc, roughness: 0.15, metalness: 0.4, side: THREE.DoubleSide, emissive: 0xffe3b0, emissiveIntensity: 0 });
  group.add(new THREE.Mesh(sky, skyMat));
  const par = [];
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length], L = a.distanceTo(b);
    if (L < 0.5) continue;
    const gq = new THREE.BoxGeometry(L, 1.2, 0.5);
    gq.rotateY(-Math.atan2(-(b.y - a.y), b.x - a.x)); gq.translate((a.x + b.x) / 2, h + 0.6, -(a.y + b.y) / 2); par.push(gq);
  }
  if (par.length) group.add(new THREE.Mesh(mergeGeometries(par), new THREE.MeshStandardMaterial({ color: 0xcdbf9f, roughness: 0.8 })));
  return { group, setNight(night) { wallMat.emissiveIntensity = night ? 0.9 : 0; skyMat.emissiveIntensity = night ? 0.6 : 0; } };
}
