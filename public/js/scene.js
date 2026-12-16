// Builds the miniature Mumbai airport from public/data/bom.json.
// World axes: x = east (metres), y = up, z = south (so north is -z).
import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";

export const COLORS = {
  base: 0xeeeae0,
  baseSide: 0xc9bfa9,
  ground: 0xe6e2d6,
  grass: 0xbccb98,
  park: 0xa9c189,
  water: 0x8db6c6,
  road: 0xf4efe4,
  apron: 0xcac7bf,
  taxiway: 0xa8a7a1,
  runway: 0x4b4e54,
  mark: 0xffffff,
  yellow: 0xf2c94c,
  terminal: 0xf8f6f0,
  terminalRoof: 0xd9e4e2,
  hangar: 0xe3ddd0,
  bridge: 0xd8d8d2,
  tree: 0x7f9f62,
  treeDark: 0x6a8a52,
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
      for (const k of [t[0], t[2], t[1]]) {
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
  const surface = mk(rw.w, len + 60, COLORS.runway, 0, 0, y);
  surface.receiveShadow = true;
  strip.add(surface);

  const marks = [];
  // centreline dashes
  for (let s = -len / 2 + 120; s < len / 2 - 120; s += 60) marks.push(mk(0.9, 30, COLORS.mark, s + 15, 0, y + 0.3));
  // edge lines
  marks.push(mk(0.9, len, COLORS.mark, 0, rw.w / 2 - 1.5, y + 0.3));
  marks.push(mk(0.9, len, COLORS.mark, 0, -rw.w / 2 + 1.5, y + 0.3));
  // piano keys at both thresholds + touchdown markers
  for (const end of [-1, 1]) {
    const keys = 12;
    for (let k = 0; k < keys; k++) {
      const off = -rw.w / 2 + 4 + (k + 0.5) * ((rw.w - 8) / keys);
      if (Math.abs(off) < 3) continue;
      marks.push(mk(1.8, 30, COLORS.mark, end * (len / 2 - 25), off, y + 0.3));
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

function instancedLamps(points, color, radius, yOffset = 0.8) {
  const geometry = new THREE.SphereGeometry(1, 8, 6);
  const material = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const mesh = new THREE.InstancedMesh(geometry, material, points.length);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(radius, radius, radius);
  points.forEach((point, index) => {
    position.set(point.x, point.y ?? yOffset, point.z);
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(index, matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

function buildEnvironmentLighting(data) {
  const group = new THREE.Group();
  const runwayPoints = [], thresholdPoints = [], redEndPoints = [], approachPoints = [], taxiPoints = [];
  for (const runway of data.runways || []) {
    const ax = runway.a[0], az = -runway.a[1];
    const bx = runway.b[0], bz = -runway.b[1];
    const dx = bx - ax, dz = bz - az;
    const length = Math.hypot(dx, dz) || 1;
    const dir = new THREE.Vector3(dx / length, 0, dz / length);
    const normal = new THREE.Vector3(-dir.z, 0, dir.x);
    const half = (runway.w || 45) / 2 + 2;
    for (let along = 45; along < length - 35; along += 110) {
      const center = new THREE.Vector3(ax, 0, az).addScaledVector(dir, along);
      for (const side of [-1, 1]) runwayPoints.push(center.clone().addScaledVector(normal, half * side));
    }
    for (const end of [0, 1]) {
      const threshold = new THREE.Vector3(end ? bx : ax, 0, end ? bz : az);
      const approachDir = end ? dir.clone().negate() : dir.clone();
      for (let across = -half + 5; across <= half - 5; across += 9) {
        thresholdPoints.push(threshold.clone().addScaledVector(normal, across));
      }
      const runwayEnd = threshold.clone().addScaledVector(approachDir, -12);
      for (let across = -half + 4; across <= half - 4; across += 8) {
        redEndPoints.push(runwayEnd.clone().addScaledVector(normal, across));
      }
      for (let step = 1; step <= 9; step++) {
        const point = threshold.clone().addScaledVector(approachDir, step * 28);
        approachPoints.push(point);
        if (step % 3 === 0) {
          approachPoints.push(point.clone().addScaledVector(normal, 13));
          approachPoints.push(point.clone().addScaledVector(normal, -13));
        }
      }
    }
  }
  for (const taxi of data.taxiways || []) {
    const flat = taxi.p || [];
    for (let i = 0; i + 3 < flat.length; i += 2) {
      const ax = flat[i], az = -flat[i + 1], bx = flat[i + 2], bz = -flat[i + 3];
      const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz) || 1;
      const dir = new THREE.Vector3(dx / length, 0, dz / length);
      const normal = new THREE.Vector3(-dir.z, 0, dir.x);
      const edge = (taxi.w || 22) / 2 + 2;
      for (let along = 35; along < length; along += 85) {
        const center = new THREE.Vector3(ax + dx * along / length, 0, az + dz * along / length);
        taxiPoints.push(center.clone().addScaledVector(normal, edge));
        taxiPoints.push(center.clone().addScaledVector(normal, -edge));
      }
    }
  }
  const make = (pts, color, size) => {
    if (!pts.length) return null;
    const mesh = instancedLamps(pts, color, size);
    group.add(mesh);
    return mesh;
  };
  const runway = make(runwayPoints, 0xf5f5ed, 0.9);
  const thresholds = make(thresholdPoints, 0x35db91, 1.15);
  const ends = make(redEndPoints, 0xff3434, 1.05);
  const approach = make(approachPoints, 0xf6f1d5, 0.8);
  const taxi = make(taxiPoints, 0x3e9cff, 0.7);
  return { group, runway, thresholds, ends, approach, taxi };
}

function buildTerminalWindows(data) {
  const geometry = new THREE.BoxGeometry(3.8, 2.1, 0.14);
  const material = new THREE.MeshBasicMaterial({ color: 0x93b4c5, transparent: true, opacity: 0.62, toneMapped: false });
  let count = 0;
  for (const terminal of data.terminals || []) {
    const points = pairs(terminal.p);
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const length = a.distanceTo(b);
      count += Math.floor(length / 9) * (terminal.h > 13 ? 2 : 1);
    }
  }
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);
  const axis = new THREE.Vector3(0, 1, 0);
  let index = 0;
  for (const terminal of data.terminals || []) {
    const points = pairs(terminal.p);
    const rows = terminal.h > 13 ? [5, 10] : [Math.min(6, terminal.h * 0.58)];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const length = a.distanceTo(b);
      const steps = Math.floor(length / 9);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      quaternion.setFromAxisAngle(axis, angle);
      for (let row = 0; row < rows.length; row++) {
        for (let j = 0; j < steps; j++) {
          const t = (j + 0.5) / steps;
          position.set(a.x + (b.x - a.x) * t, rows[row], -(a.y + (b.y - a.y) * t));
          matrix.compose(position, quaternion, scale);
          mesh.setMatrixAt(index++, matrix);
        }
      }
    }
  }
  mesh.count = index;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return { mesh, material };
}

export function buildScene(data, renderer) {
  const group = new THREE.Group();
  const info = { runways: {}, places: {} };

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
      new THREE.MeshLambertMaterial({ color: COLORS.ground }),
      new THREE.MeshLambertMaterial({ color: COLORS.baseSide }),
      new THREE.MeshLambertMaterial({ color: COLORS.baseSide }),
      new THREE.MeshLambertMaterial({ color: COLORS.baseSide }),
    ]
  );
  slab.position.set(cx, -slabH / 2, -cy);
  slab.receiveShadow = true;
  group.add(slab);

  const add = (geom, color, opts = {}) => {
    if (!geom) return null;
    const mat = new THREE.MeshLambertMaterial({ color, ...opts });
    const m = new THREE.Mesh(geom, mat);
    m.receiveShadow = true;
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
  const strips = data.runways.map((rw) => ({ p: [...rw.a, ...rw.b], w: rw.w + 260 }));
  add(ribbons(strips, 0.15), COLORS.grass);

  add(flatPolys(data.parks, 0.2), COLORS.park);
  add(flatPolys(data.water, 0.25), COLORS.water);
  add(ribbons(data.rivers, 0.25), COLORS.water);
  add(ribbons(data.roads, 0.35), COLORS.road);
  add(flatPolys(data.aprons, 0.45), COLORS.apron, { polygonOffset: true, polygonOffsetFactor: -1 });
  add(ribbons(data.taxiways, 0.55), COLORS.taxiway);
  // taxiway centrelines
  add(ribbons(data.taxiways.map((t) => ({ p: t.p, w: 0.9 })), 0.7), COLORS.yellow);

  data.runways.forEach((rw) => {
    info.runways[rw.name] = buildRunway(group, rw, 0.85);
  });

  // stands: tiny yellow lead-in lines
  add(ribbons(data.stands.map((p) => ({ p, w: 0.8 })), 0.75), COLORS.yellow);
  const lighting = buildEnvironmentLighting(data);
  group.add(lighting.group);

  // City buildings
  const cityItems = data.buildings.map((b) => ({ h: b[0], p: b.slice(1) }));
  const palette = [0xfbf8f2, 0xf7f1e7, 0xf3eee6, 0xfdfbf7, 0xf4ebe0, 0xeeeae3, 0xf8efe8, 0xeef1f0];
  const city = new THREE.Mesh(
    blocks(cityItems, (i, c, h) => {
      c.setHex(palette[Math.floor(hash(i) * palette.length)]);
      if (h > 40) c.lerp(new THREE.Color(0xdfe6ea), 0.5);
    }),
    new THREE.MeshLambertMaterial({ vertexColors: true })
  );
  city.castShadow = true;
  city.receiveShadow = true;
  group.add(city);

  // Hangars
  const hangars = new THREE.Mesh(
    blocks(data.hangars, (i, c) => c.setHex(hash(i + 7) > 0.5 ? 0xe6e1d5 : 0xd8dde0)),
    new THREE.MeshLambertMaterial({ vertexColors: true })
  );
  hangars.castShadow = hangars.receiveShadow = true;
  group.add(hangars);

  // Terminals
  for (const t of data.terminals) {
    const m = new THREE.Mesh(
      blocks([t], (i, c) => c.setHex(COLORS.terminal)),
      new THREE.MeshLambertMaterial({ vertexColors: true })
    );
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    // a pale roof cap
    const roof = flatPolys([t.p], t.h + 0.4);
    const rm = add(roof, COLORS.terminalRoof);
    if (rm) rm.castShadow = true;
    const key = /2/.test(t.name) ? "T2" : /1/.test(t.name) ? "T1" : "GA";
    info.places[key] = centroid(t.p);
  }

  // Terminal window bands are instanced so the glass remains inexpensive to draw.
  const terminalWindows = buildTerminalWindows(data);
  group.add(terminalWindows.mesh);

  // Jet bridges
  const bridgeGeos = [];
  for (const p of data.bridges) {
    for (let i = 0; i + 3 < p.length; i += 2) {
      const ax = p[i], az = -p[i + 1], bx = p[i + 2], bz = -p[i + 3];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 1) continue;
      const g = new THREE.BoxGeometry(L, 3, 3.2);
      g.rotateY(-Math.atan2(bz - az, bx - ax));
      g.translate((ax + bx) / 2, 5, (az + bz) / 2);
      bridgeGeos.push(g);
    }
  }
  if (bridgeGeos.length) {
    const bm = new THREE.Mesh(mergeGeometries(bridgeGeos), new THREE.MeshLambertMaterial({ color: COLORS.bridge }));
    bm.castShadow = true;
    group.add(bm);
  }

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
  const trunk = new THREE.CylinderGeometry(0.12, 0.16, 1.2, 5);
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
  info.environmentLights = lighting;
  info.terminalWindowsMaterial = terminalWindows.material;
  return { group, info };
}
