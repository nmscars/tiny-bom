// Visual sanity check for impossible position-to-position transitions.
export function isImplausibleFixJump(previous, next, options = {}) {
  if (!previous || !next || !Number.isFinite(previous.t) || !Number.isFinite(next.t)) return false;
  const elapsed = (next.t - previous.t) / 1000;
  if (elapsed <= 0) return false;
  const ground = Boolean(options.ground);
  const horizontalLimit = (ground ? 55 : 400) * elapsed + (ground ? 250 : 1200);
  const horizontal = Math.hypot(next.x - previous.x, next.z - previous.z);
  const verticalLimit = 100 * elapsed + 300;
  return horizontal > horizontalLimit || Math.abs(next.y - previous.y) > verticalLimit;
}
