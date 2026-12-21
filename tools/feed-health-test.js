import assert from "node:assert/strict";
import { describeFeedHealth } from "../public/js/feed-health.js";

const now = 1_800_000_000_000;
let health = describeFeedHealth({ now, source: "adsb.lol+adsb.fi", sources: { "adsb.lol": 24, "adsb.fi": 18, OpenSky: "off" } }, now + 5_000);
assert.equal(health.level, "fresh");
assert.equal(health.ageLabel, "5s ago");
assert.equal(health.statusLabel, "Live");
assert.deepEqual(health.sourceNames, ["adsb.lol", "adsb.fi"]);
assert.deepEqual(health.sourceDetails, ["adsb.lol: 24 aircraft", "adsb.fi: 18 aircraft", "OpenSky: off"]);

health = describeFeedHealth({ now }, now + 30_000);
assert.equal(health.level, "delayed");
assert.equal(health.statusLabel, "Delayed");

health = describeFeedHealth({ now }, now + 61_000);
assert.equal(health.level, "stale");
assert.equal(health.statusLabel, "Stale data");

health = describeFeedHealth({}, now);
assert.equal(health.level, "unknown");
assert.equal(health.ageMs, null);
assert.equal(health.ageLabel, "timestamp unavailable");
console.log("Feed health tests passed");

const { describeFeedFailure } = await import("../public/js/feed-health.js");
assert.deepEqual(describeFeedFailure(0, now), { level: "connecting", ageSeconds: null, statusLabel: "Connecting…" });
assert.deepEqual(describeFeedFailure(now - 8_000, now), { level: "retrying", ageSeconds: 8, statusLabel: "Feed hiccup · retrying" });
assert.deepEqual(describeFeedFailure(now - 30_000, now), { level: "delayed", ageSeconds: 30, statusLabel: "Feed delayed" });
assert.deepEqual(describeFeedFailure(now - 61_000, now), { level: "stale", ageSeconds: 61, statusLabel: "Feed stale" });
console.log("Feed outage transparency tests passed");
