import { Raycaster, Vector3 } from "three";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setAircraftNight, buildAircraft,loadAircraftModels,hasAircraftModel } from "../public/js/aircraft.js";
import { surfaceTargets, updateSurfaces } from "../public/js/wing-motion.js";

// Exercise the real Three.js meshes without a WebGL renderer or canvas rasterizer.
const gradient = {addColorStop(){}};
const ctx = new Proxy({
  measureText:()=>({width:42}), createLinearGradient:()=>gradient, createRadialGradient:()=>gradient,
  createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
  getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4)})
}, {get:(o,k)=>o[k] ?? (()=>{})});
globalThis.document = {createElement:()=>({getContext:()=>ctx})};
const live = {onGround:true,pos:{y:0}};
assert.equal(surfaceTargets(live,undefined,false,120).reverserOn,false);
live.onGround=false;
live.pos.y=320;
assert.equal(surfaceTargets(live,"climb",true,170).highLift,.48);
assert.equal(surfaceTargets(live,"holding",false,180).highLift,0);
assert.equal(surfaceTargets(live,undefined,false,140).highLift,1);
live.onGround=true;
live.pos.y=0;
assert.equal(surfaceTargets(live,undefined,false,110).reverserOn,true);
assert.equal(surfaceTargets(live,undefined,false,40).spoilerTarget,1);
assert.equal(surfaceTargets(live,undefined,false,25).spoilerTarget,0);
assert.equal(surfaceTargets(live,"takeoff",true,120).spoilerTarget,0);
assert.equal(surfaceTargets(live,"rollout",false,110).reverserOn,true);
assert.equal(surfaceTargets(live,"taxi",false,12).highLift,0);
const types = ["B789","A359","A20N","B38M"];
function check(t) {
  const first = buildAircraft({t},null), second = buildAircraft({t},null);
  const cabin = [];
  first.group.traverse(o => { if (o.material?.userData?.cabin) cabin.push(o.material); });
  assert.ok(cabin.length && cabin.every(m=>m.emissiveIntensity===0),t);
  if (hasAircraftModel(t)) assert.ok(cabin[0].emissiveMap && cabin[0].map.userData.panes.length>0);
  setAircraftNight(true);
  assert.ok(cabin.every(m=>m.emissiveIntensity>0));
  setAircraftNight(false);
  assert.ok(cabin.every(m=>m.emissiveIntensity===0));
  const rig = first.wingRig;
  first.group.updateMatrixWorld(true);
  assert.equal(first.fanRotors.length,2,t);
  for (const fan of first.fanRotors) {
    const radius = fan.geometry.attributes.position;
    assert.ok(radius.array.every(Number.isFinite));
    const r = first.template.fanRotors[0].radius;
    const front = fan.position.clone();
    front.x += r*1.6;
    const ray = new Raycaster(front.clone(),new Vector3(-1,0,0),0,2*r);
    const hitsFan = () => ray.intersectObject(first.group,true).find(hit=>hit.object.visible)?.object === fan;
    ray.ray.origin.y += .04*r;
    assert.ok(hitsFan(),t+" spinner blocked");
    let visible = 0;
    for (let i=0;i<12;i++) {
      ray.ray.origin.y = front.y + .6*r*Math.cos(i*0.52);
      ray.ray.origin.z = front.z + .6*r*Math.sin(i*0.52);
      if (hitsFan()) visible++;
    }
    assert.ok(visible>=5,t+" fan obstructed: "+visible);
  }
  assert.ok(first.template.ranges.some(part=>part.role==="plug"), t+" exhaust cone");
  assert.equal(rig.panels.length,14,t);
  assert.ok(rig.wings.length);
  assert.equal(rig.lamps.length,6);
  for (const {mesh} of rig.panels) {
    assert.equal(mesh.parent,first.group);
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  first.onGround=false;
  updateSurfaces(first,10,1,0,false,145,2);
  assert.ok(rig.flex>.99 && rig.flap>.99 && rig.slat>.99);
  assert.ok(rig.lamps.every(({lamp,y})=>lamp.position.y>y));
  assert.equal(second.wingRig.wings[0].morphTargetInfluences[0],0);
  assert.ok(second.wingRig.panels.every(({mesh})=>!mesh.visible));
  first.onGround=true;
  updateSurfaces(first,4,1,1,true,120,2);
  assert.ok(rig.spoiler>.99 && rig.flex<.01);
  assert.ok(first.reverserPanels.length && first.reverserPanels.every(p=>p.visible && p.position.x<p.userData.stowedX));
  updateSurfaces(first,10,0,0,false,0,2);
  assert.ok(first.reverserPanels.every(p=>!p.visible));
  assert.ok(rig.panels.every(({mesh})=>!mesh.visible));
}
setAircraftNight(true);
const cargo = buildAircraft({t:"B77F"},null);
cargo.group.traverse(o => assert.ok(!o.material?.userData?.cabin));
setAircraftNight(false);
for (const t of types) check(t);
globalThis.fetch=async path=>new Response(path.endsWith("index.json") ? JSON.stringify({types}) :
  readFileSync(new URL("../public"+path,import.meta.url)));
await loadAircraftModels(types);
for (const t of types) {
  assert.ok(hasAircraftModel(t));
  check(t);
}
console.log("Wing motion checks passed for imported and procedural jets");
