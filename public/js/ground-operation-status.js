// Concise status for aircraft shown in the ground-traffic list.
// Simulated movement is explicitly labelled so it is not mistaken for a live report.
import { describePushbackWait } from "./departure-control.js";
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

function pushbackWaitDetails(plane, now) {
  if (!plane?.pushbackWaitReason) return {};
  const since = Number(plane.pushbackWaitSince);
  const pushbackWaitSeconds = Number.isFinite(since) && since > 0
    ? Math.floor(Math.max(0, now - since) / 1000)
    : null;
  return {
    pushbackWaitLabel: describePushbackWait(plane.pushbackWaitReason, !!plane.pushbackWaitBlockedBy),
    ...(pushbackWaitSeconds == null ? {} : { pushbackWaitSeconds }),
  };
}

function heldStatus(plane, label) {
  const elapsed = Number(plane?.holdElapsed);
  const waitSeconds = Number.isFinite(elapsed) && elapsed >= 3 ? Math.floor(elapsed) : null;
  return {
    label,
    kind: "held",
    simulated: true,
    ...(waitSeconds == null ? {} : { waitSeconds }),
  };
}

export function describeGroundOperation(plane, now = Date.now()) {
  if (!plane || !plane.onGround) return null;

  if (plane.runwayHoldReason) {
    return heldStatus(plane, RUNWAY_HOLDS[plane.runwayHoldReason] || "Runway hold");
  }
  if (plane.groundHoldReason) {
    return heldStatus(plane, TAXIWAY_HOLDS[plane.groundHoldReason] || "Taxiway hold");
  }
  if (plane.mover?.hold) {
    return heldStatus(plane, "Holding position");
  }

  if (plane.mover) {
    const phase = plane.mover.phase;
    if (phase === "parked" || plane.mover.done) {
      const turnaround = plane.turnaround;
      if (turnaround?.ready || turnaround?.id === "ready") {
        const pushbackInSeconds = Number.isFinite(turnaround.nextEventSeconds)
          ? Math.max(0, turnaround.nextEventSeconds)
          : null;
        return {
          ...pushbackWaitDetails(plane, now),
          label: "Ready for departure",
          kind: "ready",
          simulated: true,
          progressPercent: 100,
          ...(pushbackInSeconds == null ? {} : { pushbackInSeconds }),
        };
      }
      if (turnaround?.id && turnaround.id !== "idle") {
        const progress = Number(turnaround.progress);
        const stageRemainingSeconds = Number.isFinite(turnaround.nextEventSeconds)
          ? Math.max(0, turnaround.nextEventSeconds)
          : null;
        return {
          ...pushbackWaitDetails(plane, now),
          label: turnaround.label || "Ground handling",
          kind: "servicing",
          simulated: true,
          ...(Number.isFinite(progress) ? { progressPercent: Math.round(Math.max(0, Math.min(1, progress)) * 100) } : {}),
          ...(stageRemainingSeconds == null ? {} : { stageRemainingSeconds }),
        };
      }
      return {
        ...pushbackWaitDetails(plane, now),
        label: turnaround?.label || "At stand",
        kind: "parked",
        simulated: true,
      };
    }
    return {
      label: MOVEMENT_PHASES[phase] || "Ground movement",
      kind: "moving",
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
  { id: "servicing", label: "Servicing" },
  { id: "ready", label: "Ready" },
  { id: "pushback", label: "Awaiting pushback" },
  { id: "parked", label: "Parked" },
  { id: "reported", label: "Reported" },
]);

export function matchesGroundOperationFilter(plane, filter = "all", now = Date.now()) {
  if (!plane?.onGround) return false;
  if (filter === "all") return true;
  const status = describeGroundOperation(plane, now);
  if (!status) return false;
  if (filter === "reported") return status.kind === "live" || status.kind === "stale";
  if (filter === "pushback") return !!status.pushbackWaitLabel;
  return status.kind === filter || (filter === "holding" && status.kind === "held");
}
