import { pathToFileURL } from "node:url";
import { resolve as resolvePath, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolvePath(dirname(fileURLToPath(import.meta.url)), "../..");
const THREE = pathToFileURL(resolvePath(root, "public/vendor/three/three.module.js")).href;
export async function resolve(specifier, context, next) {
  if (specifier === "three") return { url: THREE, shortCircuit: true };
  return next(specifier, context);
}
