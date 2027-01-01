import {maintenanceTow} from "./maintenance.js";
// Builds the miniature Mumbai airport from public/data/bom.json.
// World axes: x = east (metres), y = up, z = south (so north is -z).
import { buildMumbai } from "./mumbai.js";
import * as THREE from "three";
import { loadTerminal2, loadTerminal1, loadTower, loadHangars, buildCity, buildLandmark } from "./buildings.js";
import { surface, waterMaterial, buildSurroundings } from "./atmosphere.js";
import { buildPowaiLake, buildSeaLink, withBkcTowers } from "./landmarks.js";
import { buildJetBridges } from "./jet-bridges.js";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";
import { buildApronRouteNetwork, routeServiceVehicle, isServiceStandClear, hasVehicleClearance } from "./service-routing.js";

export const COLORS = {
  base: 0xeeeae0,
  baseSide: 0xc9bfa9,
  ground: 0x98938a,
  grass: 0x6f7c40,
  park: 0x55692f,
  water: 0x35463c,
  road: 0x6b6864,
  apron: 0xa3a19b,
  taxiway: 0x6f7072,
  runway: 0x45474c,
  mark: 0xffffff,
  yellow: 0xd9ab32,
  terminal: 0xf8f6f0,
  terminalRoof: 0xd9e4e2,
  hangar: 0xe3ddd0,
  bridge: 0xd8d8d2,
  tree: 0x86a354,
  treeDark: 0x5b763b,
};

// Small helpers ------------------------------------------------------------

function pairs(flat) {
  const out = [];
  for (let i = 0; i < flat.length; i += 2) out.push(new THREE.Vector2(flat[i], flat[i + 1]));
  return out;
}

// A flat polygon lying on the ground at height y. Shape coords are (east, north).
function flatPolys(list, y) {
  const geoms = [];
  for (const flat of list) {
    if (flat.length < 6) continue;
    const pts = pairs(flat);
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts));
    g.rotateX(-Math.PI / 2);
    g.translate(0, y, 0);
    geoms.push(g);
  }
  return geoms.length ? mergeGeometries(geoms) : null;
}

// Ribbons for lines with width (taxiways, roads, rivers), with round-ish joints.
function ribbons(lines, y) {
  const pos = [];
  const push = (ax, az, bx, bz, w) => {
    const dx = bx - ax, dz = bz - az;
    const L = Math.hypot(dx, dz) || 1;
    const nx = (-dz / L) * w / 2, nz = (dx / L) * w / 2;
    // extend slightly so segments overlap at joints
    const ex = (dx / L) * w * 0.25, ez = (dz / L) * w * 0.25;
    const p1 = [ax + nx - ex, y, az + nz - ez], p2 = [ax - nx - ex, y, az - nz - ez];
    const p3 = [bx + nx + ex, y, bz + nz + ez], p4 = [bx - nx + ex, y, bz - nz + ez];
    pos.push(...p1, ...p3, ...p2, ...p3, ...p4, ...p2);
  };
  for (const { p, w } of lines) {
    for (let i = 0; i + 3 < p.length; i += 2) push(p[i], -p[i + 1], p[i + 2], -p[i + 3], w);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // ensure normals point up regardless of winding
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return g;
}

// Extruded blocks (buildings, hangars, terminals) merged into one geometry
// with per-vertex colours. Much faster than thousands of ExtrudeGeometry objects.
function blocks(items, colorFn) {
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  for (let idx = 0; idx < items.length; idx++) {
    const { h, p } = items[idx];
    let pts = pairs(p);
    if (pts.length < 3) continue;
    if (THREE.ShapeUtils.isClockWise(pts)) pts = pts.reverse();
    colorFn(idx, c, h);
    const n = pts.length;
    // walls
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const ax = a.x, az = -a.y, bx = b.x, bz = -b.y;
      let nx = bz - az, nz = -(bx - ax);
      // for CCW in (east,north), outward normal in (x,z) is (dy, dx) mapped; compute & normalise
      const L = Math.hypot(nx, nz) || 1;
      nx /= L; nz /= L;
      const shade = 0.86 + 0.14 * Math.max(0, nx * 0.6 - nz * 0.4);
      const quad = [ax, 0, az, bx, 0, bz, bx, h, bz, ax, 0, az, bx, h, bz, ax, h, az];
      pos.push(...quad);
      for (let k = 0; k < 6; k++) {
        nor.push(-nx, 0, -nz);
        col.push(c.r * shade, c.g * shade, c.b * shade);
      }
    }
    // roof
    const tris = THREE.ShapeUtils.triangulateShape(pts, []);
    for (const t of tris) {
      for (const k of t) {
        pos.push(pts[k].x, h, -pts[k].y);
        nor.push(0, 1, 0);
        col.push(c.r * 1.03, c.g * 1.03, c.b * 1.03);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function hash(i) {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function centroid(flat) {
  let x = 0, y = 0, n = flat.length / 2;
  for (let i = 0; i < flat.length; i += 2) { x += flat[i]; y += flat[i + 1]; }
  return new THREE.Vector3(x / n, 0, -(y / n));
}

function pointInPoly(x, y, flat) {
  let inside = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const xi = flat[i], yi = flat[i + 1], xj = flat[j], yj = flat[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function textTexture(text) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 256;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.font = "bold 190px 'Helvetica Neue', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 140);
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = 8;
  return t;
}

// Runways with centreline dashes, threshold "piano keys" and numbers.
function buildRunway(group, rw, y) {
  const a = new THREE.Vector3(rw.a[0], 0, -rw.a[1]);
  const b = new THREE.Vector3(rw.b[0], 0, -rw.b[1]);
  const dir = b.clone().sub(a);
  const len = dir.length();
  dir.normalize();
  const angle = Math.atan2(-dir.z, dir.x); // rotation about y
  const mid = a.clone().add(b).multiplyScalar(0.5);

  const mk = (w, l, color, along, across, yy) => {
    const g = new THREE.PlaneGeometry(l, w);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color }));
    m.position.set(along, yy, across);
    return m;
  };
  const strip = new THREE.Group();
  strip.position.copy(mid);
  strip.rotation.y = angle;
  const tarmac = mk(rw.w, len + 60, COLORS.runway, 0, 0, y);
  surface(tarmac.material, "asphalt");
  tarmac.receiveShadow = true;
  strip.add(tarmac);
  // black tyre marks where the wheels touch down, streaked along the runway
  const rubber = document.createElement("canvas"); rubber.width = 512; rubber.height = 64;
  const rg = rubber.getContext("2d");
  for (let i = 0; i < 260; i++) {
    const lane = (Math.random() < 0.5 ? 0.38 : 0.62) + (Math.random() - 0.5) * 0.16, x = Math.random() * 380;
    rg.fillStyle = `rgba(14,14,16,${0.05 + Math.random() * 0.13})`; rg.fillRect(x, lane * 64, 40 + Math.random() * 90, 1 + Math.random() * 1.6);
  }
  const rubberTex = new THREE.CanvasTexture(rubber); rubberTex.colorSpace = THREE.SRGBColorSpace; rubberTex.anisotropy = 8;
  for (const end of [-1, 1]) {
    const g = new THREE.PlaneGeometry(900, rw.w * 0.8); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: rubberTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    if (end === 1) m.rotation.y = Math.PI;
    m.position.set(end * (len / 2 - 520), y + 0.22, 0); m.receiveShadow = true; strip.add(m);
  }

  const marks = [];
  // centreline dashes
  for (let s = -len / 2 + 120; s < len / 2 - 120; s += 60) marks.push(mk(0.9, 30, COLORS.mark, s + 15, 0, y + 0.3));
  // edge lines
  marks.push(mk(0.9, len, COLORS.mark, 0, rw.w / 2 - 1.5, y + 0.3));
  marks.push(mk(0.9, len, COLORS.mark, 0, -rw.w / 2 + 1.5, y + 0.3));
  // piano keys at both thresholds + touchdown markers
  for (const end of [-1, 1]) {
    const keys = rw.w >= 60 ? 16 : 12;
    for (let k = 0; k < keys; k++) {
      const off = -rw.w / 2 + 4 + (k + 0.5) * ((rw.w - 8) / keys);
      // Leave a wider gap either side of the centreline.
      marks.push(mk(1.8, 30, COLORS.mark, end * (len / 2 - 25), off + Math.sign(off) * .9, y + 0.3));
    }
    for (const side of [-1, 1]) {
      for (const [distance,count] of [[150,3],[450,2],[600,1],[750,1]]) {
        for(let i=0;i<count;i++) marks.push(mk(1.8,22,COLORS.mark,end*(len/2-distance),side*(8+i*3.3),y+.3));
      }
    }
    for (const side of [-1, 1]) marks.push(mk(6, 45, COLORS.mark, end * (len / 2 - 330), side * rw.w * 0.22, y + 0.3));
  }
  // merge marks for performance
  const geos = marks.map((m) => { m.updateMatrix(); return m.geometry.clone().applyMatrix4(m.matrix); });
  const markMesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ color: COLORS.mark }));
  markMesh.receiveShadow = true;
  strip.add(markMesh);

  // runway numbers
  rw.ends.forEach((label, i) => {
    const end = i === 0 ? -1 : 1;
    const g = new THREE.PlaneGeometry(rw.w * 0.6, rw.w * 0.6);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: textTexture(label), transparent: true }));
    // text reads for a pilot approaching from that end
    m.rotation.y = end === -1 ? Math.PI / 2 : -Math.PI / 2;
    m.position.set(end * (len / 2 - 95), y + 0.35, 0);
    strip.add(m);
  });

  group.add(strip);
  return { a, b, mid, dir, len, angle };
}

function closestBoundaryPoint(x, z, flat) {
  let best = null, bestDistance = Infinity;
  for (let i = 0; i < flat.length; i += 2) {
    const j = (i + 2) % flat.length;
    const ax = flat[i], az = -flat[i + 1], bx = flat[j], bz = -flat[j + 1];
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
    const px = ax + dx * t, pz = az + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bestDistance) { bestDistance = d; best = new THREE.Vector3(px, 0, pz); }
  }
  return best;
}

function makeServiceVehicle(kind) {
  const cfg = {
    tug: { color: 0xe3b632, length: 5.2, width: 2.25, height: 1.25, cab: 0.58 },
    baggage: { color: 0xf0c33e, length: 4.8, width: 2.15, height: 1.2, cab: 0.52 },
    fuel: { color: 0xf2f0e8, length: 8.6, width: 2.55, height: 2.05, cab: 0.74 },
    catering: { color: 0xf1f1eb, length: 7.4, width: 2.5, height: 2.75, cab: 0.72 },
    bus: { color: 0xf1df9e, length: 9.5, width: 2.65, height: 2.55, cab: 0.7 },
  }[kind] || { color: 0xe3b632, length: 5.2, width: 2.25, height: 1.25, cab: 0.58 };
  const vehicle = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.82 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x202a32, roughness: 0.36, metalness: 0.12 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x48616e, roughness: 0.24, metalness: 0.12 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x22252a, roughness: 0.96 });
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(cfg.length, 0.38, cfg.width * 0.92), darkMat);
  chassis.position.y = 0.62;
  vehicle.add(chassis);
  const body = new THREE.Mesh(new THREE.BoxGeometry(cfg.length, cfg.height, cfg.width), bodyMat);
  body.position.y = 0.84 + cfg.height * 0.5;
  vehicle.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(cfg.length * cfg.cab, cfg.height * 0.72, cfg.width * 0.88), glassMat);
  cab.position.set(cfg.length * 0.2, 0.9 + cfg.height * 0.9, 0);
  vehicle.add(cab);
  const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.28, 10);
  wheelGeo.rotateX(Math.PI / 2);
  const wheels = [];
  for (const x of [-cfg.length * 0.31, cfg.length * 0.31]) {
    for (const z of [-cfg.width * 0.43, cfg.width * 0.43]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.position.set(x, 0.5, z);
      vehicle.add(wheel); wheels.push(wheel);
    }
  }
  if (kind === "fuel") {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, cfg.length * 0.52, 12), new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.58, metalness: 0.16 }));
    tank.rotation.z = Math.PI / 2;
    tank.position.set(-cfg.length * 0.08, 2.25, 0);
    vehicle.add(tank);
  }
  if (kind === "catering") {
    const platform = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.16, cfg.width * 0.86), darkMat);
    platform.position.set(-cfg.length * 0.2, 2.95, 0);
    vehicle.add(platform);
    const lift = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.2, 0.22), darkMat);
    lift.position.set(-cfg.length * 0.32, 2.15, 0);
    vehicle.add(lift);
  }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb21c, toneMapped: false }));
  beacon.position.set(cfg.length * 0.22, 0.9 + cfg.height, 0);
  vehicle.add(beacon);
  vehicle.userData.wheels = wheels;
  vehicle.userData.beacon = beacon;
  vehicle.userData.kind = kind;
  return vehicle;
}

function addTerminalWindows(group, terminal) {
  const flat = terminal.p, centre = centroid(flat);
  const glass = new THREE.MeshStandardMaterial({ color: 0x46616d, roughness: 0.28, metalness: 0.12, emissive: 0x101c22, emissiveIntensity: 0.12 });
  const frame = new THREE.MeshStandardMaterial({ color: 0xd9d9d2, roughness: 0.78 });
  for (let i = 0; i < flat.length; i += 2) {
    const j = (i + 2) % flat.length;
    const ax = flat[i], az = -flat[i + 1], bx = flat[j], bz = -flat[j + 1];
    const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
    if (length < 22) continue;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    let nx = -dz / length, nz = dx / length;
    if (nx * (mx - centre.x) + nz * (mz - centre.z) < 0) { nx *= -1; nz *= -1; }
    const angle = Math.atan2(-dz, dx);
    const width = Math.min(length * 0.72, 110);
    const rows = terminal.h > 24 ? [6.5, 13.5, 20.5] : [6, 12];
    for (const y of rows) {
      if (y + 2.2 > terminal.h - 1) continue;
      const pane = new THREE.Mesh(new THREE.BoxGeometry(width, 2.6, 0.18), glass);
      pane.position.set(mx + nx * 0.22, y, mz + nz * 0.22);
      pane.rotation.y = angle;
      group.add(pane);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(width + 0.7, 0.18, 0.24), frame);
      sill.position.set(mx + nx * 0.23, y - 1.42, mz + nz * 0.23);
      sill.rotation.y = angle;
      group.add(sill);
    }
  }
}

// One seamless sheet covering a set of wide, overlapping strips. Laying the strips on
// top of each other paints the same ground many times over, which slows phones down.
// Works on a grid holding the distance to the nearest strip edge, cut along the outline.
function mergedSheet(strips, height, cell) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { p, w } of strips) for (let i = 0; i < p.length; i += 2) {
    x0 = Math.min(x0, p[i] - w); x1 = Math.max(x1, p[i] + w); y0 = Math.min(y0, p[i + 1] - w); y1 = Math.max(y1, p[i + 1] + w);
  }
  const nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1;
  const d = new Float32Array(nx * ny).fill(-cell); // metres inside (+) or outside (-) the strips
  for (const { p, w, square } of strips) for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1], dx = p[i + 2] - ax, dy = p[i + 3] - ay, l = Math.hypot(dx, dy);
    if (!l) continue;
    const ux = dx / l, uy = dy / l, h = w / 2, m = h + cell;
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - m - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, ax + dx) + m - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(ay, ay + dy) - m - y0) / cell)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, ay + dy) + m - y0) / cell));
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
      const qx = x0 + k * cell - ax, qy = y0 + j * cell - ay, t = qx * ux + qy * uy, s = Math.abs(qx * uy - qy * ux);
      const over = Math.max(0, -t, t - l);
      const inside = square ? Math.min(h - s, -over || Math.min(t, l - t)) : h - Math.hypot(s, over);
      if (inside > d[j * nx + k]) d[j * nx + k] = inside;
    }
  }
  const pos = [], idx = [], grid = new Map(), cuts = new Map();
  const put = (x, y) => (pos.push(x, height, -y), pos.length / 3 - 1);
  const corner = (k, j) => { const id = j * nx + k; let v = grid.get(id); if (v === undefined) grid.set(id, v = put(x0 + k * cell, y0 + j * cell)); return v; };
  const cut = (k, j, k2, j2) => {
    const a = j * nx + k, b = j2 * nx + k2, id = a < b ? a * 2 + (k !== k2 ? 0 : 1) : b * 2 + (k !== k2 ? 0 : 1);
    let v = cuts.get(id);
    if (v === undefined) { const t = d[a] / (d[a] - d[b]); cuts.set(id, v = put(x0 + (k + (k2 - k) * t) * cell, y0 + (j + (j2 - j) * t) * cell)); }
    return v;
  };
  for (let j = 0; j < ny - 1; j++) for (let k = 0; k < nx - 1; k++) {
    const c = [[k, j], [k + 1, j], [k + 1, j + 1], [k, j + 1]], on = c.map(([a, b]) => d[b * nx + a] > 0);
    if (!on.includes(true)) continue;
    const poly = [];
    for (let e = 0; e < 4; e++) {
      const n = (e + 1) % 4;
      if (on[e]) poly.push(corner(...c[e]));
      if (on[e] !== on[n]) poly.push(cut(...c[e], ...c[n]));
    }
    for (let e = 1; e + 1 < poly.length; e++) idx.push(poly[0], poly[e], poly[e + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

export function buildScene(data, renderer, { mobile = false } = {}) {
  const group = new THREE.Group();
  const info = { runways: {}, places: {}, mobile };

  // extents from buildings
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const b of data.buildings) {
    for (let i = 1; i < b.length; i += 2) {
      minX = Math.min(minX, b[i]); maxX = Math.max(maxX, b[i]);
      minY = Math.min(minY, b[i + 1]); maxY = Math.max(maxY, b[i + 1]);
    }
  }
  const pad = 150;
  minX -= pad; maxX += pad; minY -= pad; maxY += pad;
  const W = maxX - minX, D = maxY - minY;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  info.extent = { minX, maxX, minY, maxY, W, D };

  // diorama base slab
  const slabH = 120;
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(W, slabH, D),
    [
      new THREE.MeshLambertMaterial({ color: COLORS.baseSide }),
      new THREE.MeshLambertMaterial({ color: COLORS.baseSide }),
      surface(new THREE.MeshLambertMaterial({ color: COLORS.ground }), "land"),
      new THREE.MeshLambertMaterial({ color: COLORS.baseSide }),
      new THREE.MeshLambertMaterial({ color: COLORS.baseSide }),
      new THREE.MeshLambertMaterial({ color: COLORS.baseSide }),
    ]
  );
  slab.position.set(cx, -slabH / 2, -cy);
  slab.receiveShadow = true;
  slab.renderOrder = 61;
  group.add(slab);

  const around = buildSurroundings(info.extent, { mobile: !!info.mobile, model: data });
  group.add(around.group);

  const LOOK = { [COLORS.grass]: "grass", [COLORS.park]: "grass", [COLORS.apron]: "concrete", [COLORS.taxiway]: "asphalt", [COLORS.road]: "asphalt" };
  const murky = waterMaterial(COLORS.water); // creeks and tanks are browner than the sea
  group.add(buildPowaiLake(murky));
  const seaLink = buildSeaLink(); group.add(seaLink.group);
  // Each ground layer sits a hair above the last. Phones can't tell heights that small apart
  // from far away, so each layer is also pushed back a little, the lowest one furthest.
  // Everything that stands on the ground (planes, lights, markings) stays in front.
  const layers = [];
  const lay = (mat) => { layers.push(mat); };
  around.group.traverse((m) => { if (m.isMesh && !m.isInstancedMesh) lay(m.material); });
  lay(slab.material[2]);
  const add = (geom, color, opts = {}) => {
    if (!geom) return null;
    const mat = color === COLORS.water ? murky : new THREE.MeshLambertMaterial({ color, ...opts });
    if (LOOK[color]) surface(mat, LOOK[color]);
    lay(mat);
    const m = new THREE.Mesh(geom, mat);
    m.receiveShadow = true;
    m.renderOrder = 60 - layers.length; // top layers first: what they cover needn't be painted
    group.add(m);
    return m;
  };

  // airport grass: hull of aprons+runways approximated by a rounded rectangle around runways
  const grassPts = [];
  const r1 = data.runways[0], r2 = data.runways[1];
  const allX = [r1.a[0], r1.b[0], r2.a[0], r2.b[0]], allY = [r1.a[1], r1.b[1], r2.a[1], r2.b[1]];
  const gx0 = Math.min(...allX) - 250, gx1 = Math.max(...allX) + 250;
  const gy0 = Math.min(...allY) - 300, gy1 = Math.max(...allY) + 250;
  grassPts.push(gx0, gy0, gx1, gy0, gx1, gy1, gx0, gy1);
  // Only paint grass under runway strips (wide bands) so the city around stays city-coloured
  const strips = data.runways.map((rw) => ({ p: [...rw.a, ...rw.b], w: rw.w + 330, square: true }));
  // and beside every taxiway, so the airfield is green right up to its edges
  add(mergedSheet([...strips, ...data.taxiways.map(({ p, w }) => ({ p, w: w + 150 }))], 0.15, 20), COLORS.grass);

  add(flatPolys(data.parks, 0.2), COLORS.park);
  add(flatPolys(data.water, 0.25), COLORS.water);
  add(ribbons(data.rivers, 0.25), COLORS.water);
  add(ribbons(data.roads, 0.35), COLORS.road);
  add(flatPolys(data.aprons, 0.45), COLORS.apron);
  // remote stands marked on the map sit on bare ground: pave a bay under each lead-in line
  const bays = (data.stands || []).map((st) => {
    const ax = st[0], ay = st[1], bx = st[st.length - 2], by = st[st.length - 1];
    const l = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / l, uy = (by - ay) / l, px = -uy * 24, py = ux * 24;
    const x0 = ax - ux * 26, y0 = ay - uy * 26, x1 = bx + ux * 26, y1 = by + uy * 26;
    return [x0 + px, y0 + py, x1 + px, y1 + py, x1 - px, y1 - py, x0 - px, y0 - py];
  });
  add(flatPolys(bays, 0.44), COLORS.apron);
  // the stands around the terminals are one continuous sheet of concrete
  const byTerminal = (x, y, m) => data.terminals.some((t) => {
    for (let i = 0; i < t.p.length; i += 2) if (Math.hypot(t.p[i] - x, t.p[i + 1] - y) < m) return true;
    return false;
  });
  const stands = data.taxiways.filter(({ p }) => { const k = Math.floor(p.length / 4) * 2; return byTerminal(p[k], p[k + 1], 230); }).map(({ p, w }) => ({ p, w: w + 62 }));
  for (const b of data.bridges) {
    const [x1, y1] = [b[b.length - 2], b[b.length - 1]], dx = x1 - b[0], dy = y1 - b[1], l = Math.hypot(dx, dy) || 1;
    stands.push({ p: [b[0], b[1], x1 + (dx / l) * 60, y1 + (dy / l) * 60], w: 84 });
  }
  add(mergedSheet(stands, 0.42, 8), COLORS.apron);
  add(ribbons(data.taxiways, 0.55), COLORS.taxiway);
  // taxiway centrelines
  add(ribbons(data.taxiways.map((t) => ({ p: t.p, w: 0.9 })), 0.7), COLORS.yellow);

  data.runways.forEach((rw) => {
    const before = new Set(group.children);
    info.runways[rw.name] = buildRunway(group, rw, 0.85);
    for (const o of group.children) if (!before.has(o)) o.traverse((m) => { if (m.isMesh && !Array.isArray(m.material)) lay(m.material); });
  });

  // stands: tiny yellow lead-in lines
  add(ribbons(data.stands.map((p) => ({ p, w: 0.8 })), 0.75), COLORS.yellow);

  layers.forEach((mat, i) => { const back = layers.length - 1 - i; mat.polygonOffset = true; mat.polygonOffsetFactor = 0.4 * back; mat.polygonOffsetUnits = 2 * back; });

  // City buildings: facades with windows, rooftop water tanks
  // The 12,900 city buildings are built a moment after the airport is on screen,
  // so the first view appears sooner (see info.buildCity, called by app.js).
  let city = null;
  info.buildCity = (opts) => {
    if (city) return;
    city = buildCity(withBkcTowers(data.buildings), opts);
    group.add(city.group);
    city.setNight(nightNow);
    setTimeout(() => around.loadCity().then((n) => { info.outerCity = n; window.__outer = n; }).catch((e) => console.warn("outer city", e)), 200);
  };

  // Landmarks: named buildings modelled individually (e.g. Terminal 1's main building)
  const landmarks = (data.landmarks || []).map((lm) => { const m = buildLandmark(lm); group.add(m.group); return m; });

  // Hangars
  const hangars = new THREE.Mesh(
    blocks(data.hangars, (i, c) => c.setHex(hash(i + 7) > 0.5 ? 0xe6e1d5 : 0xd8dde0)),
    new THREE.MeshLambertMaterial({ vertexColors: true })
  );
  hangars.castShadow = hangars.receiveShadow = true;
  group.add(hangars);
  // Blender-built models replace the simple shapes once they've loaded
  const detailed = [], waits = [];
  let nightNow = false;
  const swap = (loader, simple) => {
    const p = loader(group).then((model) => {
      for (const o of simple) { group.remove(o); o.traverse?.((x) => x.geometry?.dispose()); }
      detailed.push(model); model.setNight(nightNow);
    }).catch((e) => console.warn("Model not loaded; keeping the simple one", e));
    waits.push(p);
    return p;
  };
  swap(loadHangars, [hangars]);

  // Terminals (T2 is swapped for the Blender model once it has loaded)
  for (const t of data.terminals) {
    const simple = [];
    const m = new THREE.Mesh(
      blocks([t], (i, c) => c.setHex(COLORS.terminal)),
      new THREE.MeshLambertMaterial({ vertexColors: true })
    );
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    simple.push(m);
    // a pale roof cap and articulated glass facade bands
    const roof = flatPolys([t.p], t.h + 0.4);
    const rm = add(roof, COLORS.terminalRoof);
    if (rm) { rm.castShadow = true; simple.push(rm); }
    const before = group.children.length;
    addTerminalWindows(group, t);
    simple.push(...group.children.slice(before));
    const key = /2/.test(t.name) ? "T2" : /1/.test(t.name) ? "T1" : "GA";
    if (key === "T2") swap(loadTerminal2, simple);
    if (key === "T1") swap(loadTerminal1, simple);
    info.places[key] = centroid(t.p);
  }

  // Jet bridges with dark window bands, raised roof rails and support legs.
  const bridgeGeos = [], bridgeWindowGeos = [], bridgeSupportGeos = [];
  for (const p of data.bridgeFixed || data.bridges) {
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = -p[i + 1], bx = p[i + 2], bz = -p[i + 3];
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      if (L < 1) continue;
      const angle = -Math.atan2(dz, dx), mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const g = new THREE.BoxGeometry(L, 3, 3.2);
      g.rotateY(angle); g.translate(mx, 5, mz); bridgeGeos.push(g);
      const win = new THREE.BoxGeometry(L * 0.72, 1.15, 0.08);
      win.rotateY(angle); win.translate(mx, 5.15, mz - Math.cos(angle) * 1.62); bridgeWindowGeos.push(win);
      const support = new THREE.BoxGeometry(0.45, 3.3, 0.45);
      support.translate(mx, 1.65, mz); bridgeSupportGeos.push(support);
    }
  }
  if (bridgeGeos.length) {
    const bm = new THREE.Mesh(mergeGeometries(bridgeGeos), new THREE.MeshStandardMaterial({ color: COLORS.bridge, roughness: 0.78 }));
    bm.castShadow = true; group.add(bm);
  }
  if (bridgeWindowGeos.length) {
    const wm = new THREE.Mesh(mergeGeometries(bridgeWindowGeos), new THREE.MeshStandardMaterial({ color: 0x405966, roughness: 0.3, metalness: 0.1, emissive: 0x13242c, emissiveIntensity: 0.1 }));
    group.add(wm);
  }
  if (bridgeSupportGeos.length) group.add(new THREE.Mesh(mergeGeometries(bridgeSupportGeos), new THREE.MeshLambertMaterial({ color: 0x9a9b97 })));

  // Apron service fleet: pushback tractors, baggage tugs, catering lifts,
  // fuel trucks and apron buses placed from actual jet-bridge gate geometry.
  const termsForGates = data.terminals.map((t) => ({ p: t.p }));
  const gateSpots = [];
  const boundaryDistance = (x, z, flat) => {
    const q = closestBoundaryPoint(x, z, flat);
    return q ? Math.hypot(q.x - x, q.z - z) : Infinity;
  };
  for (const bridge of data.bridges) {
    const endpoints = [
      new THREE.Vector3(bridge[0], 0, -bridge[1]),
      new THREE.Vector3(bridge[bridge.length - 2], 0, -bridge[bridge.length - 1]),
    ];
    let bestTerm = null, bestNear = null, nearDistance = Infinity;
    for (const term of termsForGates) {
      for (const point of endpoints) {
        const d = boundaryDistance(point.x, point.z, term.p);
        if (d < nearDistance) { nearDistance = d; bestTerm = term; bestNear = point; }
      }
    }
    if (!bestTerm || nearDistance > 36) continue;
    const door = endpoints[0].distanceTo(bestNear) < 0.1 ? endpoints[1] : endpoints[0];
    const face = closestBoundaryPoint(door.x, door.z, bestTerm.p);
    if (!face) continue;
    const out = door.clone().sub(face); out.y = 0;
    if (out.length() < 1) continue;
    out.normalize();
    if (gateSpots.some((p) => p.door.distanceTo(door) < 30)) continue;
    gateSpots.push({ door, out });
  }
  const apronRouteNetwork = buildApronRouteNetwork(data.taxiways || [], 5, data.runways || []);
  const serviceFleet = [];
  const serviceKinds = ["tug", "baggage", "fuel", "catering", "bus", "tug", "baggage", "catering", "fuel", "tug", "bus", "baggage"];
  gateSpots.slice(0, 18).forEach((gate, i) => {
    const side = i % 2 ? -1 : 1;
    const lateral = new THREE.Vector3(-gate.out.z, 0, gate.out.x).multiplyScalar(side * (8 + (i % 3) * 3));
    const start = gate.door.clone().addScaledVector(gate.out, 16).add(lateral);
    const vehicle = makeServiceVehicle(serviceKinds[i % serviceKinds.length]);
    vehicle.position.set(start.x, 0.48, start.z);
    vehicle.rotation.y = Math.atan2(gate.out.z, gate.out.x);
    group.add(vehicle);
    const moving = i % 6 === 0;
    const destination = start.clone().addScaledVector(new THREE.Vector3(-gate.out.z, 0, gate.out.x), 12 * side);
    serviceFleet.push({ group: vehicle, kind: serviceKinds[i % serviceKinds.length], start, phase: i * 0.37, assignedHex: null, path: null, pathIndex: 0 });
  });

  // Runway edge and taxiway lights, switched on only in night mode. They are drawn
  // as soft glowing dots of a fixed on-screen size, so they read from any distance.
  const nightLights = new THREE.Group();
  const glowTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.25, "rgba(255,255,255,0.85)"); grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const dpr = renderer?.getPixelRatio?.() || 1;
  const glowMat = (color, px) => new THREE.PointsMaterial({ color, map: glowTex, size: px * dpr, sizeAttenuation: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const runwayLightMat = glowMat(0xfff1cc, 7);
  const taxiLightMat = glowMat(0x3f9bff, 5);
  const centreLightMat = glowMat(0x3fe09a, 4);
  const makeLightStrip = (points, material, max = 1800) => {
    if (!points.length) return;
    const pts = points.slice(0, max);
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mesh = new THREE.Points(geo, material);
    mesh.renderOrder = 3;
    nightLights.add(mesh);
  };
  for (const rw of data.runways) {
    const a = new THREE.Vector3(rw.a[0], 0, -rw.a[1]), b = new THREE.Vector3(rw.b[0], 0, -rw.b[1]);
    const dir = b.clone().sub(a), length = dir.length(); dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const points = [];
    for (let d = 0; d <= length; d += 90) for (const sign of [-1, 1]) {
      const p = a.clone().addScaledVector(dir, d).addScaledVector(side, sign * (rw.w * 0.5 - 3));
      p.y = 1.15; points.push(p);
    }
    makeLightStrip(points, runwayLightMat, 900);
  }
  const taxiBlue = [], taxiGreen = [];
  for (const way of data.taxiways) {
    const coords = way.p;
    for (let i = 0; i + 3 < coords.length; i += 2) {
      const a = new THREE.Vector3(coords[i], 0, -coords[i + 1]);
      const b = new THREE.Vector3(coords[i + 2], 0, -coords[i + 3]);
      const dir = b.clone().sub(a), length = dir.length(); if (length < 35) continue; dir.normalize();
      const edge = new THREE.Vector3(-dir.z, 0, dir.x);
      for (let d = 45; d < length; d += 110) {
        taxiBlue.push(a.clone().addScaledVector(dir, d).addScaledVector(edge, 7).setY(0.95));
        taxiBlue.push(a.clone().addScaledVector(dir, d).addScaledVector(edge, -7).setY(0.95));
      }
      for (let d = 40; d < length; d += 130) taxiGreen.push(a.clone().addScaledVector(dir, d).setY(0.82));
    }
  }
  // Runway centre lines, green threshold bars, and approach lights that lead
  // in to whichever runway end is in use (switched by info.setActiveRunway).
  const rwCentreMat = glowMat(0xfff7e6, 3.5), thresholdMat = glowMat(0x34ff7a, 6), endMat = glowMat(0xff3b30, 6);
  const approachMat = glowMat(0xfff4d8, 6.5), rabbitMat = glowMat(0xffffff, 13);
  const approaches = new Map(); // runway end name -> { group, path: [Vector3] }
  for (const rw of data.runways) {
    const a = new THREE.Vector3(rw.a[0], 0, -rw.a[1]), b = new THREE.Vector3(rw.b[0], 0, -rw.b[1]);
    const dir = b.clone().sub(a), length = dir.length(); dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    const centre = [];
    for (let d = 30; d < length - 30; d += 30) centre.push(a.clone().addScaledVector(dir, d).setY(1.1));
    makeLightStrip(centre, rwCentreMat, 400);
    rw.ends.forEach((name, k) => {
      const thr = k === 0 ? a : b, out = k === 0 ? dir.clone().negate() : dir.clone();
      const g = new THREE.Group(), pts = [], bar = [], path = [];
      for (let d = 30; d <= 900; d += 30) {
        const c = thr.clone().addScaledVector(out, d).setY(1.4);
        path.unshift(c.clone().setY(2));
        for (const o of [-1.5, 0, 1.5]) pts.push(c.clone().addScaledVector(side, o * 1.2)); // a short bar of 3
      }
      for (let o = -15; o <= 15; o += 3) bar.push(thr.clone().addScaledVector(out, 300).addScaledVector(side, o).setY(1.4)); // the 300 m crossbar
      const thrPts = [], endPts = [];
      for (let o = -rw.w / 2 + 2; o <= rw.w / 2 - 2; o += 4) {
        thrPts.push(thr.clone().addScaledVector(out, 2).addScaledVector(side, o).setY(1.2));
        const far = k === 0 ? b : a;
        endPts.push(far.clone().addScaledVector(out, -2).addScaledVector(side, o).setY(1.2));
      }
      for (const [list, mat] of [[pts, approachMat], [bar, approachMat], [thrPts, thresholdMat], [endPts, endMat]]) {
        const m = new THREE.Points(new THREE.BufferGeometry().setFromPoints(list), mat); m.renderOrder = 3; g.add(m);
      }
      const rabbit = new THREE.Points(new THREE.BufferGeometry().setFromPoints([path[0].clone()]), rabbitMat); rabbit.renderOrder = 4; g.add(rabbit);
      g.visible = false; nightLights.add(g);
      approaches.set(String(name), { group: g, path, rabbit });
    });
  }
  const tow=maintenanceTow();group.add(tow.group);
  const mumbai = buildMumbai(data, mobile);
  group.add(mumbai.group);
  const pavement = new Set();
  group.traverse(o => {
    if (o.material?.userData?.wetness) pavement.add(o.material.userData.wetness);
  });
  let previousWet = -1;
  info.setWet = amount => {
    if (previousWet === amount) return;
    previousWet = amount;
    mumbai.setWet(amount);
    for (const uniform of pavement) uniform.value = Number(amount);
  };
  let activeEnd = null;
  info.setActiveRunway = (name) => {
    activeEnd = name ? String(name) : null;
    for (const [k, v] of approaches) v.group.visible = k === activeEnd;
  };
  const stepRabbit = (now) => {
    const ap = activeEnd && approaches.get(activeEnd);
    if (!ap || !nightLights.visible) return;
    // the "running rabbit": a bright flash sweeping in towards the runway twice a second
    const f = ((now / 1000) * 2) % 1, i = Math.min(ap.path.length - 1, Math.floor(f * ap.path.length));
    ap.rabbit.geometry.attributes.position.setXYZ(0, ap.path[i].x, ap.path[i].y, ap.path[i].z);
    ap.rabbit.geometry.attributes.position.needsUpdate = true;
  };
  makeLightStrip(taxiBlue, taxiLightMat, 1600);
  makeLightStrip(taxiGreen, centreLightMat, 1000);
  // Floodlights: warm pools of light across the aprons.
  const poolTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,0.9)"); grad.addColorStop(0.5, "rgba(255,255,255,0.35)"); grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const inside = (x, y, p) => {
    let ok = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) ok = !ok;
    }
    return ok;
  };
  const pools = [];
  // one floodlight pool over each stand, out past the end of its jet bridge
  for (const br of data.bridges || []) {
    if (br.length < 4) continue;
    const [x1, y1] = [br[br.length - 2], br[br.length - 1]], [x0, y0] = [br[0], br[1]];
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    pools.push([x1 + (dx / len) * 25, y1 + (dy / len) * 25]);
  }
  for (const ap of data.aprons || []) {
    const p = Array.isArray(ap) ? ap : ap.p;
    if (!p?.length) continue;
    const xs = p.filter((_, i) => i % 2 === 0), ys = p.filter((_, i) => i % 2 === 1);
    const step = 95;
    let found = 0;
    for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step)
      for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step)
        if (inside(x, y, p)) { pools.push([x, y]); found++; }
    if (!found) pools.push([xs.reduce((a, b) => a + b) / xs.length, ys.reduce((a, b) => a + b) / ys.length]);
  }
  if (pools.length) {
    const poolMesh = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffb35c, map: poolTex, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      pools.length
    );
    const m = new THREE.Matrix4();
    pools.forEach(([x, y], i) => { m.makeScale(150, 1, 150).setPosition(x, 0.7, -y); poolMesh.setMatrixAt(i, m); });
    poolMesh.renderOrder = 2;
    nightLights.add(poolMesh);
  }
  nightLights.visible = false;
  group.add(nightLights);

  // Control tower
  if (data.tower) {
    const c = centroid(data.tower.p);
    const tower = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 6.5, 70, 16), new THREE.MeshLambertMaterial({ color: 0xf1ede4 }));
    shaft.position.y = 35;
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(11, 8, 9, 16), new THREE.MeshLambertMaterial({ color: 0x5d7f8a }));
    cab.position.y = 75;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(9, 12, 3, 16), new THREE.MeshLambertMaterial({ color: 0xf1ede4 }));
    cap.position.y = 81;
    [shaft, cab, cap].forEach((m) => { m.castShadow = true; tower.add(m); });
    tower.position.copy(c);
    group.add(tower);
    swap(loadTower, [tower]);
    info.places.tower = c;
  }

  // Trees: scattered in parks and along the city's edge, as instanced little lollipops
  const treePts = [];
  for (const park of data.parks) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < park.length; i += 2) {
      x0 = Math.min(x0, park[i]); x1 = Math.max(x1, park[i]);
      y0 = Math.min(y0, park[i + 1]); y1 = Math.max(y1, park[i + 1]);
    }
    const areaEst = (x1 - x0) * (y1 - y0);
    const n = Math.min(160, Math.floor(areaEst / 900));
    for (let k = 0; k < n; k++) {
      const x = x0 + hash(treePts.length * 3 + k) * (x1 - x0);
      const y = y0 + hash(treePts.length * 5 + k + 1) * (y1 - y0);
      if (pointInPoly(x, y, park)) treePts.push([x, y]);
    }
  }
  // roadside trees
  data.roads.forEach((r, ri) => {
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], ay = r.p[i + 1], bx = r.p[i + 2], by = r.p[i + 3];
      const L = Math.hypot(bx - ax, by - ay);
      const n = Math.floor(L / 45);
      for (let k = 0; k < n; k++) {
        if (hash(ri * 31 + i * 7 + k) > 0.55) continue;
        const t = (k + 0.5) / n;
        const nx = -(by - ay) / L, ny = (bx - ax) / L;
        const side = hash(ri + k) > 0.5 ? 1 : -1;
        treePts.push([ax + (bx - ax) * t + nx * side * (r.w / 2 + 6), ay + (by - ay) * t + ny * side * (r.w / 2 + 6)]);
      }
    }
  });
  const runwayClear = (x, y) => {
    for (const rw of data.runways) {
      const ax = rw.a[0], ay = rw.a[1], bx = rw.b[0], by = rw.b[1];
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
      if (Math.hypot(x - (ax + dx * t), y - (ay + dy * t)) < 200) return false;
    }
    return true;
  };
  const treesFinal = treePts.filter(([x, y]) => runwayClear(x, y)).slice(0, 6000);
  const crown = new THREE.IcosahedronGeometry(1, 0);
  crown.translate(0, 1.6, 0);
  const trunk = new THREE.CylinderGeometry(0.12, 0.16, 1.2, info.mobile ? 3 : 5, 1, true);
  trunk.translate(0, 0.6, 0);
  const crowns = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial({ color: COLORS.tree, flatShading: true }), treesFinal.length);
  const trunks = new THREE.InstancedMesh(trunk, new THREE.MeshLambertMaterial({ color: 0x8a6f55 }), treesFinal.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const tc = new THREE.Color();
  treesFinal.forEach(([x, y], i) => {
    const sc = 4 + hash(i * 1.7) * 4;
    s.set(sc, sc * (0.9 + hash(i) * 0.4), sc);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash(i * 2.3) * Math.PI);
    p.set(x, 0, -y);
    m4.compose(p, q, s);
    crowns.setMatrixAt(i, m4);
    trunks.setMatrixAt(i, m4);
    tc.setHex(COLORS.tree).lerp(new THREE.Color(COLORS.treeDark), hash(i * 4.1));
    crowns.setColorAt(i, tc);
  });
  crowns.castShadow = true;
  group.add(crowns, trunks);

  info.places.center = new THREE.Vector3(0, 0, 0);
  info.setNight = (night) => { nightLights.visible = !!night; nightNow = !!night; mumbai.setNight(nightNow); around.setNight(nightNow); seaLink.setNight(nightNow); city?.setNight(nightNow); for (const m of detailed) m.setNight(nightNow); for (const m of landmarks) m.setNight(nightNow); };
  info.modelsReady = Promise.all(waits);
  const under = new THREE.Vector3();
  const bridges = buildJetBridges(data.bridgeArms || []);
  group.add(bridges.group);
  info.bridges = bridges;

  const tick = (now, dt, planes = new Map()) => {
    tow.tick(dt,planes);
    mumbai.tick(now, dt);
    stepRabbit(now);
    // Assign only compatible vehicles to active tasks and require a safe stand approach.
    const active = [...(planes?.values?.() || [])].filter((plane) =>
      !plane.services && plane.turnaround?.service && plane.plan?.gate && !plane.departing && plane.onGround && plane.mover?.done);
    const assigned = new Set();
    const onGroundPlanes = [...(planes?.values?.() || [])].filter((plane) => plane.onGround);
    for (const item of serviceFleet) {
      let target = null, targetHex = null, best = Infinity, targetRoute = null;
      const candidates = active.filter((plane) => !assigned.has(plane.hex) && plane.turnaround.service === item.kind)
        .map((plane) => {
          const gate = plane.plan.gate;
          const sd = gate.standDist ?? 12;
          const stand = new THREE.Vector3(gate.door.x + gate.out.x * sd, 0.48, gate.door.y + gate.out.y * sd);
          return { plane, stand, distance: item.group.position.distanceTo(stand) };
        }).sort((a, b) => a.distance - b.distance);
      for (const candidate of candidates) {
        if (!isServiceStandClear(candidate.stand, candidate.plane.hex, planes)) continue;
        const route = routeServiceVehicle(apronRouteNetwork, item.group.position, candidate.stand, 180);
        if (!route) continue;
        best = candidate.distance; target = candidate.stand; targetHex = candidate.plane.hex; targetRoute = route;
        break;
      }
      if (targetHex) assigned.add(targetHex);
      if (targetHex !== item.assignedHex) {
        item.assignedHex = targetHex;
        item.target = target || item.start;
        const route = targetRoute || routeServiceVehicle(apronRouteNetwork, item.group.position, item.start, 180);
        item.path = route?.map((point) => new THREE.Vector3(point.x, 0.48, point.z)) || null;
        item.pathIndex = item.path?.length > 1 ? 1 : 0;
      }
      const next = item.path?.[item.pathIndex];
      if (next && isServiceStandClear(next, item.assignedHex, planes, 5) && hasVehicleClearance(next, serviceFleet.map((vehicle) => vehicle.group), item.group, 5.5)) {
        const delta = next.clone().sub(item.group.position);
        const distance = delta.length();
        if (distance > 0.2) {
          delta.normalize();
          item.group.position.addScaledVector(delta, Math.min(distance, dt * 4.5));
          item.group.rotation.y = Math.atan2(delta.z, delta.x);
          for (const wheel of item.group.userData.wheels || []) wheel.rotation.z += dt * 5;
        } else {
          item.pathIndex++;
        }
      }
      // parked planes bring their own trucks, so one of these standing under a
      // wing or through an engine steps out of sight until the space is free
      item.group.visible = !onGroundPlanes.some((plane) => {
        const m = plane.model; if (!m) return false;
        under.copy(item.group.position); m.worldToLocal(under);
        return Math.abs(under.x) < (plane.len || 38) / 2 + 4 && Math.abs(under.z) < (plane.span || 36) * 0.4 + 2;
      });
      const beacon = item.group.userData.beacon;
      if (beacon) beacon.visible = !!item.assignedHex && Math.floor(now / 540 + item.phase * 10) % 2 === 0;
    }
  };
  return { group, info, tick };
}
