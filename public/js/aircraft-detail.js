// Finishing touches for the aircraft models: rounder skins, proper engine
// intakes and fans, panel lines on the wings and softer highlights on paint.
// Everything here works on the shapes already loaded, so it adds no downloads.
import * as THREE from "three";

// Bright white paint in full sun would otherwise clip to a flat white patch.
// This rolls the brightest part off gently so the body keeps its round shape.
export function softenHighlights(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `#include <opaque_fragment>
      float hiPeak = max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b));
      if (hiPeak > 0.62) gl_FragColor.rgb *= (0.62 + 0.38 * (1.0 - exp(-(hiPeak - 0.62) / 0.38))) / hiPeak;`);
  };
  mat.customProgramCacheKey = () => "aircraft-soft-highlights";
  return mat;
}

const vkey = (p, o) => `${Math.round(p[o] * 500)},${Math.round(p[o + 1] * 500)},${Math.round(p[o + 2] * 500)}`;

// Smooth shading across the facets of a low-polygon part, then split every
// triangle in four and ease the new corners outwards on to the curve.
// Hard edges and open borders stay exactly where they were, so no gaps appear.
// flat > 0 leaves any edge alone that bends less than that many metres.
export function refineSkin(geo, creaseDeg = 48, flat = 0) {
  const p = geo.attributes.position.array, nt = p.length / 9;
  const crease = Math.cos((creaseDeg * Math.PI) / 180);
  const fn = new Float32Array(nt * 3), at = new Map(), keys = new Array(nt * 3), wt = new Float32Array(nt * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  for (let t = 0; t < nt; t++) {
    a.fromArray(p, t * 9); b.fromArray(p, t * 9 + 3); c.fromArray(p, t * 9 + 6);
    u.subVectors(b, a); v.subVectors(c, a); u.cross(v);
    const ok = u.lengthSq() > 1e-12; if (ok) u.normalize();
    u.toArray(fn, t * 3);
    const P = [a, b, c];
    for (let k = 0; k < 3; k++) {
      const i = t * 3 + k, key = (keys[i] = vkey(p, i * 3));
      u.subVectors(P[(k + 1) % 3], P[k]); v.subVectors(P[(k + 2) % 3], P[k]);
      wt[i] = ok ? u.angleTo(v) || 0 : 0;
      if (!at.has(key)) at.set(key, []);
      at.get(key).push(i);
    }
  }
  const N = new Float32Array(nt * 9);
  for (let i = 0; i < nt * 3; i++) {
    const t = (i / 3) | 0, x = fn[t * 3], y = fn[t * 3 + 1], z = fn[t * 3 + 2];
    let sx = 0, sy = 0, sz = 0;
    for (const j of at.get(keys[i])) {
      const q = ((j / 3) | 0) * 3;
      if (x * fn[q] + y * fn[q + 1] + z * fn[q + 2] < crease) continue;
      sx += fn[q] * wt[j]; sy += fn[q + 1] * wt[j]; sz += fn[q + 2] * wt[j];
    }
    const l = Math.hypot(sx, sy, sz);
    if (l > 1e-9) { N[i * 3] = sx / l; N[i * 3 + 1] = sy / l; N[i * 3 + 2] = sz / l; }
    else N.set(geo.attributes.normal.array.subarray(i * 3, i * 3 + 3), i * 3);
  }
  // an edge may bulge only when both of its sides agree on the surface there
  const edges = new Map();
  const same = (i, n) => N[i * 3] * n[0] + N[i * 3 + 1] * n[1] + N[i * 3 + 2] * n[2] > 0.999;
  const nOf = (i) => [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
  for (let i = 0; i < nt * 3; i++) {
    const j = i - (i % 3) + ((i + 1) % 3), fwd = keys[i] < keys[j], lo = fwd ? i : j, hi = fwd ? j : i;
    const e = edges.get((keys[lo] + "|" + keys[hi]));
    if (!e) edges.set(keys[lo] + "|" + keys[hi], { n: 1, ok: true, a: nOf(lo), b: nOf(hi) });
    else { e.n++; e.ok = e.ok && same(lo, e.a) && same(hi, e.b); }
  }
  let oP = new Float32Array(nt * 36), oN = new Float32Array(nt * 36);
  let o = 0;
  const put = (q, n) => { oP.set(q, o); oN.set(n, o); o += 3; };
  for (let t = 0; t < nt; t++) {
    const q = [], n = [], mp = [], mn = [], cut = [];
    for (let k = 0; k < 3; k++) { const i = t * 3 + k; q.push([p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]); n.push(nOf(i)); }
    for (let k = 0; k < 3; k++) {
      const l = (k + 1) % 3, ki = keys[t * 3 + k], kj = keys[t * 3 + l], e = edges.get(ki < kj ? ki + "|" + kj : kj + "|" + ki);
      const m = [0, 1, 2].map((x) => (q[k][x] + q[l][x]) / 2), nn = [0, 1, 2].map((x) => n[k][x] + n[l][x]);
      const len = Math.hypot(...nn) || 1;
      let bend = 0;
      if (e.ok && e.n >= 2) {
        const da = (m[0] - q[k][0]) * n[k][0] + (m[1] - q[k][1]) * n[k][1] + (m[2] - q[k][2]) * n[k][2];
        const db = (m[0] - q[l][0]) * n[l][0] + (m[1] - q[l][1]) * n[l][1] + (m[2] - q[l][2]) * n[l][2];
        // full circle on a round section; long panels along the body stay straight
        const mv = [0, 1, 2].map((x) => -0.5 * (da * n[k][x] + db * n[l][x])), size = Math.hypot(...mv);
        const dx = Math.abs(q[k][0] - q[l][0]), dr = Math.hypot(q[k][1] - q[l][1], q[k][2] - q[l][2]);
        const cap = Math.min(dr * 0.07 + (dx < 1.6 ? dx * 0.05 : 0), dx > 6 ? 0.03 : 1), sc = size > cap ? cap / size : 1;
        bend = size * sc;
        for (let x = 0; x < 3; x++) m[x] += mv[x] * sc;
      }
      // both triangles on an edge reach the same answer, so no gaps can open up
      cut.push(bend > flat || !flat);
      mp.push(m); mn.push(nn.map((x) => x / len));
    }
    const pt = (k) => (k < 3 ? put(q[k], n[k]) : put(mp[k - 3], mn[k - 3])), num = cut[0] + cut[1] + cut[2];
    if (num < 3) {
      if (!num) { pt(0); pt(1); pt(2); continue; }
      if (num === 1) { const k = cut.indexOf(true), l = (k + 1) % 3, r = (k + 2) % 3; for (const v of [k, k + 3, r, k + 3, l, r]) pt(v); continue; }
      const u = cut.indexOf(false), k = (u + 1) % 3, l = (u + 2) % 3; // edge u is whole; cuts at k and l
      for (const v of [k + 3, l, l + 3, u, k, k + 3, u, k + 3, l + 3]) pt(v);
      continue;
    }
    for (const [A, B, C] of [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]])
      for (const k of [A, B, C]) k < 3 ? put(q[k], n[k]) : put(mp[k - 3], mn[k - 3]);
  }
  const g = new THREE.BufferGeometry();
  if (o < oP.length) { oP = oP.slice(0, o); oN = oN.slice(0, o); }
  g.setAttribute("position", new THREE.BufferAttribute(oP, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(oN, 3));
  return g;
}

// Measure the finished skin: distance from the body axis at each station and
// angle, so windows, titles and glass can be laid exactly on it.
export function measureSkin(geo, f, NX = 200, NA = 96) {
  const p = geo.attributes.position.array;
  const x0 = -f.L / 2 + 0.02, dx = (f.L - 0.04) / NX;
  const rows = Array.from({ length: NX + 1 }, () => new Float32Array(NA));
  const cys = rows.map((_, i) => f.at(x0 + i * dx));
  for (let t = 0; t < p.length; t += 9) {
    const lo = Math.min(p[t], p[t + 3], p[t + 6]), hi = Math.max(p[t], p[t + 3], p[t + 6]);
    const i0 = Math.max(0, Math.ceil((lo - x0) / dx)), i1 = Math.min(NX, Math.floor((hi - x0) / dx));
    for (let i = i0; i <= i1; i++) {
      const x = x0 + i * dx, cut = [];
      for (let k = 0; k < 3; k++) {
        const s = t + k * 3, e = t + ((k + 1) % 3) * 3, da = p[s] - x, db = p[e] - x;
        if ((da < 0) === (db < 0)) continue;
        const w = da / (da - db);
        cut.push([p[s + 1] + (p[e + 1] - p[s + 1]) * w - cys[i].cy, p[s + 2] + (p[e + 2] - p[s + 2]) * w]);
      }
      if (cut.length < 2) continue;
      const [A, B] = cut;                                          // [height, side]
      let a0 = Math.atan2(A[1], A[0]), a1 = Math.atan2(B[1], B[0]);
      if (a1 - a0 > Math.PI) a0 += Math.PI * 2; else if (a0 - a1 > Math.PI) a1 += Math.PI * 2;
      if (a0 > a1) [a0, a1] = [a1, a0];
      const da = (Math.PI * 2) / NA, ey = B[0] - A[0], ez = B[1] - A[1], cr = A[0] * ez - A[1] * ey;
      const limit = Math.max(cys[i].rTop, cys[i].rBot, cys[i].rz) * 1.12;
      for (let j = Math.ceil(a0 / da - 1e-6); j * da <= a1 + 1e-6; j++) {
        const den = Math.cos(j * da) * ez - Math.sin(j * da) * ey;
        if (Math.abs(den) < 1e-9) continue;
        const r = cr / den, jj = ((j % NA) + NA) % NA;
        if (r > rows[i][jj] && r < limit) rows[i][jj] = r;
      }
    }
  }
  return (x, a) => {
    const t = Math.max(0, Math.min(NX - 1e-4, (x - x0) / dx)), i = Math.floor(t), k = t - i;
    const u = ((((a / (Math.PI * 2)) % 1) + 1) % 1) * NA, j = Math.floor(u) % NA, j2 = (j + 1) % NA, q = u - Math.floor(u);
    const v = [rows[i][j], rows[i][j2], rows[i + 1][j], rows[i + 1][j2]];
    if (Math.min(...v) <= 0) return 0;                             // no reading: caller falls back to the profile
    return (v[0] + (v[1] - v[0]) * q) * (1 - k) + (v[2] + (v[3] - v[2]) * q) * k;
  };
}

// Even out the forward body: read the skin on a fine grid, smooth it, and move the
// surface onto the result. Fades out behind the nose and just before its tip.
export function fairNose(geo, f, skin) {
  const D = f.R * 2, xb = f.L / 2 - 0.1 * D, xa = f.L / 2 - Math.min(3 * D, f.L * 0.3), NX = 110, NA = 120;
  const dx = (xb - xa) / NX, da = (Math.PI * 2) / NA, cyAt = (x) => f.at(x).cy;
  let T = Array.from({ length: NX + 1 }, (_, i) => Float32Array.from({ length: NA }, (_, j) => skin(xa + i * dx, j * da)));
  // fill small gaps in the reading from the points around them
  let holes = T.reduce((t, r) => t + r.reduce((u, v) => u + !(v > 0), 0), 0);
  if (holes > NX * NA * 0.3) return geo;                           // not a plain round nose: leave it be
  for (let pass = 0; holes && pass < 60; pass++) {
    const S = T; holes = 0;
    T = S.map((r, i) => r.map((v, j) => {
      if (v > 0) return v;
      const l = r[(j + NA - 1) % NA], m = r[(j + 1) % NA], b = i ? S[i - 1][j] : 0, c = i < NX ? S[i + 1][j] : 0;
      const got = b > 0 && c > 0 ? [b, c] : [l, m, b, c].filter((q) => q > 0);
      if (!got.length) { holes++; return 0; }
      return got.reduce((t, q) => t + q, 0) / got.length;
    }));
  }
  if (holes) return geo;
  const kern = (sig) => { const n = Math.ceil(sig * 2.5), k = []; let t = 0; for (let i = -n; i <= n; i++) { k.push(Math.exp((-i * i) / (2 * sig * sig))); t += k[k.length - 1]; } return k.map((v) => v / t); };
  const ka = kern(1.8), na = (ka.length - 1) / 2;
  const hx = (i, j) => (i < 0 ? 2 * T[0][j] - T[Math.min(NX, -i)][j] : i > NX ? 2 * T[NX][j] - T[Math.max(0, 2 * NX - i)][j] : T[i][j]);
  const alongBody = (sig) => { const k = kern((sig * D) / dx), n = (k.length - 1) / 2; return T.map((r, i) => r.map((_, j) => k.reduce((t, v, q) => t + v * hx(i + q - n, j), 0))); };
  // gentle around the windscreen, broader behind it where the nose meets the tube
  const near = alongBody(0.1), far = alongBody(0.24);
  T = near.map((r, i) => { const v = Math.max(0, Math.min(1, ((f.L / 2 - xa - i * dx) / D - 0.95) / 0.35)); return r.map((q, j) => q + (far[i][j] - q) * v * v * (3 - 2 * v)); });
  T = T.map((r) => r.map((_, j) => ka.reduce((t, k, q) => t + k * r[(j + q - na + NA) % NA], 0)));
  // the two sides of an aeroplane match
  for (const r of T) for (let j = 1; j < NA / 2; j++) r[j] = r[NA - j] = (r[j] + r[NA - j]) / 2;
  const R = (x, a) => {
    const t = Math.max(0, Math.min(NX - 1e-4, (x - xa) / dx)), i = Math.floor(t), k = t - i;
    const u = ((((a / (Math.PI * 2)) % 1) + 1) % 1) * NA, j = Math.floor(u) % NA, j2 = (j + 1) % NA, q = u - Math.floor(u);
    return (T[i][j] * (1 - q) + T[i][j2] * q) * (1 - k) + (T[i + 1][j] * (1 - q) + T[i + 1][j2] * q) * k;
  };
  const ease = (v) => { v = Math.max(0, Math.min(1, v)); return v * v * (3 - 2 * v); };
  const p = geo.attributes.position.array, n = geo.attributes.normal.array;
  const at = (x, a) => { const r = R(x, a); return [x, cyAt(x) + r * Math.cos(a), r * Math.sin(a)]; };
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i]; if (x <= xa || x >= xb) continue;
    const cy = cyAt(x), y = p[i + 1] - cy, z = p[i + 2], r0 = Math.hypot(y, z), a = Math.atan2(z, y), r1 = R(x, a);
    // the underside is left alone: nose-gear doors and wells sit there
    const w = ease((x - xa) / D) * ease((xb - x) / (0.15 * D)) * ease((2.5 - Math.abs(a)) / 0.35);
    if (Math.abs(r1 - r0) > 0.06 * f.R) continue;                 // an aerial or a probe, not the skin
    const s = (r0 + (r1 - r0) * w) / r0;
    p[i + 1] = cy + y * s; p[i + 2] = z * s;
    const h = 0.04 * D, e = 0.06, b = at(Math.min(xb, x + h), a), c = at(Math.max(xa, x - h), a), l = at(x, a + e), m = at(x, a - e);
    const U = [l[0] - m[0], l[1] - m[1], l[2] - m[2]], V = [b[0] - c[0], b[1] - c[1], b[2] - c[2]];
    let g = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]];
    const sg = g[1] * y + g[2] * z < 0 ? -1 : 1, len = Math.hypot(...g) * sg || 1;
    g = g.map((v, k) => (v / len) * w + n[i + k] * (1 - w));
    const gl = Math.hypot(...g) || 1;
    for (let k = 0; k < 3; k++) n[i + k] = g[k] / gl;
  }
  return geo;
}

// Find each engine's real intake ring from the nacelle shapes themselves.
export function findIntakes(geos) {
  const pts = [], parent = [];
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const ids = new Map();
  for (const g of geos) {
    const p = g.attributes.position.array;
    for (let t = 0; t < p.length; t += 9) {
      const tri = [0, 3, 6].map((o) => {
        const k = vkey(p, t + o);
        if (!ids.has(k)) { ids.set(k, pts.length); parent.push(pts.length); pts.push([p[t + o], p[t + o + 1], p[t + o + 2]]); }
        return ids.get(k);
      });
      parent[find(tri[1])] = find(tri[0]); parent[find(tri[2])] = find(tri[0]);
    }
  }
  const comps = new Map();
  pts.forEach((q, i) => { const r = find(i); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(q); });
  // pieces of one engine overlap sideways: join them
  const groups = [...comps.values()].map((l) => ({ l, z0: Math.min(...l.map((q) => q[2])), z1: Math.max(...l.map((q) => q[2])) })).sort((m, n) => m.z0 - n.z0);
  const eng = [];
  for (const g of groups) {
    const e = eng[eng.length - 1];
    if (e && g.z0 < e.z1 - 0.02) { e.l.push(...g.l); e.z1 = Math.max(e.z1, g.z1); } else eng.push(g);
  }
  const out = [];
  for (const e of eng) {
    const xs = e.l.map((q) => q[0]), x = Math.max(...xs), len = x - Math.min(...xs), rough = (e.z1 - e.z0) / 2;
    // the lip is the furthest-forward point in every direction round the engine
    const cy0 = (Math.min(...e.l.filter((q) => q[0] > x - rough * 0.5).map((q) => q[1])) + Math.max(...e.l.filter((q) => q[0] > x - rough * 0.5).map((q) => q[1]))) / 2, cz0 = (e.z0 + e.z1) / 2;
    const bins = new Map();
    for (const q of e.l) {
      if (q[0] < x - rough * 0.6 || Math.hypot(q[1] - cy0, q[2] - cz0) < rough * 0.45) continue;
      const k = Math.round((Math.atan2(q[1] - cy0, q[2] - cz0) / (Math.PI * 2)) * 12 + 12) % 12, old = bins.get(k);
      if (!old || q[0] > old[0]) bins.set(k, q);
    }
    const ring = [...bins.values()];
    if (ring.length < 8) continue;
    const y0 = Math.min(...ring.map((q) => q[1])), y1 = Math.max(...ring.map((q) => q[1])), z0 = Math.min(...ring.map((q) => q[2])), z1 = Math.max(...ring.map((q) => q[2]));
    const hy = (y1 - y0) / 2, hz = (z1 - z0) / 2, y = (y0 + y1) / 2, z = (z0 + z1) / 2;
    if (hz < 0.2 || hy / hz < 0.7 || hy / hz > 1.4) continue;
    // most intakes lean: measure how much the lip slopes from top to bottom
    const mx = ring.reduce((t, q) => t + q[0], 0) / ring.length, my = ring.reduce((t, q) => t + q[1], 0) / ring.length;
    const rake = ring.reduce((t, q) => t + (q[0] - mx) * (q[1] - my), 0) / ring.reduce((t, q) => t + (q[1] - my) ** 2, 0);
    out.push({ x: mx + rake * (y - my), y, z, hy, hz, rake, R: Math.min(hy, hz), L: len });
  }
  return out;
}

// Drop whatever the source model has inside the mouth of an engine.
export function clearIntakes(geo, intakes) {
  const p = geo.attributes.position.array, n = geo.attributes.normal.array, oP = [], oN = [];
  for (let t = 0; t < p.length; t += 9) {
    const inside = intakes.some((e) => [0, 3, 6].every((o) => {
      const x = p[t + o] - e.rake * (p[t + o + 1] - e.y);
      return x > e.x - e.R * 1.3 && x < e.x + e.R * 0.5 && Math.hypot((p[t + o + 1] - e.y) / e.hy, (p[t + o + 2] - e.z) / e.hz) < 1.004;
    }));
    // ...and any inner lining whose panels reach out past the lip
    const cx = (p[t] + p[t + 3] + p[t + 6]) / 3, cy = (p[t + 1] + p[t + 4] + p[t + 7]) / 3, cz = (p[t + 2] + p[t + 5] + p[t + 8]) / 3;
    const ny = n[t + 1] + n[t + 4] + n[t + 7], nz = n[t + 2] + n[t + 5] + n[t + 8];
    const lining = intakes.some((e) => {
      const back = cx - e.x - e.rake * (cy - e.y), ry = cy - e.y, rz = cz - e.z, r = Math.hypot(ry, rz) || 1;
      const lead = Math.max(p[t], p[t + 3], p[t + 6]) - e.x, inward = (ny * ry + nz * rz) / r < -0.1;
      return back < e.R * 0.3 && ((lead > -e.R * 1.2 && inward && r < e.R * 1.12) || (back > -e.R * 1.5 && r < e.R * 0.95));
    });
    if (inside || lining) continue;
    for (let i = t; i < t + 9; i++) { oP.push(p[i]); oN.push(n[i]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(oP, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(oN, 3));
  return g;
}

// Polished lip, a lined duct behind it, the dark fan case.
// Returns [geometry, colour] pairs.
export function intakeParts(e) {
  const at = (g) => { g.scale(1, e.hy, e.hz); 
    const p = g.attributes.position;                               // lean the front to match the lip, easing off towards the fan
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + e.rake * p.getY(i) * Math.max(0, 1 + p.getX(i) / (e.R * 0.62)));
    g.translate(e.x, e.y, e.z); return g; };
  const lathe = (pts) => new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), 40).rotateZ(-Math.PI / 2);
  const d = e.R;
  const lip = [];
  for (let i = 0; i <= 8; i++) { const a = -0.35 + (i / 8) * (Math.PI + 0.35); lip.push([0.985 + 0.05 * Math.cos(a), d * (0.075 * Math.sin(a) - 0.02)]); }
  return [
    [at(lathe(lip)), "#d3d8dc"],
    [at(lathe([[0.94, -0.02 * d], [0.9, -0.14 * d], [0.9, -0.32 * d]])), "#a7adb2"],
    [at(lathe([[0.9, -0.32 * d], [0.905, -0.62 * d]])), "#3a4046"],
    [at(lathe([[0.905, -0.62 * d], [0.02, -0.62 * d]])), "#14181c"],
  ];
}

// One mesh holding all the swept, twisted fan blades and the white spinner swirl.
const fanCache = new Map();
export function fanGeometry(R, blades) {
  const key = `${R.toFixed(2)}|${blades}`;
  if (fanCache.has(key)) return fanCache.get(key);
  const pos = [], col = [], idx = [], rows = 10, cols = 5;
  const grid = (base, width, height) => {
    for (let i = 0; i < height-1; i++) for (let j = 0; j < width-1; j++) {
      const q = base + i * width + j;
      idx.push(q,q+1,q+width, q+1,q+width+1,q+width);
    }
  };
  for (let b = 0; b < blades; b++) {
    const base = pos.length / 3;
    for (let i = 0; i <= rows; i++) {
      const k = i / rows, r = 0.245 + 0.64 * k;
      const sweep = 0.38 * k*k - 0.1 * k;
      const width = (0.76 + 0.30 * Math.sin(k*Math.PI)) * 2*Math.PI/blades;
      for (let j = 0; j < cols; j++) {
        const u = j / (cols-1) - 0.5;
        const angle = b*2*Math.PI/blades + sweep + u*width;
        const x = -u * (0.18 - 0.09*k) + 0.025*(1-4*u*u);
        pos.push(x*R, Math.cos(angle)*r*R, Math.sin(angle)*r*R);
        const shade = [1.18,0.66,0.49,0.36,0.23][j];
        col.push(shade,shade,shade*1.04);
      }
    }
    grid(base,cols,rows+1);
  }
  // The stripe and spinner use the same profile, local origin and rotation.
  const profile = r => 0.39 - 0.44 * (r/0.27)**2;
  const hub = pos.length/3;
  for (let i = 0; i <= 16; i++) {
    const r = 0.27*i/16;
    for (let j = 0; j <= 40; j++) {
      const a = j*Math.PI/20;
      pos.push(profile(r)*R, r*R*Math.cos(a), r*R*Math.sin(a));
      col.push(0.13,0.15,0.17);
    }
  }
  grid(hub,41,17);
  const stripe = pos.length/3;
  for (let i = 0; i <= 44; i++) {
    const k = i/44, a = k*5.8;
    for (const side of [-1,1]) {
      const r = 0.024 + 0.208*k + side*(0.005 + 0.014*Math.sin(Math.PI*k));
      pos.push((profile(r)+0.004)*R, Math.cos(a)*r*R, Math.sin(a)*r*R);
      col.push(2,2,2);
    }
  }
  grid(stripe,2,45);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  fanCache.set(key, g);
  return g;
}

// Lay a plan-view picture on the wings: metal leading edge, flap, slat,
// aileron and spoiler lines. The outline is read from the wing itself.
export function wingSkin(geo, bodyR) {
  const p = geo.attributes.position.array, n = p.length / 3;
  let zm = 0, x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < n; i++) { zm = Math.max(zm, Math.abs(p[i * 3 + 2])); x0 = Math.min(x0, p[i * 3]); x1 = Math.max(x1, p[i * 3]); }
  const M = 96, le = new Float32Array(M + 1).fill(-1e9), te = new Float32Array(M + 1).fill(1e9);
  for (let t = 0; t < p.length; t += 9) for (let k = 0; k < 3; k++) {
    const s = t + k * 3, e = t + ((k + 1) % 3) * 3;
    if (p[s + 2] * p[e + 2] < 0) continue;
    const za = (Math.abs(p[s + 2]) / zm) * M, zb = (Math.abs(p[e + 2]) / zm) * M;
    for (let i = Math.ceil(Math.min(za, zb)); i <= Math.max(za, zb); i++) {
      const w = zb === za ? 0 : (i - za) / (zb - za), x = p[s] + (p[e] - p[s]) * w;
      if (x > le[i]) le[i] = x; if (x < te[i]) te[i] = x;
    }
  }
  for (let i = M; i >= 0; i--) if (le[i] < -1e8) { le[i] = le[i + 1] ?? x1; te[i] = te[i + 1] ?? x0; }
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = Math.abs(p[i * 3 + 2]) / zm; uv[i * 2 + 1] = (p[i * 3] - x0) / (x1 - x0); }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  const W = 1024, H = 512, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  g.fillStyle = "#d3d7db"; g.fillRect(0, 0, W, H);
  const P = (u, c) => {                                            // u along the span, c from leading (0) to trailing (1) edge
    const t = Math.max(0, Math.min(M - 1e-3, u * M)), i = Math.floor(t), k = t - i;
    const a = le[i] + (le[i + 1] - le[i]) * k, b = te[i] + (te[i + 1] - te[i]) * k;
    return [u * W, (1 - (a + (b - a) * c - x0) / (x1 - x0)) * H];
  };
  const run = (u0, u1, c, first) => { for (let i = 0; i <= 24; i++) { const q = P(u0 + ((u1 - u0) * i) / 24, c); i || !first ? g.lineTo(...q) : g.moveTo(...q); } };
  const patch = (u0, u1, c0, c1, fill, line = true) => {
    g.beginPath(); run(u0, u1, c0, true); run(u1, u0, c1, false); g.closePath();
    if (fill) { g.fillStyle = fill; g.fill(); }
    if (line) { g.strokeStyle = "rgba(74,84,94,0.62)"; g.lineWidth = 1.6; g.stroke(); }
  };
  const r = Math.min(0.3, (bodyR * 1.06) / zm), out = 0.95, kink = r + (out - r) * 0.3, ail = r + (out - r) * 0.73;
  patch(r, out, 0.16, 0.7, "#c9ced3", false);                      // the grey box between slats and flaps
  patch(r, 1, -0.06, 0.055, "#eceff1", false);                     // polished leading edge
  for (const [a, b] of [[r + 0.02, kink - 0.03], [kink + 0.03, (kink + out) / 2 - 0.08], [(kink + out) / 2 - 0.08, (kink + out) / 2 + 0.1], [(kink + out) / 2 + 0.1, out]]) patch(a, b, -0.04, 0.12, null);
  patch(r, kink - 0.004, 0.76, 1.05, "#d9dde0"); patch(kink + 0.004, ail - 0.004, 0.72, 1.05, "#d9dde0");
  patch(ail + 0.004, out, 0.74, 1.05, "#dfe2e5");
  for (let i = 0; i < 5; i++) { const a = kink + 0.02 + ((ail - kink - 0.03) * i) / 5; patch(a, a + (ail - kink - 0.03) / 5 - 0.004, 0.58, 0.71, "#d2d6da"); }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return tex;
}
