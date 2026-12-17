// Conservative, illustrative wake-separation rules for the airport simulation.
// These are not operational ATC minima and do not replace local procedures.
const SUPER = new Set(["A388"]);
const HEAVY = new Set([
  "A332", "A333", "A338", "A339", "A343", "A345", "A346", "A359", "A35K",
  "B763", "B764", "B772", "B77L", "B77W", "B779", "B788", "B789", "B78X",
  "B744", "B748", "B77F", "B763F", "B744F", "B748F", "A306", "A310",
  "IL76", "C17",
]);
const LIGHT = /^(AT4|AT7|AT7[2-6]|DH8|E17[05]|E7[05]|CRJ|C172|C182|C208|PC12|PC24|BE|LJ|CL|GLF|GLEX|FA[0-9]|F2TH|H25|R44|R66)/;

export function classifyWakeCategory(aircraft = {}) {
  const type = String(aircraft.t || "").trim().toUpperCase();
  if (SUPER.has(type)) return "super";
  if (HEAVY.has(type)) return "heavy";
  if (LIGHT.test(type) || ["A1", "A2"].includes(String(aircraft.category || "").toUpperCase())) return "light";
  return "medium";
}

// Seconds between the preceding movement vacating the runway and the next
// departure entering the runway. Deliberately conservative simulation values.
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
  const leader = previousMovement.wakeCategory || "medium";
  const requiredMs = requiredWakeIntervalSeconds(leader, followerCategory) * 1000;
  return now - Number(previousMovement.clearedAt) >= requiredMs;
}
