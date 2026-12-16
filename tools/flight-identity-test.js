import assert from "node:assert/strict";
import { flightRecordMatchesAircraft, sameAircraftIdentity } from "../public/js/flight-identity.js";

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
