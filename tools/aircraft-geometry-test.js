import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { noseSection, tipReach, wingtipStations, wingtipMeshData, measuredWingTip, wingletAttachment, nacelleVerticalScale } from "../public/js/aircraft-geometry.js";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-8, msg || `${a} != ${b}`);
const standard = {}, dreamliner = { noseTop: 0.37, noseTip: -0.14, noseRoundness: 0.56 };
const a350 = { noseTop: 0.62, noseTip: -0.28, noseRoundness: 0.58 };
for (const spec of [standard, dreamliner, a350]) {
  const first = noseSection(0, spec);
  near(first.top, 1); near(first.bottom, 1); near(first.width, 1); near(first.center, 0);
  const last = noseSection(1, spec);
  near(last.top, 0); near(last.bottom, 0); near(last.width, 0);
  for (let i = 1; i <= 100; i++) {
    const a = noseSection((i-1)/100, spec), b = noseSection(i/100, spec);
    assert.ok(Object.values(b).every(Number.isFinite));
    assert.ok(b.top >= 0 && b.width <= a.width && b.top <= a.top);
  }
}
assert.ok(noseSection(0.65, dreamliner).top > noseSection(0.65, a350).top);
assert.ok(noseSection(1, dreamliner).center > noseSection(1, standard).center);
assert.ok(noseSection(1, a350).center < noseSection(1, standard).center);
for (const [tip, span] of [["raked", 60.1], ["curved", 64.75], ["sharklet", 35.8],
  ["blended", 35.8], ["winglet", 64.4], ["scimitar", 35.8], ["fence", 34.1]]) {
  const z = span / 2 - tipReach(tip, span);
  const branches = wingtipStations({ tip, span }, { x: 0, y: 0, z }, 1.5, 0.08);
  assert.ok(branches.length > 0, tip);
  for (const stations of branches) {
    near(stations[0].z, z);
    assert.ok(stations.every(p => p.z <= span / 2 + 1e-8 && p.chord > 0));
    const right = wingtipMeshData(stations, 1), left = wingtipMeshData(stations, -1);
    assert.ok(right.positions.every(Number.isFinite) && left.positions.every(Number.isFinite));
    assert.ok(right.indices.every(i => i >= 0 && i < right.positions.length / 3));
    // Each side is a closed surface with each undirected edge shared by two triangles.
    for (const mesh of [right, left]) {
      const edges = new Map();
      for (let i = 0; i < mesh.indices.length; i += 3) for (let e = 0; e < 3; e++) {
        const a = mesh.indices[i + e], b = mesh.indices[i + (e + 1) % 3];
        const key = [Math.min(a, b), Math.max(a, b)].join(":");
        edges.set(key, (edges.get(key) || 0) + 1);
      }
      assert.ok([...edges.values()].every(n => n === 2), tip + " open mesh");
      // Positive signed volume confirms outward winding on the mirrored side.
      let volume = 0;
      const v = mesh.positions;
      for (let i = 0; i < mesh.indices.length; i += 3) {
        const [a,b,c] = mesh.indices.slice(i,i+3).map(k=>k*3);
        volume += v[a]*(v[b+1]*v[c+2]-v[b+2]*v[c+1])
          + v[a+1]*(v[b+2]*v[c]-v[b]*v[c+2])
          + v[a+2]*(v[b]*v[c+1]-v[b+1]*v[c]);
      }
      assert.ok(volume > 0, tip + " inverted mesh");
    }
  }
  if (tip === "scimitar") {
    assert.equal(branches.length, 2);
    assert.ok(branches[0].at(-1).y > 0 && branches[1].at(-1).y < 0);
  }
  if (tip === "curved") assert.ok(branches[0].length >= 5);
}
assert.deepEqual(wingtipStations({tip: "raked", span: 60.1}, {x: 0,y: 0,z:30.284}, 1.59, 0.176, true), []);
assert.ok(wingtipStations({tip: "raked", span: 60.1}, {x:0,y:0,z:27},1.5,0.08,true).length);
const max = wingtipStations({tip:"scimitar",span:35.8},{x:0,y:0,z:17.23},1.6,0.11,true);
assert.ok(max[0].at(-1).z <= 17.9);
assert.deepEqual(measuredWingTip([[2,0,9.9, 0,0,10, 1,1,-10, -1,1,-9.95]], 1),
  {x:2,y:0,z:10,chord:2});
assert.deepEqual(measuredWingTip([[2,0,9.9, 0,0,10, 1,1,-10, -1,1,-9.95]], -1),
  {x:1,y:1,z:10,chord:2});
assert.equal(measuredWingTip([[2,0,9]], -1), null);
assert.equal(nacelleVerticalScale({flatEngine:true}), 0.85);
assert.equal(nacelleVerticalScale({flatEngine:true,nacelleFlatten:0.96}), 0.96);
assert.equal(nacelleVerticalScale({}), 1);
// Test the real bundled aircraft files, including both metadata formats.
function importedTip(type) {
  const meta = JSON.parse(readFileSync(new URL("../public/models/" + type + ".json", import.meta.url), "utf8"));
  const data = readFileSync(new URL("../public/models/" + type + ".bin", import.meta.url));
  const arrays = meta.parts.filter(p => p.role === "wing").map(p =>
    Array.from({length:p.count*3}, (_,i) => meta.version >= 2
      ? data.readInt16LE(p.position + i*2) * meta.scale : data.readFloatLE(p.position + i*4)));
  return { meta, arrays };
}
for (const side of [-1,1]) {
  const {meta, arrays} = importedTip("B789");
  const base = measuredWingTip(arrays, side);
  assert.ok(base.z > 30 && base.z < 30.5);
  assert.equal(wingtipStations({tip:"raked",span:60.1},base,base.chord,meta.wing.dihedral,true).length,0);
  const max = importedTip("B38M"), spec = {tip:"scimitar",span:35.8};
  const outer = measuredWingTip(max.arrays,side);
  const root = wingletAttachment(spec,outer,max.meta.wing);
  assert.ok(root.chord > 1 && root.z < outer.z);
  const tips = wingtipStations(spec,root,root.chord,max.meta.wing.dihedral,true);
  near(tips[0].at(-1).z, spec.span/2);
  assert.ok(tips[0].at(-1).z > outer.z);
}
for (const type of ["A359","A20N"]) {
  const {meta,arrays} = importedTip(type);
  assert.ok(meta.parts.some(p=>p.role==="winglet"));
  assert.ok(measuredWingTip(arrays,1).z > 16);
}
const source = readFileSync(new URL("../public/js/aircraft.js", import.meta.url), "utf8");
assert.ok(source.includes("f.hasWinglet ? [] : wingtipStations"));
assert.ok(source.includes("w.navTips.sort("));
assert.ok(source.includes("const nose = noseSection(u, s)"));
assert.ok(source.includes("nacelleVerticalScale(s)"));
console.log("Aircraft geometry regression checks passed");
