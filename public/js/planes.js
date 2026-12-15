// Little aircraft models and the bookkeeping that moves them smoothly
// between the (roughly 5-second) position updates.
import * as THREE from "three";
import { airlineFor } from "./info.js";
import { buildAircraft } from "./aircraft.js";
import { Mover } from "./ground.js";

const STALE_MS = 10000; // no fresh position for this long = transponder has gone quiet
const PARKED_KEEP_MS = 5 * 60000;

const LAT0 = 19.0887, LON0 = 72.8679;
const MLAT = 110574.0;
const MLON = 111320.0 * Math.cos((LAT0 * Math.PI) / 180);
const KT = 0.514444; // knots -> m/s
const FT = 0.3048;

export function toWorld(lat, lon) {
  return { x: (lon - LON0) * MLON, z: -(lat - LAT0) * MLAT };
}

const hitGeo = new THREE.SphereGeometry(1, 8, 6);
const hitMat = new THREE.MeshBasicMaterial({ visible: false });

// ---------- one aircraft ----------
class Plane {
  constructor(ac, scene, fleet) {
    this.hex = ac.hex;
    this.fleet = fleet;
    this.scene = scene;
    this.group = new THREE.Group();
    this.model = new THREE.Group();
    this.group.add(this.model);
    this.applyLivery(ac);
    const hit = new THREE.Mesh(hitGeo, hitMat);
    hit.userData.hex = ac.hex;
    this.hit = hit;
    this.fitHitTarget();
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

  // (Re)build the model whenever the aircraft type or operator becomes known or changes.
  applyLivery(ac) {
    // Flightradar24 can tell us the paint scheme (e.g. a wet-leased jet) and a missing type
    if (this.fr24) ac = { ...ac, t: ac.t || this.fr24.type || undefined };
    const al = (this.fr24?.painted_as && airlineFor(this.fr24.painted_as + "0")) || airlineFor(ac.flight);
    const key = `${ac.t || ""}|${ac.category || ""}|${al ? al.code : ac.r || ""}`;
    if (key === this.modelKey) return;
    this.modelKey = key;
    this.color = al ? al.color : "#7d8894";
    this.airline = al ? al.code : null;
    this.model.clear();
    const m = buildAircraft(ac, al);
    this.model.add(m.group);
    this.rotor = m.rotor;
    this.gear = m.gear;
    this.props = m.props;
    this.heli = m.heli;
    this.len = m.L;
    this.span = m.span;
    this.height = m.top;
    this.size = Math.max(m.L, m.span) / 38; // relative to an A320
    if (this.trail) this.trail.material.color.set(this.color);
    if (this.hit) this.fitHitTarget();
  }

  fitHitTarget() {
    const r = Math.max(this.len || 38, this.span || 36) * 0.6 + 6;
    this.hit.scale.setScalar(r);
    this.hit.position.y = (this.height || 10) / 2;
  }

  // New position report from the feed.
  setFix(ac, receivedAt) {
    this.lastSeen = performance.now();
    const fixTime0 = receivedAt - (ac.seen_pos ?? 0) * 1000;
    if (this.mover) {
      // keep the estimate going until a genuinely new position arrives
      if (fixTime0 <= this.synthSince + 1000) { this.ac = { ...ac, _est: true }; return; }
      this.exitEstimate();
      const w0 = toWorld(ac.lat, ac.lon);
      if (Math.hypot(w0.x - this.pos.x, w0.z - this.pos.z) > 500) this.first = true; // too far: jump, don't slide
    }
    if (fixTime0 > (this.lastFixT || 0) + 500) { this.noEstimate = false; this.lastFixT = fixTime0; }
    this.ac = ac;
    const w = toWorld(ac.lat, ac.lon);
    const onGround = ac.alt_baro === "ground" || ((ac.gs ?? 0) < 45 && typeof ac.alt_baro === "number" && ac.alt_baro < 200);
    if (onGround && this.onGround === false) this.landedHere = true;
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

  // Transponder went quiet: hand over to the planned landing / taxi.
  startEstimate(mover) {
    this.mover = mover;
    this.synthSince = Date.now();
    this.offset.set(0, 0, 0);
  }

  exitEstimate() {
    if (this.fleet.airport) this.fleet.airport.release(this.hex);
    this.mover = null;
    this.parkedAt = null;
    this.noEstimate = false;
  }

  tick(now, dt, camera, labelsOn) {
    if (!this.fix && !this.scheduled) return;
    if (!this.mover && !this.noEstimate && now - this.fix.t > STALE_MS) this.fleet.tryEstimate(this);
    if (this.mover) {
      this.mover.step(dt * (window.__timeScale || 1));
      this.mover.position(this.pos);
      this.trackDeg = this.mover.track();
      const ph = this.mover.phase;
      this.onGround = ph !== "approach" && ph !== "climb";
      this.targetPitch = ph === "approach" || ph === "climb" ? this.mover.slope() : 0;
      if (ph === "parked" && !this.parkedAt) this.parkedAt = now;
    } else {
      const p = this.extrapolate(now);
      this.offset.multiplyScalar(Math.exp(-dt * 1.6));
      this.pos.copy(p).add(this.offset);
    }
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

    // A modest, shared distance boost keeps metre-scale models readable in the
    // airport-wide view. It never normalises one aircraft type against another.
    const dist = camera.position.distanceTo(this.pos);
    const zoom = THREE.MathUtils.clamp(dist / 4500, 1, 3);
    this.zoom = zoom;
    this.group.scale.setScalar(zoom);
    // wheels down near the ground, up once properly airborne
    if (this.gear) this.gear.visible = this.onGround || this.pos.y < 700;

    if (this.rotor) this.rotor.rotation.y += dt * 25;
    if (this.props) for (const d of this.props) d.rotation.x += dt * 30;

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

  // Hidden planes keep being tracked (so they appear smoothly) but aren't drawn.
  setShown(v) {
    if (v && this.shown === false) { this.trailPts = []; this.trailGeo.setDrawRange(0, 0); }
    this.shown = v;
    this.group.visible = v;
    this.trail.visible = v;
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

  remove(hex) {
    const p = this.planes.get(hex);
    if (p) { p.dispose(); this.planes.delete(hex); }
  }

  update(list, receivedAt, skip) {
    const seen = new Set();
    for (const ac of list) {
      if (!ac.hex) continue;
      if (skip && skip(ac)) continue;
      seen.add(ac.hex);
      let p = this.planes.get(ac.hex);
      if (!p) {
        p = new Plane(ac, this.scene, this);
        this.planes.set(ac.hex, p);
      }
      p.setFix(ac, receivedAt);
    }
    const now = performance.now();
    for (const [hex, p] of this.planes) {
      if (p.scheduled) continue; // parked from the airport board: app.js decides when it goes
      const parkedLong = p.parkedAt && Date.now() - p.parkedAt > PARKED_KEEP_MS;
      const estimating = p.mover && !p.parkedAt;
      // quiet in the air and not landing here (overflight, helicopter): let it go after 30 s
      const lostInAir = !p.mover && !p.onGround && p.fix && Date.now() - p.fix.t > 30000;
      if (parkedLong || lostInAir || (!estimating && !p.parkedAt && !seen.has(hex) && now - p.lastSeen > 60000)) {
        if (this.airport) this.airport.release(hex);
        p.dispose();
        this.planes.delete(hex);
      }
    }
  }

  // A plane the airport board says has landed and not left yet, though no receiver
  // hears it (transponders are usually off at the gate): park it at a free gate.
  addParked(ac) {
    const ap = this.airport;
    if (!ap || this.planes.has(ac.hex)) return false;
    const al = airlineFor(ac.flight);
    const term = ap.terminalFor(al ? al.code : null, ac.intl);
    let free = ap.gates.filter((g) => !g.busy && g.term === term);
    if (!free.length) free = ap.gates.filter((g) => !g.busy && g.term !== "GA");
    if (!free.length) return false;
    const gate = free[Math.floor(Math.random() * free.length)];
    gate.busy = ac.hex;
    const stand = gate.door.clone().addScaledVector(gate.out, 38 * 0.32);
    const lineUp = gate.door.clone().addScaledVector(gate.out, 38 * 0.32 + 45);
    const plan = { pts: [{ x: lineUp.x, y: 0, z: lineUp.y, v: 1 }, { x: stand.x, y: 0, z: stand.y, v: 0, park: true }], runway: null, gate };
    const m = new Mover(plan);
    m.s = m.total; m.done = true; m.speed = 0;
    const p = new Plane(ac, this.scene, this);
    p.scheduled = true;
    p.ac = ac;
    p.onGround = true;
    p.startEstimate(m);
    p.plan = plan;
    m.position(p.pos);
    p.trackDeg = m.track();
    p.heading = p.targetHeading();
    p.first = false;
    this.planes.set(ac.hex, p);
    return true;
  }

  // Decide whether a quiet aircraft is landing / taxiing in, and plan it.
  tryEstimate(p) {
    const ap = this.airport;
    const ac = p.ac || {};
    p.noEstimate = true; // only try once per quiet spell
    if (!ap || p.heli) return;
    if (this.isOverflight && this.isOverflight(p) && !p.onGround) return; // passing over, not landing here
    const ft = typeof ac.alt_baro === "number" ? ac.alt_baro : typeof ac.alt_geom === "number" ? ac.alt_geom : 0;
    const km = Math.hypot(p.pos.x, p.pos.z) / 1000;
    const arrival = this.isArrival ? this.isArrival(p) : false;
    const rate = ac.baro_rate ?? ac.geom_rate ?? 0;
    let plan = null;
    p.intl = this.isIntl ? this.isIntl(p) : false; // picks the terminal
    if (!p.onGround) {
      // without a known route, only finish the landing if it is really lined up with a runway
      const lined = ap.matchRunway(new THREE.Vector2(p.pos.x, p.pos.z), p.trackDeg || 0);
      const landing = km < 40 && ft < 7000 && (arrival || (rate < -150 && ft < 4000 && lined));
      if (landing) plan = ap.planLanding(p.pos.clone(), p.trackDeg || 0, Math.max(60, (ac.gs ?? 140) * KT), p);
    } else if ((ac.gs ?? 0) > 4 && (arrival || p.landedHere)) {
      plan = ap.planTaxiIn(p.pos.clone(), p);
    }
    if (plan) { p.startEstimate(new Mover(plan)); p.plan = plan; }
  }

  tick(dt, camera, labelsOn) {
    const now = Date.now();
    for (const p of this.planes.values()) p.tick(now, dt, camera, labelsOn);
    // scheduled departures leave the model at 5,000 ft, like live ones
    for (const [hex, p] of this.planes) {
      if (p.scheduled && p.departing && p.mover && (p.pos.y > 1524 + 25 || p.mover.done)) {
        if (this.onDeparted) this.onDeparted(p);
        this.remove(hex);
      }
    }
  }

  hitTargets() {
    return [...this.planes.values()].filter((p) => p.shown !== false).map((p) => p.hit);
  }
}
