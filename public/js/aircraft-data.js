// Describe only telemetry and identity fields present in the latest aircraft record.
export function describeAircraftData(ac = {}, fix = null, now = Date.now()) {
  const fields = [["callsign", ac.flight], ["registration", ac.r || ac.reg], ["aircraft type", ac.t], ["ICAO address", ac.hex]];
  const available = fields.filter(([, value]) => value != null && String(value).trim() !== "").map(([label]) => label);
  const seen = ac.seen_pos == null ? NaN : Number(ac.seen_pos);
  let age = null, source = "unavailable";
  if (Number.isFinite(seen) && seen >= 0) { age = Math.round(seen); source = "ADS-B report"; }
  else if (Number.isFinite(fix?.t) && fix.t > 0) { age = Math.max(0, Math.round((now - fix.t) / 1000)); source = "received by Tiny BOM"; }
  const positionLabel = age == null ? "position age not supplied" : age < 2 ? "under 2s ago (" + source + ")" : age + "s ago (" + source + ")";
  const identityLabel = available.length === 4 ? "callsign, registration, type and ICAO address available" : available.length ? available.length + "/4 identity fields: " + available.join(", ") : "identity fields unavailable";
  return { identityFields: available, positionAgeSeconds: age, positionAgeSource: source, positionLabel, identityLabel, level: age == null ? "unknown" : age > 30 ? "delayed" : "recent" };
}
