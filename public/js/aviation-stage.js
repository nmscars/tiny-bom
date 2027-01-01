import * as THREE from "three";
import {buildAircraft} from "./aircraft.js";
import {airlineFor} from "./info.js";
import {liveries} from "./eras.js";

// Both airframes keep the same metres-to-pixels ratio at every view angle.
export function comparisonLayout(left,right){
  const width=left.span+right.span+14;
  return {width,depth:Math.max(left.L,right.L),centres:[-(right.span+14)/2,(left.span+14)/2]};
}

export function stage(canvas,renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false})){
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio||1,1.65));
  const scene=new THREE.Scene(),cam=new THREE.OrthographicCamera(-100,100,100,-100,.1,1800);
  const key=new THREE.DirectionalLight(0xfff1da,2.25);
  key.position.set(-70,140,85);scene.add(key,new THREE.HemisphereLight(0xf6fbff,0x89949d,1.85));
  const world=new THREE.Group(),assets=new Set();
  scene.add(world);
  let oldW=0,oldH=0,layout,active,point=0,elevation=58,frame=0,last=0,play=false;
  const keep=o=>{assets.add(o);return o;};
  const cube=keep(new THREE.BoxGeometry());
  const materials=new Map();
  function block(x,y,z,w,h,d,ink){
    if(!materials.has(ink))materials.set(ink,keep(new THREE.MeshLambertMaterial({color:ink})));
    const q=new THREE.Mesh(cube,materials.get(ink));q.position.set(x,y,z);q.scale.set(w,h,d);world.add(q);return q;
  }
  function aircraft(t,code,variant){
    const model=buildAircraft({t,liveryVariant:variant},code?airlineFor(code+"0"):null,liveries[code]);
    // The airport PMREM belongs to the main WebGL context. Only share
    // regular maps and geometry with this separate canvas.
    const copies=new Map();
    model.group.traverse(o=>{
      if(!o.material?.envMap)return;
      if(!copies.has(o.material)){
        const copy=keep(o.material.clone());copy.envMap=null;
        copies.set(o.material,copy);
      }
      o.material=copies.get(o.material);
    });
    const base=new THREE.Group();world.add(base);base.add(model.group);
    const shadow=new THREE.Mesh(keep(new THREE.CircleGeometry(1,36)),keep(new THREE.MeshBasicMaterial({transparent:true,opacity:.2,color:0x081827,depthWrite:false})));
    shadow.rotation.x=-Math.PI/2;shadow.scale.set(model.L*.53,model.span*.28,1);shadow.position.set(1,.11,-1);
    base.add(shadow);
    return {base,model};
  }
  function clear(){
    cancelAnimationFrame(frame);play=false;active=null;layout=null;
    world.traverse(o=>{
      for(const resource of o.userData.ownedResources||[]){
        resource.map?.dispose();resource.dispose();
      }
    });
    world.clear();
    for(const resource of assets)if(resource!==cube && !resource.isMeshLambertMaterial){resource.dispose();assets.delete(resource);}
    // Aircraft skin geometry and materials belong to the shared aircraft cache.
    last=0;
  }
  function draw(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const aspect=w/h;
    if(w!==oldW || h!==oldH){renderer.setSize(w,h,false);oldW=w;oldH=h;}
    const rad=elevation*Math.PI/180;
    const target=new THREE.Vector3();
    let width;
    if(layout){
      width=Math.max(layout.width+14,(layout.depth+16)*aspect);
    }else{
      target.set(active.base.position.x*.62,5,-20);
      width=Math.max(164,aspect*99);
    }
    cam.left=-width/2;cam.right=width/2;cam.top=width/2/aspect;cam.bottom=-cam.top;
    cam.position.copy(target).add(new THREE.Vector3(0,500*Math.sin(rad),500*Math.cos(rad)));
    cam.lookAt(target);cam.updateProjectionMatrix();renderer.render(scene,cam);
  }
  function compare(a,b,tilt){
    clear();scene.background=new THREE.Color(0x14293c);elevation=tilt;
    layout=comparisonLayout(a.spec,b.spec);
    const grid=new THREE.GridHelper(500,50,0x567084,0x254258);
    keep(grid.geometry);keep(grid.material);world.add(grid);
    [a,b].forEach(({type,code},i)=>{
      const {base}=aircraft(type,code);
      base.rotation.y=Math.PI/2;base.position.x=layout.centres[i];
      const span=i?b.spec.span:a.spec.span;
      block(base.position.x,.04,layout.depth/2+3,span,.07,.45,i?0xffc471:0x59d3e2);
    });
    draw();
  }
  function position(v){
    point=v;
    active.base.position.x=(v-.5)*190;
    for(const wheel of active.model.wheels?.axles||[])wheel.mesh.rotation.z=-point*190/wheel.r;
    for(const fan of active.model.fanRotors||[])fan.rotation.x=point*820;
    draw();
  }
  function era(e,v){
    clear();scene.background=new THREE.Color(e.year<2014?0xe5c298:0xbcdbe5);elevation=17;
    const old=e.year<2014;
    block(0,-.55,0,850,1,850,0x8f9983);
    block(0,-.19,-30,680,.36,180,0x8f969a);
    block(0,.01,0,680,.04,31,0x525b62);
    block(0,.05,0,680,.02,.24,0xffcd56);
    for(let i=-20;i<=20;i++){
      block(i*14,.06,15,7,.04,.32,0xefeedd);
      block(i*14,.06,-15,7,.04,.32,0xefeedd);
    }
    const sections=old?3:5;
    for(let i=0;i<sections;i++){
      const x=(i-(sections-1)/2)*(old?102:61),z=old?-112:-119+Math.abs(i-2)*9;
      const h=old?15:25;
      block(x,h/2,z,old?99:63,h,28,old?0xc3af96:0x587682);
      for(let j=0;j<3;j++)block(x,h*(.23+j*.29),z+14.1,old?97:61,old?2.3:4,.5,0x304553);
      block(x,h+.6,z,old?101:65,1.6,old?32:43,0xece8da);
      for(let j=-2;j<=2;j++){
        block(x+j*(old?19:12),h/2,z+15,old?1.3:2,h,1.5,0xeae1cb);
        if(!old)block(x+j*12,h+1.6,z,7,.5,13,0x7e9fa1);
      }
    }
    for(const x of [-97,92]){
      block(x,5,-82,5,4,29,0xe5ded1);block(x,5,-68,7,5,6,0x455e6c);
    }
    for(let i=1;i<3;i++){
      const {base}=aircraft(...e.fleet[i]);base.position.set(i===1?-61:55,0,-60);
      base.rotation.y=i===1?2.83:.35;
    }
    active=aircraft(...e.fleet[0]);position(v);
  }
  function toggle(fn){
    play=!play;last=0;cancelAnimationFrame(frame);
    function loop(t){
      if(!play||!active)return;
      const dt=last?Math.min(.1,(t-last)/1000):0;last=t;
      position(Math.min(1,point+dt/26));fn(point);
      if(point<1)frame=requestAnimationFrame(loop);else play=false;
    }
    if(play){if(point>=1)position(0);frame=requestAnimationFrame(loop);}
    return play;
  }
  const resize=new ResizeObserver(()=>{if(active||layout)draw();});resize.observe(canvas);
  return {compare,era,toggle,position,tilt(v){elevation=v;draw();},clear,dispose(){
    clear();resize.disconnect();for(const r of assets)r.dispose();renderer.dispose();
  }};
}
