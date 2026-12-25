import * as THREE from "three";

// The simplified coastline is a chain of long straight lines. This gives it small bays and
// points, and builds the strip where land meets sea: sand or mud, shallows and surf.
const h = (i) => { const x = Math.sin(i * 91.733 + 12.41) * 43758.5453; return x - Math.floor(x); };
const wave = (s) => { // smooth wander along the shore, in metres
  let v = 0; for (const [len, amp] of [[1900, 60], [760, 34], [310, 16]]) { const q = s / len, i = Math.floor(q), f = q - i, k = f * f * (3 - 2 * f); v += amp * 2 * ((h(i + len) * (1 - k) + h(i + 1 + len) * k) - 0.5); }
  return v;
};

// shape: [[x, north], …]. edge(a, b): true where a side is only the map's outer limit.
export function naturalCoast(shape, edge) {
  const out = []; let s = 0;
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (edge(a, b)) { out.push({ x: a[0], y: a[1], sea: true }); return; }
    const n = Math.max(1, Math.round(L / 150));
    for (let j = 0; j < n; j++) {
      const k = j / n, pin = Math.min(1, Math.min(k, 1 - k) * L / 260); // corners stay where the map has them
      const w = wave(s + k * L) * pin * Math.min(1, L / 900);
      out.push({ x: a[0] + dx * k - (dy / L) * w, y: a[1] + dy * k + (dx / L) * w, sea: false });
    }
    s += L;
  });
  return out;
}

// Strip along the shore; the attribute "shore" is the distance out to sea in metres.
export function shoreStrip(coast, seaIsLeft) {
  const RINGS = [-46, -8, 10, 60, 190, 420], pos = [], shore = [], ix = [], N = coast.length;
  const at = (i) => coast[(i + N) % N];
  let row = -1;
  for (let i = 0; i <= N; i++) {
    const p = at(i), a = at(i - 1), b = at(i + 1);
    if (p.sea && at(i - 1).sea) { row = -1; continue; }
    let nx = -(b.y - a.y), ny = b.x - a.x; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L; if (!seaIsLeft) { nx = -nx; ny = -ny; }
    const base = pos.length / 3;
    for (const r of RINGS) { pos.push(p.x + nx * r, 0, -(p.y + ny * r)); shore.push(r); }
    if (row >= 0) for (let k = 0; k < RINGS.length - 1; k++) ix.push(row + k, row + k + 1, base + k, row + k + 1, base + k + 1, base + k);
    row = p.sea ? -1 : base;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("shore", new THREE.Float32BufferAttribute(shore, 1));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(ix);
  return g;
}
