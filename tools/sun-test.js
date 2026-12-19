import assert from "node:assert/strict";
// weather.js imports three; load only the pure function source
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../public/js/weather.js", import.meta.url), "utf8");
const code = src.slice(src.indexOf("export function sunElevation")).replace(/export /g, "");
const { sunElevation, isDarkInMumbai } = new Function(code + "; return { sunElevation, isDarkInMumbai };")();
const ist = (s) => Date.parse(s + "+05:30");
assert.ok(sunElevation(ist("2026-12-19T12:30:00")) > 40, "midday sun high");
assert.ok(isDarkInMumbai(ist("2026-12-19T22:00:00")), "10 pm dark");
assert.ok(!isDarkInMumbai(ist("2026-12-19T09:00:00")), "9 am light");
assert.ok(!isDarkInMumbai(ist("2026-12-19T18:05:00")), "just after a winter sunset (~6:05 pm) still dusk");
assert.ok(isDarkInMumbai(ist("2026-12-19T18:45:00")), "6:45 pm dark");
assert.ok(isDarkInMumbai(ist("2026-06-21T05:40:00")), "pre-dawn in June");
assert.ok(!isDarkInMumbai(ist("2026-06-21T06:30:00")), "June morning light");
console.log("sun ok");
