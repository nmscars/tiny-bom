import {buildHoldingCircuit} from "./flight-planning.js";
import {classifyWakeCategory,requiredWakeIntervalSeconds} from "./runway-sequencing.js";

// Visual simulation only. Keep observed tracks authoritative.
export function missedPlan(m,reason){
  const here=m.pts[m.seg()-1].clone();
  m.position(here);
  const td=m.pts[m.touch],dx=td.x-here.x,dz=td.z-here.z,len=Math.hypot(dx,dz);
  if(len<50)return null;
  const dir={x:dx/len,z:dz/len};
  const attempts=(m.plan.attempts||0)+1;
  const start={x:here.x,y:here.y,z:here.z,v:Math.max(60,m.speed)};
  const at=(d,y,v)=>({x:here.x+d*dir.x,z:here.z+d*dir.z,y,v});
  const climb=at(4700,Math.max(380,here.y+260),87);
  if(attempts>=2){
    return {pts:[start,climb,at(11000,900,110),at(24000,1750,130)],divert:true,attempts,reason,runway:m.plan.runway};
  }
  // Extend the climb, turn onto the reciprocal leg and return to an
  // eight-kilometre final. Discard the original final hold point.
  const circuit=buildHoldingCircuit(climb,dir,{altitude:climb.y,radius:1800,legLength:12700,speed:83,arcSegments:16});
  circuit.pop();
  circuit.at(-1).holdingEnd=true;
  const pts=[start,...circuit,at(len-2500,145,73),at(len-350,18,69),...m.plan.pts.slice(m.touch)];
  return {...m.plan,pts,attempts,reason,holding:true};
}

export function onStrip(p,ends){
  if(!p.onGround || !ends?.length)return false;
  return ends.some(e=>{
    const dx=p.pos.x-e.thr.x,dz=p.pos.z-e.thr.y;
    const s=dx*e.dir.x+dz*e.dir.y;
    return s>=-10 && s<=e.len+10 && Math.abs(dx*e.dir.y-dz*e.dir.x)<(e.rw?.w||45)/2+5;
  });
}

export function departureOrder(planes){
  return planes.filter(p=>{
    const m=p.mover;
    return m?.depart && !m.done && !m.lineupComplete && !m.wait && m.lineupS-m.s<=160;
  }).sort((a,b)=>{
    const distance=p=>p.mover.lineupS-p.mover.s;
    return distance(a)-distance(b)||String(a.hex).localeCompare(String(b.hex));
  });
}
export function queueText(p,previous,now=Date.now()){
  const current=classifyWakeCategory(p.ac);
  if(p.runwayHoldReason==="wake-separation" && previous){
    const wait=Math.max(0,Math.ceil(requiredWakeIntervalSeconds(previous.wakeCategory,current)-(now-previous.clearedAt)/1000));
    return "Simulated wake spacing · "+previous.wakeCategory+" → "+current+" · "+wait+" s";
  }
  if(p.queueNumber>1)return "Simulated departure queue · No. "+p.queueNumber;
  return "Runway occupied · Waiting short (simulation)";
}
