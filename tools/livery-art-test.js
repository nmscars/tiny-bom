// node --import ./tools/lib/three-loader.mjs tools/livery-art-test.js
import assert from "node:assert/strict";
import { buildAircraft } from "../public/js/aircraft.js";

// Record canvas commands from real materials without requiring WebGL.
globalThis.document = { createElement() {
  const ops = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({
    measureText: () => ({ width: 94 }),
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w*h*4) }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w*h*4) })
  }, { get: (obj, key) => obj[key] ?? ((...args) => ops.push([key, ...args])) });
  return { ops, getContext: () => ctx };
} };

for (const [code, t] of Object.entries({IGO:"A20N", AIC:"A359", KLM:"B789", BAW:"B77W", DLH:"B748"})) {
  const { group } = buildAircraft({ t }, { code });
  const fins = group.children.find(o => o.userData.part === "tail" && Array.isArray(o.material)).material;
  const titles = group.children.map(o => o.material?.map?.image)
    .filter(cv => cv?.width === 1024 && cv.height > 150);
  assert.equal(titles.length, 2, code);
  assert.notDeepEqual(titles[0].ops[1], titles[1].ops[1], code);
  const mirrored = titles.filter(cv => cv.ops[1][0] === "translate" && cv.ops[1][1] === 1024 && cv.ops[2][1] === -1);
  assert.equal(mirrored.length, 1, code);
  for (const m of fins.slice(0, 2)) {
    const ops = m.map.image.ops;
    if (code === "BAW") {
      assert.ok(!ops.some(([op]) => op === "putImageData"));
      assert.ok(ops.filter(([op]) => op === "bezierCurveTo").length >= 6);
    }
    if (code === "KLM") {
      assert.equal(ops.filter(([op]) => op === "arc").length, 4);
      assert.equal(ops.filter(([op, word]) => op === "fillText" && word === "KLM").length, 1);
    }
    if (code === "DLH") assert.equal(ops.filter(([op]) => op === "arc").length, 1);
  }
}
for (const [code, liveryVariant] of [["AIC","heritage"], ["KLM","classic"], ["BAW","world-tail"], ["DLH","retro"]]) {
  assert.ok(buildAircraft({t:"B789", liveryVariant}, {code}).group);
}
console.log("Five two-sided livery textures and four alternate schemes passed");
