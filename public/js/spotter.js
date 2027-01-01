import * as THREE from "three";
import { LIVERY_VARIANTS } from "./aircraft.js";

const sites={
  track:["Tracking camera"], west:["Juhu · RWY 09",-2390,42,250],
  east:["Kurla · RWY 27",1620,52,245],north:["Vile Parle · T1",-1510,48,-300],
  south:["Kalina · RWY 32",1210,46,1130]
};
const key="tinybom.spotter.v1";
export function highlight(p){
  const ac=p.ac||{},variant=LIVERY_VARIANTS[p.airline+":"+ac.liveryVariant];
  if(variant && ac.liveryVariant!=="cargo")return variant.variantLabel;
  if(p.fr24?.painted_as && ac.flight && !ac.flight.startsWith(p.fr24.painted_as))return "Different operator paint";
  if(/^(A388|A3ST|A337|B74[48F]|AN12|A124|IL76|C17|MD11|DC10|BLCF)$/.test(ac.t))return "Spotter pick · "+ac.t;
  return "";
}
export function addEntry(log,row){
  const same=r=>r.reg===row.reg && r.flight===row.flight && r.type===row.type && r.hex===row.hex && Math.abs(r.time-row.time)<60000;
  return [row,...log.filter(r=>!same(r))].slice(0,400);
}

// Thin-lens approximation in view space. Decode both logarithmic and normal
// depth buffers so a distant terminal can soften behind an in-focus airframe.
function optics(renderer){
  const target=new THREE.WebGLRenderTarget(1,1,{depthTexture:new THREE.DepthTexture(1,1)});
  const stage=new THREE.Scene(),ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,2);
  const values={frame:target.texture,depthMap:target.depthTexture,focus:100,nearZ:1,farZ:160000,
    logarithmic:!!renderer.capabilities.logarithmicDepthBuffer,pixel:new THREE.Vector2(),blur:0,pan:new THREE.Vector2()};
  const uniforms=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]));
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    vertexShader:"varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader:`varying vec2 st;
      uniform sampler2D frame,depthMap;
      uniform float focus,nearZ,farZ,blur;
      uniform bool logarithmic;
      uniform vec2 pixel,pan;
      void main(){
        float z=texture2D(depthMap,st).x;
        float dist=logarithmic ? exp2(z*log2(1.+farZ))-1. : nearZ*farZ/(farZ-z*(farZ-nearZ));
        float defocus=smoothstep(.04,.8,abs(focus/max(dist,.1)-1.));
        float background=smoothstep(focus*1.05,focus*1.6,dist);
        vec3 rgb=texture2D(frame,st).rgb;
        for(int i=1;i<=12;i++){
          float t=float(i),theta=2.39996*t;
          vec2 shift=vec2(cos(theta),sin(theta))*sqrt(t/12.)*blur*defocus+pan*(t/12.-.5)*background;
          rgb+=texture2D(frame,st+pixel*shift).rgb;
        }
        gl_FragColor=vec4(rgb/13.,1.);
        #include <colorspace_fragment>
      }`
  }));
  quad.frustumCulled=false;stage.add(quad);
  return {
    draw(scene,camera,distance,blur,pan){
      const {width,height}=renderer.domElement,scale=Math.min(1,1800/Math.max(width,height));
      target.setSize(Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale)));
      uniforms.pixel.value.set(1/target.width,1/target.height);
      uniforms.focus.value=distance;uniforms.nearZ.value=camera.near;uniforms.farZ.value=camera.far;
      uniforms.pan.value.copy(pan);uniforms.blur.value=blur;
      const old=renderer.getRenderTarget();
      try{renderer.setRenderTarget(target);renderer.render(scene,camera);}
      finally{renderer.setRenderTarget(old);}
      renderer.render(stage,ortho);
    },
    dispose(){target.dispose();quad.geometry.dispose();quad.material.dispose();}
  };
}
export function createSpotter({renderer,scene,fleet,getSelected,describe,recent,lighting,toast}){
  const $=id=>document.getElementById("photo-"+id),panel=$("panel"),cam=new THREE.PerspectiveCamera(25,1,.8,160000);
  const option=(s,v)=>new Option(s,v);
  let log=[],mode=null,lastScan=-Infinity,save=false,heading=0,storage=true,previous=null,subject=null;
  const seen=new Set(),aim=new THREE.Vector3(),pan=new THREE.Vector2();
  try{
    const parsed=JSON.parse(localStorage.getItem(key)||"[]");
    if(Array.isArray(parsed))log=parsed.filter(r=>r&&Number.isFinite(r.time)).slice(0,400);
    $("alerts").checked=localStorage.getItem(key+".alerts")==="yes";
  }catch{storage=false;}
  function persist(){
    try{localStorage.setItem(key,JSON.stringify(log));localStorage.setItem(key+".alerts",$("alerts").checked?"yes":"no");storage=true;}
    catch{storage=false;}
  }
  for(const [v,[name]] of Object.entries(sites))$("site").add(option(name,v));
  const stamp=time=>new Date(time).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"});
  function entry(p){
    return {hex:p.hex,...describe(p),time:Date.now(),site:sites[$("site").value][0],light:$("light").selectedOptions[0].text};
  }
  function history(){
    const reg=subject && describe(subject).reg;
    const rows=log.filter(r=>!$("filter").checked || (reg && r.reg===reg));
    $("count").textContent="Logbook · "+rows.length;
    $("rows").replaceChildren();
    for(const r of rows){
      const li=document.createElement("li");
      li.textContent=[r.reg||r.hex,r.type,r.flight,stamp(r.time)+" IST",r.site].filter(Boolean).join(" · ");
      $("rows").append(li);
    }
    $("filter").disabled=!reg;
    const calls=subject && recent(subject);
    $("recent").textContent=calls?.length?[reg || subject.hex,"Recently observed",calls.join(" → ")].join(" · "):"No recent callsigns recorded for this aircraft.";
    $("hint").textContent=storage?"Saved in this browser · Latest 400 sightings":"Storage unavailable · Session only";
  }
  let refreshAt=0;
  function refresh(hex){
    refreshAt=performance.now()+2500;
    const list=[...fleet.planes.values()].filter(p=>p.shown!==false && p.ac && p.group.visible && p.pos);
    list.sort((a,b)=>Number(!!highlight(b))-Number(!!highlight(a))||Number(a.onGround)-Number(b.onGround));
    $("plane").replaceChildren();
    for(const p of list){
      const r=describe(p);
      $("plane").add(option((highlight(p)?"★ ":"")+[r.flight,r.reg,r.type].filter(Boolean).join(" · ")||p.hex,p.hex));
    }
    if(list.some(p=>p.hex===hex))$("plane").value=hex;
    choose();
  }
  function choose(){
    subject=fleet.planes.get($("plane").value);
    previous=null;
    $("save").disabled=$("log").disabled=!subject;
    $("status").textContent=subject?highlight(subject)||"Tracking aircraft":"No aircraft in view";
    if(!subject || !describe(subject).reg)$("filter").checked=false;
    history();
  }
  $("plane").onchange=choose;
  $("refresh").onclick=()=>refresh(subject?.hex);
  $("filter").onchange=history;
  $("alerts").onchange=()=>{persist();seen.clear();};
  $("light").onchange=()=>lighting($("light").value);
  $("site").onchange=()=>{previous=null;$("angle").disabled=$("site").value!=="track";};
  $("close").onclick=()=>panel.close();
  panel.onclose=()=>{mode?.dispose();mode=null;save=false;subject=null;lighting(null);document.body.classList.remove("photographing");};
  function open(){
    if(panel.open)return;
    refresh(getSelected());mode=optics(renderer);
    document.body.classList.add("photographing");panel.showModal();lighting($("light").value);
  }
  $("open").onclick=$("launch").onclick=open;
  function record(r){
    log=addEntry(log,r);persist();history();
    $("status").textContent=storage?"Sighting saved":"Saved for this session";
  }
  $("log").onclick=()=>{if(subject)record(entry(subject));};
  $("save").onclick=()=>{save=!!subject;};
  function download(r){
    const cv=document.createElement("canvas"),src=renderer.domElement;
    cv.width=src.width;cv.height=src.height;
    const c=cv.getContext("2d"),size=Math.max(12,Math.min(cv.width/34,cv.height/21));
    c.drawImage(src,0,0);
    const fade=c.createLinearGradient(0,cv.height-size*5,0,cv.height);
    fade.addColorStop(0,"rgba(4,13,26,0)");fade.addColorStop(1,"rgba(4,13,26,.95)");
    c.fillStyle=fade;c.fillRect(0,cv.height-size*5,cv.width,size*5);
    c.font="bold "+size+"px sans-serif";c.fillStyle="#fff";
    c.fillText([r.flight,r.reg,r.type].filter(Boolean).join("  ·  ")||r.hex,size,cv.height-size*2.35,cv.width-size*2);
    c.font=size*.59+"px sans-serif";c.fillStyle="#ffda96";
    c.fillText("TINY BOM  /  "+r.site+"  /  "+stamp(r.time)+" IST",size,cv.height-size*1.35,cv.width-size*2);
    c.fillStyle="#ddd";c.font=size*.43+"px sans-serif";
    c.fillText("3D simulation · "+r.light+" · © OpenStreetMap contributors · adsb.lol",size,cv.height-size*.53,cv.width-size*2);
    cv.toBlob(blob=>{
      if(!blob){$("status").textContent="Image unavailable";return;}
      const link=document.createElement("a");link.href=URL.createObjectURL(blob);
      link.download="BOM-"+String(r.reg||r.hex).replace(/[^a-z0-9-]/gi,"")+"-"+r.time+".jpg";
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);record(r);
    },"image/jpeg",.95);
  }
  function scan(now){
    if(now-lastScan<5000||!$("alerts").checked)return;
    lastScan=now;
    const alerts=[],current=new Set();
    for(const p of fleet.planes.values()){
      const reason=highlight(p);
      if(!reason||p.shown===false)continue;
      const id=p.hex+reason;current.add(id);
      if(seen.has(id))continue;
      const r=describe(p);alerts.push(reason+" · "+(r.reg||r.flight||p.hex));seen.add(id);
    }
    for(const id of seen)if(!current.has(id))seen.delete(id);
    if(alerts.length){
      const msg=alerts[0]+(alerts.length>1?" +"+(alerts.length-1):"");
      if(panel.open){refresh(subject?.hex);$("status").textContent=msg;}
      else toast(msg);
    }
  }
  function render(dt){
    if(!mode || !panel.open)return false;
    if(!subject || fleet.planes.get(subject.hex)!==subject || subject.shown===false){
      save=false;
      if(subject || performance.now()>=refreshAt)refresh(subject?.hex);
      if(!subject)return false;
    }
    const p=subject,[,x,y,z]=sites[$("site").value],len=Math.max(14,p.len||36);
    aim.copy(p.pos);aim.y+=Math.min(5,len*.08);
    cam.aspect=renderer.domElement.width/renderer.domElement.height;
    if(x==null){
      heading=p.heading+(+$("angle").value)*Math.PI/180;
      cam.position.set(Math.sin(heading)*len*2.8,len*.42,Math.cos(heading)*len*2.8).add(aim);
    }else cam.position.set(x,y,z);
    cam.lookAt(aim);
    const distance=cam.position.distanceTo(aim);
    cam.fov=THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2*Math.atan(len*.85/(Math.min(cam.aspect,1)*distance*+$("zoom").value))),.055,80);
    cam.near=Math.max(.5,Math.min(5,distance*.01));cam.updateProjectionMatrix();cam.updateMatrixWorld();
    const speed=p.mover?.speed??(p.ac?.gs||0)*.514;
    pan.set(0,0);
    if(previous && dt>0 && speed>1 && x!=null){
      const v=aim.clone().sub(previous).applyQuaternion(cam.quaternion.clone().invert());
      pan.set(v.x,v.y).multiplyScalar(+$("motion").value/Math.max(.005,dt)/len);
      pan.clampLength(0,26);
    }
    if(x==null && speed>1){
      const side=new THREE.Vector3(Math.cos(p.heading),0,-Math.sin(p.heading)).applyQuaternion(cam.quaternion.clone().invert());
      pan.set(side.x,side.y).multiplyScalar(+$("motion").value*speed/len).clampLength(0,26);
    }
    previous=aim.clone();
    const trails=[];
    for(const q of fleet.planes.values())if(q.trail?.visible){trails.push(q.trail);q.trail.visible=false;}
    try{
      if(+$("blur").value || pan.lengthSq())mode.draw(scene,cam,distance,+$("blur").value,pan);
      else renderer.render(scene,cam);
    }finally{for(const trail of trails)trail.visible=true;}
    if(save){save=false;try{download(entry(p));}catch{$("status").textContent="Could not save image";}}
    return true;
  }
  return {scan,render,get active(){return panel.open;},get camera(){return cam;}};
}
