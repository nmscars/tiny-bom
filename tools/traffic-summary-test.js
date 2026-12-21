import assert from "node:assert/strict";
import { summarizeTraffic, TRAFFIC_CATEGORIES } from "../public/js/traffic-summary.js";
const planes = [{ category: "arr" }, { category: "arr" }, { category: "dep" }, { category: "ground" }, { category: "other" }, { category: "unknown" }];
assert.deepEqual(TRAFFIC_CATEGORIES, ["arr", "dep", "ground", "other"]);
assert.deepEqual(summarizeTraffic(planes), { arr: 2, dep: 1, ground: 1, other: 1, total: 5 });
assert.deepEqual(summarizeTraffic([]), { arr: 0, dep: 0, ground: 0, other: 0, total: 0 });
assert.deepEqual(summarizeTraffic(planes, (p) => p.category), summarizeTraffic(planes));
console.log("Traffic summary tests passed.");
