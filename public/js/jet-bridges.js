import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";

// The moving end of every jet bridge. Each arm is hinged at its root, stretches
// like a telescope and carries a cab on wheels. It swings out to a plane's door
// once the plane has parked, and pulls back before the plane leaves.
const paint = (g, hex) => {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
};
const box = (w, h, d, x, y, z, c) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const tube = (r, h, x, y, z, c, side = false) => { const g = new THREE.CylinderGeometry(r, r, h, 14); if (side) g.rotateX(Math.PI / 2); return paint(g.translate(x, y, z), c); };

// Tunnels run from x = 0 to 1 and are stretched to length; their floor is at y = 0.
const tunnel = (w, h, body) => mergeGeometries([
  box(1, h, w, 0.5, h / 2, 0, body), box(1, 0.16, w + 0.16, 0.5, h + 0.05, 0, "#f0efea"),
  box(0.94, 1.0, w + 0.06, 0.5, h * 0.56, 0, "#3b505c"), box(1, 0.22, w + 0.1, 0.5, 0.05, 0, "#8d9396"),
]);
const cabShape = () => mergeGeometries([
  tube(1.95, 2.9, 0, 1.45, 0, "#dcdbd4"), tube(2.02, 0.9, 0, 1.75, 0, "#3b505c"), tube(2.05, 0.18, 0, 2.95, 0, "#f0efea"),
  box(1.9, 2.9, 3.3, 1.5, 1.45, 0, "#dcdbd4"), box(0.75, 2.75, 3.1, 2.75, 1.4, 0, "#30363b"), // folding canopy
  box(0.22, 0.22, 0.22, 0, 3.15, 0, "#ffb02e"),
]);
// One unit tall, stretched down to the ground. The wheels are separate so they stay round.
const legShape = () => mergeGeometries([box(0.42, 1, 0.42, 0, 0.5, -0.95, "#a9aeb0"), box(0.42, 1, 0.42, 0, 0.5, 0.95, "#a9aeb0")]);
const wheelShape = () => mergeGeometries([box(0.8, 0.35, 2.6, 0, 0.62, 0, "#d9a52c"), tube(0.55, 0.42, 0, 0.55, -1.25, "#24292d", true), tube(0.55, 0.42, 0, 0.55, 1.25, "#24292d", true)]);
const hingeShape = () => mergeGeometries([tube(2.15, 3.2, 0, 5.05, 0, "#cfcec7"), tube(2.25, 0.2, 0, 6.7, 0, "#f0efea"), tube(0.55, 3.6, 0, 1.8, 0, "#9a9b97")]);

const FLOOR = 3.55, MOVE_SECONDS = 11;
const ease = (k) => k * k * (3 - 2 * k);
const angleTo = (a, b) => Math.atan2(-(b.y - a.y), b.x - a.x); // turn about "up" that points +x from a to b
const nearAngle = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * k; };

export function buildJetBridges(arms) {
  const group = new THREE.Group(), n = arms.length;
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 });
  const layer = (geo) => {
    const m = new THREE.InstancedMesh(geo, material, Math.max(1, n));
    m.count = n; m.castShadow = true; m.frustumCulled = false;
    group.add(m);
    return m;
  };
  const outer = layer(tunnel(3.2, 2.95, "#d8d8d2")), inner = layer(tunnel(2.7, 2.6, "#c9cbc8")), cabs = layer(cabShape()),
    legs = layer(legShape()), feet = layer(wheelShape()), hinges = layer(hingeShape());

  const O = new THREE.Object3D();
  O.rotation.order = "YZX";
  const put = (mesh, i, x, y, z, ry = 0, rz = 0, sx = 1, sy = 1) => {
    O.position.set(x, y, z); O.rotation.set(0, ry, rz); O.scale.set(sx, sy, 1); O.updateMatrix(); mesh.setMatrixAt(i, O.matrix); mesh.instanceMatrix.needsUpdate = true;
  };
  const list = arms.map((a, i) => {
    const full = a.root.distanceTo(a.cab), dir = a.cab.clone().sub(a.root).normalize();
    const rest = a.root.clone().addScaledVector(dir, THREE.MathUtils.clamp(full - 8, 7.5, 24));
    put(hinges, i, a.root.x, 0, a.root.y);
    return { ...a, i, rest, restAngle: angleTo(a.root, a.cab), k: 0, dock: null, end: rest.clone(), dirty: true };
  });

  function draw(b) {
    const k = ease(b.k), d = b.dock || { at: b.rest, angle: b.restAngle, floor: FLOOR };
    // line up beside the door first, then roll the last bit straight in
    const e = b.end.copy(b.rest).lerp(d.at, k);
    const floor = THREE.MathUtils.lerp(FLOOR, d.floor, k);
    const ry = angleTo(b.root, e), run = Math.max(1, b.root.distanceTo(e)), len = Math.hypot(run, floor - FLOOR), rz = Math.atan2(floor - FLOOR, run);
    const big = Math.min(len * 0.62, 12);
    put(outer, b.i, b.root.x, FLOOR, b.root.y, ry, rz, big);
    const s = Math.max(0, big - 1.2) / len;
    put(inner, b.i, b.root.x + (e.x - b.root.x) * s, FLOOR + (floor - FLOOR) * s + 0.12, b.root.y + (e.y - b.root.y) * s, ry, rz, len * (1 - s));
    put(cabs, b.i, e.x, floor, e.y, nearAngle(ry, d.angle, Math.min(1, k * 1.6)));
    put(legs, b.i, e.x - Math.cos(ry) * 2.6, 0.6, e.y + Math.sin(ry) * 2.6, ry, 0, 1, Math.max(0.5, floor - 0.6));
    put(feet, b.i, e.x - Math.cos(ry) * 2.6, 0, e.y + Math.sin(ry) * 2.6, ry);
  }

  // Where this arm would have to reach to meet the given door, or null if it can't.
  function reach(b, p, door) {
    const c = Math.cos(p.heading), s = Math.sin(p.heading);
    const nose = { x: c, z: -s }, right = { x: s, z: c };
    const cx = p.pos.x, cz = p.pos.z;
    const side = (b.root.x - cx) * right.x + (b.root.y - cz) * right.z > 6 ? 1 : -1; // the left, unless the bridge is plainly on the right
    const off = door.r + 3.125; // cab centre to the skin, canopy touching it
    const at = new THREE.Vector2(cx + nose.x * door.x + right.x * side * off, cz + nose.z * door.x + right.z * side * off);
    const d = at.distanceTo(b.root);
    if (d < 6 || d > 48) return null;
    let bend = Math.abs(nearAngle(0, angleTo(b.root, at) - b.restAngle, 1));
    if (bend > 1.6) return null;
    return { at, d, side, angle: Math.atan2(right.z * side, -right.x * side), floor: THREE.MathUtils.clamp(door.y - 0.05, 1.7, 5.6) };
  }

  const byGate = new Map();
  for (const b of list) { if (!byGate.has(b.gate)) byGate.set(b.gate, []); byGate.get(b.gate).push(b); }

  // planes: whatever is drawn just now. dt: seconds since the last picture.
  function tick(dt, planes) {
    const at = new Map();
    for (const p of planes) {
      const g = p.plan?.gate;
      if (!g?.bridge) continue;
      p.bridgeAssigned = false;
      if (!g.remote && !p.freighter && p.shown !== false && p.onGround && !p.departing &&
          !p.turnaround?.ready && (p.mover?.done || p.atGate) && p.doors?.length && !p.prop) at.set(g,p);
    }
    for (const [gate, set] of byGate) {
      const p = [...at].find(([g]) => g === gate || g.door === gate.door)?.[1] || null;
      // Model swaps, gate adjustments and heading corrections can move the
      // door even if the plane object stays unchanged.
      const changed = p && (set.docked !== p || set.doors !== p.doors ||
        Math.abs(p.heading - set.heading) > .002 || Math.hypot(p.pos.x-set.x,p.pos.z-set.z) > .05);
      if (changed) {
        set.doors = p.doors;
        set.heading = p.heading;
        set.x = p.pos.x;
        set.z = p.pos.z;
        // the front door gets the nearest arm; a second arm only suits a wide jet's second door
        const free = [...set], doors = (p.len > 52 ? p.doors.slice(0, 2) : p.doors.slice(0, 1));
        for (const b of set) b.want = null;
        for (const door of doors) {
          const best = free.map((b) => ({ b, to: reach(b, p, door) })).filter((q) => q.to).sort((q, r) => q.to.d - r.to.d)[0];
          if (!best) continue;
          if (set.docked === p && best.b.dock && best.b.dock.at.distanceTo(best.to.at) < 2) {
            Object.assign(best.b.dock,best.to);
            best.b.want = best.b.dock;
            best.b.dirty = true;
          } else best.b.want = best.to;
          free.splice(free.indexOf(best.b), 1);
        }
      }
      for (const b of set) {
        const want = p ? b.want : null;
        if (want && b.k === 0) { b.dock = want; if (p.scheduled && !p.bridgeSeen) { b.k = 1; b.dirty = true; } }
        const goal = want && b.dock === want ? 1 : 0;
        if (b.k !== goal) { b.k = THREE.MathUtils.clamp(b.k + (goal > b.k ? dt : -dt) / MOVE_SECONDS, 0, 1); b.dirty = true; }
        if (b.dirty) { draw(b); b.dirty = false; }
      }
      set.docked = p;
      if (p) { p.bridgeSeen = true; p.bridgeAssigned = set.some(b => !!b.want); }
    }
  }
  for (const b of list) draw(b);
  // Put a stand's arms straight back at rest (used when a replay jumps about).
  function reset(gate) {
    for (const [g, set] of byGate) if (gate && g.door === gate.door) { set.docked = null; for (const b of set) { b.k = 0; b.want = b.dock = null; b.dirty = true; } }
  }
  function clearFor(gate) {
    if (!gate) return true;
    for (const [g, set] of byGate)
      if ((g === gate || g.door === gate.door) && set.some(b => b.k > 0)) return false;
    return true;
  }
  return { group, tick, reset, list, clearFor };
}
