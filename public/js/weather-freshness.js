// METAR observation freshness is separate from when the browser fetched the cached response.
const STALE_AFTER_MS = 90 * 60 * 1000;

export function describeWeatherFreshness(wx, now = Date.now()) {
  const observedAt = Number(wx?.obsTime);
  if (!Number.isFinite(observedAt) || observedAt <= 0) {
    return { ageMs: null, stale: true, label: "observation time unavailable" };
  }
  const ageMs = Math.max(0, now - observedAt);
  const minutes = Math.floor(ageMs / 60_000);
  const label = minutes < 1 ? "just observed" : minutes < 60 ? `${minutes}m ago` : `${Math.floor(minutes / 60)}h ${minutes % 60}m ago`;
  return { ageMs, stale: ageMs > STALE_AFTER_MS, label };
}
