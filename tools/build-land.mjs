// Makes public/data/land.json, the coastlines for the card's route map, from Natural
// Earth's 1:50m land (public domain; the world-atlas package's land-50m.json).
//   node tools/build-land.mjs path/to/land-50m.json
// Coastlines only, on purpose: no country borders.
import fs from "node:fs";
const topo = JSON.parse(fs.readFileSync(process.argv[2])), { scale: S, translate: T } = topo.transform;
const arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => [(x += dx) * S[0] + T[0], (y += dy) * S[1] + T[1]]); });
const line = (i) => (i < 0 ? [...arcs[~i]].reverse() : arcs[i]);
const rings = [];
for (const g of topo.objects.land.geometries) for (const poly of g.type === "Polygon" ? [g.arcs] : g.arcs) rings.push(poly[0].flatMap((i, k) => line(i).slice(k ? 1 : 0))); // outer rings only
const near = ([x, y]) => x > 45 && x < 105 && y > -5 && y < 40; // finer where the short flights go
function simplify(p) {
  const keep = new Uint8Array(p.length), stack = [[0, p.length - 1]]; keep[0] = keep[p.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop(); let far = 0, at = 0;
    const [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, l = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const k = l ? Math.max(0, Math.min(1, ((p[i][0] - ax) * dx + (p[i][1] - ay) * dy) / l)) : 0;
      const d = Math.hypot((p[i][0] - ax - dx * k) * Math.cos((p[i][1] * Math.PI) / 180), p[i][1] - ay - dy * k) / (near(p[i]) ? 0.05 : 0.16);
      if (d > far) { far = d; at = i; }
    }
    if (far > 1) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return p.filter((_, i) => keep[i]);
}
const out = [];
for (const r of rings) {
  const xs = r.map((q) => q[0]), ys = r.map((q) => q[1]), size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (Math.max(...ys) < -60 || size < (near(r[0]) ? 0.12 : 0.5)) continue;
  const s = simplify(r); if (s.length < 4) continue;
  let x = 0, y = 0;
  out.push(s.flatMap(([lon, lat]) => { const a = Math.round(lon * 50), b = Math.round(lat * 50), d = [a - x, b - y]; x = a; y = b; return d; }));
}
fs.writeFileSync(new URL("../public/data/land.json", import.meta.url), JSON.stringify({ unit: 0.02, rings: out }));
console.log(out.length, "coastlines,", out.reduce((n, r) => n + r.length / 2, 0), "points");
