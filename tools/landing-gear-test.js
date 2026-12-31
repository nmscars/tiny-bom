import assert from "node:assert/strict";
import { TYPE_SPECS, buildLandingGear } from "../public/js/aircraft.js";
import { gearPose } from "../public/js/landing-gear.js";

for (const [type, count] of Object.entries({
  A20N:6, B38M:6, A306:10, A342:12, A343:12, A345:14, A346:14,
  A359:10, A35K:14, B789:10, B77W:14, B744:18, B748F:18, A388:22,
})) {
  const s = TYPE_SPECS[type];
  const gear = buildLandingGear(s, {L:s.L, R:s.D/2, noseLen:s.D*s.nose},
    {xLE:s.L*0.08, cr:s.span*s.cr}, 2, type);
  assert.equal(gear.tyres.length, count, type);
  gear.far.computeBoundingBox();
  assert.ok(Math.abs(gear.far.boundingBox.min.y) < 1e-5, type);
  for (const a of gear.axles) {
    a.geo.computeBoundingBox();
    assert.ok(Math.abs(a.geo.boundingBox.min.y + a.r) < 1e-5);
  }
  for (const a of gear.tyres) for (const b of gear.tyres) {
    if (a !== b && Math.abs(a.z - b.z) < 0.001)
      assert.ok(Math.abs(a.x - b.x) > a.r + b.r, type);
  }
  const wheels = {...gear, noseLeg:{position:{x:gear.noseX}}};
  const state = {};
  const tick = (ground, up, alt, dt) => gearPose(state,ground,up,alt,0.08,wheels,dt);
  tick(true,false,0,0.1);
  assert.equal(state.gearExtension,1);
  tick(false,true,130,2);
  assert.equal(state.gearExtension,0.5);
  tick(false,true,230,2);
  assert.equal(state.gearExtension,0);
  tick(false,false,500,5);
  assert.equal(state.gearExtension,1);
  const pose = tick(true,false,0,0.2);
  assert.ok(pose.stroke>0);
  assert.ok(Math.abs(pose.body + gear.aftX*Math.sin(0.08) + pose.stroke*Math.cos(0.08) - gear.mainRadius*(1-Math.cos(0.08))) < 1e-6);
  assert.equal(tick(true,false,0,1).stroke,0);
}
console.log("Landing gear checks passed for 14 aircraft");
