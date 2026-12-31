import * as THREE from "three";

let night = false;
export function setNightLighting(value) { night = !!value; }

export function cabinLight(material, mask = null) {
  material.userData.cabin = true;
  material.emissive.setHex(0xffcf8b);
  material.emissiveMap = mask;
  material.emissiveIntensity = night ? 1.15 : 0;
  return material;
}

// Build a single-channel-looking mask at half paint resolution, reusing
// the exact contours selected by the livery painter (including exit gaps).
export function windowMask(map) {
  const panes = map.userData.panes;
  if (!panes?.length) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(map.image.width / 2);
  canvas.height = Math.ceil(map.image.height / 2);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  panes.forEach(([x,y,w,h,r], i) => {
    ctx.fillStyle = i % 11 === 4 ? "#444" : i % 5 === 2 ? "#bbb" : "#fff";
    ctx.beginPath();
    ctx.roundRect(x/2,y/2,w/2,h/2,r/2);
    ctx.fill();
  });
  return new THREE.CanvasTexture(canvas);
}

// Additive geometry keeps the number of scene lights constant as traffic grows.
function gradientGeometry(beam) {
  const pos = [], colors = [], indices = [];
  const steps = 32;
  for (let j=0; j<=10; j++) {
    const t = j/10;
    const radius = beam ? .025 + .975*t : t;
    const v = (1-t)**2;
    for (let i=0; i<=steps; i++) {
      const a = i * Math.PI * 2 / steps;
      const u = radius*Math.cos(a), z = radius*Math.sin(a);
      pos.push(beam ? t : u, beam ? u : 0, z);
      colors.push(v,v,v);
      const k = j*(steps+1)+i;
      if (i && j) indices.push(k-steps-2,k-1,k,k-steps-2,k,k-steps-1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  return g;
}
const beamGeo = gradientGeometry(true), poolGeo = gradientGeometry(false);
function glow(opacity) {
  return new THREE.MeshBasicMaterial({color:0xfff0cb, vertexColors:true,
    transparent:true, opacity, blending:THREE.AdditiveBlending, depthWrite:false,
    toneMapped:false, side:THREE.DoubleSide, fog:false, forceSinglePass:true});
}

export function landingEffects(points) {
  const group = new THREE.Group();
  const shaft = glow(.055), spill = glow(.45);
  group.userData.ownedResources = [shaft,spill];
  group.visible = false;
  const pairs = (points || []).map(point => {
    const beam = new THREE.Mesh(beamGeo,shaft), pool = new THREE.Mesh(poolGeo,spill);
    group.add(beam,pool);
    return {point,beam,pool};
  });
  return {group,pairs,shaft,spill};
}

// Effects share the yaw-only parent of the pitched model. The light origins
// follow its attitude, while the projected pools remain level on the pavement.
export function updateLighting(p, phase, speed, parked, distance, now) {
  const idle = parked || phase === "parked";
  const runway = !idle && (["lineup","takeoff","rollout"].includes(phase) ||
    (p.onGround && !phase && speed > 45));
  const landing = runway || (!p.onGround && p.pos.y < 1100);
  const taxi = night && p.onGround && !idle && !runway && phase !== "pushback" && speed > 1;
  for (const lamp of p.landingLights) lamp.visible = landing || taxi;
  const pulse = now % 1400;
  for (const lamp of p.beaconLights) lamp.visible = !idle && pulse < 145;
  const flash = now % 1150;
  for (const lamp of p.strobeLights)
    lamp.visible = !idle && (runway || !p.onGround) && (flash < 72 || (flash >= 165 && flash < 237));
  const rig = p.landingEffects;
  if (!rig) return;
  rig.group.visible = night && (landing || taxi) && distance < 2400;
  if (!rig.group.visible) return;
  const fade = Math.min(1,(2400-distance)/600);
  rig.shaft.opacity = (taxi ? .028 : .065)*fade;
  const slope = (taxi ? .14 : .085) - p.pitch;
  const reach = taxi ? 32 : 110;
  const pavement = ((taxi ? 0.94 : 1.22) - p.pos.y) / (p.zoom || 1);
  rig.spill.opacity = (taxi ? .30 : .55)*fade;
  for (const {point,beam,pool} of rig.pairs) {
    beam.position.copy(point).applyQuaternion(p.model.quaternion).add(p.model.position);
    const height = beam.position.y - pavement;
    const hit = slope > .001 && height > 0 ? height / slope : Infinity;
    const length = Math.min(reach,hit);
    beam.rotation.z = -Math.atan(slope);
    beam.scale.set(length*Math.hypot(1,slope),length*.048,length*.048);
    pool.visible = hit < reach;
    if (pool.visible) {
      pool.position.set(beam.position.x+hit,pavement,beam.position.z);
      pool.scale.set(hit*.53,1,Math.max(1.6,hit*.12));
      pool.scale.multiplyScalar(Math.min(1,(reach-hit)/(reach*.25)));
    }
  }
}
