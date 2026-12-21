// Snapshot of estimated ground movements only. Live ADS-B ground targets are not counted here.
export function summarizeGroundTraffic(planes = []) {
  const source = Array.isArray(planes) ? planes : [];
  const active = source.filter((plane) =>
    plane?.mover && !plane.mover.done && plane.onGround && plane.pos && plane.pos.y < 5
  );
  let runwayHolds = 0;
  let taxiwayHolds = 0;
  let otherHolds = 0;

  for (const plane of active) {
    if (plane.runwayHoldReason) runwayHolds++;
    else if (plane.groundHoldReason) taxiwayHolds++;
    else if (plane.mover.hold) otherHolds++;
  }

  const holding = runwayHolds + taxiwayHolds + otherHolds;
  return {
    active: active.length,
    moving: active.length - holding,
    holding,
    runwayHolds,
    taxiwayHolds,
    otherHolds,
  };
}
