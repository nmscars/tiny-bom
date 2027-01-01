// Visual scenery only. Nothing here enters the flight planner or stand network.
// Source coordinates are east/north in metres. Three.js uses east/up/south.
import * as THREE from "three";
const hash=i=>((Math.sin(i*35.317+18)*7358.1)%1+1)%1;
const vec=(x,n,h=0)=>new THREE.Vector3(x,h,-n);
const ivory=0xf3ede0,steel=0x465765,amber=0xe7a436;
function batch(group,name,geometry,material,items) {
  if(!items.length)return;
  const mesh=new THREE.InstancedMesh(geometry,material,items.length);
  const pose=new THREE.Object3D(),ink=new THREE.Color();
  items.forEach(([x,y,z,w,h,d,a=0,c],i)=>{
    pose.position.set(x,y,z);pose.rotation.y=a;pose.scale.set(w,h,d);pose.updateMatrix();
    mesh.setMatrixAt(i,pose.matrix);
    if(c!==undefined)mesh.setColorAt(i,ink.setHex(c));
  });
  group.add(mesh);mesh.name=name;
  return mesh;
}

// AAI eAIP VAJJ AD 2.12, physical ends (not displaced thresholds).
export function juhuStrips([lat,lon]){
  const point=(m,s,e,t)=>[(72+e/60+t/3600-lon)*105250,(19+m/60+s/3600-lat)*110650];
  return [
    [point(5,50.29,49,40.65),point(5,56.79,50,18.77),30],
    [point(6,.11,49,59.75),point(5,38.36,50,9.33),20]
  ];
}

// Follow connected carriageway segments on the mapped Western Express Highway.
export function highway(roads) {
  const byStart=new Map();
  for(const {w,p} of roads)if(w===26)byStart.set(p[0]+","+p[1],p);
  return [[-2233,-1882],[-1297,3321]].map(([x,y])=>{
    const points=[vec(x,y)],seen=new Set();
    while(true){
      const p=byStart.get(x+","+y);
      if(!p||seen.has(p))break;
      seen.add(p);
      for(let i=2;i<p.length;i+=2){x=p[i];y=p[i+1];points.push(vec(x,y));}
    }
    return points;
  }).filter(line=>line.length>1);
}

function traffic(group,roads,mobile){
  const cars=[],pose=new THREE.Object3D(),ink=new THREE.Color();
  for(const line of highway(roads)){
    const lengths=[0];
    for(let i=1;i<line.length;i++)lengths.push(lengths[i-1]+line[i].distanceTo(line[i-1]));
    const total=lengths.at(-1),count=Math.floor(total/(mobile?80:43));
    for(let i=0;i<count;i++)cars.push({line,lengths,total,dist:i*total/count,lane:i%2?2:-2,speed:i%2?15:11});
  }
  if(!cars.length)return ()=>{};
  const cube=new THREE.BoxGeometry(),body=new THREE.InstancedMesh(cube,new THREE.MeshLambertMaterial(),cars.length*2);
  const lights=new THREE.InstancedMesh(cube,new THREE.MeshBasicMaterial(),cars.length*2);
  body.name="Western Express Highway";lights.name="Traffic lights";
  group.add(body,lights);
  for(const m of [body,lights]){m.frustumCulled=false;m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);}
  cars.forEach((_,i)=>{
    body.setColorAt(2*i,ink.setHex([ivory,0x922f30,0x314861,0xc4cbc8,0xe19b1d][i%5]));
    body.setColorAt(2*i+1,ink.setHex(0x374956));
    lights.setColorAt(2*i,ink.setHex(0xfff1cb));lights.setColorAt(2*i+1,ink.setHex(0xff4329));
  });
  let elapsed=0;
  return (dt,night)=>{
    lights.visible=night;
    elapsed+=dt;
    if(dt && elapsed<(mobile ? .08 : .04))return;
    cars.forEach((car,i)=>{
      car.dist=(car.dist+elapsed*car.speed)%car.total;
      let j=1;while(car.lengths[j]<car.dist)j++;
      const a=car.line[j-1],b=car.line[j],len=car.lengths[j]-car.lengths[j-1];
      if(!len)return;
      const dx=(b.x-a.x)/len,dz=(b.z-a.z)/len,s=car.dist-car.lengths[j-1];
      const x=a.x+dx*s-dz*car.lane,z=a.z+dz*s+dx*car.lane;
      pose.rotation.y=Math.atan2(-dz,dx);
      const put=(m,k,l,y,w,h,d)=>{pose.position.set(x+l*dx,y,z+l*dz);pose.scale.set(w,h,d);pose.updateMatrix();m.setMatrixAt(2*i+k,pose.matrix);};
      put(body,0,0,.95,4.6,.95,1.95);put(body,1,-.2,1.65,2.9,.62,1.78);
      if(night){put(lights,0,2.32,1,.18,.34,1.7);put(lights,1,-2.32,1,.18,.29,1.7);}
    });
    body.instanceMatrix.needsUpdate=true;lights.instanceMatrix.needsUpdate=night;elapsed=0;
  };
}

function signs(group,data,boxes){
  // Find crossings of the runway safety margin by mapped taxiway segments.
  const sites=[];
  for(const rw of data.runways){
    const origin=vec(...rw.a),u=vec(...rw.b).sub(origin),length=u.length();u.normalize();
    const normal=new THREE.Vector3(-u.z,0,u.x);
    const panel=document.createElement("canvas");panel.width=256;panel.height=64;
    const g=panel.getContext("2d");
    g.fillStyle="#a61421";g.fillRect(0,0,256,64);g.fillStyle="white";g.font="bold 48px sans-serif";g.textAlign="center";g.fillText(rw.ends.join(" / "),128,49);
    const map=new THREE.CanvasTexture(panel);map.colorSpace=THREE.SRGBColorSpace;
    const boards=[];
    for(const {p,w} of data.taxiways)for(let i=2;i<p.length;i+=2){
      const a=vec(p[i-2],p[i-1]),b=vec(p[i],p[i+1]),dir=b.clone().sub(a);
      const offset=a.clone().sub(origin).dot(normal),cross=dir.dot(normal);
      if(Math.abs(cross)<dir.length()*.65 || !cross)continue;
      for(const side of [-1,1]){
        const f=(side*90-offset)/cross;
        if(f<0||f>1)continue;
        const at=a.clone().lerp(b,f),along=at.clone().sub(origin).dot(u);
        if(along<0||along>length||sites.some(q=>q.distanceTo(at)<65))continue;
        dir.normalize().multiplyScalar(Math.sign(side*cross));
        const right=new THREE.Vector3(dir.z,0,-dir.x),yaw=Math.atan2(dir.x,dir.z);
        const pos=at.clone().addScaledVector(right,w/2+5);
        if(data.runways.some(other=>{
          const line=new THREE.Line3(vec(...other.a),vec(...other.b));
          return line.closestPointToPoint(pos,true,new THREE.Vector3()).distanceTo(pos)<other.w/2+15;
        }))continue;
        sites.push(at);boards.push([pos.x,1.52,pos.z,5,1.25,1,yaw]);
        boxes.push([pos.x,.76,pos.z,4,.35,.45,yaw,steel]);
        for(const s of [0,.85])boxes.push([at.x+s*dir.x,.74,at.z+s*dir.z,w,.04,.34,yaw,0xffcf46]);
      }
    }
    batch(group,"Runway holding signs",new THREE.PlaneGeometry(),new THREE.MeshBasicMaterial({map}),boards);
  }
}

export function buildMumbai(data,mobile=false){
  const group=new THREE.Group(),boxes=[],eyes=[],pools=[],gleams=[],jibs=[];
  group.name="Mumbai scenery";
  const cube=new THREE.BoxGeometry(),stone=new THREE.MeshLambertMaterial();
  const add=(x,n,h,w,d,height,c,a=0)=>boxes.push([x,h,-n,w,height,d,a,c]);
  for(const [a,b,width] of juhuStrips(data.origin)){
    const start=vec(...a),dir=vec(...b).sub(start),length=dir.length();dir.normalize();
    const yaw=Math.atan2(-dir.z,dir.x),mid=start.clone().addScaledVector(dir,length/2);
    boxes.push([mid.x,.38,mid.z,length,.1,width+53,yaw,0x6d8049],[mid.x,.62,mid.z,length,.08,width,yaw,0x494e51]);
    for(let s=24;s<length-14;s+=38)boxes.push([start.x+dir.x*s,.71,start.z+dir.z*s,17,.05,1,yaw,ivory]);
  }
  // Low hangars beside the Juhu apron and fishing craft off the coast.
  for(let i=0;i<4;i++){add(-3830+i*32,804+i*6,5,30,36,10,steel,.18);add(-3830+i*32,804+i*6,10,31,37,1,ivory,.18);}
  for(let i=0;i<18;i++){
    const x=-5040-1450*hash(i),n=3100*hash(90+i)-1100;
    add(x,n,1,15,4,2,i%2?0x337792:0xb95438,.4);
    add(x-2,n-1,3,5,3,2,ivory,.4);
  }
  // T2 landside canopy. Flared supports, inset rings and luminous oculi.
  const stems=[],caps=[],rings=[];
  for(let i=-4;i<=4;i++){
    const x=700+i*35;
    stems.push([x,12,-1276,1,24,1]);caps.push([x,27,-1276,1,8,1]);
    add(x,1276,31.3,35.1,34,1.1,ivory);
    rings.push([x,31.96,-1276,1,1,1]);eyes.push([x,32,-1276,1,1,1]);
  }
  batch(group,"T2 columns",new THREE.CylinderGeometry(2.5,1.5,1,12),new THREE.MeshLambertMaterial({color:ivory}),stems);
  batch(group,"T2 flared capitals",new THREE.CylinderGeometry(16,2.5,1,16),new THREE.MeshLambertMaterial({color:ivory}),caps);
  batch(group,"Peacock surrounds",new THREE.RingGeometry(5.8,9,28).rotateX(-Math.PI/2),new THREE.MeshLambertMaterial({color:0x9dbaa9}),rings);
  const glass=new THREE.MeshLambertMaterial({color:0x417887});
  batch(group,"Peacock eyes",new THREE.CircleGeometry(6,28).rotateX(-Math.PI/2),glass,eyes);
  // T1 covered curb with fascia, skylight strips and slender supports.
  add(-1400,417,12,192,15,1.5,ivory);
  for(let i=0;i<11;i++){const x=-1485+i*17;add(x,423,6,1,1,12,steel);add(x,417,13,12,9,.45,0x47687b);}
  // Use existing footprints for skyline accents and construction sites.
  for(const [cx,cn,limit] of [[-2150,3240,68],[2600,-3130,94],[3260,2050,78],[-3300,-2900,60]]){
    const near=data.buildings.filter(([h,x,n])=>h>8&&Math.hypot(x-cx,n-cn)<570).sort((a,b)=>b[0]-a[0]);
    let built=0;
    const used=[];
    for(const land of near){
      const corners=(land.length-1)/2;
      let x=0,n=0;
      for(let k=1;k<land.length;k+=2){x+=land[k]/corners;n+=land[k+1]/corners;}
      const h=Math.max(land[0],limit-built*4);
      if(used.some(([a,b])=>Math.hypot(a-x,b-n)<90))continue;
      used.push([x,n]);
      add(x,n,h/2,26,22,h,built%2?0x899fa9:0xb9bab0);
      for(let y=8;y<h;y+=7)add(x,n,y,26.5,22.5,1.6,steel);
      if(!built){
        add(x,n,h+12,2,2,24,amber);
        const jib=new THREE.Group();jib.position.set(x,h+20,-n);group.add(jib);jibs.push(jib);
        batch(jib,"Tower crane",cube,stone,[[13,0,0,55,1.6,1.6,0,amber],[-11,-1,0,6,3,3,0,steel],[29,-7,0,.3,14,.3,0,steel],[29,-14,0,2,1.8,2,0,amber]]);
      }
      if(++built===(mobile?3:6))break;
    }
  }
  signs(group,data,boxes);
  for(const rw of data.runways){
    const a=vec(...rw.a),u=vec(...rw.b).sub(a),length=u.length();u.normalize();
    const yaw=Math.atan2(-u.z,u.x);
    for(let s=20;s<length;s+=60)for(const k of [-1,1]){
      const edge=k*(rw.w/2-3);
      gleams.push([a.x+u.x*s-u.z*edge,.96,a.z+u.z*s+u.x*edge,13,1,1.2,yaw]);
    }
  }
  for(const {p,w} of data.rivers)if(w===30){
    for(let i=2;i<p.length;i+=2){
      const dx=p[i]-p[i-2],dn=p[i+1]-p[i-1],l=Math.hypot(dx,dn);
      if(!l || Math.abs(p[i+1])<250)continue;
      for(const k of [-1,1]){
        const x=p[i]-dx/2-k*dn*16/l,n=p[i+1]-dn/2+k*dx*16/l;
        add(x,n,.28,l,3,.06,0x405838,Math.atan2(dn,dx));
        pools.push([x,.325,-n,l*.62,1,15+hash(i)*22,Math.atan2(dn,dx)]);
      }
    }
  }
  batch(group,"Airport and neighbourhood details",cube,stone,boxes);
  const flood=new THREE.MeshBasicMaterial({color:0x668d96,transparent:true,depthWrite:false});
  const reflection=new THREE.MeshBasicMaterial({color:0xffdfae,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
  const oval=new THREE.CircleGeometry(1,12).rotateX(-Math.PI/2);
  batch(group,"Mithi high water",oval,flood,pools);
  batch(group,"Wet edge reflections",oval,reflection,gleams);
  const drive=traffic(group,data.roads,mobile);
  let night=false,wet=0;
  function update(){
    glass.emissive.setHex(night?0xffc984:0);
    flood.opacity=.68*Math.max(0,(wet-.65)/.35);flood.visible=flood.opacity>0;
    reflection.opacity=night?wet*.44:0;reflection.visible=reflection.opacity>0;
  }
  update();drive(0,false);
  const reduced=globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  return {group,setNight(value){night=!!value;update();drive(0,night);},setWet(value){wet=THREE.MathUtils.clamp(value,0,1);update();},
    tick(now,dt){
      if(reduced?.matches)return;
      drive(Math.min(.2,dt),night);
      jibs.forEach((j,i)=>j.rotation.y=i+1.4*Math.sin(now*.00012+i));
    }};
}
