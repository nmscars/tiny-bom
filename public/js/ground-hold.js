// Plain-language explanations for simulated taxiway and aircraft-clearance holds.
export function describeGroundHold(reason, waitedSeconds = 0, otherAircraft = null) {
  const other = String(otherAircraft || "").trim();
  const context = other ? ` Conflict traffic: ${other}.` : "";
  let message;

  switch (reason) {
    case "taxiway-reservation":
      message = "Waiting for right-of-way on a taxiway segment or junction reserved by another simulated aircraft.";
      break;
    case "opposing-traffic":
      message = "Giving way to opposing traffic approaching on the same taxiway.";
      break;
    case "aircraft-overlap":
      message = "Stopped because aircraft clearance footprints overlap. The simulation is preventing further movement.";
      break;
    case "aircraft-conflict":
      message = "Holding position to preserve predicted fuselage and wingtip clearance from another aircraft.";
      break;
    default:
      return null;
  }

  const waited = Number(waitedSeconds);
  const waitNote = Number.isFinite(waited) && waited >= 3
    ? ` Simulated wait: about ${Math.floor(waited)} seconds.`
    : "";
  return message + context + waitNote;
}
