import assert from "node:assert/strict";
import { Object3D } from "three";
import { updateEngines } from "../public/js/engine-motion.js";

function jet() {
  return {onGround:true, fanRotors:[new Object3D(), new Object3D()]};
}
const p = jet();
const [first,second] = p.fanRotors;
updateEngines(p,10,"parked",0,true,false);
assert.equal(first.rotation.x,0);
updateEngines(p,2,"pushback",2,false,false);
assert.ok(first.userData.speed > 0);
assert.equal(second.userData.speed,0);
updateEngines(p,3,"pushback",2,false,false);
assert.ok(second.userData.speed>0 && second.userData.speed<first.userData.speed);
const q = jet();
for (let i=0;i<50;i++) updateEngines(q,.1,"pushback",2,false,false);
for (let i=0;i<2;i++) assert.ok(Math.abs(q.fanRotors[i].rotation.x-p.fanRotors[i].rotation.x)<1e-7);
updateEngines(p,8,"taxi",0,false,false);
assert.ok(first.userData.speed>9);
updateEngines(p,6,"takeoff",110,false,false);
assert.ok(first.userData.speed>80);
updateEngines(p,5,"rollout",90,false,true);
assert.ok(first.userData.speed>60 && first.userData.speed<70);
updateEngines(p,1,"parked",0,true,false);
assert.ok(first.userData.speed>0 && first.userData.speed<60);
updateEngines(p,25,"parked",0,true,false);
assert.equal(first.userData.speed,0);
const angle=first.rotation.x;
updateEngines(p,1,"parked",0,true,false);
assert.equal(first.rotation.x,angle);
console.log("Jet engine transitions passed");
