import assert from "node:assert/strict";
import * as THREE from "three";
import { slimMetar } from "../api/weather.js";
import { weatherEffects, createWeather } from "../public/js/weather.js";
import { updateAircraftWeather, clearAircraftWeather } from "../public/js/aircraft-weather.js";

const report = slimMetar({temp:29,dewp:28,wxString:"+TSRA",visib:1,wdir:270,wspd:20});
const wet = weatherEffects(report);
assert.ok(wet.rain===1 && wet.driftX>0 && wet.fogFar<5000);
assert.ok(weatherEffects({wx:"-RA"}).rain < weatherEffects({wx:"RA"}).rain);
assert.equal(weatherEffects({wx:"VCTS"}).rain,0);
assert.equal(weatherEffects({wx:"VCSH"}).rain,0);
assert.equal(weatherEffects({wx:"FG"}).rain,0);
assert.equal(weatherEffects({temp:29,dewpoint:28}).moisture,.8);
assert.equal(weatherEffects({}).moisture,0);
globalThis.document = {createElement:()=>({getContext:()=>({
  createRadialGradient:()=>({addColorStop(){}}),beginPath(){},arc(){},fill(){}
})})};
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff,1,100);
const weather = createWeather(scene,{mobile:true});
const state = weather.apply(report,false);
weather.tick(.1,new THREE.Vector3(),300);
assert.equal(state.wet,1);
assert.equal(scene.fog.far,wet.fogFar);
const rain = scene.getObjectByName("weather").children.find(c=>c.isLineSegments);
assert.ok(rain.visible && rain.geometry.drawRange.count===2400);
assert.ok(rain.geometry.attributes.position.array.every(Number.isFinite));
const p = {group:new THREE.Group(),model:new THREE.Group(),pos:new THREE.Vector3(),onGround:true,
  weatherGear:[{x:8,z:.3,r:.35},{x:-2,z:3,r:.6},{x:-2,z:-3,r:.6}],
  weatherFans:[{x:2,y:3,z:6,radius:1}]};
const tick = (speed,phase,distance=300)=>updateAircraftWeather(p,state,speed,phase,distance,.1);
tick(0,"parked");
assert.ok(!p.spray && !p.vapour);
tick(120,"takeoff");
assert.ok(p.spray.visible && p.vapour.visible);
assert.equal(p.tracks.length,2);
assert.ok(p.spray.geometry.attributes.position.array.every(Number.isFinite));
assert.ok(p.vapour.geometry.attributes.position.array.every(Number.isFinite));
p.onGround=false;
tick(140,"climb");
assert.ok(!p.spray.visible && p.vapour.visible);
tick(140,"climb",1700);
assert.ok(!p.vapour.visible);
p.onGround=true;
weather.apply({wx:"",visKm:10},false);
weather.tick(30,new THREE.Vector3(),100);
assert.ok(!rain.visible && state.wet>0 && state.wet<1);
tick(100,"rollout");
assert.ok(p.spray.visible && !p.vapour.visible);
weather.tick(180,new THREE.Vector3(),100);
tick(100,"rollout");
assert.ok(!p.spray.visible);
clearAircraftWeather(p);
assert.equal(p.group.children.length+p.model.children.length,0);
console.log("Weather, spray, drying and condensation checks passed");
