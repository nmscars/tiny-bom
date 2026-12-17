// Writes the site's aircraft size table (TYPE_SPECS in public/js/aircraft.js)
// to tools/blender/specs.json, so the Blender builder uses exactly the same sizes.
//   node tools/blender/export-specs.mjs
import { register } from "node:module";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const three = pathToFileURL(path.join(root, "public/vendor/three/")).href;
register("data:text/javascript," + encodeURIComponent(`
  export async function resolve(spec, ctx, next) {
    if (spec === "three") return { url: ${JSON.stringify(three)} + "three.module.js", shortCircuit: true };
    if (spec.startsWith("three/addons/")) return { url: ${JSON.stringify(three)} + "addons/" + spec.slice(13), shortCircuit: true };
    return next(spec, ctx);
  }`));
const { TYPE_SPECS } = await import(pathToFileURL(path.join(root, "public/js/aircraft.js")).href);
writeFileSync(path.join(root, "tools/blender/specs.json"), JSON.stringify(TYPE_SPECS, null, 1));
console.log(`wrote ${Object.keys(TYPE_SPECS).length} aircraft types`);
