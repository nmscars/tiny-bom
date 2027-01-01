import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";
import { CLASS_COLOURS } from "./cabin-data.js";
const clamp=THREE.MathUtils.clamp;

// Illustrative upholstery, not a registration-specific refit database.
const swatches = {
  AIC:["#73203d","#efb65e"], IGO:["#23366c","#8bbde9"], AXB:["#364058","#ff812e"],
  AKJ:["#432457","#f77833"], SEJ:["#573140","#e73737"], VTI:["#442940","#d4af70"],
  UAE:["#785949","#ecd49c"], QTR:["#501e35","#cba792"], ETD:["#524438","#d79d58"],
  SIA:["#28385a","#da9b52"], BAW:["#23334d","#bdc3d2"], DLH:["#293552","#facc4f"],
  KLM:["#19558a","#41bfdf"], CPA:["#204d4c","#d5c6a7"], AFR:["#202944","#eb3d53"]
};
export function upholstery(code,k,base) {
  const [cloth,accent]=swatches[code] || [base || "#304366",CLASS_COLOURS[k]];
  return {cloth:new THREE.Color(cloth).lerp(new THREE.Color(0x161728), k==="f"?.45:k==="j"?.26:0),accent};
}

// Where every seat goes: rows from front to back, as many as the seat count needs.
export function planSeats(seats, x0, x1) {
  const PITCH = { f: 2.1, j: 1.75, w: 0.98, y: 0.79 };
  const blocks = seats.map((s) => {
    const groups = s.ab.split("-").map(Number), across = groups.reduce((a, b) => a + b, 0);
    const pitch = s.k === "j" && across > 3 && groups.length === 2 ? 1.0 : s.k === "j" && s.ab === "1-2" ? 0.95 : PITCH[s.k];
    return { ...s, groups, across, rows: Math.ceil(s.n / across), pitch };
  });
  const GAP = 1.5, need = blocks.reduce((a, b) => a + b.rows * b.pitch, 0) + GAP * (blocks.length - 1);
  const k = (x1 - x0) / need;
  let x = x1;
  return blocks.map((b) => {
    const from = x, step = b.pitch * k;
    const rows = Array.from({ length: b.rows }, (_, i) => ({ x: from - step * (i + 0.5), n: Math.min(b.across, b.n - i * b.across) }));
    x = from - step * b.rows;
    const to = x;
    x -= GAP * k;
    return { ...b, from, to, step, rows, squeeze: k };
  });
}
// Centres across the cabin for one row, as fractions of the half width.
export function seatAcross(groups, aisle = 0.62) {
  const across = groups.reduce((a, b) => a + b, 0), total = across + aisle * (groups.length - 1), out = [];
  let z = -total / 2;
  groups.forEach((g, i) => { for (let k = 0; k < g; k++) { out.push((z + 0.5) / (total / 2)); z += 1; } if (i < groups.length - 1) z += aisle; });
  return { at: out, width: 2 / total };
}
// One merged, vertex-coloured model per cabin section, instanced for each passenger.
export function rounded(w,h,d,r) {
  const geo = new THREE.BoxGeometry(w,h,d,3,3,3), {position,normal} = geo.attributes;
  const inner = new THREE.Vector3(w/2-r,h/2-r,d/2-r);
  const low = inner.clone().negate(), p = new THREE.Vector3(), centre = new THREE.Vector3();
  for (let i=0; i<position.count; i++) {
    p.fromBufferAttribute(position,i); centre.copy(p).clamp(low,inner);
    p.sub(centre).normalize(); normal.setXYZ(i,p.x,p.y,p.z);
    p.multiplyScalar(r).add(centre); position.setXYZ(i,p.x,p.y,p.z);
  }
  return geo;
}

export function seatGeometry(kind, accent, cloth) {
  const pod = kind === "pod", premium = kind !== "y", parts = [];
  const fabric = cloth ? new THREE.Color(cloth) : new THREE.Color(accent).lerp(new THREE.Color(0x172237), .78);
  const joints = [];
  let offset = 0, joint = "";
  const frame = 0x303942, shell = 0xd8d4c9, trim = 0x9ca5ad;
  function add(ink,w,h,d,x,y,z,r=0,tilt=0) {
    const geo = r ? rounded(w,h,d,r) : new THREE.BoxGeometry(w,h,d);
    geo.rotateZ(tilt).translate(x,y,z);
    const colour = new THREE.Color(ink), n = geo.attributes.position.count;
    const colours = new THREE.BufferAttribute(new Float32Array(n*3),3);
    for (let i=0;i<n;i++) colours.setXYZ(i,colour.r,colour.g,colour.b);
    geo.setAttribute("color", colours); parts.push(geo);
    if(joint) joints.push({start:offset,count:n,joint});
    offset+=n;
  }
  const x = pod ? -.22 : 0, width = pod ? .61 : .805, back = x-.26;
  add(frame,.39,.11,width,x,.32,0);
  for(const side of [-1,1]) {
    add(trim,.12,.28,.055,x,.17,side*width*.38);
    add(frame,.39,.04,.08,x,.044,side*width*.38);
    add(frame,.095,.22,.056,x-.12,.51,side*(width/2+.035));
    add(frame,.44,.073,.085,x-.015,.625,side*(width/2+.035),.024);
    joint="back"; add(accent,.021,.16,.06,back+.03,1.065,side*width*.36,.008,.13); joint="";
  }
  joint="cushion"; add(fabric,.49,.14,width,x,.44,0,.056);
  joint="back"; add(frame,.105,.79,width,back-.038,.832,0,.046,.13);
  add(fabric,.134,.603,width-.03,back+.024,.79,0,.054,.13);
  add(fabric,.128,.228,width*.81,back+.006,1.143,0,.049,.13);
  add(premium ? 0xede0c9 : accent,.035,.148,width*.6,back+.07,1.167,0,.015,.13);
  joint="tray"; add(0x606977,.022,.236,width*.81,back-.073,.659,0,.009,.13);
  add(trim,.025,.022,.116,back-.102,.764,0);
  joint="back"; add(0x151e2b,.021,.182,width*.66,back-.113,.96,0,.009,.13);
  joint="display"; add(0x477c96,.012,.12,width*.55,back-.129,.969,0,0,.13);
  if (pod) {
    joint="door";
    add(shell,.63,.93,.038,-.27,.51,.407,.014);
    add(accent,.63,.041,.04,-.27,.987,.407);
    joint="";
    add(shell,.081,1.22,.96,-.738,.63,0,.036);
    add(shell,1.5,.78,.061,0,.41,-.45,.026);
    add(shell,.85,.87,.054,-.308,.45,.45,.022);
    add(0x905f3c,.69,.04,.16,-.176,.711,.367,.016);
    add(frame,.35,.39,.72,.575,.229,0,.05);
    add(fabric,.35,.101,.72,.575,.458,0,.04);
    add(0x172332,.028,.36,.63,.725,.91,0,.012);
    joint="monitor"; add(0x477c96,.008,.30,.56,.706,.91,0);
    joint="";
  }
  const merged=mergeGeometries(parts);
  for(const part of parts) part.dispose();
  merged.userData.rig = {joints,back,pod,kind};
  return merged;
}

// Rotate rigid parts from rest each time. All instances of one class share
// the articulation, without accumulating errors as sliders move back and forth.
export function poseSeat(geometry, state) {
  const rig=geometry.userData.rig;
  if(!rig) return;
  const {position,normal,color}=geometry.attributes;
  const {pod,kind,back,joints}=rig;
  const tilt=clamp(state.recline||0,0,1);
  const angle=tilt*(pod?Math.PI/2-.13:kind==="j"?.29:kind==="w"?.18:.105);
  const slide=pod?.57*tilt:.045*tilt;
  const key=[tilt,state.closed,state.tray,state.screen].join("/");
  if(key===rig.key) return;
  rig.key=key;
  rig.rest ||= [position.clone(),normal.clone()];
  const [rest,norm]=rig.rest, v=new THREE.Vector3(), axis=new THREE.Vector3(0,0,1);
  const lit=new THREE.Color(state.screen===false?0x121b25:0x5087a9);
  for(const {joint,start,count} of joints) {
    const isBack=["back","display","tray"].includes(joint);
    const tray=joint==="tray" && state.tray ? Math.PI/2 : 0;
    for(let i=start;i<start+count;i++) {
      v.fromBufferAttribute(rest,i);
      if(tray) {
        v.x-=back-.074; v.y-=.54;
        v.applyAxisAngle(axis,tray);
        v.x+=back-.074; v.y+=.54;
      }
      if(isBack) {
        v.x-=back; v.y-=.48;
        v.applyAxisAngle(axis,angle);
        v.x+=back+slide; v.y+=.48;
      }
      if(joint==="cushion") v.x+=slide;
      if(joint==="door" && state.closed) v.x+=.68;
      if(joint==="display" || joint==="monitor") color.setXYZ(i,lit.r,lit.g,lit.b);
      position.setXYZ(i,v.x,v.y,v.z);
      v.fromBufferAttribute(norm,i).applyAxisAngle(axis,(isBack?angle:0)+tray);
      normal.setXYZ(i,v.x,v.y,v.z);
    }
  }
  position.needsUpdate=normal.needsUpdate=color.needsUpdate=true;
  geometry.computeBoundingSphere(); geometry.computeBoundingBox();
}
