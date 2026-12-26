// Flight identity matching across published flight legs and live ADS-B aircraft.
// Callsigns identify a leg; ICAO hex and registration identify the airframe.
export const normalizeAircraftIdentifier = (value) => String(value || "").trim().toUpperCase().replace(/[\s-]+/g, "");

export function sameAircraftIdentity(a, b) {
  if (!a || !b) return false;
  const aHex = normalizeAircraftIdentifier(a.hex), bHex = normalizeAircraftIdentifier(b.hex);
  const aReg = normalizeAircraftIdentifier(a.reg || a.r), bReg = normalizeAircraftIdentifier(b.reg || b.r);
  return !!((aHex && bHex && aHex === bHex) || (aReg && bReg && aReg === bReg));
}

const normalizeFlightCallsign = (value) => normalizeAircraftIdentifier(value)
  .replace(/^([A-Z]{3})0+(\d+[A-Z]?)$/, "$1$2");

export function flightRecordMatchesAircraft(record, aircraft, hex) {
  if (!record || !aircraft) return false;
  if (sameAircraftIdentity(record, { ...aircraft, hex: aircraft.hex || hex })) return true;
  const callsigns = [record.cs, record.num, record.label].map(normalizeFlightCallsign).filter(Boolean);
  const liveCallsigns = [aircraft.flight, aircraft.flightNumber, aircraft.flightLabel]
    .map(normalizeFlightCallsign).filter(Boolean);
  return liveCallsigns.some((callsign) => callsigns.includes(callsign));
}

// A tracked aircraft can have a verified registration in the browser registry
// or a commercial flight number from FR24 even when its ADS-B record is sparse.
// Use those aliases when deciding whether a board-only stand-in is redundant.
export function flightRecordMatchesLiveAircraft(record, plane, rememberedRegistration = null) {
  if (!record || !plane) return false;
  const aircraft = plane.ac && typeof plane.ac === "object" ? plane.ac : plane;
  const hex = plane.hex || aircraft.hex;
  const fr24 = plane.fr24 || {};
  return flightRecordMatchesAircraft(record, {
    ...aircraft,
    r: aircraft.r || aircraft.reg || rememberedRegistration || fr24.reg || null,
    flightNumber: fr24.flight || aircraft.flightNumber || null,
  }, hex);
}


// Return every distinct board record for this airframe. Callsigns identify a
// flight leg; registration and ICAO hex identify the physical aircraft.
// Keeping all candidates prevents a callsign hit on the wrong leg from hiding
// the matching arrival/departure record found by registration.
export function collectFlightMatches(board, aircraft) {
  if (!board || !aircraft) return [];
  const candidates = [];
  const seen = new Set();
  const add = (records) => {
    for (const record of records || []) {
      const key = [record.dir, normalizeAircraftIdentifier(record.hex), normalizeAircraftIdentifier(record.reg), normalizeAircraftIdentifier(record.cs), normalizeAircraftIdentifier(record.num), record.time || ""].join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(record);
    }
  };
  const callsign = normalizeAircraftIdentifier(aircraft.flight);
  if (callsign) add(board.byCs?.get(callsign));
  const hex = normalizeAircraftIdentifier(aircraft.hex);
  if (hex) add(board.byHex?.get(hex.toLowerCase()) || board.byHex?.get(hex));
  const registration = normalizeAircraftIdentifier(aircraft.r || aircraft.reg);
  if (registration) add(board.byReg?.get(registration));
  return candidates;
}

// Last resort for a landing plane whose radio call-sign (e.g. "AIC1LE") tells us the
// airline but not the flight number, when no lookup knows it either: take the airport
// board's arrivals for the same airline and aircraft type due about now, and link them
// only when that leaves exactly one flight for the plane and one plane for the flight.
//   planes:  [{ id, cs, reg, type, eta, origin }]
//   records: [{ key, num, reg, type, time, origin }]  (not already linked to a plane)
export const GUESS_WINDOW_MS = 25 * 60e3;
export function guessArrivals(planes, records) {
  const fits = new Map();
  for (const p of planes) {
    const cs = normalizeAircraftIdentifier(p.cs), m = cs.match(/^([A-Z]{3})(\d[A-Z0-9]*)$/);
    // An all-number call-sign normally IS the flight number: if that isn't on the board, don't guess.
    if (!m || /^\d+$/.test(m[2]) || !p.type) continue;
    const reg = normalizeAircraftIdentifier(p.reg);
    fits.set(p.id, records.filter((r) => {
      const other = normalizeAircraftIdentifier(r.reg);
      return String(r.num || "").slice(0, 3) === m[1] && /^\d/.test(String(r.num || "").slice(3))
        && Math.abs(r.time - p.eta) <= GUESS_WINDOW_MS
        && r.type === p.type
        && !(reg && other && reg !== other)
        && !(p.origin && r.origin && p.origin !== r.origin);
    }));
  }
  const out = new Map();
  for (const [id, list] of fits) {
    if (list.length !== 1) continue;
    const rivals = [...fits.values()].filter((l) => l.some((r) => r.key === list[0].key)).length;
    if (rivals === 1) out.set(id, list[0].key);
  }
  return out;
}

// A lightweight, per-browser aircraft registry. It preserves verified tail
// identity and observed flight-leg history across reloads without pretending
// that browser-local history is a shared authoritative database.
export class AircraftRegistry {
  constructor(storageKey = "tiny-bom-aircraft-registry-v1", storage = null) {
    this.storageKey = storageKey;
    this.storage = storage;
    this.records = new Map();
    this.lastPersistedAt = 0;
    try {
      if (!this.storage) this.storage = globalThis.localStorage;
      const saved = JSON.parse(this.storage?.getItem(this.storageKey) || "[]");
      for (const record of saved) {
        const key = normalizeAircraftIdentifier(record.hex) || normalizeAircraftIdentifier(record.registration);
        if (key) this.records.set(key, record);
      }
    } catch {}
  }

  observe(aircraft, observedAt = Date.now()) {
    if (!aircraft) return null;
    const hex = normalizeAircraftIdentifier(aircraft.hex);
    const registration = normalizeAircraftIdentifier(aircraft.r || aircraft.reg);
    const key = hex || registration;
    if (!key) return null;
    let record = this.records.get(key);
    if (!record) record = { hex: aircraft.hex || null, registration: aircraft.r || aircraft.reg || null, type: aircraft.t || null, operator: aircraft.flight ? aircraft.flight.slice(0, 3) : null, firstSeen: observedAt, lastSeen: observedAt, flights: [] };
    const previousFlight = record.flights.at(-1)?.callsign;
    const callsign = String(aircraft.flight || "").trim().toUpperCase() || null;
    const changed = !this.records.has(key) ||
      (registration && normalizeAircraftIdentifier(record.registration) !== registration) ||
      (callsign && callsign !== previousFlight) ||
      observedAt - (record.lastPersistedAt || 0) >= 60000;
    if (registration) record.registration = aircraft.r || aircraft.reg;
    if (aircraft.t) record.type = aircraft.t;
    if (callsign) {
      record.operator = callsign.slice(0, 3);
      if (callsign !== previousFlight) {
        record.flights.push({ callsign, firstSeen: observedAt, lastSeen: observedAt });
        if (record.flights.length > 30) record.flights.shift();
      } else if (record.flights.length) record.flights[record.flights.length - 1].lastSeen = observedAt;
    }
    record.lastSeen = observedAt;
    record.lastPersistedAt = record.lastPersistedAt || 0;
    this.records.set(key, record);
    while (this.records.size > 500) this.records.delete(this.records.keys().next().value);
    if (changed) this.persist(observedAt);
    return record;
  }

  get(hexOrRegistration) {
    const key = normalizeAircraftIdentifier(hexOrRegistration);
    return this.records.get(key) || null;
  }

  persist(now = Date.now()) {
    try {
      this.storage?.setItem(this.storageKey, JSON.stringify([...this.records.values()]));
      this.lastPersistedAt = now;
      for (const record of this.records.values()) record.lastPersistedAt = now;
    } catch {}
  }
}

// Airlines usually number a return leg one away from the inbound one
// (LH 766 in, LH 767 out; BA 139 in, BA 138 out). When the board gives no
// registration for a departure, that pairing is the best link between legs.
const splitFlightNumber = (v) => {
  const m = String(v || "").toUpperCase().replace(/\s+/g, "").match(/^([A-Z0-9]{2,3}?)(\d{1,4})[A-Z]?$/);
  return m ? { airline: m[1], n: Number(m[2]) } : null;
};
export function pairedReturnLeg(arr, dep) {
  if (!arr || !dep || arr.dir !== "arr" || dep.dir !== "dep") return false;
  const a = splitFlightNumber(arr.num || arr.cs), d = splitFlightNumber(dep.num || dep.cs);
  if (!a || !d || a.airline !== d.airline || Math.abs(a.n - d.n) !== 1) return false;
  const gap = (dep.time || 0) - (arr.time || 0);
  return gap > 20 * 60e3 && gap < 8 * 3600e3;
}

// Has an arrival on the board really landed? The board is only re-read every few
// hours, so an "expected" time that has passed proves nothing: the flight may be late.
//   heardAt      when this aircraft was last heard flying (or null)
//   heardAlt     how high it was then, in feet
//   boardReadAt  when the board was read: any time later than that is a forecast
//   coveredSince from when our own recordings would have caught it flying
export function arrivalHasLanded(rec, { now, heardAt = null, heardAlt = null, boardReadAt = Infinity, coveredSince = Infinity }) {
  if (!rec?.time) return false;
  if ((rec.runwayTime && rec.runwayTime <= boardReadAt) || /landed|arrived/i.test(rec.status || "")) return now - rec.time >= 5 * 60e3;
  // Still in the air. One last heard high up is probably circling out of earshot.
  const quiet = heardAlt > 3500 ? 20 * 60e3 : 4 * 60e3;
  if (heardAt && heardAt <= now && now - heardAt < quiet) return false;
  if (!(rec.hex || rec.reg)) return now - rec.time >= 20 * 60e3; // can't be checked: allow for a short delay
  if (heardAt && heardAt >= rec.time - 60 * 60e3) return true; // heard coming in, now quiet
  if (rec.time - 45 * 60e3 >= coveredSince) return false; // we'd have heard it: not here yet
  return now - rec.time >= 5 * 60e3;
}
