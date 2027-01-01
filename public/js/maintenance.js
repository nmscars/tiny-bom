import {buildAircraft} from "./aircraft.js";
import * as THREE from "three";

// A dedicated unregistered training model on the south maintenance apron.
// Keep it out of the flight list, parking inventory and live tracks.
export function maintenanceTow(){
  const {group,pushbackTug,wheels}=buildAircraft({t:"A319"},null);
  group.name="Maintenance tow · simulation";
  group.rotation.y=-Math.PI/2;
  group.position.set(-47,.55,248);
  pushbackTug.visible=true;
  wheels.near.visible=true;wheels.far.visible=false;
  const apron=new THREE.Mesh(new THREE.BoxGeometry(53,.12,75),new THREE.MeshLambertMaterial({color:0x868681}));
  apron.position.set(-47,.41,374);
  const stripe=new THREE.Mesh(new THREE.BoxGeometry(.5,.06,166),new THREE.MeshLambertMaterial({color:0xe4bf55}));
  stripe.position.set(-47,.51,324);
  const root=new THREE.Group();root.add(apron,stripe,group);
  let progress=0,direction=1,wait=0;
  const reduced=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  return {group:root,tick(dt,planes){
    for(const p of planes.values()){
      if(p.shown!==false && p.onGround && Math.abs(p.pos.x+47)<30+(p.span||40)/2 && p.pos.z>190 && p.pos.z<448){
        group.visible=false;return;
      }
    }
    group.visible=true;
    if(reduced?.matches)return;
    if(wait>0){wait-=dt;return;}
    progress=THREE.MathUtils.clamp(progress+direction*dt/78,0,1);
    const old=group.position.z;
    group.position.z=248+135*progress*progress*(3-2*progress);
    const moved=group.position.z-old;
    for(const wheel of pushbackTug.userData.wheels)wheel.rotation.z-=moved/.42;
    for(const {mesh,r} of wheels.axles)mesh.rotation.z-=moved/r;
    if(progress===1||progress===0){wait=18;direction*=-1;}
  }};
}
