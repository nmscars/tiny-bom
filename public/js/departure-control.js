// Gate-side departure control for estimated pushback operations.
// This is a visual simulation safeguard, not an operational clearance system.

function distanceToSegment(point, start, end) {
  const dx = end.x - start.x, dz = end.z - start.z;
  const length2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / length2));
  return Math.hypot(point.x - (start.x + dx * t), point.z - (start.z + dz * t));
}

export function pushbackCorridor(gate, length = 55, standOffset = gate?.standDist ?? 38 * 0.32) {
  if (!gate?.door || !gate?.out) return null;
  const start = { x: gate.door.x + gate.out.x * standOffset, z: gate.door.y + gate.out.y * standOffset };
  const end = { x: start.x + gate.out.x * length, z: start.z + gate.out.y * length };
  return { start, end };
}

export function evaluatePushbackClearance(candidate, aircraft = [], lastPushbackAt = 0, now = Date.now(), minIntervalMs = 45000) {
  if (!candidate?.hex || !candidate.gate) return { allowed: false, reason: "stand unavailable" };
  if (candidate.gate.busy && candidate.gate.busy !== candidate.hex) return { allowed: false, reason: "stand occupied" };
  if (candidate.ready !== true) return { allowed: false, reason: "turnaround incomplete" };
  if (lastPushbackAt && now - lastPushbackAt < minIntervalMs) return { allowed: false, reason: "pushback queue" };
  const corridor = pushbackCorridor(candidate.gate);
  if (!corridor) return { allowed: false, reason: "invalid stand geometry" };
  for (const other of aircraft) {
    if (!other || other.hex === candidate.hex || other.onGround !== true || !other.pos) continue;
    const point = { x: other.pos.x, z: other.pos.z };
    const clearance = Math.max(12, (Number(other.span) || 36) * 0.5 + 5);
    if (distanceToSegment(point, corridor.start, corridor.end) < clearance) {
      return { allowed: false, reason: "pushback lane occupied", blockedBy: other.hex };
    }
  }
  return { allowed: true, reason: null, corridor };
}


// Stable FIFO ordering: earliest scheduled pushback first, then aircraft identity.
export function sortPushbackQueue(candidates = []) {
  return [...candidates].sort((a, b) => (Number(a.pushbackAt) || 0) - (Number(b.pushbackAt) || 0) || String(a.hex || "").localeCompare(String(b.hex || "")));
}
