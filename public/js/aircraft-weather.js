import * as THREE from "three";

const clamp = v => Math.max(0,Math.min(1,v));
let mist;
function mistMap() {
  if (mist) return mist;
  const data = new Uint8Array(32*32*4);
  for (let i=0; i<1024; i++) {
    const r = Math.hypot(i%32-15.5, Math.floor(i/32)-15.5)/16;
    data.set([255,255,255,255*clamp(1-r*r)**3],i*4);
  }
  mist = new THREE.DataTexture(data,32,32);
  mist.magFilter = mist.minFilter = THREE.LinearFilter;
  mist.needsUpdate = true;
  return mist;
}

function cloud(parent, count, size) {
  const geo = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(count*3),3);
  geo.setAttribute("position",position.setUsage(THREE.DynamicDrawUsage));
  const points = new THREE.Points(geo,new THREE.PointsMaterial({
    map:mistMap(),color:0xd5e1e7,transparent:true,depthWrite:false,size
  }));
  points.frustumCulled = false;
  points.raycast = () => {};
  parent.add(points);
  return points;
}

// Use the rearmost tyre on each main bogie, keeping separate tracks on jumbos.
function tracks(tyres) {
  const byZ = new Map();
  const radius = Math.max(...tyres.map(t=>t.r));
  for (const tyre of tyres) {
    if (tyre.r < radius) continue;
    if (!byZ.has(tyre.z) || byZ.get(tyre.z).x > tyre.x) byZ.set(tyre.z,tyre);
  }
  return [...byZ.values()];
}

export function clearAircraftWeather(p) {
  for (const obj of [p.spray,p.vapour]) if (obj) {
    obj.removeFromParent();
    obj.geometry.dispose();
    obj.material.dispose();
  }
  p.spray = p.vapour = p.tracks = null;
}

export function updateAircraftWeather(p, wx, knots, phase, distance, dt) {
  if (p.spray) p.spray.visible = false;
  if (p.vapour) p.vapour.visible = false;
  if (!wx || distance>1500 || (!wx.wet && !wx.moisture)) return;
  const fade = clamp((1500-distance)/550);
  const spray = p.onGround && phase !== "pushback" ? wx.wet*clamp((knots-18)/90)*fade : 0;
  const power = phase === "takeoff" || phase === "climb" ||
    (!phase && p.onGround && !p.liveRollout && knots>75);
  const condensation = power && p.pos.y<500 ? clamp((wx.moisture-.42)/.58)*fade : 0;
  p.mistTime = ((p.mistTime || 0)+dt)%100;
  if (spray>.01 && p.weatherGear?.length) {
    p.tracks ??= tracks(p.weatherGear);
    // The yaw-only parent keeps the wake on the runway as the nose lifts.
    const obj = p.spray ??= cloud(p.group,128,2.7);
    obj.visible = true;
    obj.material.opacity = spray*.29;
    const attr = obj.geometry.attributes.position;
    for (let i=0; i<attr.count; i++) {
      const track = p.tracks[i%p.tracks.length];
      const u = (i*.618034 + p.mistTime*1.8)%1;
      const spread = .18 + u*2.3;
      attr.setXYZ(i,track.x-u*(5+Math.min(knots,180)*.19),
        1.04 + spread*(.5+.5*Math.sin(i*41.3)),track.z+spread*Math.cos(i*17.7));
    }
    attr.needsUpdate = true;
  }
  if (condensation>.01 && p.weatherFans?.length) {
    const fans = p.weatherFans;
    const obj = p.vapour ??= cloud(p.model,48*fans.length,fans[0].radius*.65);
    obj.visible = true;
    obj.material.opacity = condensation*.18;
    const attr = obj.geometry.attributes.position;
    for (let i=0; i<attr.count; i++) {
      const fan = fans[Math.floor(i/48)];
      const u = (i*.382 + p.mistTime*1.5)%1;
      const angle = i*2.4 + p.mistTime*3;
      const r = fan.radius*(.25+.45*Math.sin(i*84)**2);
      attr.setXYZ(i,fan.x+fan.radius*(.16+.64*(1-u)),fan.y+r*Math.cos(angle),fan.z+r*Math.sin(angle));
    }
    attr.needsUpdate = true;
  }
}
