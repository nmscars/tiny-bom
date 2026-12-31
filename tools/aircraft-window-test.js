import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../public/js/aircraft.js", import.meta.url), "utf8");
assert.match(src, /if \(!\(liv\.freighter \|\| \/\^\(A21F\|B77F\|B763F\|B744F\|B748F\)/, "Procedural freighters must not receive passenger window rows");
assert.match(src, /const rows = freighter \? \[\] :/, "Imported freighters must not receive passenger window rows");
for (const family of ["widebody", "regional", "standard"]) {
  assert.ok(src.includes('"' + family + '"'), "Missing window family " + family);
}
assert.ok(src.includes('winTex.get(windowFamily).clone()'), "Window texture cache must be keyed by aircraft family");
console.log("Aircraft window-family and freighter checks passed");
