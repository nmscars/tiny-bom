import { createTurnaround, scheduledTurnaround } from "./turnaround.js";
import { buildServiceVehicles, crewMember, updateServiceVehicles } from "./service-vehicles.js";
import { resolveTaxiwayReservations, taxiwayEdgeKey, taxiwayNodeKey } from "./taxiway-control.js";
import { aircraftConflict, aircraftFootprintsOverlap } from "./ground-conflict.js";
import { isImplausibleFixJump } from "./motion-sanity.js";
import { classifyWakeCategory, hasWakeSeparation, shouldHoldArrival } from "./runway-sequencing.js";
import { rankGateCandidates } from "./gate-allocation.js";
// Little aircraft models and the bookkeeping that moves them smoothly
// between the (roughly 5-second) position updates.
import * as THREE from "three";
import { airlineFor } from "./info.js";
import { buildAircraft, specFor, hasAircraftModel } from "./aircraft.js";

const DEG = Math.PI / 180;
// nose attitude from vertical speed and ground speed (m/s): jets fly slightly nose-up
// even while descending, and climb nose-high
function attitude(vs, gs) {
  if (vs < -1) return 2.5 * DEG;
  if (vs > 1) return THREE.MathUtils.clamp(Math.atan2(vs, gs) * 2.5, 4 * DEG, 14 * DEG);
  return 1.5 * DEG;
}

// business jets and light aircraft: they use the General Aviation side, not the terminals
const BIZ = /^(GLF|GLEX|GL5T|GL6T|GL7T|GL8T|CL30|CL35|CL60|C25|C5|C6|C68A|C700|C750|FA|F900|F2TH|E50P|E55P|E35L|E545|E550|LJ|H25|PC12|PC24|BE|C208|C172|C182|P180|PRM1|HDJT|SF50|G150|G280|ASTR|BE40)/;
function isPrivate(ac, al) {
  if (ac.t && BIZ.test(ac.t)) return true;
  if (!al && (ac.category === "A1" || ac.category === "A2")) return true; // (airline ATRs report A2 too)
  if (al && al.code === "VJT") return true; // VistaJet
  return false;
}
import { Mover } from "./ground.js";

// Phones draw full detail (flaps, cabin windows, doors…) only for planes close to
// the camera: a busy apron at full detail is thousands of draw jobs a frame.
const PHONE = typeof matchMedia === "function" && (matchMedia("(max-width: 760px)").matches || /Android|iPhone|iPad/i.test(navigator.userAgent));
const LOD_NEAR = PHONE ? 2600 : 8500, LOD_MID = PHONE ? 14000 : 24000;

const STALE_MS = 10000; // no fresh position for this long = transponder has gone quiet
const PARKED_KEEP_MS = 5 * 60000;

const GROUND_HOLD_PRIORITY = Object.freeze({
  "taxiway-reservation": 1,
  "aircraft-conflict": 2,
  "opposing-traffic": 3,
  "aircraft-overlap": 4,
});

function noteGroundHold(plane, reason, other = null) {
  if (!plane.groundHoldReason || GROUND_HOLD_PRIORITY[reason] > GROUND_HOLD_PRIORITY[plane.groundHoldReason]) {
    plane.groundHoldReason = reason;
    plane.groundHoldWith = other?.ac?.flight || other?.ac?.r || other?.hex || null;
  }
}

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
export class Plane {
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
    const key = `${String(ac.t || "").trim().toUpperCase()}|${hasAircraftModel(ac.t) ? "m" : "p"}|${ac.category || ""}|${al ? al.code : ""}|${String(ac.r || "").trim().toUpperCase()}|${ac.liveryVariant || ""}`;
    if (key === this.modelKey) return;
    this.modelKey = key;
    this.color = al ? al.color : "#7d8894";
    this.airline = al ? al.code : null;
    this.priv = isPrivate(ac, al);
    this.prop = !this.priv && specFor(ac).engPos === "prop";
    this.disposeModelResources();
    this.model.clear();
    const m = buildAircraft(ac, al);
    this.model.add(m.group);
    this.rotor = m.rotor;
    this.tailRotor = m.tailRotor || null;
    this.gear = m.gear;
    this.wheels = m.wheels || null;
    this.doors = m.doors || [];
    this.wingTip = m.wingTip;
    this.bodyR = m.R;
    this.doorY = m.doorY;
    this.props = m.props;
    this.strobeLights = m.strobeLights || [];
    this.beaconLights = m.beaconLights || [];
    this.landingLights = m.landingLights || [];
    this.closeDetailMeshes = m.closeDetailMeshes || [];
    this.flaps = m.flaps || [];
    this.slats = m.slats || [];
    this.spoilers = m.spoilers || [];
    this.fanRotors = m.fanRotors || [];
    this.reverserPanels = m.reverserPanels || [];
    this.pushbackTug = m.pushbackTug || null;
    this.stairTruck = m.stairTruck || null;
    this.services = m.heli || this.priv ? null : buildServiceVehicles({ L: m.L, span: m.span, R: m.R, doorY: m.doorY });
    if (this.services) this.model.add(this.services.group);
    if (this.marshaller) this.scene.remove(this.marshaller);
    this.marshaller = null; this.walker = null;
    this.gearExtension = 1;
    this.fanSpeed = 8;
    this.lodLevel = -1;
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
    const nextFix = { x: w.x, y, z: w.z, vx: Math.sin(tr) * gs, vz: -Math.cos(tr) * gs, vy: vs, t: fixTime };
    const impossibleJump = isImplausibleFixJump(this.fix, nextFix, { ground: onGround });
    const before = this.first || impossibleJump ? null : this.pos.clone();
    this.fix = nextFix;
    this.targetPitch = onGround || gs < 20 ? 0 : attitude(vs, gs);
    const now = Date.now();
    const p = this.extrapolate(now);
    if (impossibleJump) {
      this.offset.set(0, 0, 0);
      this.pos.copy(p);
    } else if (before && !(this.fleet.snapUntil > Date.now())) this.offset.copy(before).sub(p);
    else if (before) { this.offset.set(0, 0, 0); this.pos.copy(p); }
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
    this.moverStart = Date.now();
    this.synthSince = Date.now();
    this.offset.set(0, 0, 0);
  }

  exitEstimate() {
    if (this.fleet.airport) this.fleet.airport.release(this.hex);
    this.mover = null;
    this.parkedAt = null;
    this.noEstimate = false;
  }

  // Nose attitude for the planes we move ourselves, as a real jet flies it:
  // slightly nose-up on approach, a little more in the flare so the rear (main) wheels
  // touch first, then the nose comes down onto the runway; on take-off the nose lifts
  // at rotation speed and it climbs away nose-high.
  estimatedAttitude(ph) {
    const m = this.mover;
    if (ph === "approach") return (this.pos.y < 14 ? 5.5 : 2.5) * DEG;
    if (ph === "rollout") {
      const since = m.touch >= 0 ? m.s - m.cum[m.touch] : 999;
      return since < 140 ? 4.5 * DEG : 0;
    }
    if (ph === "takeoff") return m.speed > 70 ? 8 * DEG : 0;
    if (ph === "climb") return (this.pos.y < 400 ? 13 : 9) * DEG;
    return 0;
  }

  tick(now, dt, camera, labelsOn) {
    if (!this.fix && !this.scheduled) return;
    if (!this.mover && !this.noEstimate && now - this.fix.t > STALE_MS) this.fleet.tryEstimate(this);
    if (this.mover) {
      this.mover.step(dt * (window.__timeScale || 1));
      this.mover.position(this.pos);
      this.trackDeg = this.mover.track();
      const ph = this.mover.phase;
      this.onGround = !["approach", "holding", "climb"].includes(ph);
      this.targetPitch = this.estimatedAttitude(ph);
      if (ph === "parked" && !this.parkedAt) this.parkedAt = now;
    } else {
      const p = this.extrapolate(now);
      this.offset.multiplyScalar(Math.exp(-dt * (this.handoffUntil > Date.now() ? 0.7 : 1.6)));
      this.pos.copy(p).add(this.offset);
    }
    const parkedAtStand = !!(this.onGround && this.mover?.done && this.plan?.gate && !this.departing);
    if (parkedAtStand) {
      if (!this.turnaroundState) this.turnaroundState = createTurnaround(this.hex, now, { span: this.span });
      if (!this.parkedWallAt) this.parkedWallAt = Date.now();
      const ms = (v) => (typeof v === "number" ? v : v ? Date.parse(v) || null : null);
      const arrivedAt = ms(this.board?.time) || this.parkedWallAt;
      const dep = this.nextDep;
      const departsAt = dep ? ms(dep.pushbackAt) || ms(dep.time) : null;
      this.turnaround = scheduledTurnaround({ arrivedAt, departsAt, span: this.span });
    } else if (this.departing && this.turnaroundState) {
      this.turnaroundState.completed = true;
      this.turnaround = { id: "departing", label: "Departing", service: null, progress: 1, ready: false };
    }
    this.group.position.copy(this.pos);

    // heading (shortest way round) and a little bank into turns
    let target = this.targetHeading();
    let d = target - this.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    let turn = d * Math.min(1, dt * 2);
    // a big jet on the ground swings round slowly, it doesn't snap
    if (this.onGround && this.mover) turn = THREE.MathUtils.clamp(turn, -0.42 * dt, 0.42 * dt);
    this.heading += turn;
    const desiredBank = this.onGround ? 0 : THREE.MathUtils.clamp((-turn / Math.max(dt, 1e-3)) * 2.2, -0.45, 0.45);
    this.bank += (desiredBank - this.bank) * Math.min(1, dt * 2);
    this.pitch += ((this.targetPitch || 0) - this.pitch) * Math.min(1, dt * 2);
    this.model.rotation.set(this.bank, 0, this.pitch, "YXZ");
    this.group.rotation.y = this.heading;

    // Three-stage LOD: full detail close in, reduced cabin/engine detail at
    // medium range, and only silhouette, airline paint and lights at distance.
    const dist = camera.position.distanceTo(this.pos);
    const lod = dist < LOD_NEAR ? 2 : dist < LOD_MID ? 1 : 0;
    const zoom = THREE.MathUtils.clamp(dist / 4500, 1, 3);
    this.zoom = zoom;
    this.group.scale.setScalar(zoom);
    if (this.lodLevel !== lod) {
      for (const mesh of this.closeDetailMeshes || []) mesh.visible = lod === 2;
      for (const fan of this.fanRotors || []) fan.visible = lod >= 1;
      this.lodLevel = lod;
    }
    // turning wheels only where they can be made out: they cost extra to draw
    if (this.wheels) {
      const fine = dist < 420;
      if (this.wheels.near.visible !== fine) { this.wheels.near.visible = fine; this.wheels.far.visible = !fine; }
      if (fine) this.turnWheels(dt, turn);
    }
    // Gear comes up soon after lift-off (positive climb, ~100 m up) and goes down
    // again on approach, about 700 m up (roughly 4 km out on the glide path).
    const climbing = this.mover ? this.mover.phase === "climb" || this.mover.phase === "takeoff" : (this.ac?.baro_rate ?? this.ac?.geom_rate ?? 0) > 300;
    const gearTarget = this.onGround ? 1 : climbing ? (this.pos.y < 100 ? 1 : 0) : this.pos.y < 700 ? 1 : 0;
    this.gearExtension += (gearTarget - this.gearExtension) * Math.min(1, dt * 1.6);
    if (this.gear) {
      // The wheels stay on whenever the plane is on or near the ground, even when it is
      // far from the camera (planes are drawn larger with distance, so a missing
      // undercarriage looks like a belly landing).
      this.gear.visible = (this.onGround || this.pos.y < 2400) && (lod >= 1 || this.onGround || this.pos.y < 900);
      // Retract into the body: how far up depends on the plane's size (5.5 m on a
      // jumbo would push a small turboprop's wheels out through the top), and the
      // gear disappears once it is mostly up.
      if (this.gearExtension < 0.2) this.gear.visible = false;
      // straight up into the wheel wells (no tilt: tilting the whole set swung the
      // nose wheel back through the fuselage)
      this.gear.position.y = (1 - this.gearExtension) * Math.min(5.5, (this.span || 30) * 0.05);
      this.gear.rotation.z = 0;
    }
    const groundSpeed = this.mover ? this.mover.speed * 1.94384 : (this.ac?.gs || 0);
    const movementPhase = this.mover?.phase;
    const approachPhase = movementPhase === "approach" || (!this.onGround && this.pos.y < 1800);
    const takeoffPhase = movementPhase === "takeoff";
    const rolloutPhase = movementPhase === "rollout";
    const highLift = approachPhase ? 1 : (takeoffPhase || (this.onGround && groundSpeed > 75 && groundSpeed < 190) ? 0.68 : 0);
    const spoilerTarget = rolloutPhase ? 1 : 0;
    const smooth = Math.min(1, dt * 3.2);
    for (const flap of this.flaps || []) flap.rotation.z += ((highLift * 0.28) - flap.rotation.z) * smooth;
    for (const slat of this.slats || []) {
      const target = highLift > 0.25 ? 0.22 : 0;
      slat.position.x += (target - slat.position.x) * smooth;
      slat.position.y += ((highLift > 0.25 ? 0.12 : 0) - slat.position.y) * smooth;
    }
    for (const spoiler of this.spoilers || []) spoiler.rotation.z += ((spoilerTarget * -0.85) - spoiler.rotation.z) * smooth;
    const reverserOn = rolloutPhase && groundSpeed > 18;
    if (this.stairTruck) this.stairTruck.visible = parkedAtStand && !!this.plan.gate.remote && lod >= 1;
    if (this.services && lod < 1) this.services.group.visible = false;
    else if (this.services) {
      const wanted = new Set();
      const svc = parkedAtStand ? this.turnaround?.service : null;
      if (svc === "baggage" || svc === "bus") wanted.add("baggage");
      if (svc === "fuel") wanted.add("fuel");
      if (svc === "catering") wanted.add("catering");
      if (svc === "bus" && this.plan?.gate?.remote) wanted.add("bus");
      updateServiceVehicles(this.services, wanted, dt);
    }
    if (this.pushbackTug) {
      const pushing = movementPhase === "pushback";
      this.pushbackTug.visible = pushing;
      if (pushing) for (const wheel of this.pushbackTug.userData.wheels || []) wheel.rotation.z += dt * 5.5;
    }
    this.showCrew(lod, dist, movementPhase, now);
    for (const panel of this.reverserPanels || []) {
      panel.visible = reverserOn;
      panel.position.x += ((panel.userData.stowedX - (reverserOn ? 0.42 : 0)) - panel.position.x) * smooth;
    }
    const approachLightsOn = this.onGround || this.pos.y < 1100;
    for (const lamp of this.landingLights || []) lamp.visible = approachLightsOn;
    const beaconOn = (Math.floor(now / 720) % 2) === 0;
    for (const lamp of this.beaconLights || []) lamp.visible = beaconOn;
    const targetFanSpeed = this.onGround ? (groundSpeed > 15 ? 24 : 8) : 92;
    this.fanSpeed += (targetFanSpeed - this.fanSpeed) * Math.min(1, dt * 0.8);
    for (const fan of this.fanRotors || []) fan.rotation.x += dt * this.fanSpeed;

    if (this.rotor) this.rotor.rotation.y += dt * 25;
    if (this.tailRotor) this.tailRotor.rotation.x += dt * 35;
    if (this.props) for (const d of this.props) d.rotation.x += dt * (this.onGround ? 26 : 48);
    // Paired wingtip strobes flash together; navigation lamps remain steady.
    if (this.strobeLights?.length) {
      const flashOn = (Math.floor(now / 420) % 3) !== 1;
      for (const lamp of this.strobeLights) lamp.visible = flashOn;
    }

    // trail
    if (now - this.lastTrailAt > 1500 && !this.onGround) {
      this.lastTrailAt = now;
      // After a gap in the signal the plane jumps ahead: start a fresh trail rather
      // than drawing one long straight line across the map.
      const last = this.trailPts[this.trailPts.length - 1];
      if (last && last.distanceTo(this.pos) > 600) this.trailPts = [];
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

  // Someone with lit wands guides a plane onto its stand, and one of the crew
  // walks out beside the tug on pushback. Only made when seen from close by.
  showCrew(lod, dist, phase, now) {
    const m = this.mover, close = lod === 2 && dist < 1500 && m && this.plan?.gate && !this.heli;
    const left = close && !this.departing ? m.total - m.s : Infinity;
    const guiding = left < 75 && (left > 0.3 || (m.done && this.parkedAt && Date.now() - this.parkedAt < 6000));
    if (guiding && !this.marshaller) { this.marshaller = crewMember(true); this.scene.add(this.marshaller); }
    if (this.marshaller) {
      this.marshaller.visible = guiding;
      if (guiding) {
        const pts = m.pts, end = pts[pts.length - 1], g = this.plan.gate.out, k = (this.len || 38) / 2 - 1;
        this.marshaller.position.set(end.x - g.x * k + g.y * 6.5, 0, end.z - g.y * k - g.x * 6.5);
        this.marshaller.rotation.set(0, Math.atan2(-g.y, g.x), Math.sin(now / 260) * 0.09);
      }
    }
    const walking = close && phase === "pushback";
    if (walking && !this.walker) { this.walker = crewMember(); this.model.add(this.walker); }
    if (this.walker) {
      this.walker.visible = walking;
      if (walking) { this.walker.position.set((this.len || 38) / 2 + 1, Math.abs(Math.sin(now / 240)) * 0.06, -5.5); this.walker.rotation.y = Math.PI; }
    }
  }

  // Wheels roll at the speed the plane is moving, and the nose leg points into the turn.
  turnWheels(dt, turn) {
    const w = this.wheels;
    if (!w || dt <= 0) return;
    let v = this.mover ? this.mover.speed : (this.ac?.gs || 0) * KT;
    if (this.mover?.phase === "pushback") v = -v;
    const spin = this.onGround ? v : (this.wheelSpin || 0) * Math.max(0, 1 - dt * 0.6); // still turning after lift-off
    this.wheelSpin = spin;
    for (const a of w.axles) a.mesh.rotation.z -= (spin / a.r) * dt;
    const rolling = this.onGround && Math.abs(v) > 0.4;
    const want = rolling ? THREE.MathUtils.clamp(Math.atan((w.wheelbase * turn) / dt / v), -1.1, 1.1) : this.onGround ? w.noseLeg.rotation.y : 0;
    w.noseLeg.rotation.y += (want - w.noseLeg.rotation.y) * Math.min(1, dt * 3);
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
    if (this.marshaller) this.scene.remove(this.marshaller);
    this.trailGeo.dispose();
    this.trail.material.dispose();
    this.disposeModelResources();
  }

  disposeModelResources() {
    this.model.traverse((o) => {
      const resources = o.userData && o.userData.ownedResources;
      if (resources) for (const resource of resources) {
        if (resource.map) resource.map.dispose();
        resource.dispose();
      }
    });
  }
}

// A real plane standing (or creeping in) where another plane would be parked.
export function standsOnSpot(q, spot) {
  return !q.scheduled && q.onGround && q.shown !== false && (q.ac?.gs ?? 0) < 12 && Math.hypot(q.pos.x - spot.x, q.pos.z - spot.z) < 25;
}

export class Fleet {
  constructor(scene) {
    this.scene = scene;
    this.planes = new Map();
    this.runwayWasBusy = false;
    this.runwayLeaderWake = null;
    this.lastRunwayMovement = null;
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
    const term = ap.terminalFor(al ? al.code : null, ac.intl, isPrivate(ac, al));
    const span = specFor(ac).span;
    const real = [...this.planes.values()].filter((q) => !q.scheduled);
    const free = ap.standPool(term, span, !isPrivate(ac, al) && specFor(ac).engPos === "prop", !isPrivate(ac, al) && ap.t2Yields(al ? al.code : null), specFor(ac).L)
      .filter((g) => { const s = g.door.clone().addScaledVector(g.out, ap.standDist(g)); return !real.some((q) => standsOnSpot(q, { x: s.x, z: s.y })); });
    if (!free.length) return false; // terminal full: leave it off rather than park it at the wrong one
    // Board-only aircraft have no precise stand position; choose the stable
    // central stand in their assigned terminal rather than a random gate.
    const centre = free.reduce((sum, g) => sum.add(g.door), new THREE.Vector2()).multiplyScalar(1 / free.length);
    // If the board names its gate and we've learned where that gate is, park it there.
    const hint = ac.gateHint && new THREE.Vector2(ac.gateHint.x, ac.gateHint.z);
    const near = hint && rankGateCandidates(free, hint)[0];
    const gate = near && near.door.distanceTo(hint) < 150 ? near : rankGateCandidates(free, centre)[0];
    ap.occupy(gate, ac.hex, span, specFor(ac).L);
    const sd = ap.standDist(gate);
    const stand = gate.door.clone().addScaledVector(gate.out, sd);
    const lineUp = gate.door.clone().addScaledVector(gate.out, sd + 45);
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
    p.boardArrival = !!(arrival && p.boardFlight?.dir === "arr");
    p.boardRunway = p.boardArrival ? p.boardFlight?.runway || null : null;
    const rate = ac.baro_rate ?? ac.geom_rate ?? 0;
    let plan = null;
    p.intl = this.isIntl ? this.isIntl(p) : false; // picks the terminal
    if (!p.onGround) {
      // without a known route, only finish the landing if it is really lined up with a runway
      const lined = ap.matchRunway(new THREE.Vector2(p.pos.x, p.pos.z), p.trackDeg || 0);
      const landing = km < 40 && ft < 7000 && (arrival || (rate < -150 && ft < 4000 && lined));
      if (landing) plan = ap.planLanding(p.pos.clone(), p.trackDeg || 0, Math.max(60, (ac.gs ?? 140) * KT), p);
    } else {
      // Quiet on the ground: never leave it frozen on a taxiway. Stopped at a stand: park
      // it there. Leaving Mumbai: carry on to the runway and take off. Otherwise: taxi to
      // a free gate and park.
      const leaving = !p.landedHere && this.isDepartingGround && this.isDepartingGround(p);
      if ((ac.gs ?? 0) < 4) plan = ap.planIntoStand(p.pos.clone(), p);
      if (!plan && leaving) {
        plan = ap.planTaxiOutFrom(p.pos.clone(), ap.defaultEnd()?.name || "27");
        if (plan) p.departing = true;
      }
      if (!plan && !leaving) plan = ap.planTaxiIn(p.pos.clone(), p);
    }
    if (plan) { p.startEstimate(new Mover(plan)); p.plan = plan; }
  }

  tick(dt, camera, labelsOn) {
    const now = Date.now();
    this.keepApart(dt * (window.__timeScale || 1));
    for (const p of this.planes.values()) p.tick(now, dt, camera, labelsOn);
    // scheduled departures leave the model at 5,000 ft, like live ones
    for (const [hex, p] of this.planes) {
      if (p.departing && p.mover && (p.pos.y > 1524 + 25 || p.mover.done)) {
        if (this.onDeparted) this.onDeparted(p);
        this.remove(hex);
      }
    }
  }

  // Ground traffic rule for the planes we move ourselves (estimates and schedule-placed
  // planes): never drive into another aircraft. A plane stops while anything is in its
  // path, wingtip to wingtip, and waits. If two block each other (nose to nose on one
  // taxiway), one of them gives up and is taken off the model after a while, as it is
  // only an estimate anyway.
  keepApart(dt) {
    const ground = [...this.planes.values()].filter((p) => p.shown !== false && p.onGround && p.pos.y < 5);
    // Reserve the current taxiway edge and both junctions. This prevents
    // opposing aircraft entering the same narrow segment and avoids two routes
    // claiming a shared intersection in the same simulation tick.
    const reservations = ground.filter((p) => p.mover && !p.mover.done &&
      ["taxi", "pushback", "lineup"].includes(p.mover.phase)).map((p) => {
      const i = p.mover.seg(), a = p.mover.pts[i - 1], b = p.mover.pts[i];
      return { id: p.hex, startedAt: p.moverStart || 0,
        edgeKey: taxiwayEdgeKey(a, b), startNodeKey: taxiwayNodeKey(a), nodeKey: taxiwayNodeKey(b) };
    });
    const reservationBlocked = resolveTaxiwayReservations(reservations);
    const blocks = (p, q) => {
      const m = p.mover;
      if (!m || m.done || !["taxi", "pushback", "lineup", "rollout"].includes(m.phase)) return false;
      // Compare the full, oriented aircraft footprints, not just a narrow corridor
      // in front of the moving aircraft. This includes parked aircraft and wingtip
      // clearance, and checks a short predicted movement window before contact.
      return aircraftConflict(p, q, { margin: 8, lookAheadSeconds: 8 });
    };
    // one take-off or landing on the runways at a time
    const liveBusy = (q) => {
      // a real, live plane: low and coming down near the field, or racing along the ground
      const ac = q.ac || {};
      if (q.mover || q.shown === false) return false;
      const near = Math.hypot(q.pos.x, q.pos.z) < 9000;
      if (!near) return false;
      if (!q.onGround) return q.pos.y < 350 && (ac.baro_rate ?? ac.geom_rate ?? -1) < 0;
      return (ac.gs ?? 0) > 40;
    };
    const runwayTraffic = [...this.planes.values()].filter((q) => liveBusy(q) || (q.mover && q.pos.y < 360 &&
      (q.mover.phase === "lineup" || q.mover.phase === "takeoff" || q.mover.phase === "rollout" ||
       (q.mover.phase === "climb" && q.pos.y < 150) || (q.mover.phase === "approach" && q.pos.y < 350))));
    // Only record wake clearance when an aircraft actually occupies and then vacates
    // the runway. A short-final arrival may block departures, but is not a runway movement.
    const runwayOccupants = [...this.planes.values()].filter((q) =>
      (q.mover && q.pos.y < 360 &&
        (q.mover.phase === "lineup" || q.mover.phase === "takeoff" || q.mover.phase === "rollout" ||
         (q.mover.phase === "climb" && q.pos.y < 150))) ||
      (!q.mover && q.onGround && q.shown !== false && Math.hypot(q.pos.x, q.pos.z) < 9000 && (q.ac?.gs ?? 0) > 40));
    if (runwayOccupants.length) {
      if (!this.runwayWasBusy) this.runwayLeaderWake = classifyWakeCategory(runwayOccupants[0].ac || {});
      this.runwayWasBusy = true;
    } else if (this.runwayWasBusy) {
      this.lastRunwayMovement = { wakeCategory: this.runwayLeaderWake || "medium", clearedAt: Date.now() };
      this.runwayWasBusy = false;
      this.runwayLeaderWake = null;
    }
    const runwayBusy = (me) => runwayTraffic.some((q) => q !== me);
    const now = Date.now();
    for (const p of this.planes.values()) {
      const m = p.mover;
      if (!m || m.done || m.depart || m.arrivalHoldS === Infinity || m.arrivalHoldS === undefined || m.arrivalHoldComplete) continue;
      const nearHoldPoint = m.arrivalHoldS - m.s <= 260 && m.arrivalHoldS - m.s >= -0.05;
      const occupied = runwayBusy(p);
      const separated = hasWakeSeparation(this.lastRunwayMovement, classifyWakeCategory(p.ac || {}), now);
      m.arrivalHold = nearHoldPoint && (occupied || !separated);
      p.runwayHoldReason = m.arrivalHold ? (occupied ? "occupied" : "wake-separation") : null;
      p.runwayHoldInfo = m.arrivalHold ? { previousMovement: this.lastRunwayMovement, followerCategory: classifyWakeCategory(p.ac || {}) } : null;
    }
    for (const p of ground) {
      const m = p.mover;
      if (!m) continue;
      // leaving the stand frees the gate for the next arrival
      if (p.departing && m.s > 150 && this.airport) this.airport.release(p.hex);
      let hold = reservationBlocked.has(p.hex), stuck = false, rwyHold = false;
      p.runwayHoldReason = null;
      p.runwayHoldInfo = null;
      p.groundHoldReason = null;
      p.groundHoldWith = null;
      if (reservationBlocked.has(p.hex)) noteGroundHold(p, "taxiway-reservation");
      if (m.depart && m.phase === "lineup" && runwayBusy(p)) {
        hold = rwyHold = true;
        p.runwayHoldReason = "occupied";
      }
      if (m.depart && m.phase === "lineup" && !runwayBusy(p) &&
        !hasWakeSeparation(this.lastRunwayMovement, classifyWakeCategory(p.ac || {}), Date.now())) {
        hold = rwyHold = true;
        p.runwayHoldReason = "wake-separation";
        p.runwayHoldInfo = { previousMovement: this.lastRunwayMovement, followerCategory: classifyWakeCategory(p.ac || {}) };
      }
      if (m.depart && m.phase === "taxi") {
        // Stop short of the runway entry while another aircraft occupies it.
        const i = m.seg();
        let next = -1;
        for (let j = i; j < m.v.length; j++) if (m.v[j] >= 30) { next = j; break; }
        if (next > 0 && m.cum[next - 1] - m.s < 120 && m.cum[next - 1] - m.s > 3 &&
          (runwayBusy(p) || !hasWakeSeparation(this.lastRunwayMovement, classifyWakeCategory(p.ac || {}), Date.now()))) {
          hold = rwyHold = true;
          p.runwayHoldReason = runwayBusy(p) ? "occupied" : "wake-separation";
          if (p.runwayHoldReason === "wake-separation") p.runwayHoldInfo = { previousMovement: this.lastRunwayMovement, followerCategory: classifyWakeCategory(p.ac || {}) };
        }
      }
      // Head-on: two planes about to use the same stretch of taxiway in opposite
      // directions. The one not yet on that stretch waits short of it.
      for (const q of ground) {
        if (q === p) continue;
        const yieldTo = headOnYield(p, q);
        if (yieldTo === p) {
          hold = true;
          noteGroundHold(p, "opposing-traffic", q);
        }
      }
      for (const q of ground) {
        if (q === p) continue;
        // If two footprints already intersect, do not let the current frame's
        // movement deepen the overlap. Predictive checks below should prevent
        // this state in normal operation; this is the last-resort brake.
        if (aircraftFootprintsOverlap(p, q, { margin: 5 })) {
          hold = true;
          stuck = true;
          m.speed = 0;
          noteGroundHold(p, "aircraft-overlap", q);
          continue;
        }
        if (!blocks(p, q)) continue;
        if (blocks(q, p)) {
          // blocking each other: the one that started later waits, the other goes
          if ((p.moverStart || 0) >= (q.moverStart || 0)) {
            hold = true;
            stuck = true;
            noteGroundHold(p, "aircraft-conflict", q);
          }
        } else {
          hold = true;
          noteGroundHold(p, "aircraft-conflict", q);
        }
      }
      m.hold = hold;
      // Track total simulated time held, including runway waits that the
      // deadlock/give-up timer below intentionally excludes.
      p.holdElapsed = hold ? Math.max(0, Number.isFinite(p.holdElapsed) ? p.holdElapsed : 0) + Math.max(0, dt) : 0;
      if (!hold || rwyHold) {
        p.groundHoldReason = null;
        p.groundHoldWith = null;
      }
      // waiting for the runway is normal (landings have priority): only being stuck behind
      // another taxiing plane counts towards giving up
      p.waited = hold && !rwyHold ? (p.waited || 0) + dt : 0;
      if (stuck && p.waited > 30) p.giveUp = true;
      else if (hold && p.waited > 120) p.giveUp = true;
    }
    for (const [hex, p] of this.planes) {
      if (!p.giveUp) continue;
      // An arrival jammed while taxiing in goes to the gate kept for it, rather than vanishing.
      const m = p.mover, end = m?.pts?.[m.pts.length - 1];
      if (m && !m.depart && !p.departing && p.plan?.gate && end &&
        ![...this.planes.values()].some((q) => q !== p && q.onGround && q.shown !== false && Math.hypot(q.pos.x - end.x, q.pos.z - end.z) < 25)) {
        m.s = m.total; m.done = true; m.speed = 0; m.hold = false;
        m.position(p.pos);
        p.giveUp = false; p.waited = 0; p.groundHoldReason = p.groundHoldWith = null;
        continue;
      }
      if (this.airport) this.airport.release(hex);
      this.remove(hex);
      if (this.onGaveUp) this.onGaveUp(p);
    }
  }

  // Catch up after the page was paused (another tab, phone asleep): run every
  // estimated movement forward by the time missed, in small steps, and drop any
  // smoothing so nothing slides across the map to its new place.
  fastForward(sec) {
    const scale = window.__timeScale || 1;
    sec = Math.min(sec, 3 * 3600) * scale;
    const now = Date.now();
    for (const p of this.planes.values()) p.offset.set(0, 0, 0);
    // Move everyone together a second at a time, applying the same rules as live play
    // (hold short of a busy runway, don't drive into anyone), so catching up can't put
    // two aircraft on the runway at once.
    let t = 0;
    while (t < sec) {
      const st = Math.min(1, sec - t);
      this.keepApart(st);
      let moving = false;
      for (const p of this.planes.values()) {
        const m = p.mover;
        if (!m || m.done) continue;
        moving = true;
        m.step(st);
        m.position(p.pos);
        const ph = m.phase;
        p.onGround = ph !== "approach" && ph !== "climb";
        if (m.done && !p.parkedAt) p.parkedAt = now - (sec - t - st) * 1000 / scale;
      }
      t += st;
      if (!moving) break;
    }
    for (const p of this.planes.values()) {
      const m = p.mover;
      if (!m) continue;
      m.position(p.pos);
      p.trackDeg = m.track();
      p.heading = p.targetHeading ? p.targetHeading() : p.heading;
    }
  }

  hitTargets() {
    return [...this.planes.values()].filter((p) => p.shown !== false).map((p) => p.hit);
  }
}

// Points every 25 m along a taxiing plane's route ahead (with direction).
function pathAhead(p, dist = 1200, step = 25) {
  const m = p.mover;
  if (!m || m.done || m.phase !== "taxi") return null;
  const out = [];
  let i = 1;
  for (let d = 0; d <= dist; d += step) {
    const s = m.s + d;
    if (s > m.total) break;
    while (i < m.cum.length - 1 && m.cum[i] < s) i++;
    if (d > 0 && m.v[i] >= 30) break;                  // stop at the runway
    const a = m.pts[i - 1], b = m.pts[i];
    const len = Math.max(1e-6, m.cum[i] - m.cum[i - 1]);
    const k = Math.min(1, Math.max(0, (s - m.cum[i - 1]) / len));
    out.push({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len });
  }
  return out;
}

// Returns the plane that must wait (or null) when p and q would meet head-on.
function headOnYield(p, q) {
  if (Math.hypot(p.pos.x - q.pos.x, p.pos.z - q.pos.z) > 2400) return null;
  const A = pathAhead(p), B = pathAhead(q);
  if (!A || !B || !A.length || !B.length) return null;
  const opp = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < 28 * 28 && a.dx * b.dx + a.dz * b.dz < -0.6;
  let shared = false;
  for (const a of A) { for (const b of B) if (opp(a, b)) { shared = true; break; } if (shared) break; }
  if (!shared) return null;
  const inP = B.some((b) => opp(A[0], b)), inQ = A.some((a) => opp(a, B[0]));
  if (inP && !inQ) return q;
  if (inQ && !inP) return p;
  return (p.moverStart || 0) > (q.moverStart || 0) || ((p.moverStart || 0) === (q.moverStart || 0) && p.hex > q.hex) ? p : q;
}
