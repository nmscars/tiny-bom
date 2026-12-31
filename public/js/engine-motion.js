// Animation speeds in radians per second. Ground holds retain idle thrust.
export function updateEngines(plane, dt, phase, knots, parked, reversing) {
  const fans = plane.fanRotors;
  if (!fans?.length) return;
  const off = plane.onGround && (parked || phase === "parked");
  const starting = phase === "pushback";
  const target = off ? 0 : phase === "takeoff" || phase === "climb" ? 88 :
    reversing ? 63 : !plane.onGround ? (phase === "approach" ? 34 : 57) :
    starting ? 9 : 10 + Math.min(16, Math.max(0, knots) * 0.32);
  const elapsed = Math.max(0, dt);
  const previous = plane.engineClock ?? 0;
  plane.engineClock = off ? 0 : previous + elapsed;
  for (let i = 0; i < fans.length; i++) {
    const fan = fans[i];
    const delay = starting ? i * 2.5 : 0;
    const step = Math.max(0, elapsed - Math.max(0, delay - previous));
    const speed = fan.userData.speed ?? (starting ? 0 : target);
    const rate = off ? 0.36 : starting ? 0.45 : 0.95;
    const decay = Math.exp(-rate * step);
    // Integrate the exponential so a slow frame advances the same angle.
    const angle = target * step + (speed - target) * (1 - decay) / rate;
    fan.rotation.x = (fan.rotation.x + angle) % (2 * Math.PI);
    const next = target + (speed - target) * decay;
    fan.userData.speed = off && next < 0.03 ? 0 : next;
  }
}
