// Pure helpers for airport traffic planning. Kept independent of Three.js so
// runway selection and holding geometry can be regression-tested in Node.
export function resolveRunwayDesignation(value, runwayNames, preferred = null) {
  if (value == null || !Array.isArray(runwayNames) || !runwayNames.length) return null;
  const names = runwayNames.map((name) => String(name).toUpperCase());
  const normalise = (token) => {
    const match = String(token).toUpperCase().match(/(\d{1,2})\s*([LCR])?/);
    return match ? String(Number(match[1])).padStart(2, "0") + (match[2] || "") : null;
  };
  const tokens = [...String(value).toUpperCase().matchAll(/(\d{1,2})\s*([LCR])?/g)]
    .map((m) => ({ token: String(Number(m[1])).padStart(2, "0") + (m[2] || ""), number: Number(m[1]) }))
    .filter((m) => m.number >= 1 && m.number <= 36)
    .map((m) => m.token);
  if (!tokens.length) {
    const direct = names.find((name) => name === String(value).trim().toUpperCase());
    return direct ? runwayNames[names.indexOf(direct)] : null;
  }
  const preferredToken = normalise(preferred);
  if (preferredToken && tokens.includes(preferredToken)) {
    const ix = names.findIndex((name) => name === preferredToken || name.startsWith(preferredToken.slice(0, 2)));
    if (ix >= 0) return runwayNames[ix];
  }
  for (const token of tokens) {
    const ix = names.findIndex((name) => name === token || (name.length === 2 && name === token.slice(0, 2)));
    if (ix >= 0) return runwayNames[ix];
  }
  return null;
}

// One finite racetrack circuit. The plane enters at fix on the inbound heading,
// flies a semicircle onto the parallel outbound leg, turns back, and returns to
// the same fix. A separate final-approach segment follows this circuit.
export function buildHoldingCircuit(fix, direction, options = {}) {
  const radius = Math.max(250, Number(options.radius) || 750);
  const legLength = Math.max(800, Number(options.legLength) || 3200);
  const altitude = Math.max(0, Number(options.altitude) || 0);
  const speed = Math.max(40, Number(options.speed) || 75);
  const segments = Math.max(4, Math.min(16, Math.round(options.arcSegments || 8)));
  const length = Math.hypot(direction.x, direction.z) || 1;
  const dx = direction.x / length, dz = direction.z / length;
  const nx = -dz, nz = dx;
  const point = (x, z, flags = {}) => ({ x, y: altitude, z, v: speed, ...flags });
  const points = [point(fix.x, fix.z, { holdingStart: true })];

  // First 180-degree turn from inbound to outbound.
  for (let i = 1; i <= segments; i++) {
    const theta = Math.PI * i / segments;
    points.push(point(
      fix.x + radius * Math.sin(theta) * dx + radius * (1 - Math.cos(theta)) * nx,
      fix.z + radius * Math.sin(theta) * dz + radius * (1 - Math.cos(theta)) * nz,
    ));
  }

  // Parallel outbound leg.
  const far = { x: fix.x - legLength * dx + 2 * radius * nx, z: fix.z - legLength * dz + 2 * radius * nz };
  points.push(point(far.x, far.z));

  // Second 180-degree turn back onto the inbound centreline.
  for (let i = 1; i <= segments; i++) {
    const theta = Math.PI * i / segments;
    points.push(point(
      far.x - radius * Math.sin(theta) * dx - radius * (1 - Math.cos(theta)) * nx,
      far.z - radius * Math.sin(theta) * dz - radius * (1 - Math.cos(theta)) * nz,
    ));
  }

  // Inbound leg returns to the fix. It is marked separately so the Mover can
  // display "holding" for precisely one lap and then switch back to "approach".
  points.push(point(fix.x, fix.z, { holdingEnd: true }));
  return points;
}


/**
 * Calculate when a scheduled departure should begin its estimated pushback.
 * A runwayTime is treated as an actual runway movement, so never replay it.
 * Times are Unix milliseconds, as returned by Date.parse().
 */
export function scheduledPushbackAt(direction, revisedTime, scheduledTime, runwayTime, now = Date.now()) {
  if (direction !== "dep") return null;
  const actualRunwayTime = Number(runwayTime);
  if (Number.isFinite(actualRunwayTime) && actualRunwayTime > 0 && actualRunwayTime <= now) return null;
  const planned = Number(revisedTime || scheduledTime);
  return Number.isFinite(planned) && planned > 0 ? planned - 10 * 60 * 1000 : null;
}

// Which way the main runway is being used, going by the reported wind.
// Mumbai prefers runway 27; it turns round to 09 when the wind would push
// planes from behind on 27 by more than 5 knots. Light or variable wind
// keeps the preferred direction. ends: [{ name, hdg }] (hdg = compass degrees).
export function runwayForWind(wind, ends, preferred = "27", maxTailwind = 5) {
  const pref = ends.find((e) => e.name === preferred);
  if (!pref) return null;
  if (!wind || wind.wdir == null || !(wind.wspd >= 3)) return pref.name;
  const opposite = ends.find((e) => e !== pref && Math.abs(((e.hdg - pref.hdg + 540) % 360) - 180) > 170);
  const speed = Math.max(wind.wspd, wind.gust ? (wind.wspd + wind.gust) / 2 : 0);
  const headwind = speed * Math.cos(((wind.wdir - pref.hdg) * Math.PI) / 180);
  return -headwind > maxTailwind && opposite ? opposite.name : pref.name;
}
