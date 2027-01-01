import * as THREE from "three";
import { cabinFor, CLASS_NAMES } from "./cabin-data.js";
import { planSeats, seatAcross, seatGeometry, poseSeat, upholstery, rounded } from "./cabin-seats.js";
import { airlineFor } from "./info.js";

export const cabinState = () => ({mode:"window", row:.42, side:-1, deck:"", recline:0,
  screen:true, page:0, shade:0, closed:false, tray:false, mood:"auto", forward:false, yaw:0, pitch:0});

export function cabinLayout(p,deck="") {
  const airline=airlineFor((p.airline || "")+"0") || airlineFor(p.ac?.flight);
  const code=p.airline || airline?.code;
  const cabin=cabinFor(p.ac?.t,{code},{freighter:!!p.freighter,spec:{L:p.len}});
  const upper=cabin.seats.some(c=>c.deck==="u");
  const seats=cabin.seats.filter(c=>(c.deck || "")===(upper?deck:""));
  const length=(p.len||38)*(deck==="u" && /^B74/.test(p.ac?.t)?.28:.66);
  const half=Math.max(.8,(p.bodyR||2)*(deck==="u"?.78:.89));
  const blocks=seats.length?planSeats(seats,-length/2,length/2):[];
  for(const b of blocks) {
    b.pod=b.pitch>1.5;
    b.layout=seatAcross(b.groups,b.pod?.6:.84);
    const first=b.groups[0];
    b.aisle=(b.layout.at[first-1]+b.layout.at[first])*half/2;
  }
  return {blocks,half,length,upper,code,airline,cabin};
}

export function currentSection(layout,state) {
  const x=layout.length*(.5-state.row);
  return layout.blocks.find(b=>x>=b.to) || layout.blocks.at(-1);
}

export function createRoom(layout) {
  const {blocks,half,length,code,airline}=layout;
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(74,1,.018,160);
  const floor=new THREE.Group(), shell=new THREE.Group(), people=new THREE.Group();
  scene.add(floor,shell,people);
  const hemi=new THREE.HemisphereLight(0xfff7ec,0x8a91aa,1.95);
  const fill=new THREE.DirectionalLight(0xffead6,1.65);
  fill.position.set(-2,5,2);scene.add(hemi,fill);
  const resources=new Set(), keep=r=>{ resources.add(r);return r; };
  const mat=(color,extra={})=>keep(new THREE.MeshStandardMaterial({color,roughness:.78,...extra}));
  const trim=mat(0xe1dfd9,{side:THREE.DoubleSide}), bevel=mat(0xa6abb3), dark=mat(0x252e40);
  const led=keep(new THREE.MeshBasicMaterial({color:0xffecd3,toneMapped:false}));
  function mesh(parent,geo,m,x=0,y=0,z=0) {
    const q=new THREE.Mesh(keep(geo),m);q.position.set(x,y,z);parent.add(q);return q;
  }
  const box=(parent,m,x,y,z,w,h,d)=>mesh(parent,new THREE.BoxGeometry(w,h,d),m,x,y,z);
  const dummy=new THREE.Object3D();
  function instances(parent,geo,m,list) {
    keep(geo);
    if(!list.length)return;
    const obj=keep(new THREE.InstancedMesh(geo,m,list.length));
    list.forEach(([x,y,z,sx=1,sy=1,sz=1],i)=>{
      dummy.position.set(x,y,z);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();obj.setMatrixAt(i,dummy.matrix);
    });
    parent.add(obj);return obj;
  }
  const height=half<1.3?1.87:2.24;
  box(floor,dark,0,-.04,0,length+.7,.08,half*2);
  box(shell,trim,0,height,0,length+.8,.1,half*2);
  // Fine alternating warp and weft. Mipmaps remove the pattern at aisle distances.
  const thread=new Uint8Array(64*64*4);
  for(let y=0;y<64;y++)for(let x=0;x<64;x++){
    const n=226+(((x>>1)+(y>>1))%2)*15+((x+y)%2)*12;
    thread.set([n,n,n,255],4*(64*y+x));
  }
  const weave=keep(new THREE.DataTexture(thread,64,64));
  weave.wrapS=weave.wrapT=THREE.RepeatWrapping;weave.repeat.set(4,4);
  weave.generateMipmaps=true;weave.minFilter=THREE.LinearMipmapLinearFilter;weave.needsUpdate=true;
  const bodies=[],heads=[],rigs=[];
  for(const b of blocks) {
    const cloth=upholstery(code,b.k,airline?.color);
    const at=b.layout.at, width=half*b.layout.width*.94, list=[];
    const scale=Math.min(1.2,b.step/(b.pod?1.7:.79));
    for(const row of b.rows) for(let i=0;i<row.n;i++) {
      const z=at[i]*half;
      list.push([row.x,0,z,scale,1,width]);
      if((list.length*19)%7===0) continue;
      const x=row.x-(b.pod?.29:.075)*scale;
      bodies.push([x,.764,z,.235,.49,Math.min(.36,width*.59)]);
      heads.push([x-.015,1.097,z,.165,.211,.177]);
    }
    const geo=seatGeometry(b.pod?"pod":b.k,cloth.accent,cloth.cloth);
    const seats=instances(floor,geo,mat(0xffffff,{vertexColors:true,map:weave}),list);
    rigs.push({b,geo,seats});
    const stripe=mat(cloth.accent);
    for(const side of [-1,1])box(floor,stripe,(b.from+b.to)/2,.006,b.aisle+side*.17,b.from-b.to,.007,.016);
  }
  instances(people,rounded(1,1,1,.29),mat(0x496080),bodies);
  instances(people,new THREE.SphereGeometry(.5,10,8),mat(0x986f58),heads);
  people.visible=false;
  const segments=Math.max(3,Math.round(length/.84)), step=length/segments;
  const frame=new THREE.Shape();
  frame.moveTo(-step/2,-1.1);frame.lineTo(step/2,-1.1);frame.lineTo(step/2,height);frame.lineTo(-step/2,height);frame.closePath();
  const hole=new THREE.Path();hole.absellipse(0,0,.184,.253,0,Math.PI*2,true);frame.holes.push(hole);
  const wall=new THREE.ShapeGeometry(frame,32);
  const rims=[],windows=[],lockers=[],shades=[];
  for(const side of [-1,1]) {
    for(let i=0;i<segments;i++){
      const x=-length/2+(i+.5)*step;
      windows.push([x,1.09,side*half]);
      rims.push([x,1.09,side*(half-.01),.185,.254,.29]);
      lockers.push([x,height-.24,side*(half-.205),step-.012,.405,.47]);
      shades.push([x,1.09,side*(half+.012)]);
    }
    box(shell,led,0,height-.448,side*(half-.32),length,.018,.052);
    box(shell,bevel,0,.67,side*(half-.017),length,.044,.05);
    box(shell,trim,side*(length/2+.08),height/2,0,.12,height,half*2);
    box(shell,dark,side*(length/2+.012),.9,0,.025,1.79,.68);
  }
  const walls=instances(shell,wall,trim,windows);
  const rim=instances(shell,new THREE.TorusGeometry(1,.078,8,36),bevel,rims);
  instances(shell,rounded(1,1,1,.135),trim,lockers);
  const shade=instances(shell,rounded(.414,.55,.018,.008),mat(0xc0beb9),shades);
  const brand=document.createElement("canvas");brand.width=768;brand.height=180;
  const logo=brand.getContext("2d");
  logo.fillStyle="#111e35"; logo.fillRect(0,0,768,180);
  logo.fillStyle=upholstery(code,"y",airline?.color).accent;
  logo.fillRect(0,160,768,12);logo.fillStyle="#fff";logo.textAlign="center";
  logo.font="600 72px sans-serif";logo.fillText(airline?.name || code || "Tiny BOM",384,108,718);
  const brandTex=keep(new THREE.CanvasTexture(brand));brandTex.colorSpace=THREE.SRGBColorSpace;
  for(const side of [-1,1]){
    const plaque=mesh(shell,new THREE.PlaneGeometry(1.07,.25),keep(new THREE.MeshBasicMaterial({map:brandTex})),side*(length/2-.03),1.52,0);
    plaque.rotation.y=-side*Math.PI/2;
  }
  const c=document.createElement("canvas"); c.width=512;c.height=288;
  const ctx=c.getContext("2d"), tex=keep(new THREE.CanvasTexture(c));tex.colorSpace=THREE.SRGBColorSpace;
  const display=mesh(shell,new THREE.PlaneGeometry(.32,.18),keep(new THREE.MeshBasicMaterial({map:tex,toneMapped:false})));
  display.rotation.y=-Math.PI/2;
  const casing=mesh(shell,rounded(.356,.216,.03,.012),dark);
  casing.rotation.y=-Math.PI/2;
  const table=new THREE.Group();shell.add(table);
  mesh(table,rounded(.023,.292,.362,.011),bevel,0,.146,0);
  box(table,trim,-.014,.146,0,.009,.257,.33);
  mesh(table,new THREE.CylinderGeometry(.015,.015,.35,10),dark).rotation.x=Math.PI/2;

  let lastPage="";
  function paint(p,state) {
    const alt=Math.round((p.pos?.y||0)/.3048/10)*10;
    const key=[state.page,alt,p.ac?.flight].join("|");
    if(lastPage===key)return;
    lastPage=key;
    ctx.fillStyle="#0a1a32";ctx.fillRect(0,0,512,288);
    ctx.fillStyle="#7ee1d7";ctx.font="bold 23px sans-serif";
    ctx.fillText((airline?.name||code||"Tiny BOM")+"   /   "+(p.ac?.flight||p.ac?.t||""),26,46,460);
    ctx.fillStyle="#ffffff";ctx.font="bold 42px sans-serif";
    ctx.fillText(["Flight information","Cabin guide","Mumbai"][state.page],26,111,460);
    ctx.font="26px sans-serif";
    const lines=[["Height above airport",alt.toLocaleString("en-IN")+" ft"],
      ["Use the tray and blind controls","or explore the aisle."],["Chhatrapati Shivaji Maharaj","International Airport · BOM"]][state.page];
    lines.forEach((s,i)=>ctx.fillText(s,26,170+i*40,455));tex.needsUpdate=true;
  }
  let omitted=null;
  const saved=new THREE.Matrix4(), hidden=new THREE.Matrix4().makeTranslation(0,-500,0);
  function update(p,state,aspect,night) {
    const b=currentSection(layout,state);
    if(!b)return;
    const walk=state.mode==="aisle", outside=state.mode==="glass";
    const x=length*(.5-state.row);
    const row=b.rows.reduce((best,r)=>Math.abs(r.x-x)<Math.abs(best.x-x)?r:best);
    const z=state.side*half*Math.abs(b.layout.at[0]);
    const wx=Math.round((row.x+length/2)/step-.5)*step+step/2-length/2;
    const sideLook=!walk && !state.forward;
    // The camera replaces the seated traveller. Remove only that instance,
    // then align the closest aperture with the seat rather than the bulkhead.
    const active=rigs.find(r=>r.b===b).seats;
    const index=b.rows.indexOf(row)*b.across+(state.side<0?0:row.n-1);
    if(omitted && (walk || outside || active!==omitted.mesh || index!==omitted.index)) {
      omitted.mesh.setMatrixAt(omitted.index,saved);omitted.mesh.instanceMatrix.needsUpdate=true;omitted=null;
    }
    if(!walk && !outside && !b.pod && !omitted) {
      active.getMatrixAt(index,saved);active.setMatrixAt(index,hidden);
      active.instanceMatrix.needsUpdate=true;omitted={mesh:active,index};
    }
    for(const obj of [walls,rim,shade])obj.position.x=walk?0:row.x-wx;

    const yaw=state.yaw+(sideLook?state.side*Math.PI/2:0);
    const tilt=state.pitch+(walk?-.15:sideLook?-.055:b.pod?-.18:-.31)+(!walk?state.recline*.09:0);
    const aisle=state.side<0?b.aisle:-b.aisle;
    camera.position.set(walk?THREE.MathUtils.clamp(x,-length/2+.32,length/2-.72):sideLook?row.x:row.x-.064,
      walk?Math.min(1.57,height-.34):1.11-state.recline*.108,
      walk?aisle:sideLook?state.side*(half-.34):z);
    camera.lookAt(camera.position.x+Math.cos(tilt)*Math.cos(yaw),camera.position.y+Math.sin(tilt),camera.position.z+Math.cos(tilt)*Math.sin(yaw));
    camera.aspect=aspect;camera.fov=walk?76:aspect<1?89:78;camera.updateProjectionMatrix();
    const mood=state.mood==="auto"?(night?"night":p.onGround?"boarding":"day"):state.mood;
    hemi.intensity=mood==="night"?.52:1.98;fill.intensity=mood==="night"?.38:1.6;
    hemi.color.setHex(mood==="night"?0x829dff:mood==="boarding"?0xffdcad:0xf3f8ff);
    led.color.setHex(mood==="night"?0x7899ff:mood==="boarding"?0xffc68a:0xfff6e7);
    shade.position.y=(1-state.shade)*.54;
    shell.visible=!outside; people.visible=outside;
    for(const r of rigs)poseSeat(r.geo,r.b===b && !outside?
      (walk?state:{...state,tray:false,recline:0}):rest);
    casing.visible=!walk && !outside && !sideLook;
    table.visible=casing.visible && state.tray;
    display.visible=state.screen && casing.visible;
    if(casing.visible) {
      const ahead=row.x+(b.pod?.625:Math.max(.245,b.step-.436*Math.min(1.2,b.step/.79)-.064));
      display.position.set(Math.min(length/2-.065,ahead),.985,z);
      casing.position.copy(display.position); casing.position.x+=.016;
      table.position.set(display.position.x-.012,.705,z);table.rotation.z=Math.PI/2;
      if(display.visible) paint(p,state);
    }
  }
  const rest={recline:0,screen:true};
  return {scene,camera,floor,people,layout,update,
    dispose(){for(const r of resources)r.dispose();resources.clear();}};
}

// Shared controller for the live ride and the studio. Keep just the active deck in memory.
export function cabinTour(state) {
  let layout, room, key;
  const ghosts=new Map();
  function dispose() {
    room?.dispose(); room=null; key=null;
    for(const material of ghosts.values()) material.dispose();
    ghosts.clear();
  }
  function configure(p) {
    const id=[p.ac?.t,p.airline,p.ac?.flight,p.len,p.bodyR,p.freighter,state.deck].join("/");
    if(id!==key) { dispose(); layout=cabinLayout(p,state.deck); key=id; }
    return layout;
  }
  function render(renderer,p,aspect,night,world,view) {
    if(!configure(p).blocks.length) return;
    room ||= createRoom(layout);
    room.update(p,state,aspect,night);
    if(state.mode==="glass" && world) {
      // Materials can be shared with neighbouring aircraft. Swap only this
      // aircraft's meshes for one render and restore even on context loss.
      const changed=[];
      function ghost(m) {
        if(!ghosts.has(m)) {
          const clone=m.clone();clone.transparent=true;clone.depthWrite=false;clone.opacity=.145;
          ghosts.set(m,clone);
        }
        return ghosts.get(m);
      }
      try {
        p.model.traverse(o=>{
          if(!o.isMesh)return;
          changed.push([o,o.material]);
          o.material=Array.isArray(o.material)?o.material.map(ghost):ghost(o.material);
        });
        for(const obj of [room.floor,room.people]) {
          obj.position.set(0,(p.doorY??3.5)+(state.deck?2.55:0),0);
          p.model.add(obj);
        }
        renderer.render(world,view);
      } finally {
        for(const [o,m] of changed)o.material=m;
        for(const obj of [room.floor,room.people]) { obj.position.setScalar(0); room.scene.add(obj); }
      }
      return;
    }
    const auto=renderer.autoClear;
    try {
      renderer.autoClear=false;renderer.clearDepth();
      renderer.render(room.scene,room.camera);
    } finally { renderer.autoClear=auto; }
  }
  return {configure,render,dispose};
}

export function cabinControls(host,state,getLayout,onChange) {
  host.innerHTML=`
    <div class="tour-line">
      <select aria-label="View" data-field="mode"><option value="window">Window</option><option value="front">Seatback</option><option value="aisle">Walk aisle</option><option value="glass">X-ray</option></select>
      <select aria-label="Cabin section" data-field="section"></select>
      <select aria-label="Deck" data-field="deck"><option value="">Main deck</option><option value="u">Upper deck</option></select>
      <select aria-label="Cabin lighting" data-field="mood"><option value="auto">Auto light</option><option value="day">Daylight</option><option value="boarding">Boarding</option><option value="night">Night</option></select>
    </div>
    <div class="tour-line" data-travel><button type="button" data-step="-1">Forward</button><input type="range" aria-label="Aisle position" min="0" max="1000" data-field="walk"><button type="button" data-step="1">Aft</button></div>
    <div class="tour-line" data-fixtures>
      <label>Recline <input type="range" min="0" max="100" data-field="recline"></label>
      <label>Shade <input type="range" min="0" max="100" data-field="shade"></label>
      <button type="button" data-switch="tray">Tray</button>
      <button type="button" data-switch="closed">Suite door</button>
      <button type="button" data-switch="screen">Screen</button>
      <button type="button" data-switch="page">Next page</button>
    </div>
    <small class="tour-note">Illustrative fit · Drag to look around</small>`;
  const el=sel=>host.querySelector(sel), field=k=>el('[data-field="'+k+'"]');
  let last;
  function refresh() {
    const layout=getLayout(), b=layout && currentSection(layout,state);
    host.hidden=!b || state.mode==="cockpit";
    if(host.hidden)return;
    if(last!==layout) {
      field("section").replaceChildren(...layout.blocks.map((v,i)=>new Option(layout.cabin.kind==="private"?"Club seats":CLASS_NAMES[v.k],i)));
      last=layout;
    }
    field("section").value=layout.blocks.indexOf(b);
    el(".tour-note").textContent=[layout.code || "Cabin", b.ab, "Illustrative fit", "Drag to look around"].join(" · ");
    field("deck").hidden=!layout.upper;
    field("mode").value=state.forward?"front":state.mode;
    for(const k of ["mood","deck"])field(k).value=state[k];
    for(const k of ["shade","recline"])field(k).value=state[k]*100;
    field("walk").value=state.row*1000;
    el("[data-travel]").hidden=state.mode!=="aisle";
    el("[data-fixtures]").hidden=state.mode==="glass";
    for(const button of host.querySelectorAll("[data-switch]")) {
      const k=button.dataset.switch;
      button.hidden=(k==="closed"&&!b.pod)||(k==="page"&&!state.screen);
      if(k!=="page")button.setAttribute("aria-pressed",!!state[k]);
    }
  }
  host.addEventListener("input",e=>{
    const k=e.target.dataset.field, v=e.target.value;
    if(!k)return;
    if(k==="mode") {
      state.mode=v==="front"?"window":v;state.forward=v==="front";
    } else if(k==="section") {
      const layout=getLayout(), b=layout.blocks[+v];
      state.row=.5-(b.from+b.to)/(2*layout.length);
    } else if(k==="walk") state.row=v/1000;
    else if(k==="shade"||k==="recline")state[k]=v/100;
    else state[k]=v;
    if(k!=="walk" && k!=="mood")state.yaw=state.pitch=0;
    if(k==="shade"){state.mode="window";state.forward=false;}
    if(k==="deck" || k==="section"){state.closed=false;state.recline=0;state.tray=false;}
    if(k==="recline" && state.mode!=="aisle")state.forward=true;
    onChange(k);refresh();
  });
  host.addEventListener("click",e=>{
    const {step,switch:k}=e.target.dataset;
    if(step)state.row=THREE.MathUtils.clamp(state.row+Number(step)*.8/getLayout().length,0,1);
    else if(k) {
      if(k==="page")state.page=(state.page+1)%3;
      else state[k]=!state[k];
      if(k==="closed") {state.mode="aisle";state.forward=false;state.yaw=state.side*1.32;state.pitch=-.59;}
      else {state.mode="window";state.forward=true;state.yaw=0;state.pitch=k==="tray"?-.42:0;}
    } else return;
    onChange(k||"walk");refresh();
  });
  return refresh;
}
