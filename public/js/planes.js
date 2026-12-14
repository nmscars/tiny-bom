// Little aircraft models and the bookkeeping that moves them smoothly
// between the (roughly 5-second) position updates.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";
import { airlineFor, isHeli, sizeClass } from "./info.js";

const LAT0 = 19.0887, LON0 = 72.8679;
const MLAT = 110574.0;
const MLON = 111320.0 * Math.cos((LAT0 * Math.PI) / 180);
const KT = 0.514444; // knots -> m/s
const FT = 0.3048;

export function toWorld(lat, lon) {
  return { x: (lon - LON0) * MLON, z: -(lat - LAT0) * MLAT };
}

// ---------- shared geometry ----------
function wingShape(rootX0, rootX1, span, sweep, tipChord) {
  const s = new THREE.Shape();
  s.moveTo(rootX1, 0);
  s.lineTo(rootX1 - sweep, span);
  s.lineTo(rootX1 - sweep - tipChord, span);
  s.lineTo(rootX0, 0);
  s.lineTo(rootX1, 0);
  return s;
}

function buildJetGeometries() {
  // Body (nose points +x). Units ~ metres for an A320-sized airliner.
  const fus = new THREE.CylinderGeometry(2, 2, 30, 14);
  fus.rotateZ(Math.PI / 2);
  const nose = new THREE.SphereGeometry(2, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  nose.scale(1, 2.2, 1);
  nose.rotateZ(-Math.PI / 2);
  nose.translate(15, 0, 0);
  const tail = new THREE.ConeGeometry(2, 8, 14);
  tail.rotateZ(Math.PI / 2);
  tail.translate(-19, 0.6, 0);

  const wing = (sign) => {
    const g = new THREE.ExtrudeGeometry(wingShape(-4, 4, 17, 8, 2.2), { depth: 0.5, bevelEnabled: false });
    g.rotateX(Math.PI / 2 * sign);
    g.translate(0, -0.9, 0);
    return g;
  };
  const stab = (sign) => {
    const g = new THREE.ExtrudeGeometry(wingShape(-20.5, -16, 6.5, 3.5, 1.6), { depth: 0.3, bevelEnabled: false });
    g.rotateX(Math.PI / 2 * sign);
    g.translate(0, 0.8, 0);
    return g;
  };
  const body = mergeGeometries([fus, nose, tail, wing(1), wing(-1), stab(1), stab(-1)].map((g) => (g.index ? g.toNonIndexed() : g)));

  const finShape = new THREE.Shape();
  finShape.moveTo(-14, 1.5);
  finShape.lineTo(-19.5, 8.5);
  finShape.lineTo(-22.5, 8.5);
  finShape.lineTo(-22.5, 1.5);
  finShape.lineTo(-14, 1.5);
  const fin = new THREE.ExtrudeGeometry(finShape, { depth: 0.4, bevelEnabled: false });
  fin.translate(0, 0, -0.2);

  const eng = (z) => {
    const g = new THREE.CylinderGeometry(1.1, 0.9, 4.2, 12);
    g.rotateZ(Math.PI / 2);
    g.translate(2.5, -2.2, z);
    return g;
  };
  const engines = mergeGeometries([eng(5.8), eng(-5.8)]);

  // lift so the wheels (bottom of fuselage) sit at y = 0
  for (const g of [body, fin, engines]) g.translate(0, 3.4, 0);
  return { body, fin, engines };
}

function buildHeliGeometries() {
  const cabin = new THREE.SphereGeometry(1, 14, 10);
  cabin.scale(3.2, 1.7, 1.6);
  const boom = new THREE.CylinderGeometry(0.35, 0.6, 8, 8);
  boom.rotateZ(Math.PI / 2);
  boom.translate(-6, 0.4, 0);
  const body = mergeGeometries([cabin, boom].map((g) => (g.index ? g.toNonIndexed() : g)));
  const finS = new THREE.Shape();
  finS.moveTo(-9, 0.4); finS.lineTo(-10.6, 2.6); finS.lineTo(-11, 2.6); finS.lineTo(-10.4, 0.4); finS.lineTo(-9, 0.4);
  const fin = new THREE.ExtrudeGeometry(finS, { depth: 0.2, bevelEnabled: false });
  const rotor = mergeGeometries([new THREE.BoxGeometry(14, 0.12, 0.5), new THREE.BoxGeometry(0.5, 0.12, 14)]);
  rotor.translate(0, 2.2, 0);
  for (const g of [body, fin]) g.translate(0, 1.8, 0);
  rotor.translate(0, 1.8, 0);
  return { body, fin, rotor };
}

const JET = buildJetGeometries();
const HELI = buildHeliGeometries();
const bodyMat = new THREE.MeshLambertMaterial({ color: 0xfbfbf8 });
const engineMat = new THREE.MeshLambertMaterial({ color: 0xc9ced3 });
const rotorMat = new THREE.MeshLambertMaterial({ color: 0x3b3f45 });
const finMats = new Map();
function finMat(color) {
  if (!finMats.has(color)) finMats.set(color, new THREE.MeshLambertMaterial({ color }));
  return finMats.get(color);
}
const hitGeo = new THREE.SphereGeometry(22, 8, 6);
const hitMat = new THREE.MeshBasicMaterial({ visible: false });

// ---------- one aircraft ----------
class Plane {
  constructor(ac, scene) {
    this.hex = ac.hex;
    this.scene = scene;
    this.heli = isHeli(ac);
    this.size = this.heli ? 0.9 : sizeClass(ac.t);
    this.group = new THREE.Group();
    this.model = new THREE.Group();
    this.group.add(this.model);
    this.applyLivery(ac);
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.userData.hex = ac.hex;
    hit.position.y = 4;
    this.hit = hit;
    this.group.add(hit);
    scene.add(this.group);

    this.trailMax = 80;
    this.trailPts = [];
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(this.trailMax * 3), 3));
    this.trailGeo.setDrawRange(0, 0);
    this.trail = new THREE.Line(this.trailGeo, new THREE.LineBasicMaterial({ color: this.color, transparent: true, opacity: 0.55 }));
    this.trail.frustumCulled = false;
    scene.add(this.trail);
    this.lastTrailAt = 0;

    this.pos = new THREE.Vector3();
    this.offset = new THREE.Vector3();
    this.heading = 0;
    this.pitch = 0;
    this.bank = 0;
    this.first = true;
    this.lastSeen = performance.now();
  }

  applyLivery(ac) {
    const al = airlineFor(ac.flight);
    const color = al ? al.color : "#7d8894";
    if (color === this.color && this.model.children.length) return;
    this.color = color;
    this.model.clear();
    if (this.heli) {
      this.model.add(new THREE.Mesh(HELI.body, finMat(color)));
      this.model.add(new THREE.Mesh(HELI.fin, finMat(color)));
      this.rotor = new THREE.Mesh(HELI.rotor, rotorMat);
      this.model.add(this.rotor);
    } else {
      this.model.add(new THREE.Mesh(JET.body, bodyMat));
      this.model.add(new THREE.Mesh(JET.fin, finMat(color)));
      this.model.add(new THREE.Mesh(JET.engines, engineMat));
    }
    this.model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    if (this.trail) this.trail.material.color.set(color);
  }

  // New position report from the feed.
  setFix(ac, receivedAt) {
    this.ac = ac;
    this.lastSeen = performance.now();
    const w = toWorld(ac.lat, ac.lon);
    const onGround = ac.alt_baro === "ground" || ((ac.gs ?? 0) < 45 && typeof ac.alt_baro === "number" && ac.alt_baro < 200);
    this.onGround = onGround;
    let y = 0;
    if (!onGround) {
      const ft = typeof ac.alt_baro === "number" ? ac.alt_baro : ac.alt_geom ?? 0;
      y = Math.max(0, ft * FT + 25); // + ~25 m: rough correction for Mumbai's usual air pressure
    }
    const gs = (ac.gs ?? 0) * KT;
    const tr = ((ac.track ?? this.trackDeg ?? 0) * Math.PI) / 180;
    this.trackDeg = ac.track ?? this.trackDeg ?? 0;
    const vs = onGround ? 0 : ((ac.baro_rate ?? ac.geom_rate ?? 0) * FT) / 60;
    const fixTime = receivedAt - (ac.seen_pos ?? 0) * 1000;
    const before = this.first ? null : this.pos.clone();
    this.fix = { x: w.x, y, z: w.z, vx: Math.sin(tr) * gs, vz: -Math.cos(tr) * gs, vy: vs, t: fixTime };
    this.targetPitch = gs > 20 ? Math.atan2(vs, gs) : 0;
    const now = Date.now();
    const p = this.extrapolate(now);
    if (before) this.offset.copy(before).sub(p);
    else { this.pos.copy(p); this.heading = this.targetHeading(); this.first = false; }
    this.applyLivery(ac);
  }

  targetHeading() {
    return ((90 - (this.trackDeg || 0)) * Math.PI) / 180;
  }

  extrapolate(now) {
    const f = this.fix;
    const dt = Math.min(Math.max((now - f.t) / 1000, 0), this.onGround ? 8 : 25);
    return new THREE.Vector3(f.x + f.vx * dt, Math.max(0, f.y + f.vy * dt), f.z + f.vz * dt);
  }

  tick(now, dt, camera, labelsOn) {
    if (!this.fix) return;
    const p = this.extrapolate(now);
    this.offset.multiplyScalar(Math.exp(-dt * 1.6));
    this.pos.copy(p).add(this.offset);
    this.group.position.copy(this.pos);

    // heading (shortest way round) and a little bank into turns
    let target = this.targetHeading();
    let d = target - this.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const turn = d * Math.min(1, dt * 2);
    this.heading += turn;
    const desiredBank = this.onGround ? 0 : THREE.MathUtils.clamp((-turn / Math.max(dt, 1e-3)) * 2.2, -0.45, 0.45);
    this.bank += (desiredBank - this.bank) * Math.min(1, dt * 2);
    this.pitch += ((this.targetPitch || 0) - this.pitch) * Math.min(1, dt * 2);
    this.model.rotation.set(this.bank, 0, this.pitch, "YXZ");
    this.group.rotation.y = this.heading;

    // stay visible from far away: scale up with distance
    const dist = camera.position.distanceTo(this.pos);
    const zoom = THREE.MathUtils.clamp(dist / 650, 1, 10);
    this.group.scale.setScalar(this.size * zoom);

    if (this.rotor) this.rotor.rotation.y += dt * 25;

    // trail
    if (now - this.lastTrailAt > 1500 && !this.onGround) {
      this.lastTrailAt = now;
      this.trailPts.push(this.pos.clone());
      if (this.trailPts.length > this.trailMax) this.trailPts.shift();
      const arr = this.trailGeo.attributes.position.array;
      this.trailPts.forEach((v, i) => { arr[i * 3] = v.x; arr[i * 3 + 1] = v.y + 3; arr[i * 3 + 2] = v.z; });
      this.trailGeo.attributes.position.needsUpdate = true;
      this.trailGeo.setDrawRange(0, this.trailPts.length);
    }
    if (this.onGround && this.trailPts.length && now - this.lastTrailAt > 30000) {
      this.trailPts = [];
      this.trailGeo.setDrawRange(0, 0);
    }
  }

  dispose() {
    this.scene.remove(this.group);
    this.scene.remove(this.trail);
    this.trailGeo.dispose();
    this.trail.material.dispose();
  }
}

export class Fleet {
  constructor(scene) {
    this.scene = scene;
    this.planes = new Map();
  }

  update(list, receivedAt) {
    const seen = new Set();
    for (const ac of list) {
      if (!ac.hex) continue;
      seen.add(ac.hex);
      let p = this.planes.get(ac.hex);
      if (!p) {
        p = new Plane(ac, this.scene);
        this.planes.set(ac.hex, p);
      }
      p.setFix(ac, receivedAt);
    }
    const now = performance.now();
    for (const [hex, p] of this.planes) {
      if (!seen.has(hex) && now - p.lastSeen > 60000) {
        p.dispose();
        this.planes.delete(hex);
      }
    }
  }

  tick(dt, camera, labelsOn) {
    const now = Date.now();
    for (const p of this.planes.values()) p.tick(now, dt, camera, labelsOn);
  }

  hitTargets() {
    return [...this.planes.values()].map((p) => p.hit);
  }
}
