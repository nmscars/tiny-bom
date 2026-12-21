// Concise status for aircraft shown in the ground-traffic list.
// Simulated movement is explicitly labelled so it is not mistaken for a live report.
const RUNWAY_HOLDS = Object.freeze({
  occupied: "Runway occupied",
  "wake-separation": "Wake separation",
});

const TAXIWAY_HOLDS = Object.freeze({
  "taxiway-reservation": "Taxiway reservation",
  "opposing-traffic": "Opposing traffic",
  "aircraft-overlap": "Aircraft overlap",
  "aircraft-conflict": "Clearance hold",
});

const MOVEMENT_PHASES = Object.freeze({
  pushback: "Pushback",
  taxi: "Taxiing",
  lineup: "Runway lineup",
  takeoff: "Take-off roll",
  rollout: "Landing rollout",
  parked: "At stand",
});

export function describeGroundOperation(plane, now = Date.now()) {
  if (!plane || !plane.onGround) return null;

  if (plane.runwayHoldReason) {
    return { label: RUNWAY_HOLDS[plane.runwayHoldReason] || "Runway hold", kind: "held", simulated: true };
  }
  if (plane.groundHoldReason) {
    return { label: TAXIWAY_HOLDS[plane.groundHoldReason] || "Taxiway hold", kind: "held", simulated: true };
  }
  if (plane.mover?.hold) {
    return { label: "Holding position", kind: "held", simulated: true };
  }

  if (plane.mover) {
    const phase = plane.mover.phase;
    const label = MOVEMENT_PHASES[phase] || "Ground movement";
    return {
      label,
      kind: phase === "parked" || plane.mover.done ? "parked" : "moving",
      simulated: true,
    };
  }

  const fixTime = Number(plane.fix?.t);
  if (Number.isFinite(fixTime) && fixTime > 0) {
    const ageMs = Math.max(0, now - fixTime);
    if (ageMs > 12_000) {
      return { label: "Last confirmed report", kind: "stale", simulated: false, ageSeconds: Math.floor(ageMs / 1000) };
    }
    return { label: "Live ground report", kind: "live", simulated: false, ageSeconds: Math.floor(ageMs / 1000) };
  }

  return { label: "Ground position", kind: "unknown", simulated: false };
}

export const GROUND_OPERATION_FILTERS = Object.freeze([
  { id: "all", label: "All" },
  { id: "moving", label: "Moving" },
  { id: "holding", label: "Holding" },
  { id: "parked", label: "Parked" },
  { id: "reported", label: "Reported" },
]);

export function matchesGroundOperationFilter(plane, filter = "all", now = Date.now()) {
  if (!plane?.onGround) return false;
  if (filter === "all") return true;
  const status = describeGroundOperation(plane, now);
  if (!status) return false;
  if (filter === "reported") return status.kind === "live" || status.kind === "stale";
  return status.kind === filter || (filter === "holding" && status.kind === "held");
}
