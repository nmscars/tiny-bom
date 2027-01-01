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
