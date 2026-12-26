import assert from "node:assert/strict";
import { AircraftRegistry, collectFlightMatches, flightRecordMatchesAircraft, flightRecordMatchesLiveAircraft, sameAircraftIdentity } from "../public/js/flight-identity.js";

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
assert.equal(flightRecordMatchesAircraft({ cs: "AHY59" }, { flight: "AHY059" }, "abc123"), true,
  "callsign matching should tolerate carrier-added leading zeroes");
assert.equal(flightRecordMatchesAircraft({ label: "J2 59" }, { flightNumber: "J259" }, "abc123"), true,
  "the published flight label should match an FR24 marketed flight number");
const sparseLivePlane = {
  hex: "abc123",
  ac: { hex: "abc123", flight: "OTHER59" },
  fr24: { flight: "J259" },
};
const boardArrival = { dir: "arr", reg: "4K-AZ84", label: "J2 59", cs: null, num: null };
assert.equal(flightRecordMatchesLiveAircraft(boardArrival, sparseLivePlane, "4K-AZ84"), true,
  "a remembered registration must link a live plane to a board record when ADS-B omits its tail");
assert.equal(flightRecordMatchesLiveAircraft(
  { dir: "arr", label: "J2 59", cs: null, num: null },
  sparseLivePlane,
), true, "an FR24 flight-number alias should suppress a duplicate board stand-in");
assert.equal(flightRecordMatchesLiveAircraft(
  { dir: "arr", label: "J2 60", cs: null, num: null },
  sparseLivePlane,
), false, "different marketed flight numbers must remain distinct");

console.log("Flight identity audit passed: callsigns, FR24 flight aliases, remembered registrations and ICAO hex link live aircraft to board legs.");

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

// AI 2478 broadcast as "AIC1LE", and the airport board gave no registration.
{
  const { flightRecordMatchesLiveAircraft: matchesLive } = await import("../public/js/flight-identity.js");
  const record = { dir: "arr", hex: null, reg: null, cs: null, num: "AIC2478", label: "AI 2478" };
  const plane = { hex: "801625", ac: { flight: "AIC1LE", r: "VT-RTT" }, fr24: { flight: "AI2478" } };
  assert.equal(matchesLive(record, plane), true, "a looked-up flight number should link a plane to its board row");
  assert.equal(matchesLive({ ...record, num: "AIC2790", label: "AI 2790" }, plane), false, "other Air India flights must not match");
}

// Linking a landing plane by elimination: only when exactly one flight fits.
{
  const { guessArrivals } = await import("../public/js/flight-identity.js");
  const now = 1e12, min = 60e3;
  const plane = { id: "a", cs: "AIC1LE", reg: "VT-RTT", type: "A20N", eta: now, origin: null };
  const rec = (num, o = {}) => ({ key: num, num, reg: null, type: "A20N", time: now + 5 * min, origin: "VOGO", ...o });
  const got = (p, r) => guessArrivals(p, r).get("a");
  assert.equal(got([plane], [rec("AIC2478"), rec("IGO100")]), "AIC2478", "the only Air India A320neo due now");
  assert.equal(got([plane], [rec("AIC2478"), rec("AIC2594")]), undefined, "two possible flights: say nothing");
  assert.equal(got([plane, { ...plane, id: "b", cs: "AIC7XY" }], [rec("AIC2478")]), undefined, "two possible planes: say nothing");
  assert.equal(got([plane], [rec("AIC2478", { type: "A21N" })]), undefined, "wrong aircraft type");
  assert.equal(got([plane], [rec("AIC2478", { reg: "VT-XYZ" })]), undefined, "board names another aircraft");
  assert.equal(got([plane], [rec("AIC2478", { time: now + 40 * min })]), undefined, "not due about now");
  assert.equal(got([{ ...plane, origin: "VIDP" }], [rec("AIC2478")]), undefined, "known to come from elsewhere");
  assert.equal(got([{ ...plane, cs: "AIC999" }], [rec("AIC2478")]), undefined, "a plain number is already a flight number");
}

{
  const { arrivalHasLanded } = await import("../public/js/flight-identity.js");
  const M = 60e3, now = 1e12, base = { now, coveredSince: now - 170 * M };
  const f = (min, extra = {}) => ({ hex: "abc", status: "Expected", time: now - min * M, ...extra });
  const is = (got, want, why) => { if (got !== want) throw new Error("arrivalHasLanded: " + why); };
  is(arrivalHasLanded(f(6), base), false, "expected time passed but never heard: not here yet");
  is(arrivalHasLanded(f(6), { ...base, heardAt: now - 1 * M }), false, "still flying");
  is(arrivalHasLanded(f(6), { ...base, heardAt: now - 8 * M }), true, "heard coming in, now quiet");
  is(arrivalHasLanded(f(6, { status: "Arrived" }), base), true, "board says arrived");
  is(arrivalHasLanded(f(200), base), true, "landed before our recordings begin");
  is(arrivalHasLanded(f(12, { hex: null }), base), false, "unknown aircraft waits a little");
  is(arrivalHasLanded(f(25, { hex: null }), base), true, "unknown aircraft after a while");
  is(arrivalHasLanded(f(6), { now }), true, "no recordings: trust the board");
  is(arrivalHasLanded(f(6), { ...base, heardAt: now - 8 * M, heardAlt: 8000 }), false, "last heard high up: circling");
  is(arrivalHasLanded(f(6, { runwayTime: now - 6 * M }), { ...base, boardReadAt: now - 60 * M }), false, "forecast runway time is no proof");
  is(arrivalHasLanded(f(-10, { status: "Arrived" }), base), false, "future time");
}
