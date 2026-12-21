import assert from "node:assert/strict";
import { describeGroundHold } from "../public/js/ground-hold.js";

assert.match(describeGroundHold("taxiway-reservation"), /right-of-way.*taxiway segment or junction/i);
assert.match(describeGroundHold("opposing-traffic"), /opposing traffic/i);
assert.match(describeGroundHold("aircraft-overlap"), /footprints overlap/i);
assert.match(describeGroundHold("aircraft-conflict"), /wingtip clearance/i);
assert.match(describeGroundHold("aircraft-conflict", 12.9, "AIQ123"), /AIQ123/);
assert.match(describeGroundHold("aircraft-conflict", 12.9, "AIQ123"), /about 12 seconds/);
assert.doesNotMatch(describeGroundHold("aircraft-conflict", 1), /Simulated wait/);
assert.equal(describeGroundHold("unknown"), null);
assert.equal(describeGroundHold(null), null);

console.log("Ground hold explanation tests passed");
