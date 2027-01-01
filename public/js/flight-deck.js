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
export function buildCockpit(half, control, keep) {
  const g = new THREE.Group();
  const mat = (color, more = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, ...more }));
  const dark = mat(0x3b434d), seat = mat(0x4c6a8c), wool = mat(0xc9b795), metal = mat(0xb9c1c9, { metalness: 0.5, roughness: 0.35 }), grip = mat(0x15181c);
  const add = (geo, m, x = 0, y = 0, z = 0, rz = 0) => { keep(geo); const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.rotation.z = rz; g.add(q); return q; };
  const w = half * 2 * 0.86, k = clamp(half / 1.5, 0.5, 1.15), sz = Math.min(0.56 * k + 0.05, half * 0.5);
  // instrument panel, with the screens facing the pilots
  add(new THREE.BoxGeometry(0.2, 0.66, w), dark, 0.05, 0.8, 0, -0.16);
  const scr = add(new THREE.PlaneGeometry(w * 0.94, w * 0.94 * 0.1875 * 1.15), keep(new THREE.MeshBasicMaterial({ map: keep(screenTexture()), toneMapped: false })), -0.062, 0.8, 0);
  g.userData.display = scr.material.map;
  scr.rotation.set(0, -Math.PI / 2, 0); scr.rotateX(-0.16);
  add(new THREE.BoxGeometry(0.5, 0.05, w * 1.02), grip, 0.12, 1.15, 0);                   // glareshield
  add(new THREE.BoxGeometry(0.06, 0.09, w * 0.42), dark, -0.14, 1.19, 0);                  // autopilot panel
  for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(0.018, 0.018, 0.04, 10), metal, -0.18, 1.19, (i - 2.5) * w * 0.062, Math.PI / 2);
  // centre pedestal and thrust levers
  const pw = Math.min(0.42, sz * 0.62);
  add(new THREE.BoxGeometry(1.15, 0.56, pw), dark, -0.72, 0.28, 0);
  const sw = add(new THREE.PlaneGeometry(0.62, pw * 0.9), keep(new THREE.MeshStandardMaterial({ map: keep(switchTexture()), roughness: 0.8 })), -1.0, 0.565, 0); sw.rotation.set(-Math.PI / 2, 0, 0);
  for (const z of [-0.055, 0.055]) { add(new THREE.BoxGeometry(0.035, 0.24, 0.03), metal, -0.52, 0.67, z, -0.25); add(new THREE.BoxGeometry(0.06, 0.05, 0.085), grip, -0.49, 0.79, z); }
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
      add(new THREE.CylinderGeometry(0.02, 0.03, 0.2, 10), grip, -0.62, 0.66, o, -0.15); add(new THREE.SphereGeometry(0.036, 12, 8), grip, -0.605, 0.77, o);
    } else {
      add(new THREE.CylinderGeometry(0.03, 0.036, 0.62, 10), dark, -0.44, 0.5, z, 0.12);
      const horn = control === "horn";
      const ring = add(new THREE.TorusGeometry(horn ? 0.15 : 0.16, 0.022, 8, 26, Math.PI * (horn ? 1.0 : 1.25)), grip, -0.49, 0.86, z); ring.rotation.set(0, Math.PI / 2, horn ? 0 : Math.PI * 0.875);
      add(new THREE.BoxGeometry(0.05, 0.05, 0.27), grip, -0.49, 0.84, z);
    }
  }
  if (half > 1.15) { add(new THREE.BoxGeometry(0.4, 0.1, 0.4), seat, -2.0, 0.48, 0.12); add(new THREE.BoxGeometry(0.08, 0.6, 0.4), seat, -2.22, 0.78, 0.12); add(new THREE.BoxGeometry(0.3, 0.42, 0.3), dark, -2.0, 0.22, 0.12); }
  const over = add(new THREE.PlaneGeometry(0.85, w * 0.36), keep(new THREE.MeshStandardMaterial({ map: keep(switchTexture()), roughness: 0.8, side: THREE.DoubleSide })), -0.62, 1.78, 0); // overhead switches
  over.rotation.set(Math.PI / 2, 0, 0);
  add(new THREE.BoxGeometry(0.9, 0.06, w * 0.38), dark, -0.62, 1.815, 0);
  const top = add(over.geometry, over.material, -0.62, 1.85, 0); top.rotation.set(-Math.PI / 2, 0, 0);
  g.userData.points = { screens: [-0.1, 0.86, -sz * 0.9], control: control === "stick" ? [-0.6, 0.78, Math.min(half * 0.84, sz + 0.42 * k)] : [-0.49, 0.92, sz], thrust: [-0.49, 0.82, 0], overhead: [-0.62, 1.78, 0], seats: [-1.25, 1.2, -sz], autopilot: [-0.18, 1.21, 0.1] };
  g.userData.overhead = over;
  return g;
}

// Local instrument pass shares the airport renderer. A separate depth range
// keeps the windscreen posts crisp even with a many-kilometre far plane.
export function createFlightDeck() {
  const scene = new THREE.Scene(), eye = new THREE.PerspectiveCamera(68, 1, .018, 5);
  const owned = new Set(), keep = resource => { owned.add(resource); return resource; };
  let panel, layout, last = -Infinity;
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
    render(renderer, camera, p, look, night) {
      light.intensity = night ? .13 : 1.5;
      ambient.intensity = night ? .43 : 1.45;
      const control = cockpitFacts(p.ac?.t || "").control;
      if (control !== layout || !panel) {
        if (panel) scene.remove(panel);
        panel = buildCockpit(1.5, control, keep); layout = control; scene.add(panel);
        last = -Infinity;
      }
      panel.userData.overhead.material.emissive.setHex(night ? 0x4a3b24 : 0);
      const now = performance.now();
      if (now - last > 90) { paintDisplays(panel.userData.display,p); last = now; }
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

function paintDisplays(map,p) {
  const g = map.image.getContext("2d"), {gs,height,heading} = flightReadings(p);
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
    g.fillStyle="#4ffac1";g.fillRect(-1,-105,2,101);
    g.fillStyle="#ffd452";g.fillRect(-13,-3,26,3);g.fillRect(-2,-15,4,24);g.restore();
  }
  map.needsUpdate=true;
}
