// node --import ./tools/lib/three-loader.mjs tools/inside-test.js
import assert from "node:assert/strict";
import * as THREE from "three";
import {createWindowSeat} from "../public/js/window-seat.js";
import {flightReadings} from "../public/js/flight-deck.js";
import {createCutaway} from "../public/js/cutaway.js";
import {engineGuide,seatGuide} from "../public/js/inside-guide.js";
import {cabinFor,allData} from "../public/js/cabin-data.js";

const listener = new Map();
const elem = () => ({
  style:{setProperty(){}}, classList:{toggle(){},add(){}},
  append(){}, replaceChildren(){}, setAttribute(){}, offsetWidth:56,offsetHeight:22,
  getBoundingClientRect:()=>({left:0,top:0,width:1024,height:660}),
  addEventListener(name,fn){listener.set(name,fn);}, removeEventListener(){},
  getContext:()=>new Proxy({ measureText:()=>({width:94}),
    createRadialGradient:()=>({addColorStop(){}}), createLinearGradient:()=>({addColorStop(){}}),
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})
  },{get:(o,k)=>o[k]??(()=>{})})
});
globalThis.document={...elem(), createElement:elem};
globalThis.window={...elem(),innerWidth:1024,innerHeight:660};
const dom={...elem(),ownerDocument:document}, camera=new THREE.PerspectiveCamera(54,1024/660,2,5000);
const controls={enabled:true,target:new THREE.Vector3()};
const p={group:new THREE.Group(),model:new THREE.Group(),len:38,doorY:3.4,bodyR:2,
  ac:{t:"A20N",gs:125},pos:new THREE.Vector3(0,304.8,0),heading:Math.PI/2};
p.group.add(p.model); p.group.rotation.y=p.heading;
const seat=createWindowSeat({camera,controls,dom});
const calls=[];
const renderer={domElement:dom,shadowMap:{},autoClear:true,clearDepth(){},render(s,c){calls.push([s,c,p.model.visible]);},
  getSize:v=>v.set(1024,660), setViewport(){}};
assert.deepEqual(flightReadings(p),{heading:0,height:1000,gs:125});
seat.enter(()=>p);seat.row=.73;seat.side=1;seat.update();
const old=camera.position.clone();
seat.cockpit=true;seat.update();seat.render(renderer,new THREE.Scene());
assert.ok(camera.getWorldDirection(new THREE.Vector3()).z<-.97);
assert.equal(calls.length,2); assert.equal(calls[0][2],false);
assert.ok(renderer.autoClear && p.model.visible);
assert.ok(calls[1][0].children.length>8);
const deck=calls[1][0], pilot=calls[1][1];
deck.updateMatrixWorld();pilot.updateMatrixWorld();
const panel=deck.children.find(c=>c.userData.display);
const screen=panel.children.find(c=>c.material?.map===panel.userData.display);
const toPFD=screen.localToWorld(new THREE.Vector3(-1.01,0,0)).sub(pilot.position).normalize();
assert.equal(new THREE.Raycaster(pilot.position,toPFD).intersectObjects(deck.children,true)[0].object.uuid,screen.uuid,"Pilot display is obstructed");
p.mover={speed:51.444}; assert.equal(flightReadings(p).gs,100);
seat.cockpit=false;seat.update();assert.ok(camera.position.distanceTo(old)<1e-6);
seat.leave(); assert.equal(camera.fov,54);assert.equal(camera.near,2);assert.ok(controls.enabled);
for(const q of Object.values(allData.E)) assert.ok(engineGuide(q).every(Boolean));
const cut=createCutaway({renderer,stage:elem(),labels:elem(),reduced:true});
import {readFileSync} from "node:fs";
import {loadAircraftModels,hasAircraftModel} from "../public/js/aircraft.js";
const types=["A20N","A359"];
globalThis.fetch=async path=>new Response(path.endsWith("index.json") ? JSON.stringify({types}) : readFileSync(new URL("../public"+path,import.meta.url)));
await loadAircraftModels(types);
assert.ok(types.every(t=>hasAircraftModel(t)));
const hits=[];cut.onPart=topic=>hits.push(topic);
for(const [t,code] of [["A20N","AIC"],["A359","AIC"],["A388","SIA"],["B77F","QTR"],["AT76","IGO"],["GLF6",null]]) {
  const airline=code?{code}:null;
  const m=await cut.show({t},airline,()=>({cls:c=>c.k,engine:"Engine",cockpit:"Cockpit",cargo:"Cargo",tip:"Tips"}));
  cut.tick(.02);
  const cabin=cabinFor(t,airline,{spec:m.spec});
  assert.equal(m.info.classes.reduce((n,c)=>n+c.count,0),cabin.total||0,t);
  for(const b of m.info.classes) {
    assert.ok(seatGuide(t,airline,b.k,cabin)[1]);
    const meshes=m.pieces[b.piece].children.filter(o=>o.userData.topic===b.k && o.geometry.attributes.color);
    assert.ok(meshes.length);
    assert.ok(meshes.every(o=>o.geometry.attributes.position.array.every(Number.isFinite)));
  }
  if(t==="A359") {
    const business=seatGuide(t,airline,"j",cabin);
    assert.match(business[0],/79/);
    cut.focus("j");cut.tick(.02);
    const seat=m.pieces.wall.children.find(o=>o.userData.topic==="j"&&o.geometry.attributes.color);
    const world=new THREE.Matrix4(), pt=new THREE.Vector3();
    seat.getMatrixAt(Math.floor(seat.count/2)+3,world);
    pt.set(0,.65,0).applyMatrix4(world).applyMatrix4(seat.matrixWorld).project(cut.debug.camera);
    const event={clientX:(pt.x+1)*512,clientY:(1-pt.y)*330,button:0,pointerId:1};
    listener.get("pointerdown")(event); listener.get("pointermove")({...event,clientX:event.clientX+30});
    listener.get("pointerup")(event);assert.equal(hits.length,0);
    listener.get("pointerdown")(event);listener.get("pointerup")(event);
    assert.equal(hits.at(-1),"j");
  }
  for(const view of ["whole","apart","cockpit","open"]){cut.setView(view,0);cut.tick(.02);}
  cut.close();
}
console.log("Cockpit, camera restoration, cabin layouts, component selection and view changes passed");

import {cabinLayout,cabinState,cabinTour,createRoom} from "../public/js/cabin-room.js";
import {seatGeometry,poseSeat} from "../public/js/cabin-seats.js";
import {deckProfile,createFlightDeck} from "../public/js/flight-deck.js";
const pod=seatGeometry("pod","#e4b180");
const before=pod.attributes.position.array.slice();
poseSeat(pod,{recline:1,tray:true,closed:true});
assert.notDeepEqual(before,pod.attributes.position.array);
poseSeat(pod,{recline:0});
assert.ok(before.every((x,i)=>Math.abs(x-pod.attributes.position.array[i])<1e-5));
pod.dispose();
const ray=new THREE.Raycaster();
const center=room=>{
  room.scene.updateMatrixWorld(true);room.camera.updateMatrixWorld(true);
  ray.setFromCamera({x:0,y:0},room.camera);
  const list=[];
  room.scene.traverseVisible(o=>{if(o.isMesh)list.push(o);});
  return ray.intersectObjects(list,false)[0]?.object.geometry.type;
};
for(const [t,airline,len,bodyR,upper] of [["A20N","IGO",37.6,1.97,""],["A359","AIC",67,3,""],["A388","SIA",72,3.5,"u"],["AT76","IGO",27,1.4,""]]){
  const sample={ac:{t},airline,len,bodyR};
  const layout=cabinLayout(sample,upper),room=createRoom(layout);
  for(const b of layout.blocks)for(const side of [-1,1]){
    const state={...cabinState(),side,row:.5-(b.from+b.to)/(2*layout.length)};
    room.update(sample,state,.6,false);
    assert.equal(center(room),undefined,t+" obstructed window "+b.k);
    room.update(sample,{...state,shade:1},1.6,false);
    assert.equal(center(room),"BoxGeometry");
    room.update(sample,{...state,forward:true},1.6,true);
    assert.equal(center(room),"PlaneGeometry",t+" blocked screen "+b.k);
    room.update(sample,{...state,mode:"aisle",closed:true,recline:.6},1.6,true);
    assert.ok(Number.isFinite(room.camera.position.x));
  }
  room.dispose();
}
assert.equal(cabinLayout({ac:{t:"B77F"},freighter:true}).blocks.length,0);
const glassState={...cabinState(),mode:"glass"};
const tour=cabinTour(glassState), sampleMesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());
p.model.add(sampleMesh);
const original=sampleMesh.material;
assert.throws(()=>tour.render({render(){
  assert.ok(sampleMesh.material.transparent);
  assert.ok(p.model.children.length>1);
  throw Error("draw interrupted");
}},p,1.6,false,new THREE.Scene(),camera),/draw interrupted/);
assert.equal(sampleMesh.material,original);
assert.equal(p.model.children.length,1);
tour.dispose();
for(const t of ["B38M","A359","AT76","E75L"]) {
  const cockpit=createFlightDeck();
  const aircraft={...p,ac:{t},wingRig:{flap:1},gearExtension:1};
  cockpit.render(renderer,camera,aircraft,{yaw:0,pitch:0,wipers:true},true,.8,false);
  const g=calls.at(-1)[0].children.find(o=>o.userData.display);
  assert.equal(g.userData.profile.type,t);
  const r=g.userData.instruments;
  const flap=r.flaps.rotation.z, light=r.lamps[0].color.getHex();
  aircraft.wingRig.flap=0;aircraft.gearExtension=0;
  cockpit.render(renderer,camera,aircraft,{yaw:0,pitch:0},false,0,false);
  assert.notEqual(r.flaps.rotation.z,flap);assert.notEqual(r.lamps[0].color.getHex(),light);
  cockpit.dispose();
}
assert.equal(deckProfile("B38M").panels,4);
assert.equal(deckProfile("A359").control,"stick");
console.log("Window and screen sightlines, recline, upper decks, X-ray restoration and cockpit rigs passed");

// These diagrams use discrete slider steps. Check the full range for each.
const {diagram}=await import("../public/js/engineering.js");
for(const [topic,max] of Object.entries({engine:100,wing:3,gear:100,tail:60,air:40,fuel:100,seats:100,exit:100,instruments:60})){
  for(let v=0;v<=max;v++){
    const {svg,note,value}=diagram(topic,v);
    assert.ok(note && value && svg.includes("<"),topic);
    assert.doesNotMatch(svg,/NaN|undefined|Infinity/);
    if(topic==="fuel"){
      const tanks=[...svg.matchAll(/>([\d.]+)%</g)].map(m=>+m[1]);
      assert.equal(tanks.reduce((a,b)=>a+b,0),v);
    }
  }
  assert.notEqual(diagram(topic,0).svg,diagram(topic,max).svg);
}
assert.match(diagram("engine",50,true).note,/propeller/);
const {buildMumbai,highway,juhuStrips}=await import("../public/js/mumbai.js");
const bom=JSON.parse(readFileSync(new URL("../public/data/bom.json",import.meta.url)));
const lanes=highway(bom.roads);
assert.equal(lanes.length,2);
assert.ok(lanes[0].at(-1).z < -1500 && lanes[1].at(-1).z > 1500);
juhuStrips(bom.origin).forEach(([a,b],i)=>assert.ok(Math.abs(Math.hypot(a[0]-b[0],a[1]-b[1])-[1132,725][i])<5));
for(const mobile of [true,false]){
  const m=buildMumbai(bom,mobile);
  const mesh=name=>m.group.getObjectByName(name);
  const cars=mesh("Western Express Highway"),positions=cars.instanceMatrix.array.slice();
  assert.ok(mesh("Runway holding signs").count>0);
  assert.equal(mesh("Mithi high water").material.visible,false);
  m.setWet(1);m.setNight(true);m.tick(750,.1);
  assert.notDeepEqual(positions,cars.instanceMatrix.array);
  for(const name of ["Wet edge reflections","Mithi high water"])assert.ok(mesh(name).material.visible);
  m.group.traverse(o=>{if(o.isInstancedMesh)assert.ok(o.instanceMatrix.array.every(Number.isFinite),o.name);});
  m.setNight(false);m.setWet(0);
  assert.equal(mesh("Traffic lights").visible,false);
  assert.equal(mesh("Wet edge reflections").material.visible,false);
}
console.log("Engineering diagrams, Juhu, highway traffic and monsoon scenery passed");
