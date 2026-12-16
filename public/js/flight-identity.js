// Flight identity matching across published flight legs and live ADS-B aircraft.
// Callsigns identify a leg; ICAO hex and registration identify the airframe.
export const normalizeAircraftIdentifier = (value) => String(value || "").trim().toUpperCase().replace(/[\s-]+/g, "");

export function sameAircraftIdentity(a, b) {
  if (!a || !b) return false;
  const aHex = normalizeAircraftIdentifier(a.hex), bHex = normalizeAircraftIdentifier(b.hex);
  const aReg = normalizeAircraftIdentifier(a.reg || a.r), bReg = normalizeAircraftIdentifier(b.reg || b.r);
  return !!((aHex && bHex && aHex === bHex) || (aReg && bReg && aReg === bReg));
}

export function flightRecordMatchesAircraft(record, aircraft, hex) {
  if (!record || !aircraft) return false;
  if (sameAircraftIdentity(record, { ...aircraft, hex: aircraft.hex || hex })) return true;
  const callsigns = [record.cs, record.num].map(normalizeAircraftIdentifier).filter(Boolean);
  const liveCallsign = normalizeAircraftIdentifier(aircraft.flight);
  return !!(liveCallsign && callsigns.includes(liveCallsign));
}
