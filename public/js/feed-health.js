// Describe the freshness and provenance of the live ADS-B snapshot.
const FRESH_MS = 15_000;
const DELAYED_MS = 60_000;

export function describeFeedHealth(payload, receivedAt = Date.now()) {
  const sourceTime = Number(payload?.now);
  const hasTimestamp = Number.isFinite(sourceTime) && sourceTime > 0;
  const ageMs = hasTimestamp ? Math.max(0, receivedAt - sourceTime) : null;
  const level = ageMs == null ? "unknown" : ageMs <= FRESH_MS ? "fresh" : ageMs <= DELAYED_MS ? "delayed" : "stale";
  const sourceNames = String(payload?.source || "").split("+").map((name) => name.trim()).filter(Boolean);
  const sources = payload?.sources && typeof payload.sources === "object" ? payload.sources : {};
  const sourceDetails = Object.entries(sources).map(([name, result]) => {
    const detail = typeof result === "number" ? `${result} aircraft` : String(result || "unavailable");
    return `${name}: ${detail}`;
  });
  const ageLabel = ageMs == null ? "timestamp unavailable" : ageMs < 1000 ? "just now" : `${Math.floor(ageMs / 1000)}s ago`;
  const statusLabel = level === "fresh" ? "Live" : level === "delayed" ? "Delayed" : level === "stale" ? "Stale data" : "Feed time unknown";
  return { level, ageMs, ageLabel, statusLabel, sourceNames, sourceDetails };
}
