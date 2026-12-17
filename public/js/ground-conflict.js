// Conservative aircraft-footprint conflict checks for ground movement.
// Coordinates use the airport scene's world plane: x east, z south.
function dimensions(aircraft) {
  return {
    length: Math.max(8, Number(aircraft?.len) || 38),
    span: Math.max(8, Number(aircraft?.span) || 36),
  };
}

function headingDegrees(aircraft) {
  const raw = aircraft?.mover && typeof aircraft.mover.track === "function"
    ? aircraft.mover.track()
    : aircraft?.trackDeg;
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}

function headingAxes(aircraft) {
  const heading = (headingDegrees(aircraft) * Math.PI) / 180;
  const forward = { x: Math.sin(heading), z: -Math.cos(heading) };
  return [forward, { x: -forward.z, z: forward.x }];
}

function projectionRadius(axes, halfLength, halfSpan, axis) {
  return halfLength * Math.abs(axes[0].x * axis.x + axes[0].z * axis.z) +
    halfSpan * Math.abs(axes[1].x * axis.x + axes[1].z * axis.z);
}

export function aircraftFootprintsOverlap(a, b, options = {}) {
  if (!a?.pos || !b?.pos) return false;
  const margin = Math.max(0, Number(options.margin) || 0);
  const da = dimensions(a), db = dimensions(b);
  const aa = headingAxes(a), ab = headingAxes(b);
  const ahl = da.length / 2 + margin / 2, ahs = da.span / 2 + margin / 2;
  const bhl = db.length / 2 + margin / 2, bhs = db.span / 2 + margin / 2;
  const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
  for (const axis of [...aa, ...ab]) {
    const distance = Math.abs(dx * axis.x + dz * axis.z);
    const reach = projectionRadius(aa, ahl, ahs, axis) + projectionRadius(ab, bhl, bhs, axis);
    if (distance >= reach) return false;
  }
  return true;
}

function predicted(aircraft, seconds) {
  const speed = aircraft?.mover && !aircraft.mover.done
    ? Math.max(0, Number(aircraft.mover.speed) || 0)
    : Math.max(0, Number(aircraft?.ac?.gs) || 0) * 0.514444;
  const heading = (headingDegrees(aircraft) * Math.PI) / 180;
  return {
    ...aircraft,
    pos: {
      x: aircraft.pos.x + Math.sin(heading) * speed * seconds,
      z: aircraft.pos.z - Math.cos(heading) * speed * seconds,
    },
  };
}

export function aircraftConflict(a, b, options = {}) {
  if (!a?.pos || !b?.pos) return false;
  const margin = Math.max(0, Number(options.margin) || 0);
  const lookAhead = Math.max(0, Number(options.lookAheadSeconds) || 0);
  if (aircraftFootprintsOverlap(a, b, { margin })) return true;
  if (!lookAhead) return false;
  const steps = Math.max(1, Math.ceil(lookAhead));
  for (let i = 1; i <= steps; i++) {
    const seconds = (lookAhead * i) / steps;
    if (aircraftFootprintsOverlap(predicted(a, seconds), predicted(b, seconds), { margin })) return true;
  }
  return false;
}
