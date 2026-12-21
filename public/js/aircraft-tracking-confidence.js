// Explain whether an aircraft position is live, estimated, or held at its last fix.
export function describeTrackingConfidence(fix, mover = null, onGround = false, now = Date.now()) {
  const ageMs = Number.isFinite(fix?.t) && fix.t > 0 ? Math.max(0, now - fix.t) : null;
  const ageSeconds = ageMs == null ? null : Math.floor(ageMs / 1000);
  if (mover) return { level: "estimated", ageSeconds, label: "Estimated movement", detail: "The transponder position has gone quiet. Movement is being estimated from the airport model." };
  if (ageMs == null) return { level: "unknown", ageSeconds: null, label: "Position unavailable", detail: "No usable position timestamp is available." };
  if (onGround && ageMs > 12_000) return { level: "held", ageSeconds, label: "Last confirmed ground position", detail: "No fresh ground position has arrived. The aircraft is held at its last confirmed location." };
  if (ageMs > 30_000) return { level: "stale", ageSeconds, label: "Position stale", detail: "The latest position is more than 30 seconds old." };
  if (ageMs > 10_000) return { level: "delayed", ageSeconds, label: "Position delayed", detail: "The latest position is older than 10 seconds." };
  return { level: "live", ageSeconds, label: "Live position", detail: "A recent aircraft position report is available." };
}
