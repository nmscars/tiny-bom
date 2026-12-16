import assert from "node:assert/strict";
import { AircraftRegistry, collectFlightMatches, flightRecordMatchesAircraft, sameAircraftIdentity } from "../public/js/flight-identity.js";

assert.equal(sameAircraftIdentity({ hex: "4ca87c", r: "9V-SKT" }, { hex: "4CA87C", r: "9V-SKT" }), true);
assert.equal(sameAircraftIdentity({ r: "9V-SKT" }, { r: "9v skt" }), true);
assert.equal(sameAircraftIdentity({ hex: "4ca87c" }, { hex: "4ca87d" }), false);
assert.equal(sameAircraftIdentity({ r: "9V-SKT" }, { r: "9V-SKU" }), false);

const inbound = { dir: "arr", label: "SQ 424", cs: "SIA424", reg: "9V-SKT" };
const outboundLive = { flight: "SIA423", r: "9V-SKT" };
assert.equal(flightRecordMatchesAircraft(inbound, outboundLive, "abc123"), true,
  "same tail must link an inbound flight to its next outbound callsign");
assert.equal(flightRecordMatchesAircraft({ cs: "SIA423" }, { flight: "SIA423" }, "abc123"), true);
assert.equal(flightRecordMatchesAircraft({ cs: "SIA424" }, { flight: "SIA423" }, "abc123"), false);
console.log("Flight identity audit passed: callsigns identify legs; registration and ICAO hex link airframes.");

const inboundRecord = { dir: "arr", hex: "abc123", reg: "9V-SKT", cs: "SIA424", num: "SIA424", label: "SQ 424", time: 100 };
const outboundRecord = { dir: "dep", hex: "abc123", reg: "9V-SKT", cs: "SIA423", num: "SIA423", label: "SQ 423", time: 200 };
const board = {
  byCs: new Map([["SIA424", [inboundRecord]]]),
  byHex: new Map([["abc123", [inboundRecord, outboundRecord]]]),
  byReg: new Map([["9VSKT", [inboundRecord, outboundRecord]]]),
};
const matches = collectFlightMatches(board, { hex: "abc123", r: "9V-SKT", flight: "SIA424" });
assert.equal(matches.length, 2, "callsign and airframe indexes should be combined and deduplicated");
assert.equal(matches.some((record) => record.dir === "dep" && record.label === "SQ 423"), true,
  "a callsign match must not hide the next leg found by registration");

const storageData = new Map();
const fakeStorage = {
  getItem: (key) => storageData.get(key) || null,
  setItem: (key, value) => storageData.set(key, value),
};
const registry = new AircraftRegistry("test-registry", fakeStorage);
registry.observe({ hex: "abc123", r: "9V-SKT", t: "A359", flight: "SIA424" }, 1000);
registry.observe({ hex: "abc123", r: "9V-SKT", t: "A359", flight: "SIA423" }, 2000);
assert.equal(registry.get("abc123").registration, "9V-SKT");
assert.deepEqual(registry.get("abc123").flights.map((leg) => leg.callsign), ["SIA424", "SIA423"]);
const restored = new AircraftRegistry("test-registry", fakeStorage);
assert.equal(restored.get("abc123").registration, "9V-SKT", "registry identity should survive reload");
assert.equal(restored.get("abc123").flights.length, 2, "flight-leg history should survive reload");
