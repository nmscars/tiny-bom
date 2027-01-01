import * as THREE from "three";
import { cockpitFacts } from "./cabin-data.js";
const clamp = THREE.MathUtils.clamp;

function screenTexture() {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 192;
  const g = c.getContext("2d");
  g.fillStyle = "#05070a"; g.fillRect(0, 0, 1024, 192);
  const w = 158, xs = [8, 176, 350, 516, 690, 858];
  xs.forEach((x, i) => {
    g.save(); g.beginPath(); g.rect(x, 10, w, 172); g.clip();
    g.fillStyle = "#0a0f16"; g.fillRect(x, 10, w, 172);
    if (i === 0 || i === 5) {                              // horizon
      g.fillStyle = "#2f8fe0"; g.fillRect(x + 32, 34, 92, 56); g.fillStyle = "#8a5526"; g.fillRect(x + 32, 90, 92, 56);
      g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 32, 90); g.lineTo(x + 124, 90); for (const y of [62, 76, 104, 118]) { g.moveTo(x + 62, y); g.lineTo(x + 94, y); } g.stroke();
      g.fillStyle = "#ffcf3a"; g.fillRect(x + 46, 88, 20, 5); g.fillRect(x + 90, 88, 20, 5);
      g.fillStyle = "#39424d"; g.fillRect(x + 6, 30, 20, 120); g.fillRect(x + 130, 30, 20, 120);
    } else if (i === 1 || i === 4) {                       // map
      g.strokeStyle = "#dfe6ee"; g.lineWidth = 2; g.beginPath(); g.arc(x + w / 2, 160, 118, Math.PI * 1.2, Math.PI * 1.8); g.stroke();
      g.strokeStyle = "#4be08a"; g.lineWidth = 3; g.beginPath(); g.moveTo(x + w / 2, 160); g.lineTo(x + w / 2 + 8, 96); g.lineTo(x + w / 2 - 22, 46); g.stroke();
      g.fillStyle = "#ffcf3a"; g.beginPath(); g.moveTo(x + w / 2, 148); g.lineTo(x + w / 2 - 9, 170); g.lineTo(x + w / 2 + 9, 170); g.fill();
    } else {                                               // engines and systems
      g.lineWidth = 4;
      for (const [cx, cy] of [[44, 52], [112, 52], [44, 116], [112, 116]]) { g.strokeStyle = "#dfe6ee"; g.beginPath(); g.arc(x + cx, cy + 6, 24, Math.PI * 0.8, Math.PI * 1.9); g.stroke(); g.strokeStyle = "#4be08a"; g.beginPath(); g.moveTo(x + cx, cy + 6); g.lineTo(x + cx + 15, cy - 9); g.stroke(); }
    }
    g.restore();
  });
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
function switchTexture() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const g = c.getContext("2d"); g.fillStyle = "#4a525c"; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const lit = (x * 7 + y * 5) % 9 === 0; g.fillStyle = lit ? "#ffb84d" : (x + y * 3) % 5 === 0 ? "#dfe4ea" : "#20262d";
    g.fillRect(12 + x * 30, 12 + y * 30, 17, 13);
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
// Everything the pilots use. x = 0 is the instrument panel, looking forward along +x; y = 0 the floor.
export function deckProfile(type="") {
  const t=String(type).toUpperCase();
  const control=cockpitFacts(t).control;
  const [family,panels,tone,span] =
    /^AT/.test(t) ? ["ATR",5,0x484d56,1.18] :
    /^E[1792]/.test(t) ? ["Embraer",5,0x373d47,1.35] :
    /^A(3|2|1|B)/.test(t) ? ["Airbus",6,0x53677d,1.5] :
    /^B/.test(t) ? ["Boeing",/^B3.M/.test(t)?4:/^B78/.test(t)?5:6,/^B7[457]/.test(t)?0x64574e:0x454951,1.47] :
    ["Flight deck",6,0x404957,1.32];
  return {family,panels,tone,span,control,type:t};
}

export function buildCockpit(half, control, keep, type="") {
  const profile=deckProfile(type);
  const g = new THREE.Group();
  const mat = (color, more = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...more }));
  const dark = mat(profile.tone), seat = mat(0x4c6a8c), wool = mat(0xc9b795), metal = mat(0xb9c1c9, { metalness: 0.5, roughness: 0.35 }), grip = mat(0x15181c);
  const add = (geo, m, x = 0, y = 0, z = 0, rz = 0) => { keep(geo); const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.z = rz; g.add(q); return q; };
  const w = half * 2 * 0.86, k = clamp(half / 1.5, 0.5, 1.15), sz = Math.min(0.56 * k + 0.05, half * 0.5);
  // instrument panel, with the screens facing the pilots
  add(new THREE.BoxGeometry(0.2, 0.66, w), dark, 0.05, 0.8, 0, -0.16);
  const scr = add(new THREE.PlaneGeometry(w * 0.94, w * 0.94 * 0.1875 * 1.15), keep(new THREE.MeshBasicMaterial({ map: keep(screenTexture()), toneMapped: false })), -0.062, 0.8, 0);
  scr.userData.topic = "screens";
  g.userData.display = scr.material.map;
  g.userData.profile=profile;
  const instruments={thrust:[],controls:[],lamps:[]};
  g.userData.instruments=instruments;
  if(profile.panels!==6) {
    const source=document.createElement("canvas");
    source.width=1024; source.height=192;
    g.userData.source=source;
  }
  scr.rotation.set(0, -Math.PI / 2, 0); scr.rotateX(-0.16);
  add(new THREE.BoxGeometry(0.5, 0.05, w * 1.02), grip, 0.12, 1.15, 0);                   // glareshield
  add(new THREE.BoxGeometry(0.06, 0.09, w * 0.42), dark, -0.14, 1.19, 0);                  // autopilot panel
  for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 10), metal, -0.18, 1.19, (i - 2.5) * w * 0.062, Math.PI / 2);
  // centre pedestal and thrust levers
  const pw = Math.min(0.42, sz * 0.62);
  add(new THREE.BoxGeometry(1.15, 0.56, pw), dark, -0.72, 0.28, 0);
  const sw = add(new THREE.PlaneGeometry(0.62, pw * 0.9), keep(new THREE.MeshStandardMaterial({ map: keep(switchTexture()), roughness: 0.8 })), -1.0, 0.565, 0); sw.rotation.set(-Math.PI / 2, 0, 0);
  function lever(x,z,ink,h,topic) {
    const pivot=new THREE.Group();pivot.position.set(x,.56,z); g.add(pivot);
    const stem=add(new THREE.BoxGeometry(.025,h,.022),metal,0,h/2,0);
    const handle=add(new THREE.BoxGeometry(.062,.056,.067),ink,0,h,0);
    pivot.add(stem,handle);pivot.userData.topic=topic;
    return pivot;
  }
  const count=/^(B74|A34|A38)/.test(profile.type)?4:2;
  for(let i=0;i<count;i++) instruments.thrust.push(lever(-.51,(i-(count-1)/2)*.073,grip,.226,"thrust"));
  instruments.flaps=lever(-.73,pw*.41,mat(0xece2ce),.145,"flaps");
  for(const z of [-.15,-.105,-.06]){
    const lamp=keep(new THREE.MeshBasicMaterial({color:0x4aff99,toneMapped:false}));
    add(new THREE.BoxGeometry(.018,.023,.033),lamp,-.181,1.165,z).userData.topic="gear";
    instruments.lamps.push(lamp);
  }
  if(profile.family==="ATR") for(const z of [.09,.135])lever(-.36,z,mat(0x884332),.18,"thrust");
  for (const side of [-1, 1]) {
    const z = side * sz;
    add(new THREE.BoxGeometry(0.5, 0.13, 0.46 * k), seat, -0.95, 0.46, z);
    add(new THREE.BoxGeometry(0.12, 0.7, 0.46 * k), seat, -1.22, 0.85, z, 0.12);
    add(new THREE.BoxGeometry(0.44, 0.03, 0.4 * k), wool, -0.94, 0.535, z);
    add(new THREE.BoxGeometry(0.1, 0.18, 0.26 * k), seat, -1.29, 1.27, z, 0.12);
    add(new THREE.BoxGeometry(0.4, 0.38, 0.2), dark, -0.98, 0.2, z);
    for (const a of [-1, 1]) add(new THREE.BoxGeometry(0.36, 0.05, 0.05), dark, -1.0, 0.68, z + a * 0.26 * k);
    for (const a of [-0.1, 0.1]) add(new THREE.BoxGeometry(0.03, 0.16, 0.09), metal, -0.2, 0.2, z + a, 0.4);      // rudder pedals
    if (control === "stick") {
      const o = side * Math.min(half * 0.84, sz + 0.42 * k);
      add(new THREE.BoxGeometry(0.62, 0.5, 0.2), dark, -0.72, 0.31, o);
      const stick=new THREE.Group();stick.position.set(-.62,.565,o);
      stick.add(add(new THREE.CylinderGeometry(.02,.03,.2,10),grip,0,.1,0),add(new THREE.SphereGeometry(.036,12,8),grip,0,.21,0));
      stick.userData.topic="control"; g.add(stick); instruments.controls.push(stick);
    } else {
      const column=new THREE.Group(); column.position.set(-.44,.19,z);g.add(column);
      column.add(add(new THREE.CylinderGeometry(.03,.036,.62,10),dark,0,.31,0));
      const wheel=new THREE.Group();wheel.position.set(-.05,.67,0);column.add(wheel);
      column.userData.topic="control";instruments.controls.push(column);column.userData.wheel=wheel;
      const horn = control === "horn";
      const ring = add(new THREE.TorusGeometry(horn ? 0.15 : 0.16, 0.022, 8, 26, Math.PI * (horn ? 1.0 : 1.25)), grip, -0.49, 0.86, z); ring.rotation.set(0, Math.PI / 2, horn ? 0 : Math.PI * 0.875);
      ring.position.set(0,0,0);wheel.add(ring,add(new THREE.BoxGeometry(.05,.05,.27),grip,0,-.02,0));
    }
  }
  if (half > 1.15) { add(new THREE.BoxGeometry(0.4, 0.1, 0.4), seat, -2.0, 0.48, 0.12); add(new THREE.BoxGeometry(0.08, 0.6, 0.4), seat, -2.22, 0.78, 0.12); add(new THREE.BoxGeometry(0.3, 0.42, 0.3), dark, -2.0, 0.22, 0.12); }
  const over = add(new THREE.PlaneGeometry(0.85, w * 0.36), keep(new THREE.MeshStandardMaterial({ map: keep(switchTexture()), roughness: 0.8, side: THREE.DoubleSide })), -0.62, 1.78, 0); // overhead switches
  over.rotation.set(Math.PI / 2, 0, 0);
  add(new THREE.BoxGeometry(0.9, 0.06, w * 0.38), dark, -0.62, 1.815, 0);
  const top = add(over.geometry, over.material, -0.62, 1.85, 0); top.rotation.set(-Math.PI / 2, 0, 0);
  g.userData.points = { screens: [-0.1, 0.86, -sz * 0.9], control: control === "stick" ? [-0.6, 0.78, Math.min(half * 0.84, sz + 0.42 * k)] : [-0.49, 0.92, sz], thrust: [-0.49, 0.82, 0], overhead: [-0.62, 1.78, 0], seats: [-1.25, 1.2, -sz], autopilot: [-0.18, 1.21, 0.1] };
  g.userData.points.flaps=[-.73,.7,pw*.41];
  g.userData.points.gear=[-.18,1.165,-.105];
  g.userData.overhead = over;
  return g;
}

// Local instrument pass shares the airport renderer. A separate depth range
// keeps the windscreen posts crisp even with a many-kilometre far plane.
export function createFlightDeck() {
  const scene = new THREE.Scene(), eye = new THREE.PerspectiveCamera(68, 1, .018, 5);
  const owned = new Set(), keep = resource => { owned.add(resource); return resource; };
  let panel, layout, last = -Infinity;
  const glass=windshield(scene,keep);
  const light = new THREE.DirectionalLight(0xffecd5, 1.5);
  light.position.set(3, 4, -2);
  const ambient = new THREE.HemisphereLight(0xe4efff, 0x535660, 1.45);
  scene.add(light, ambient);
  const trim = keep(new THREE.MeshStandardMaterial({color:0x252e39, roughness:.74}));
  const edge = keep(new THREE.MeshStandardMaterial({color:0x526070, roughness:.54}));
  function beam(x,y,z,w,h,d,angle=0,mat=trim) {
    const mesh = new THREE.Mesh(keep(new THREE.BoxGeometry(w,h,d)),mat);
    mesh.position.set(x,y,z); mesh.rotation.z=angle; scene.add(mesh);
  }
  beam(-.45,2.04,0,2.1,.15,3.6);
  beam(.05,1.96,0,.23,.13,3.2);
  beam(.27,1.57,0,.12,.98,.078,.46);
  beam(.205,1.57,0,.018,.95,.046,.46,edge);
  beam(.32,.54,0,.45,1.17,3.2);
  for(const side of [-1,1]) {
    beam(-.24,1.55,side*1.28,.13,1.1,.115,.41);
    beam(-.82,.53,side*1.4,1.85,1.25,.23,0,edge);
    beam(-.84,1.14,side*1.34,1.78,.07,.29);
    for(let i=0;i<3;i++) beam(-.135,1.125,side*(.68+i*.19),.02,.025,.12,0,edge);
  }
  const rubber = keep(new THREE.MeshStandardMaterial({color:0x0d1216,roughness:.96}));
  const led = keep(new THREE.MeshBasicMaterial({color:0x8beed0,toneMapped:false}));
  const amber = keep(new THREE.MeshBasicMaterial({color:0xf3ac5e,toneMapped:false}));
  for (const sign of [-1,1]) {
    // Parked wipers and the rubber seal at the base of the front panes.
    beam(.25,1.18,.64*sign,.06,.045,1.24,0,rubber);
    beam(.23,1.228,.61*sign,.018,.013,.79,0,rubber);
    beam(.22,1.214,.92*sign,.022,.041,.048,0,trim);
    beam(-.09,1.18,.915*sign,.122,.075,.68,0,trim);
    for(let i=0;i<8;i++) {
      const z=sign*(.64+i*.078);
      beam(-.157,1.18,z,.02,.047,.06,0,rubber);
      beam(-.169,1.192,z,.008,.005,.033,0,i%3 ? led : amber);
    }
  }
  eye.position.set(-1.07,1.405,-.61);
  function dispose() { for(const item of owned) item.dispose(); owned.clear(); }
  return {
    dispose,
    render(renderer, camera, p, look, night, rain=0, reduced=false) {
      light.intensity = night ? .13 : 1.5;
      ambient.intensity = night ? .43 : 1.45;
      const profile=deckProfile(p.ac?.t);
      if (profile.type !== layout || !panel) {
        if (panel) scene.remove(panel);
        panel = buildCockpit(profile.span, profile.control, keep, profile.type); layout = profile.type; scene.add(panel);
        eye.position.z=-Math.min(.61,profile.span*.409);
        last = -Infinity;
      }
      panel.userData.overhead.material.emissive.setHex(night ? 0x4a3b24 : 0);
      const now = performance.now();
      drivePanel(panel,p,now-last>90);
      glass(rain,look.wipers!==false,reduced?0:now*.001);
      if(now-last>90)last=now;
      eye.fov = camera.fov; eye.aspect = camera.aspect; eye.updateProjectionMatrix();
      const tilt = look.pitch - .16;
      eye.lookAt(eye.position.x + Math.cos(look.yaw)*Math.cos(tilt),
        eye.position.y + Math.sin(tilt), eye.position.z + Math.sin(look.yaw)*Math.cos(tilt));
      const auto = renderer.autoClear;
      try { renderer.autoClear = false; renderer.clearDepth(); renderer.render(scene,eye); }
      finally { renderer.autoClear = auto; }
    }
  };
}

export function flightReadings(p) {
  const speed = p.mover ? p.mover.speed / .514444 : p.ac?.gs;
  return {
    gs: Number.isFinite(speed) ? Math.round(Math.abs(speed)) : null,
    height: p.onGround ? 0 : Math.round(Math.max(0,p.pos.y) / .3048),
    heading: ((Math.round(90 - THREE.MathUtils.radToDeg(p.heading)) % 360) + 360) % 360
  };
}

function paintDisplays(panel,p,power,flap,gear) {
  const {display:map,source,profile}=panel.userData;
  const g = (source || map.image).getContext("2d"), {gs,height,heading} = flightReadings(p);
  const text = (s,x,y,ink="#64f6bc") => {
    g.fillStyle=ink; g.font="bold 15px monospace"; g.textAlign="center"; g.fillText(s,x,y);
  };
  for(const x of [8,858]) {
    g.fillStyle="#07121e"; g.fillRect(x,10,158,172);
    g.save(); g.beginPath(); g.rect(x+10,34,138,113); g.clip();
    g.translate(x+79,91); g.rotate(-(p.bank || 0)); g.translate(0,(p.pitch || 0)*130);
    g.fillStyle="#2887cb";g.fillRect(-200,-240,400,240);
    g.fillStyle="#945b34";g.fillRect(-200,0,400,240);
    g.fillStyle="#fff";g.fillRect(-200,-1,400,2);
    for(let i=-4;i<=4;i++) if(i) g.fillRect(i%2?-10:-21,i*11,i%2?20:42,1.5);
    g.restore();
    g.fillStyle="#ffcd30";g.fillRect(x+36,89,32,4);g.fillRect(x+90,89,32,4);g.fillRect(x+77,89,4,4);
    text("GS "+(gs ?? "–"),x+36,26);text(height+" FT",x+113,26);
    text("HDG "+String(heading).padStart(3,"0")+"°",x+79,170,"#e5f6ff");
  }
  for(const x of [176,690]) {
    g.fillStyle="#08121c";g.fillRect(x,10,158,172);
    g.save();g.beginPath();g.rect(x,10,158,172);g.clip();g.translate(x+79,149);
    for(const r of [50,94,116]) {g.beginPath();g.arc(0,0,r,Math.PI,Math.PI*2);g.strokeStyle="#75899e";g.lineWidth=1;g.stroke();}
    for(let i=-40;i<=40;i+=10) {
      g.save();g.rotate(i*Math.PI/180);g.fillStyle="#fff";g.fillRect(-1,-116,2,7);
      text(String((heading+i+360)%360),0,-122,"#fff");g.restore();
    }
    const route=p.plan?.pts || p.mover?.pts;
    if(route?.length && Number.isFinite(p.pos?.x)) {
      const scale=p.onGround?.085:.009;
      const cos=Math.cos(p.heading),sin=Math.sin(p.heading);
      g.strokeStyle="#ed71dc";g.lineWidth=2;g.beginPath();
      for(const pt of route) {
        const dx=pt.x-p.pos.x,dz=pt.z-p.pos.z;
        if(Number.isFinite(dx+dz))g.lineTo(scale*(sin*dx+cos*dz),scale*(sin*dz-cos*dx));
      }
      g.stroke();
      if(p.plan?.runway) text("RW "+p.plan.runway,0,26,"#fff");
    }
    g.fillStyle="#4ffac1";g.fillRect(-1,-105,2,101);
    g.fillStyle="#ffd452";g.fillRect(-13,-3,26,3);g.fillRect(-2,-15,4,24);g.restore();
  }
  g.fillStyle="#07121e";g.fillRect(350,10,158,172);g.fillRect(516,10,158,172);
  text(profile.family.toUpperCase(),429,35);text("POWER · SIM",429,56,"#eeeeee");
  for (const x of [394,461]) {
    g.strokeStyle="#566374";g.lineWidth=5;g.beginPath();g.arc(x,105,26,2.4,6.98);g.stroke();
    g.strokeStyle="#72edbb";g.beginPath();g.arc(x,105,26,2.4,2.4+4.58*power);g.stroke();
  }
  text(Math.round(power*100)+"%",429,158);
  text("GEAR",595,35,"#fff");text(gear>.97?"DOWN":gear<.03?"UP":"TRANSIT",595,63,gear>.97?"#63ed82":"#f2b058");
  text("FLAPS",595,99,"#fff");text(Math.round(flap*100)+"%",595,132);
  if(source) {
    const dest=map.image.getContext("2d");
    dest.fillStyle="#10141a"; dest.fillRect(0,0,1024,192);
    // Combine display regions into the wider screen bezels of newer decks.
    const starts=profile.panels===5?[8,176,350,690,858,1016]:[8,350,516,690,1016];
    for(let i=0;i<profile.panels;i++) {
      const w=starts[i+1]-starts[i];
      dest.drawImage(source,starts[i],10,w,172,starts[i]+4,9,w-9,174);
      if(w>300){dest.fillStyle="#091422";dest.fillRect(starts[i]+w/2-10,9,14,174);}
    }
  }
  map.needsUpdate=true;
}

// Control travel and thrust are estimates derived from the animation.
// The tracker does not carry flight recorder data.
export function drivePanel(panel,p,refresh=true) {
  const {instruments:r}=panel.userData;
  const phase=p.mover?.phase;
  const rpm=p.fanRotors?.[0]?.userData.speed;
  const power=THREE.MathUtils.clamp(Number.isFinite(rpm) ? rpm/88 :
    (phase==="takeoff"?.96:phase==="climb"?.83:p.atGate?0:p.onGround?.14:.44),0,1);
  const flap=p.wingRig?.flap??0, gear=p.gearExtension??(p.onGround?1:0);
  for(const t of r.thrust)t.rotation.z=.38-power*.83;
  r.flaps.rotation.z=-.48+flap*1.02;
  for(const lamp of r.lamps)lamp.color.setHex(gear>.97?0x4aff99:gear<.03?0x13242c:0xff9b32);
  for(const grip of r.controls) {
    const bank=THREE.MathUtils.clamp(p.bank||0,-.55,.55);
    grip.rotation.z=THREE.MathUtils.clamp((p.pitch||0)*1.32,-.22,.27);
    if(grip.userData.wheel)grip.userData.wheel.rotation.x=bank*1.35;
    else grip.rotation.x=bank;
  }
  if(refresh)paintDisplays(panel,p,power,flap,gear);
}

// Local windshield plane. Only refresh the texture while precipitation is visible.
function windshield(scene,keep) {
  const c=document.createElement("canvas"); c.width=1280;c.height=480;
  const ctx=c.getContext("2d"), tex=keep(new THREE.CanvasTexture(c));
  tex.colorSpace=THREE.SRGBColorSpace;
  const mat=keep(new THREE.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,toneMapped:false}));
  const pane=new THREE.Mesh(keep(new THREE.PlaneGeometry(2.64,.93)),mat);
  pane.rotation.y=-Math.PI/2;pane.position.set(.13,1.65,0);
  pane.visible=false;scene.add(pane);
  let last=-1;
  return (rain,wipe,time)=>{
    pane.visible=rain>0;
    if(!pane.visible || (time>0 && time-last<.041))return;
    if(time===0 && last===0 && pane.userData.wipe===wipe && pane.userData.rain===rain)return;
    pane.userData.wipe=wipe;pane.userData.rain=rain;
    last=time;ctx.clearRect(0,0,c.width,c.height);
    const angle=wipe?.11+(1-Math.cos(time*4))*.71:.08;
    for(const sign of [-1,1]) {
      ctx.save();ctx.translate(sign<0?596:684,463);ctx.scale(-sign,-1);
      for(let i=0;i<rain*580;i++){
        const x=(i*277.9)%574, y=(i*197.53+time*22*(1+i%4))%460;
        const r=1+i%4;
        if(wipe && Math.hypot(x,y)<448 && Math.abs(Math.atan2(y,x)-angle)<.46)continue;
        ctx.fillStyle="rgba(26,53,70,.25)";ctx.beginPath();ctx.ellipse(x,y,r,r*1.53,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle="rgba(233,246,255,.69)";ctx.fillRect(x-1,y+1,2,r);
      }
      ctx.rotate(angle);ctx.fillStyle="#101820";ctx.fillRect(0,-4,275,8);ctx.fillRect(116,-7,348,13);
      ctx.fillStyle="#42505a";ctx.fillRect(126,1,326,2);ctx.restore();
    }
    tex.needsUpdate=true;
  };
}
