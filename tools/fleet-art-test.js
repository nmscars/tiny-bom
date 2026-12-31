// node --import ./tools/lib/three-loader.mjs tools/fleet-art-test.js
import assert from "node:assert/strict";
import { LIVERIES, LIVERY_VARIANTS, buildAircraft } from "../public/js/aircraft.js";
import { drawFleetFin } from "../public/js/fleet-art.js";

// Run the actual material builders, recording commands instead of rasterizing.
globalThis.Path2D = class {};
globalThis.document = { createElement() {
  const ops = [];
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({
    measureText: word => ({ width: word.length * 71 }),
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    createImageData: (w,h) => ({ data: new Uint8ClampedArray(w*h*4) })
  }, { get: (obj,key) => obj[key] ?? ((...args) => {
    for (const arg of args) if (typeof arg === "number") assert.ok(Number.isFinite(arg), key);
    if (ops.length < 128) ops.push([key, ...args]);
  }) });
  return { ops, getContext: () => ctx };
} };

let custom = 0;
for (const [code, liv] of Object.entries(LIVERIES)) {
  assert.ok(liv.title.len > 0 && liv.title.len + liv.title.fromNose < .6, code);
  if (liv.fin.art) {
    assert.equal(liv.fin.art, code);
    assert.ok(drawFleetFin(document.createElement().getContext(), code), code);
    custom++;
  }
  const {group} = buildAircraft({t:"B738",r:"VT-XYZ"}, {code});
  const tail = group.children.find(o => o.userData.part === "tail" && Array.isArray(o.material));
  for (const m of tail.material.slice(0,2)) {
    const ops = m.map.image.ops;
    assert.ok(ops.some(([key]) => ["fill","stroke","fillText"].includes(key)) ||
      ops.filter(([key]) => key === "fillRect").length >= 3, code + " blank tail");
  }
  const titles = group.children.map(o => o.material?.map?.image)
    .filter(cv => cv?.width === 1024 && cv.height === liv.title.h);
  assert.equal(titles.length, 2, code);
  assert.equal(titles.filter(cv => cv.ops[1][0] === "translate" && cv.ops[1][1] === 1024).length, 1, code);
  for (const cv of titles) assert.ok(cv.ops.some(([op]) => op === "fillText" || op === "stroke"), code);
}
for(const key of Object.keys(LIVERY_VARIANTS)) {
  const [code,liveryVariant] = key.split(":");
  assert.ok(buildAircraft({t:"B738",liveryVariant},{code}).group, key);
}
console.log(Object.keys(LIVERIES).length, "standard schemes,", custom, "custom fins and",
  Object.keys(LIVERY_VARIANTS).length, "alternates passed");
