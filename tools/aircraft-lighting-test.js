import assert from "node:assert/strict";
import { Group, Vector3 } from "three";
import { landingEffects, updateLighting } from "../public/js/aircraft-lighting.js";
import { setAircraftNight } from "../public/js/aircraft.js";

const rig = landingEffects([-3,3].map(z=>({x:2,y:3,z})));
const plane = { onGround:true, pos:new Vector3(), pitch:0, model:new Group(), landingEffects:rig,
  landingLights:[{}], beaconLights:[{}], strobeLights:[{}] };
const tick = (phase, speed, distance=500, now=20) => {
  plane.model.rotation.z = plane.pitch;
  updateLighting(plane,phase,speed,phase==="parked",distance,now);
};
tick("takeoff",90);
assert.ok(!rig.group.visible && plane.landingLights[0].visible);
setAircraftNight(true);
tick("parked",0);
assert.ok(!rig.group.visible && !plane.landingLights[0].visible && !plane.beaconLights[0].visible);
tick("pushback",2);
assert.ok(!rig.group.visible && plane.beaconLights[0].visible);
tick("taxi",10);
const taxiLength = rig.pairs[0].beam.scale.x;
assert.ok(rig.group.visible && !plane.strobeLights[0].visible);
tick("takeoff",100);
assert.ok(plane.strobeLights[0].visible);
for (const {beam,pool} of rig.pairs) {
  assert.ok(pool.visible && beam.scale.x>taxiLength);
  const end = new Vector3(beam.scale.x,0,0).applyQuaternion(beam.quaternion).add(beam.position);
  assert.ok(end.distanceTo(pool.position)<1e-6);
}
tick("takeoff",110,500,120);
assert.ok(!plane.strobeLights[0].visible);
plane.pitch=.15;
tick("takeoff",140);
assert.ok(rig.pairs.every(({pool})=>!pool.visible));
plane.onGround=false;
plane.pos.y=90;
plane.pitch=.03;
tick("approach",140);
assert.ok(rig.group.visible && !rig.pairs[0].pool.visible);
tick("approach",140,3000);
assert.ok(!rig.group.visible);
plane.pos.y=1600;
tick("climb",180);
assert.ok(!plane.landingLights[0].visible);
setAircraftNight(false);
plane.pos.y=0;
plane.onGround=true;
tick("rollout",90);
assert.ok(!rig.group.visible);
console.log("Aircraft exterior lighting transitions passed");
