import { cabinTour, cabinState } from "./cabin-room.js";
import { createFlightDeck } from "./flight-deck.js";
import * as THREE from "three";

// The view from a passenger's window: the camera rides along just outside the
// cabin wall, looking out over the wing. A slider moves the seat from front to
// back, a button swaps sides, and dragging looks around.
export function createWindowSeat({ camera, controls, dom, phone = false }) {
  const s = { ...cabinState(), on: false, get: null, side: -1, row: 0.42, yaw: 0, pitch: 0, saved: null };
  const eye = new THREE.Vector3(), aim = new THREE.Vector3(), up = new THREE.Vector3(), q = new THREE.Quaternion();
  const tour=cabinTour(s);
  let drag = null, deck = null, riding = null;
  function cockpit(active) {
    deck?.dispose(); deck = null; riding = null;
    s.yaw = s.pitch = 0; drag = null;
    s.mode=active?"cockpit":"window"; s.forward=false;
    if (active && s.on) deck = createFlightDeck();
  }

  const down = (e) => { if (s.on) { drag = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw: s.yaw, pitch: s.pitch }; } };
  const move = (e) => {
    if (!s.on || !drag || drag.id !== e.pointerId) return;
    s.yaw = THREE.MathUtils.clamp(drag.yaw + ((e.clientX - drag.x) / window.innerWidth) * 1.7, -1.15, 1.15);
    s.pitch = THREE.MathUtils.clamp(drag.pitch + ((e.clientY - drag.y) / window.innerHeight) * 1.1, -0.55, 0.5);
  };
  const stop = () => { drag = null; };
  dom.addEventListener("pointerdown", down);
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);

  // Local frame: x towards the nose, y up, +z the plane's right-hand side.
  function place(p, side = s.side, row = s.row, look = s, eye_ = eye, aim_ = aim, up_ = up) {
    const L = p.len || 38, R = p.bodyR || 2, front = L * 0.33, back = -L * 0.3;
    const x = THREE.MathUtils.lerp(front, back, row), y = (p.doorY || 3.6) + R * 0.3;
    const tip = p.wingTip || { x: -L * 0.12, y: y + 1, z: -(p.span || 34) / 2 };
    const half = Math.abs(tip.z);
    // glance towards the outer wing, but never so far round that the cabin wall fills the view
    const lean = THREE.MathUtils.clamp(Math.atan2(tip.x * 0.8 - x, half * 0.72), -0.72, 0.72);
    const yaw = lean - look.yaw * side, tilt = -0.07 + look.pitch;
    eye_.set(x, y, side * (R * 1.03 + 0.35));
    aim_.set(eye_.x + Math.sin(yaw) * Math.cos(tilt), eye_.y + Math.sin(tilt), eye_.z + side * Math.cos(yaw) * Math.cos(tilt));
    p.group.updateMatrixWorld(true);
    eye_.applyMatrix4(p.model.matrixWorld); aim_.applyMatrix4(p.model.matrixWorld);
    p.model.getWorldQuaternion(q);
    up_.set(0, 1, 0).applyQuaternion(q);
  }
  const straight = { yaw: 0, pitch: 0 };

  return {
    state:s,
    layout:()=>s.on && s.get() ? tour.configure(s.get()) : null,
    get on() { return s.on; },
    get cockpit() { return !!deck; },
    set cockpit(value) { cockpit(value); },
    recenter() { s.pitch = s.yaw = 0; drag = null; },
    render(renderer, scene, night = false, rain=0, reduced=false) {
      if (!s.on || !riding) return renderer.render(scene, camera);
      if (!deck) {
        const cabin=tour.configure(riding);
        if(s.mode!=="glass" || !cabin.blocks.length) renderer.render(scene,camera);
        tour.render(renderer,riding,camera.aspect,night,scene,camera);
        return;
      }
      const visible = riding.model.visible;
      try {
        riding.model.visible = false;
        renderer.render(scene, camera);
      } finally { riding.model.visible = visible; }
      deck.render(renderer, camera, riding, s, night, rain, reduced);
    },
    get side() { return s.side; },
    set side(v) { s.side = v; s.yaw = 0; },
    set row(v) { s.row = THREE.MathUtils.clamp(v, 0, 1); },
    get row() { return s.row; },
    // the same view for the automatic camera, without taking the seat
    pose(p, side, row, e, a, u) { place(p, side, row, straight, e, a, u); a.sub(e).multiplyScalar(220).add(e); },
    plane: () => (s.on ? s.get() : null),
    enter(get) {
      if(!s.on) Object.assign(s,cabinState(),{row:s.row,side:s.side});
      s.get = get; s.yaw = s.pitch = 0;
      if (!s.on) s.saved = { fov: camera.fov, near: camera.near };
      s.on = true; controls.enabled = false;
    },
    leave() {
      if (!s.on) return;
      cockpit(false); tour.dispose();
      s.on = false; controls.enabled = true; drag = null;
      camera.fov = s.saved.fov; camera.near = s.saved.near; camera.up.set(0, 1, 0); camera.clearViewOffset(); camera.updateProjectionMatrix();
    },
    // Puts the camera at the window. False when the plane has gone.
    update() {
      const p = s.get();
      if (!p) return false;
      riding=p;
      if (s.mode==="glass" && tour.configure(p).blocks.length) {
        const L=p.len||38, d=L*(camera.aspect<1?1.28:.75);
        const az=s.side*Math.PI/2+s.yaw;
        aim.set(0,p.doorY||3,0);
        eye.set(d*Math.cos(az),aim.y+d*(.28+s.pitch),d*Math.sin(az));
        p.group.updateMatrixWorld(true);
        eye.applyMatrix4(p.model.matrixWorld); aim.applyMatrix4(p.model.matrixWorld);
        p.model.getWorldQuaternion(q); up.set(0,1,0).applyQuaternion(q);
      } else if (deck) {
        const r = p.bodyR || 2;
        // Left seat, slightly behind the windscreen. Match the raised 747 flight deck.
        const height = (p.doorY ?? 3.6) + (p.ac?.t?.startsWith("B74") ? 3.7 : 1.34);
        eye.set((p.len || 38) * .5 - 1.52 * r, height, -Math.min(.61, r * .34));
        const tilt = s.pitch - .16;
        aim.set(Math.cos(s.yaw)*Math.cos(tilt), Math.sin(tilt), Math.sin(s.yaw)*Math.cos(tilt)).add(eye);
        p.group.updateMatrixWorld(true);
        eye.applyMatrix4(p.model.matrixWorld); aim.applyMatrix4(p.model.matrixWorld);
        up.set(0,1,0).applyQuaternion(p.model.getWorldQuaternion(q));
      } else {
        place(p);
        if(s.deck==="u") { eye.addScaledVector(up,2.55);aim.addScaledVector(up,2.55); }
      }
      camera.position.copy(eye); camera.up.copy(up); camera.lookAt(aim);
      controls.target.copy(eye).add(aim.sub(eye).normalize().multiplyScalar(220));
      const fov = deck ? (camera.aspect < 1 ? 84 : 68) : window.innerWidth < window.innerHeight ? 78 : 58, near = phone ? 1.1 : 0.5;
      if (camera.fov !== fov || camera.near !== near) { camera.fov = fov; camera.near = near; camera.clearViewOffset(); camera.updateProjectionMatrix(); }
      // tall phone screens: raise the picture so the controls don't sit over the wing
      const w = window.innerWidth, h = window.innerHeight;
      if (!deck && w < h) camera.setViewOffset(w, h, 0, Math.round(h * 0.11), w, h); else if (camera.view?.enabled) camera.clearViewOffset();
      return true;
    },
  };
}
