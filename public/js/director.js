import * as THREE from "three";

// The replay's automatic camera. It picks a view that suits what the plane is doing
// (runway side, tower, wheels, window seat …) and cuts to another every few seconds.
const V2 = THREE.Vector2, V3 = THREE.Vector3;
const HOLD = 8.5, SOONEST = 2.5;
const PLAN = {
  approach: ["beside", "seat", "flyby", "head", "chase"], holding: ["beside", "chase"],
  rollout: ["wheels", "tail", "beside", "tower"], taxi: ["nose", "tower", "beside", "crane", "seat", "wheels"],
  parked: ["stand", "crane"], gate: ["stand", "crane"], pushback: ["stand", "nose", "tower"],
  lineup: ["tail", "wheels"], takeoff: ["wheels", "tail", "seat"], climb: ["beside", "flyby", "seat", "chase"],
  fast: ["drone", "tower"], // while the replay runs quicker than life: steady, distant views
};

export function createDirector({ camera, controls, airport, tower, seatPose, phone = false }) {
  const d = { on: false, shot: null, age: 0, phase: "", turns: {}, side: 1, spot: null, yaw: 0.6, fast: false };
  const eye = new V3(), aim = new V3(), up = new V3();
  // a point given from the plane: ahead, to its right, and height above the ground or its belly
  const by = (p, ahead, right, high, out) => {
    const c = Math.cos(p.heading), s = Math.sin(p.heading);
    return out.set(p.pos.x + c * ahead + s * right, p.pos.y + high, p.pos.z - s * ahead + c * right);
  };
  const blocked = (v) => v.y < 38 && airport()?.inBuilding(new V2(v.x, v.z));

  const SHOT = {
    chase: (p, L) => { by(p, -L * 2.1, d.side * L * 0.5, L * 0.55, eye); by(p, L * 0.5, 0, 2, aim); return 40; },
    beside: (p, L, a) => { by(p, L * (0.55 - a * 0.05), d.side * L * 1.55, 3 + L * 0.13, eye); by(p, 0, 0, 3.5, aim); return 38; },
    head: (p, L, a) => { by(p, L * (3.2 - a * 0.1), d.side * L * 0.7, L * 0.12, eye); by(p, 0, 0, 3, aim); return 26; },
    tail: (p, L) => { by(p, -L * 1.25, d.side * L * 0.28, 7 + L * 0.1, eye); by(p, L * 0.6, 0, 4, aim); return 44; },
    nose: (p, L, a) => { by(p, L * (1.15 - a * 0.02), d.side * L * 0.5, 3.2, eye); by(p, L * 0.1, 0, 3.6, aim); return 42; },
    crane: (p, L, a) => { by(p, L * 0.35, d.side * L * 0.8, L * (0.95 + a * 0.02), eye); by(p, 0, 0, 1, aim); return 40; },
    stand: (p, L, a) => { by(p, L * 0.95, -L * (0.55 + a * 0.012), 9, eye); by(p, L * 0.12, 0, 3.4, aim); return 46; },
    wheels: (p, L) => { by(p, L * 0.2, d.side * L * 0.045, 1.35, eye); by(p, -L * 0.1, d.side * L * 0.06, 1.7, aim); return 50; },
    seat: (p) => { seatPose(p, d.side, 0.45, eye, aim, up); return window.innerWidth < window.innerHeight ? 76 : 58; },
    tower: (p, L) => { eye.copy(tower()); by(p, 0, 0, 3, aim); return lens(p, L, 2.6, 5); },
    // beside the runway where the plane touches down or lifts off
    // a steady view from above that doesn't swing round with the plane's turns
    drone: (p, L, a) => { const w = d.yaw + a * 0.035; eye.set(p.pos.x + Math.cos(w) * L * 2, p.pos.y + L * 1.35, p.pos.z + Math.sin(w) * L * 2); by(p, 0, 0, 0, aim); return 42; },
    // stands still in the air while the plane goes by
    flyby: (p, L) => { eye.copy(d.post); by(p, 0, 0, 2, aim); return lens(p, L, 2.4, 14); },
    trackside: (p, L) => { eye.copy(d.spot); by(p, 0, 0, 2.5, aim); return lens(p, L, 2.1, 9); },
  };
  const lens = (p, L, room, least) => THREE.MathUtils.clamp((2 * Math.atan((L * room * 0.5) / Math.max(1, eye.distanceTo(aim))) * 180) / Math.PI, least, 48);

  function runwaySpot(p) {
    const pts = p.plan?.pts || [], i = pts.findIndex((q) => q.touchdown || q.liftoff);
    if (i < 1) return null;
    const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.z - a.z) || 1, dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    for (const side of [d.side, -d.side]) {
      const v = new V3(b.x + dx * 210 - dz * side * 105, 3.4, b.z + dz * 210 + dx * side * 105);
      if (!blocked(v)) return { v, x: b.x, z: b.z };
    }
    return null;
  }
  const L0 = (p) => p.len || 38;
  const allowed = (name, p) => {
    if (name === "tower") return !!tower() && tower().distanceTo(p.pos) < 2600;
    if (name === "trackside") return !!d.spot;
    if (name === "flyby") return p.pos.y > 130;
    return true;
  };
  function cut(name, p) {
    d.shot = name; d.age = 0;
    if (name === "drone") { d.yaw += 2.1; return; }
    if (name === "flyby") { const v = p.mover?.speed || 70; d.post = by(p, v * 4.6, d.side * L0(p) * 1.5, -L0(p) * 0.35, new V3()); d.post.y = Math.max(60, d.post.y); return; }
    if (name !== "tower" && name !== "trackside") {
      SHOT[name](p, p.len || 38, 0);
      if (name !== "seat" && blocked(eye)) d.side = -d.side;
    }
  }
  // phase: what the plane is doing; toEvent: seconds of watching until touchdown or lift-off
  // (each stage carries on through its own list, so taxiing out doesn't repeat taxiing in)
  function pick(p, phase, toEvent) {
    const key = d.fast ? "fast" : phase, list = PLAN[key] || PLAN.taxi;
    for (let i = 0; i < list.length; i++) {
      const n = (d.turns[key] = (d.turns[key] || 0) + 1), name = list[(n - 1) % list.length];
      if (name !== d.shot && allowed(name, p)) { d.side = n % 3 === 0 ? -d.side : d.side; return cut(name, p); }
    }
    if (!d.fast || d.shot !== "drone") cut(d.fast ? "drone" : "chase", p);
  }

  return {
    get on() { return d.on; },
    get shot() { return d.shot; },
    start() { d.on = true; d.shot = null; d.phase = ""; d.turns = {}; d.spot = null; d.fast = false; },
    stop() { if (!d.on) return; d.on = false; d.shot = null; camera.fov = 38; camera.up.set(0, 1, 0); camera.clearViewOffset(); camera.updateProjectionMatrix(); },
    recut(name) { d.shot = null; if (name) d.force = name; },
    update(dt, p, { phase, toEvent = Infinity, playing = true, speed = 1 }) {
      const L = p.len || 38;
      if (playing) d.age += dt;
      if (Math.abs(toEvent) < 7 && d.shot !== "trackside" && d.event !== p.mover.pts) {
        const s = runwaySpot(p);
        d.event = p.mover.pts;
        if (s) { d.spot = s.v; cut("trackside", p); }
      }
      const watching = d.shot === "trackside" && toEvent > -5 && toEvent < 9; // see the touchdown through
      const fast = d.fast ? speed > 1.6 : speed > 2.6, changed = fast !== d.fast;
      d.fast = fast;
      if (d.force) { if (d.force === "trackside") d.spot = runwaySpot(p)?.v; if (allowed(d.force, p)) cut(d.force, p); else pick(p, phase); d.phase = phase; d.force = null; }
      else if (!d.shot || (changed && !watching)) { d.phase = phase; pick(p, phase, toEvent); }
      else if (!watching && phase !== d.phase && d.age > SOONEST) { d.phase = phase; pick(p, phase, toEvent); }
      else if (!watching && d.age > HOLD) pick(p, phase, toEvent);
      if (toEvent > 30) d.event = null;

      up.set(0, 1, 0);
      const fov = SHOT[d.shot](p, L, d.age);
      if (d.shot !== "seat" && d.shot !== "flyby") {
        if (blocked(eye)) { eye.y = 45; }
        eye.y = Math.max(d.shot === "wheels" ? 1.2 : 2.2, eye.y);
      }
      camera.position.copy(eye); camera.up.copy(up); camera.lookAt(aim);
      controls.target.copy(aim);
      if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
      // raise the picture a little so the controls don't sit over the plane
      const w = window.innerWidth, h = window.innerHeight, lift = Math.round(Math.min(120, h * 0.11));
      if (camera.view?.offsetY !== lift || camera.view.fullHeight !== h || camera.view.fullWidth !== w || !camera.view.enabled) camera.setViewOffset(w, h, 0, lift, w, h);
      camera.updateMatrixWorld();
    },
  };
}
