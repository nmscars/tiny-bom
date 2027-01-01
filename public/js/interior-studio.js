import * as THREE from "three";
import { cabinTour,cabinControls,cabinState } from "./cabin-room.js";
import { createFlightDeck,deckProfile } from "./flight-deck.js";
import { buildAircraft } from "./aircraft.js";

// The studio has no link to a moving track. All readings are demonstrations.
export function interiorStudio(cut,renderer,host,info,reduced) {
  const {ac,airline,spec}=info;
  const state=cabinState(),tour=cabinTour(state),camera=new THREE.PerspectiveCamera(68,1,.05,3500);
  const p={ac,airline:airline?.code,freighter:ac.freighter,len:spec.L,bodyR:spec.D/2,
    doorY:3.6,pos:new THREE.Vector3(),heading:Math.PI/2,onGround:true,wingRig:{flap:0},gearExtension:1,
    mover:{phase:"taxi",speed:6}};
  const scene=new THREE.Scene(), assets=new Set();
  const keep=x=>{assets.add(x);return x;};
  let deck=null,airframe=null,mode="",drag=null,rain=0,night=false,runway=null;
  const control=new AbortController();
  const sky=new THREE.Color(0x92bddc),dusk=new THREE.Color(0x151f3b);
  scene.background=sky;
  scene.add(new THREE.HemisphereLight(0xf9faff,0x666677,2.2));
  function airport() {
    if(runway)return;
    runway=new THREE.Group();scene.add(runway);
    function blocks(ink,w,h,d,positions) {
      const mesh=keep(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(w,h,d)),keep(new THREE.MeshBasicMaterial({color:ink})),positions.length));
      positions.forEach((xyz,i)=>mesh.setMatrixAt(i,new THREE.Matrix4().makeTranslation(...xyz)));
      runway.add(mesh);
    }
    blocks(0x506b58,2900,.08,2400,[[950,-.11,0]]);
    blocks(0x424854,2400,.08,48,[[1100,-.02,0]]);
    const line=Array.from({length:60},(_,i)=>[15+i*39,.05,0]);
    blocks(0xd9dce1,19,.015,.8,line);
    blocks(0xfff2cd,.52,.18,.52,line.flatMap(([x])=>[-23,0,23].map(z=>[x,.12,z])));
    blocks(0x74828b,100,14,42,Array.from({length:12},(_,i)=>[i*147,7,240]));
  }
  host.innerHTML=`
    <h3>Explore inside</h3>
    <div class="tour-line"><button data-action="aisle">Cabin walk</button>
    <button data-action="pilot">Pilot’s view</button><button data-action="back" hidden>Back to model</button></div>
    <div class="tour-controls" hidden></div>
    <div data-sim hidden>
      <div class="tour-line">
        <select aria-label="Demo flight phase"><option>Taxi</option><option>Takeoff</option><option>Climb</option><option>Approach</option></select>
        <button data-action="rain" aria-pressed="false">Rain</button>
        <button data-action="wipe" aria-pressed="true">Wipers</button>
        <button data-action="night" aria-pressed="false">Night</button>
        <button data-action="look">Instruments</button>
        <button data-action="centre">Centre</button>
      </div>
      <small class="tour-note"></small>
    </div>`;
  const $=s=>host.querySelector(s), button=k=>$('[data-action="'+k+'"]');
  const cabin=$(".tour-controls"),sim=$("[data-sim]");
  button("aisle").hidden=!tour.configure(p).blocks.length;
  const profile=deckProfile(ac.t);
  sim.querySelector("small").textContent=profile.family+" · "+profile.panels+" display layout · Simulated runway and readings";
  const refresh=cabinControls(cabin,state,()=>tour.configure(p),()=>{});
  function phase() {
    const [name,speed,alt,pitch,flap,gear,bank]=[
      ["taxi",6,0,0,0,1,0],["takeoff",71,0,.08,.48,1,0],
      ["climb",110,450,.14,0,0,.13],["approach",69,56,-.02,1,1,0]
    ][sim.querySelector("select").selectedIndex];
    p.mover={phase:name,speed}; p.pos.y=alt;p.onGround=!alt;
    p.gearExtension=gear;p.pitch=pitch;p.bank=bank;p.wingRig.flap=flap;
    cut.setFlight(p);
  }
  sim.querySelector("select").onchange=phase;phase();
  function draw(aspect) {
    const pilot=mode==="pilot", glass=!pilot && state.mode==="glass";
    airport();runway.visible=!glass;
    scene.background=(pilot?night:state.mood==="night")?dusk:sky;
    camera.aspect=aspect;camera.fov=pilot?(aspect<1?84:68):76;camera.updateProjectionMatrix();
    if(glass) {
      if(!airframe) {
        airframe=buildAircraft(ac,airline);p.model=airframe.group;scene.add(p.model);
        p.doorY=airframe.doorY??3.6;
      }
      p.model.visible=true;
      const d=spec.L*(aspect<1?1.28:.75);
      camera.up.set(0,1,0);camera.position.set(d*Math.sin(state.yaw),d*(.29+state.pitch),d*Math.cos(state.yaw));
      camera.lookAt(0,p.doorY,0);
      tour.render(renderer,p,aspect,false,scene,camera);return;
    }
    if(airframe)airframe.group.visible=false;
    const tilt=pilot?state.pitch-.16+p.pitch:state.pitch-.06;
    const yaw=state.yaw+(pilot?0:state.side*Math.PI/2);
    camera.position.set(pilot&&p.mover.phase==="approach"?-900:0,5+p.pos.y,0);
    camera.up.set(0,1,0);camera.lookAt(camera.position.x+Math.cos(yaw)*Math.cos(tilt),camera.position.y+Math.sin(tilt),Math.sin(yaw)*Math.cos(tilt));
    if(pilot)camera.rotateZ(-p.bank);
    renderer.render(scene,camera);
    if(pilot) {
      deck ||= createFlightDeck(); deck.render(renderer,camera,p,state,night,rain,reduced);
    } else tour.render(renderer,p,aspect,false);
  }
  function show(next) {
    mode=next;drag=null;
    button("back").hidden=!mode;
    cabin.hidden=mode!=="aisle";sim.hidden=mode!=="pilot";
    if(!mode){cut.setPreview(null);return;}
    state.pitch=state.yaw=0;state.forward=false;state.mode=next;
    if(mode==="aisle"){state.row=.87;refresh();}
    cut.setPreview(draw);
  }
  button("aisle").onclick=()=>show("aisle");
  button("pilot").onclick=()=>show("pilot");
  button("back").onclick=()=>show("");
  button("centre").onclick=()=>{state.yaw=state.pitch=0;};
  button("look").onclick=()=>{state.yaw=.4;state.pitch=-.48;};
  for(const k of ["wipe","night","rain"])button(k).onclick=()=>{
    const v=button(k).getAttribute("aria-pressed")!=="true";
    button(k).setAttribute("aria-pressed",v);
    if(k==="wipe")state.wipers=v;
    if(k==="night")night=v;
    if(k==="rain")rain=v?.83:0;
  };
  const canvas=renderer.domElement;
  canvas.addEventListener("pointerdown",e=>{
    if(!mode)return;
    canvas.setPointerCapture?.(e.pointerId);
    drag={x:e.clientX,y:e.clientY,a:state.yaw,b:state.pitch,id:e.pointerId};
  },{signal:control.signal});
  canvas.addEventListener("pointermove",e=>{
    if(!drag||drag.id!==e.pointerId)return;
    state.yaw=drag.a+(e.clientX-drag.x)*.005;
    state.pitch=THREE.MathUtils.clamp(drag.b+(e.clientY-drag.y)*.004,-.8,.62);
  },{signal:control.signal});
  for(const kind of ["pointerup","pointercancel"])canvas.addEventListener(kind,()=>{drag=null;},{signal:control.signal});
  return {ready:phase,exit:()=>show(""),dispose(){
    show("");control.abort();tour.dispose();deck?.dispose();
    for(const a of assets)a.dispose();
    for(const a of airframe?.group.userData.ownedResources||[])a.dispose?.();
  }};
}
