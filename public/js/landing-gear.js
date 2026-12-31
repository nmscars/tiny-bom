// Render offsets only. Tracking and taxi coordinates stay at ground level.
export function gearPose(state, grounded, climbing, altitude, pitch, wheels, dt) {
  const down = grounded || altitude < (climbing ? 100 : 700);
  const target = down ? 1 : 0;
  const seconds = Math.max(0, dt);
  const step = seconds / (down ? 5 : 4);
  const previous = state.gearTravel ?? target;
  const t = grounded ? 1 : Math.max(0, Math.min(1, previous + (down ? step : -step)));
  state.gearTravel = t;
  state.gearExtension = t * t * (3 - 2 * t);
  if (grounded && state.gearGrounded === false) state.impactTime = 0;
  state.gearGrounded = grounded;
  state.impactTime = grounded ? (state.impactTime ?? 2) + seconds : 2;
  const time = state.impactTime;
  const stroke = time < 1 ? wheels.mainRadius * 0.32 * Math.sin(Math.PI * time) * Math.exp(-2 * time) : 0;
  const x = pitch >= 0 ? wheels.aftX : wheels.noseLeg.position.x;
  const radius = pitch >= 0 ? wheels.mainRadius : wheels.noseRadius;
  const lift = radius * (1 - Math.cos(pitch)) - x * Math.sin(pitch);
  const contact = Math.max(0, lift) * (grounded ? 1 : Math.max(0, 1 - Math.max(0, altitude) / 12));
  return { body: contact - stroke * Math.cos(pitch), stroke };
}
