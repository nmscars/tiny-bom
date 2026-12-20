// Parks every size of plane on every stand and fails if any parking would look wrong:
//   - a plane's nose inside a terminal building
//   - a jet bridge running through a plane's body
//   - two parked planes overlapping each other
// Run with:  node --import ./tools/lib/three-loader.mjs tools/parking-check.js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { Airport } = await import("../public/js/ground.js");
const THREE = await import("three");

const data = JSON.parse(readFileSync(new URL("../public/data/bom.json", import.meta.url)));
const ap = new Airport(data);
const W = (x, y) => new THREE.Vector2(x, -y);
const polys = data.terminals.map((t) => { const q = []; for (let i = 0; i < t.p.length; i += 2) q.push(W(t.p[i], t.p[i + 1])); return q; });
const inside = (p, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
const inBuilding = (p) => polys.some((P) => inside(p, P));

const SIZES = [{ name: "ATR 72", L: 27, span: 27 }, { name: "A320", L: 38, span: 36 }, { name: "A321", L: 45, span: 36 }, { name: "787-9", L: 63, span: 60 }, { name: "777-300ER", L: 74, span: 65 }, { name: "747-8", L: 76, span: 68 }];
const problems = [];
for (const size of SIZES) {
  for (const g of ap.gates) {
    if (g.term === "GA") continue;
    if (!ap.fits(g, size.span, size.L)) continue; // the site won't put this size here
    const sd = ap.standDist(g, size.L);
    const centre = g.door.clone().addScaledVector(g.out, sd);
    const nose = centre.clone().addScaledVector(g.out, -size.L / 2);
    const tail = centre.clone().addScaledVector(g.out, size.L / 2);
    const where = `${size.name} at stand ${Math.round(g.door.x)},${Math.round(-g.door.y)}`;
    if (inBuilding(nose)) problems.push(`${where}: nose inside a terminal`);
    if (inBuilding(tail)) problems.push(`${where}: tail inside a terminal`);
  }
}
// jet bridges through the fuselage (a narrowbody, the commonest case)
for (const br of data.bridges) {
  const line = []; for (let i = 0; i < br.length; i += 2) line.push(W(br[i], br[i + 1]));
  for (const g of ap.gates.filter((x) => x.bridge)) {
    if (line[0].distanceTo(g.door) > 120 && line[line.length - 1].distanceTo(g.door) > 120) continue;
    const c = g.door.clone().addScaledVector(g.out, ap.standDist(g, 38));
    const u = g.out, v = new THREE.Vector2(-u.y, u.x);
    let hits = 0;
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i], b = line[i + 1], n = Math.ceil(a.distanceTo(b));
      for (let k = 0; k <= n; k++) {
        const p = a.clone().lerp(b, k / n).sub(c);
        if (Math.abs(p.dot(u)) < 17 && Math.abs(p.dot(v)) < 2) hits++;
      }
    }
    if (hits > 3) problems.push(`jet bridge through an A320 at stand ${Math.round(g.door.x)},${Math.round(-g.door.y)}`);
  }
}
// fill the airport with planes the way the site does and check nothing overlaps
for (const size of SIZES) {
  for (const g of ap.gates) g.busy = null;
  const parkedHere = [];
  for (const g of ap.gates) if (g.term !== "GA" && ap.fits(g, size.span, size.L)) { ap.occupy(g, "x" + parkedHere.length, size.span, size.L); parkedHere.push(g); }
  for (let i = 0; i < parkedHere.length; i++) for (let j = i + 1; j < parkedHere.length; j++) {
    const a = parkedHere[i], b = parkedHere[j];
    const fa = ap.footprint(a, size.span, size.L), fb = ap.footprint(b, size.span, size.L);
    fa.hu -= 2.5; fa.hv -= 2.5; fb.hu -= 2.5; fb.hv -= 2.5; // the real outline, without the margin
    if (ap.clash(fa, fb)) problems.push(`two ${size.name}s overlap`);
  }
  assert.ok(parkedHere.length > (size.L > 60 ? 15 : 30), `room for only ${parkedHere.length} ${size.name}s: stands lost`);
}
for (const g of ap.gates) g.busy = null;
if (problems.length) {
  console.error(problems.slice(0, 30).join("\n"));
  assert.fail(`${problems.length} parking problems`);
}
console.log(`Parking check passed: ${ap.gates.length} stands, ${SIZES.length} plane sizes.`);
