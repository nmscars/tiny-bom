import assert from "node:assert/strict";
import { describeWeatherFreshness } from "../public/js/weather-freshness.js";

const now = 1_800_000_000_000;
let result = describeWeatherFreshness({ obsTime: now - 25_000 }, now);
assert.equal(result.stale, false);
assert.equal(result.label, "just observed");

result = describeWeatherFreshness({ obsTime: now - 25 * 60_000 }, now);
assert.equal(result.stale, false);
assert.equal(result.label, "25m ago");

result = describeWeatherFreshness({ obsTime: now - 2 * 60 * 60_000 - 5 * 60_000 }, now);
assert.equal(result.stale, true);
assert.equal(result.label, "2h 5m ago");

result = describeWeatherFreshness({}, now);
assert.equal(result.stale, true);
assert.equal(result.ageMs, null);
assert.equal(result.label, "observation time unavailable");
console.log("Weather freshness tests passed");
