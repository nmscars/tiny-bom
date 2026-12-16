// Flight identity matching across published flight legs and live ADS-B aircraft.
// Callsigns identify a leg; ICAO hex and registration identify the airframe.
const norm = (value) => String(value || "").trim().toUpperCase().replace(/[\\s-]+/g, "");

export function sameAircraftIdentity(a, b) {
  if (!a || !b) return false;
  const aHex = norm(a.hex), bHex = norm(b.hex);
  const aReg = norm(a.reg || a.r), bReg = norm(b.reg || b.r);
  return !!((aHex && bHex && aHex === bHex) || (aReg && bReg && aReg === bReg));
}

export function flightRecordMatchesAircraft(record, aircraft, hex) {
  if (!record || !aircraft) return false;
  if (sameAircraftIdentity(record, { ...aircraft, hex: aircraft.hex || hex })) return true;
  const callsigns = [record.cs, record.num].map(norm).filter(Boolean);
  const liveCallsign = norm(aircraft.flight);
  return !!(liveCallsign && callsigns.includes(liveCallsign));
}
