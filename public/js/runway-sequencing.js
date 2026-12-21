// Conservative illustrative wake-separation and arrival-hold rules for the simulation.
// These are not certified ICAO/FAA minima or live ATC instructions.
const SUPER = new Set(["A388"]);
const HEAVY = new Set([
  "A332", "A333", "A338", "A339", "A343", "A345", "A346", "A359", "A35K",
  "B763", "B764", "B772", "B77L", "B77W", "B779", "B788", "B789", "B78X",
  "B744", "B748", "B77F", "B763F", "B744F", "B748F", "A306", "A310", "IL76", "C17",
]);
const LIGHT = /^(AT4|AT7|DH8|E17[05]|E7[05]|CRJ|C172|C182|C208|PC12|PC24|BE|LJ|CL|GLF|GLEX|FA[0-9]|F2TH|H25|R44|R66)/;

export function classifyWakeCategory(aircraft = {}) {
  const type = String(aircraft.t || "").trim().toUpperCase();
  if (SUPER.has(type)) return "super";
  if (HEAVY.has(type)) return "heavy";
  if (LIGHT.test(type) || ["A1", "A2"].includes(String(aircraft.category || "").toUpperCase())) return "light";
  return "medium";
}
const INTERVALS = {
  super:  { super: 90, heavy: 120, medium: 180, light: 240 },
  heavy:  { super: 90, heavy: 90, medium: 120, light: 180 },
  medium: { super: 90, heavy: 90, medium: 60, light: 120 },
  light:  { super: 90, heavy: 90, medium: 60, light: 60 },
};
export function requiredWakeIntervalSeconds(leaderCategory, followerCategory) {
  const leader = INTERVALS[leaderCategory] ? leaderCategory : "medium";
  const follower = INTERVALS[followerCategory] ? followerCategory : "medium";
  return INTERVALS[leader][follower];
}
export function hasWakeSeparation(previousMovement, followerCategory, now = Date.now()) {
  if (!previousMovement || !Number.isFinite(Number(previousMovement.clearedAt))) return true;
  return now - Number(previousMovement.clearedAt) >=
    requiredWakeIntervalSeconds(previousMovement.wakeCategory || "medium", followerCategory) * 1000;
}
export function shouldHoldArrival(runwayOccupied, previousMovement, followerCategory, now = Date.now()) {
  return !!runwayOccupied || !hasWakeSeparation(previousMovement, followerCategory, now);
}
export function arrivalHoldAlong(distanceAlongRunwayAxis) {
  const along = Number(distanceAlongRunwayAxis);
  if (!Number.isFinite(along) || along > -1000) return null;
  return Math.max(-1500, Math.min(-700, along + 300));
}

// Plain-language explanation for the simulation's runway queue state.
export function describeRunwayHold(reason, direction = "arrival", previousMovement = null, followerCategory = "medium", now = Date.now()) {
  if (reason === "occupied") return direction === "departure"
    ? "Waiting short of the runway because another aircraft is using it (simulated)."
    : "Arrival is being held because the runway is occupied (simulated).";
  if (reason === "wake-separation") {
    const required = requiredWakeIntervalSeconds(previousMovement?.wakeCategory || "medium", followerCategory);
    const elapsed = Math.max(0, now - Number(previousMovement?.clearedAt || now)) / 1000;
    const remaining = Math.max(0, Math.ceil(required - elapsed));
    const leader = previousMovement?.wakeCategory || "unknown";
    const detail = `${remaining}s remaining in the illustrative ${required}s interval after a ${leader}-category aircraft.`;
    return direction === "departure"
      ? `Waiting for simulated wake separation. ${detail}`
      : `Arrival is being held for simulated wake separation. ${detail}`;
  }
  return null;
}
