// The city beyond the detailed model: real main roads, lakes, woods and mangroves from
// OpenStreetMap (public/data/outer.json), with made-up buildings lining the roads and
// filling the streets behind them. Loaded after the airport is on screen.
import * as THREE from "three";

const h1 = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const WALLS = [0xc9bfae, 0xb3aa9c, 0xd6cdbd, 0x9f9a91, 0xb79c86, 0xc2b28f, 0xa9b0b0, 0xbfa99a];
const ROAD_W = [26, 18, 13];
const WOOD = 1, WETLAND = 2, WATER = 3;

function windows(night) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d"); g.fillStyle = night ? "#000" : "#fff"; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const k = h1(x * 7 + y * 31 + 5);
    g.fillStyle = night ? (k > 0.72 ? (k > 0.95 ? "#c9d4ea" : "#ffbe70") : k > 0.5 ? "#4a3820" : "#000") : k > 0.5 ? "#7d8286" : "#8f9293";
    g.fillRect(x * 16 + 4, y * 16 + 4, 8, 8);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// Windows keep the same size whatever the size of the building.
function buildingMaterial() {
  const m = new THREE.MeshLambertMaterial({ map: windows(false), emissive: 0xffffff, emissiveMap: windows(true), emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <uv_vertex>", `#include <uv_vertex>
      #ifdef USE_INSTANCING
        { vec3 sz = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vec2 n = max(vec2(1.0), floor(vec2(abs(normal.x) > 0.5 ? sz.z : sz.x, sz.y) / vec2(4.2, 3.6)));
          vec2 w = normal.y > 0.5 ? vec2(0.004) : (uv * n + floor(fract(instanceMatrix[3].xz * 0.137) * 8.0)) / 8.0;
          vMapUv = w; vEmissiveMapUv = w; }
      #endif`);
  };
  m.customProgramCacheKey = () => "outer-buildings";
  return m;
}

// Works in short bursts, so the planes keep moving while the city goes up.
export async function buildOuterCity(data, { mobile, extent, model, inSea, hillAt, skip, sheet, roads, lakes, base, glowBase }) {
  let burst = performance.now(), longest = 0, limit = 14;
  const breathe = async (ms = limit) => {
    const now = performance.now(), spent = now - burst; if (spent < ms) return;
    longest = Math.max(longest, spent);
    await new Promise((r) => setTimeout(r, 0));
    burst = performance.now(); limit = Math.max(14, Math.min(300, (burst - now) * 0.4)); // slow device: fewer, longer bursts
  };
  const [bx0, by0, bx1, by1] = data.box, { nx, ny, cell } = data;
  const use = new Uint8Array(nx * ny);
  for (let i = 0, k = 0; i < data.use.length; i += 2) { use.fill(data.use[i], k, k + data.use[i + 1]); k += data.use[i + 1]; }
  const kind = (x, y) => { const i = Math.floor((x - bx0) / cell), j = Math.floor((by1 - y) / cell); return i < 0 || j < 0 || i >= nx || j >= ny ? WATER : use[j * nx + i]; };
  const inSlab = (x, y, m = 0) => x > extent.minX - m && x < extent.maxX + m && y > extent.minY - m && y < extent.maxY + m;
  const slabDist = (x, y) => Math.hypot(Math.max(extent.minX - x, 0, x - extent.maxX), Math.max(extent.minY - y, 0, y - extent.maxY));
  const free = (x, y) => x > bx0 && x < bx1 && y > by0 && y < by1 && (!inSlab(x, y, 12) || (inSlab(x, y, -40) && gapAllowed(x, y))) && kind(x, y) === 0 && !inSea(x, y) && !hillAt(x, y) && !skip(x, y);

  // What is already taken, on a fine grid, so nothing stands on a road or in a neighbour.
  const F = 12, fx = Math.ceil((bx1 - bx0) / F), fy = Math.ceil((by1 - by0) / F), taken = new Uint8Array(fx * fy);
  const mark = (x, y) => { const i = Math.floor((x - bx0) / F), j = Math.floor((y - by0) / F); if (i >= 0 && j >= 0 && i < fx && j < fy) taken[j * fx + i] = 1; };
  const busy = (x, y) => { const i = Math.floor((x - bx0) / F), j = Math.floor((y - by0) / F); return i < 0 || j < 0 || i >= fx || j >= fy || taken[j * fx + i]; };

  // The detailed model has bare patches near its rim where the map lists no buildings.
  // They may be filled too, well away from the airport and from everything already there.
  const gapAllowed = (x, y) => x > 1900 || x < -2700 || y > 1800 || y < -1700;
  const block = (x, y, r) => { for (let a = -r; a <= r; a += F) for (let b = -r; b <= r; b += F) mark(x + a, y + b); };
  for (const b of model.buildings) for (let i = 1; i < b.length; i += 2) block(b[i], b[i + 1], 24);
  await breathe();
  const along = (p, r) => { for (let i = 0; i + 3 < p.length; i += 2) { const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]) || 1; for (let d = 0; d <= L; d += F) block(p[i] + ((p[i + 2] - p[i]) * d) / L, p[i + 1] + ((p[i + 3] - p[i + 1]) * d) / L, r); } };
  for (const r of model.roads) along(r.p || r, 12);
  for (const r of model.rivers) along(r.p || r, 36);
  for (const a of [...model.water, ...model.parks]) { await breathe(); // solid areas: fill them in
    const p = a.p || a; let ax = 1e9, ay = 1e9, cx = -1e9, cy = -1e9;
    for (let i = 0; i < p.length; i += 2) { ax = Math.min(ax, p[i]); cx = Math.max(cx, p[i]); ay = Math.min(ay, p[i + 1]); cy = Math.max(cy, p[i + 1]); }
    for (let x = ax - F; x <= cx + F; x += F) for (let y = ay - F; y <= cy + F; y += F) {
      let ok = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) ok = !ok;
      if (ok) block(x, y, F);
    }
  }

  // ---- roads: flat ribbons with joined corners ----
  const pos = [], idx = [], segs = [];
  for (const r of data.roads) {
    await breathe();
    const w = ROAD_W[r[0]] / 2, n = (r.length - 1) / 2, start = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const x = r[1 + 2 * i], y = r[2 + 2 * i], a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let dx = r[1 + 2 * b] - r[1 + 2 * a], dy = r[2 + 2 * b] - r[2 + 2 * a]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      pos.push(x - dy * w, -2.5, -(y + dx * w), x + dy * w, -2.5, -(y - dx * w));
      if (i) { const k = start + i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      if (i + 1 < n) {
        const X = r[3 + 2 * i], Y = r[4 + 2 * i], L = Math.hypot(X - x, Y - y); if (!L) continue;
        segs.push([x, y, (X - x) / L, (Y - y) / L, L, r[0]]);
        for (let d = 0; d <= L; d += 9) for (let e = -w; e <= w; e += 8) mark(x + ((X - x) * d) / L - ((Y - y) / L) * e, y + ((Y - y) * d) / L + ((X - x) / L) * e);
      }
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(idx);
  rg.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  roads.geometry = rg; roads.visible = true;

  const shapes = data.water.map((p) => { const s = []; for (let i = 0; i < p.length; i += 2) s.push(new THREE.Vector2(p[i], p[i + 1])); return new THREE.Shape(s); });
  const wg = new THREE.ShapeGeometry(shapes); wg.rotateX(-Math.PI / 2); wg.translate(0, -2.1, 0);
  lakes.geometry = wg; lakes.visible = true;

  // ---- buildings ----
  const want = mobile ? 8000 : 34000, out = [];
  const place = (x, y, ax, ay, w, d, seed, tallness) => {
    if (out.length >= want || !free(x, y)) return false;
    const pts = [[0, 0]]; for (const u of [-1, 0, 1]) for (const v of [-1, 1]) pts.push([(u * w) / 2, (v * d) / 2]);
    const at = pts.map(([u, v]) => [x + ax * u - ay * v, y + ay * u + ax * v]);
    if (at.some(([a, b]) => busy(a, b)) || !free(...at[1]) || !free(...at[6])) return false;
    for (const [a, b] of at) mark(a, b);
    const k = h1(seed + 41), h = k < tallness ? 38 + h1(seed + 5) * 62 : 5 + h1(seed + 5) ** 1.7 * 19;
    out.push([x, y, Math.atan2(ay, ax), k < tallness ? Math.min(w, 26) : w, h, d, seed]);
    return true;
  };
  // some neighbourhoods are high-rise, most are not
  const tallAt = (x, y) => { const k = h1(Math.floor(x / 900) * 13 + Math.floor(y / 900) * 71); if (x < -1500 && x > -6000 && y < -6800) return k > 0.3 ? 0.13 : 0.04; /* Worli, Lower Parel and Dadar */ return k > 0.82 ? 0.13 : k > 0.5 ? 0.03 : 0.006; };
  segs.sort((a, b) => slabDist(a[0], a[1]) - slabDist(b[0], b[1]));
  let seed = 1;
  // Share the allowance out evenly, or the nearest streets would use it all up.
  const roadP = (x, y) => (mobile ? 0.5 : 0.85) * Math.max(0.45, 1 - slabDist(x, y) / 11000);
  const roadShare = Math.min(1, (want * 0.4) / segs.reduce((n, [x, y, , , L]) => n + (2 * L * roadP(x, y) * (free(x, y) || inSlab(x, y, 40) ? 1 : 0.4)) / 34, 1));
  for (const [x, y, dx, dy, L, r] of segs) {
    await breathe();
    for (const s of [-1, 1]) for (let d = 6; d < L - 6;) {
      const w = 15 + h1(++seed) * 22, dep = 12 + h1(seed + 3) * 9, off = s * (ROAD_W[r] / 2 + 9 + dep / 2);
      const px = x + dx * (d + w / 2) - dy * off, py = y + dy * (d + w / 2) + dx * off;
      if (h1(seed + 8) < roadP(x, y) * roadShare) place(px, py, dx, dy, w, dep, seed, tallAt(px, py) * 1.6);
      d += w + 5 + h1(seed + 6) * 8;
    }
  }
  // Streets behind the main roads: each neighbourhood is a small grid turned to face its nearest road.
  const D = 380, hoods = [];
  for (let gx = bx0 + D / 2; gx < bx1; gx += D) for (let gy = by0 + D / 2; gy < by1; gy += D) {
    if (inSlab(gx, gy, -D) && !gapAllowed(gx, gy)) continue;
    const near = slabDist(gx, gy); hoods.push([gx, gy, near]);
  }
  hoods.sort((a, b) => a[2] - b[2]);
  const streets = [], farOf = (near) => 1 + Math.min(1.2, near / 5000), fillOf = (near) => 0.92 * Math.max(0.45, 1 - near / 11000);
  let expected = 1;
  for (const [x, y, near] of hoods) { await breathe(); let n = 0; for (const [u, v] of [[0, 0], [110, 90], [-110, 90], [110, -90], [-110, -90]]) if (free(x + u, y + v) && !busy(x + u, y + v)) n += 0.2; expected += (n * fillOf(near) * D * D * 0.72) / (36 * 31.5 * farOf(near) ** 2); }
  const share = Math.min(1, (0.8 * (want - out.length)) / expected);
  for (const [gx, gy, near] of hoods) {
    await breathe();
    let best = 1e9, ax = 1, ay = 0;
    for (const [x, y, dx, dy, L] of segs) { const t = Math.max(0, Math.min(L, (gx - x) * dx + (gy - y) * dy)), q = Math.hypot(gx - x - dx * t, gy - y - dy * t); if (q < best) { best = q; ax = dx; ay = dy; } }
    const far = farOf(near), fill = fillOf(near) * share, tall = tallAt(gx, gy), slabs = h1(gx * 0.7 + gy) > 0.5;
    const W = (slabs ? 42 : 30) * far, H = 27 * far; // further out: fewer, larger blocks
    for (let j = -8; j <= 8; j++) {
      const row = j * H + Math.floor((j + 8) / 2) * 9 - 36 * far; // a lane after every second row
      for (let i = -8; i <= 8; i++) {
        const u = i * W, x = gx + ax * u - ay * row, y = gy + ay * u + ax * row;
        if (Math.abs(x - gx) > D / 2 || Math.abs(y - gy) > D / 2) continue;
        if (h1(++seed) > fill) continue;
        place(x + h1(seed + 2) * 5, y + h1(seed + 4) * 5, ax, ay, ((slabs ? 24 : 13) + h1(seed + 9) * (slabs ? 14 : 13)) * far, (11 + h1(seed + 7) * 9) * far, seed, tall);
      }
      if (j % 2 === 0) streets.push([gx - ay * (row - 18) - ax * D * 0.45, gy + ax * (row - 18) - ay * D * 0.45, gx - ay * (row - 18) + ax * D * 0.45, gy + ax * (row - 18) + ay * D * 0.45]);
    }
  }

  await breathe(5);
  // ---- the ground, painted: greens, lanes and the glow of the lamps ----
  const size = mobile ? 1024 : 2048, w = size, h = Math.round((size * (by1 - by0)) / (bx1 - bx0)), k = w / (bx1 - bx0);
  const P = (x, y) => [(x - bx0) * k, (by1 - y) * k];
  const canvas = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const day = canvas(), night = canvas(), g = day.getContext("2d"), n = night.getContext("2d");
  for (const [c, src] of [[g, base], [n, glowBase]]) { // start from the wider land, so the edges match
    const m = src.image.width / src.span;
    c.drawImage(src.image, (bx0 + src.span / 2) * m, (src.span / 2 - by1) * m, (bx1 - bx0) * m, (by1 - by0) * m, 0, 0, w, h);
  }
  const green = document.createElement("canvas"); green.width = nx; green.height = ny;
  const gc = green.getContext("2d"), im = gc.createImageData(nx, ny);
  const TINT = { [WOOD]: [62, 80, 44], [WETLAND]: [72, 82, 52], [WATER]: [48, 66, 66] };
  use.forEach((v, i) => { const c = TINT[v]; if (c) im.data.set([...c, 235], i * 4); });
  gc.putImageData(im, 0, 0);
  g.drawImage(green, 0, 0, w, h);
  n.globalCompositeOperation = "multiply"; n.fillStyle = "#777"; n.fillRect(0, 0, w, h); n.globalCompositeOperation = "source-over";
  g.strokeStyle = "rgba(112,108,101,0.7)"; n.strokeStyle = "rgba(255,176,92,0.16)"; g.lineWidth = n.lineWidth = Math.max(0.8, 7 * k);
  for (const [a, b, c, d] of streets) {
    if (![[a, b], [c, d], [(a + c) / 2, (b + d) / 2]].every(([x, y]) => free(x, y))) continue;
    for (const q of [g, n]) { q.beginPath(); q.moveTo(...P(a, b)); q.lineTo(...P(c, d)); q.stroke(); }
  }
  await breathe(5);
  for (const [r, wide, col] of [[2, 26, "rgba(255,166,80,0.5)"], [1, 36, "rgba(255,166,80,0.6)"], [0, 50, "rgba(255,176,96,0.7)"]]) {
    n.strokeStyle = col; n.lineWidth = Math.max(1, wide * k);
    for (const [x, y, dx, dy, L, c] of segs) if (c === r) { n.beginPath(); n.moveTo(...P(x, y)); n.lineTo(...P(x + dx * L, y + dy * L)); n.stroke(); }
  }
  await breathe(5);
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  sheet.material.map = tex(day); sheet.material.emissiveMap = tex(night); sheet.material.needsUpdate = true;
  // four pieces around the detailed model, nothing hidden underneath it
  const e = extent, sp = [], su = [], sn = [], si = [];
  for (const [a, b, c, d] of [[bx0, by0, bx1, e.minY], [bx0, e.maxY, bx1, by1], [bx0, e.minY, e.minX, e.maxY], [e.maxX, e.minY, bx1, e.maxY]]) {
    const v = sp.length / 3;
    for (const [x, y] of [[a, b], [c, b], [c, d], [a, d]]) { sp.push(x, -2.9, -y); su.push((x - bx0) / (bx1 - bx0), (y - by0) / (by1 - by0)); sn.push(0, 1, 0); }
    si.push(v, v + 1, v + 2, v, v + 2, v + 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute("uv", new THREE.Float32BufferAttribute(su, 2)); sg.setAttribute("normal", new THREE.Float32BufferAttribute(sn, 3)); sg.setIndex(si);
  sheet.geometry = sg; sheet.visible = true;

  // ---- trees: woods and mangroves near the model, the shore of Powai Lake, and roadsides ----
  const trees = [], most = mobile ? 1500 : 11000;
  const tree = (x, y, c, s = 1) => { if (trees.length < most && !inSlab(x, y, 6) && !inSea(x, y) && !hillAt(x, y) && kind(x, y) !== WATER && !busy(x, y)) trees.push([x, y, c, s]); };
  const lake = data.shore || [];
  for (let i = 0; i < lake.length; i += 2) {
    const x = lake[i], y = lake[i + 1], X = lake[(i + 2) % lake.length], Y = lake[(i + 3) % lake.length], L = Math.hypot(X - x, Y - y);
    for (let d = 0; d < L; d += mobile ? 34 : 13) { // the outline runs either way round: keep whichever side is dry
      const t = d / L, o = 10 + h1(++seed) * 26;
      for (const s of [-1, 1]) { const a = x + (X - x) * t + (s * (Y - y) * o) / L, b = y + (Y - y) * t - (s * (X - x) * o) / L; if (!data.wet(a, b)) tree(a, b, 0); }
    }
  }
  await breathe(5);
  const greens = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = use[j * nx + i]; if (v !== WOOD && v !== WETLAND) continue; const x = bx0 + (i + 0.5) * cell, y = by1 - (j + 0.5) * cell, q = slabDist(x, y); if (q > 0 && q < 5500) greens.push([x, y, v, q * (0.7 + h1(i + j * 977) * 0.6)]); }
  greens.sort((a, b) => a[3] - b[3]);
  for (const [x, y, v] of greens) { if (trees.length > most * 0.85) break; for (let q = 0; q < (mobile ? 1 : 3); q++) tree(x + (h1(++seed) - 0.5) * cell, y + (h1(seed + 50) - 0.5) * cell, v === WETLAND ? 1 : 0, v === WETLAND ? 0.7 : 1.15); }
  for (const [x, y, dx, dy, L, r] of segs) for (let d = 10; d < L; d += 40) { const s = h1(++seed) > 0.5 ? 1 : -1, o = s * (ROAD_W[r] / 2 + 5); const a = x + dx * d - dy * o, b = y + dy * d + dx * o; if (kind(a, b) === 0 && trees.length < most && !inSlab(a, b, 6) && !inSea(a, b) && !hillAt(a, b)) trees.push([a, b, 0, 0.9]); }

  await breathe(5);
  // ---- put it all in the scene, in slices so what is behind the camera is skipped ----
  const group = new THREE.Group(); group.name = "outer-city";
  const mat = buildingMaterial(), treeMat = new THREE.MeshLambertMaterial({ flatShading: true });
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  box.setIndex([...box.index.array].filter((_, i) => i < 18 || i >= 24)); // no underside
  const crown = new THREE.IcosahedronGeometry(1, 0); crown.translate(0, 0.85, 0);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color(), v = new THREE.Vector3(), s = new THREE.Vector3();
  const slices = async (list, geo, material, set) => {
    const parts = Array.from({ length: 8 }, () => []);
    for (const it of list) parts[Math.min(7, Math.floor(((Math.atan2(it[1], it[0]) + Math.PI) / (2 * Math.PI)) * 8))].push(it);
    for (const part of parts) {
      if (!part.length) continue;
      await breathe();
      const m = new THREE.InstancedMesh(geo, material, part.length);
      part.forEach((it, i) => { set(it); m.setMatrixAt(i, m4); m.setColorAt(i, c); });
      m.computeBoundingSphere(); m.matrixAutoUpdate = false; group.add(m);
    }
  };
  await slices(out, box, mat, ([x, y, a, bw, bh, bd, sd]) => { m4.compose(v.set(x, -3, -y), q.setFromAxisAngle(up, a), s.set(bw, bh, bd)); c.setHex(WALLS[Math.floor(h1(sd + 90) * WALLS.length)]); });
  await slices(trees, crown, treeMat, ([x, y, col, z]) => { const r = (5 + h1(x + y) * 5) * z; m4.compose(v.set(x, -3, -y), q.setFromAxisAngle(up, h1(x) * 3), s.set(r, r * 1.05, r)); c.setHex(col ? 0x53653a : 0x5f7f3d).multiplyScalar(0.75 + h1(y) * 0.45); });
  return { group, counts: { buildings: out.length, trees: trees.length, longest: Math.round(longest) }, setNight(on) { mat.emissiveIntensity = on ? 0.55 : 0; sheet.material.emissiveIntensity = on ? 1.1 : 0; } };
}
