import assert from "node:assert/strict";
import { pairedReturnLeg } from "../public/js/flight-identity.js";

const H = 3600e3, t = 1797622000000;
const arr = (num, time = t) => ({ dir: "arr", num, time });
const dep = (num, time) => ({ dir: "dep", num, time });
assert.ok(pairedReturnLeg(arr("DLH766"), dep("DLH767", t + 2 * H)), "LH 766 in pairs with LH 767 out");
assert.ok(pairedReturnLeg(arr("BAW139"), dep("BAW138", t + 2 * H)), "BA 139 in pairs with BA 138 out");
assert.ok(pairedReturnLeg(arr("6E1904"), dep("6E1905", t + H)), "Numeric airline prefixes work");
assert.ok(!pairedReturnLeg(arr("DLH766"), dep("DLH768", t + 2 * H)), "Two numbers apart is a different flight");
assert.ok(!pairedReturnLeg(arr("DLH766"), dep("UAE767", t + 2 * H)), "Different airline");
assert.ok(!pairedReturnLeg(arr("DLH766"), dep("DLH767", t + 10 * 60e3)), "Too soon to be the same aircraft");
assert.ok(!pairedReturnLeg(arr("DLH766"), dep("DLH767", t - H)), "Departure before arrival");
console.log("Return-leg pairing audit passed.");
