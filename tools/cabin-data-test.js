// Checks the facts behind "Know more" and that every seat it promises is drawn.
import assert from "node:assert/strict";
import { allData, cabinFor, factsFor, cockpitFacts, CLASS_NAMES } from "../public/js/cabin-data.js";
import fs from "node:fs";
const sum = (ab) => ab.split("-").map(Number).reduce((a, b) => a + b, 0);
for (const [k, v] of [...Object.entries(allData.BY_AIRLINE).map(([k, v]) => [k, v.seats]), ...Object.entries(allData.TYPICAL)]) for (const s of v) {
  assert.ok(CLASS_NAMES[s.k] && s.n > 0 && sum(s.ab) >= 2 && sum(s.ab) <= 10, `${k}: bad cabin ${JSON.stringify(s)}`);
}
const total = (t, code) => cabinFor(t, { code }).total;
assert.equal(total("A20N", "IGO"), 186); assert.equal(total("A20N", "AIC"), 164); assert.equal(total("A359", "AIC"), 316); assert.equal(total("A388", "SIA"), 471); assert.equal(total("B789", "RXI"), 290); assert.equal(total("E75L", "SDG"), 76);
assert.equal(cabinFor("A20N", { code: "IGO" }).source, "airline"); assert.equal(cabinFor("A20N", { code: "ZZZ" }).source, "typical");
assert.equal(cabinFor("B77F", { code: "QTR" }).kind, "cargo"); assert.equal(cabinFor("B752", { code: "BDA" }).kind, "cargo"); assert.equal(cabinFor("GLF6", null).kind, "private");
const types = JSON.parse(fs.readFileSync(new URL("../public/models/index.json", import.meta.url))).types;
for (const t of [...types, "ZZZZ", ""]) {
  const f = factsFor(t, null, { tip: "none", eng: 2 }), c = cockpitFacts(t);
  assert.ok(f.engines.every((e) => e?.name && e.note) && f.tip.name && f.pax.good.length && f.pax.bad.length && f.airline.good.length && f.airline.bad.length && c.text && c.label, `missing facts for ${t}`);
}
assert.equal(cockpitFacts("A320").control, "stick"); assert.equal(cockpitFacts("B738").control, "yoke"); assert.equal(cockpitFacts("E75L").control, "horn");
console.log(`cabin data: ${Object.keys(allData.BY_AIRLINE).length} airline layouts, ${types.length} types OK`);
