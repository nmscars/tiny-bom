import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../public/js/aircraft.js", import.meta.url), "utf8");
const check = (snippet, description) => assert.ok(source.includes(snippet), description);

// Aircraft types must not collapse to a single narrowbody silhouette.
for (const type of ["A20N", "A21N", "BCS1", "B38M", "B789", "B77W", "A359", "A388"]) {
  check(type + ":", "Missing calibrated type " + type);
}
check("B38M: { ...B737, L: 39.52", "737 MAX 8 length should remain distinct");
check("BCS1: { ...NB, L: 35.0", "A220-100 must retain its own fuselage length");
check("BCS3: { ...NB, L: 38.7", "A220-300 must retain its own fuselage length");
check("function aircraftPaint(map, surface", "Shared aircraft paint finish missing");
check("new THREE.MeshPhysicalMaterial({", "Physically based aircraft finish missing");
check("clearcoatRoughness:", "Paint clear coat should have its own roughness");
check('aircraftPaint(t.wingTex, "wing")', "Wing paint should use its own surface response");
check('aircraftPaint(t.paintTex)', "Fuselage paint should use the livery texture");
check('aircraftPaint(drawFin(liv, false), "fin")', "Left tail livery missing");
check('aircraftPaint(drawFin(liv, true), "fin")', "Right tail livery missing");
check("registrationTexture(registration", "Registration markings must remain visible");
check("function windowTexture(", "Cabin windows must remain present");
check("clearcoat: 0.8", "Cockpit glazing clear coat missing");
console.log("Aircraft visual regression checks passed");
