import {records} from "./airframe-records.js";
import {factsFor,cabinFor} from "./cabin-data.js";
import {specFor,knownType} from "./aircraft.js";
import {typeName} from "./info.js";

// Rounded kg per airborne hour. US fleet examples converted at 0.8 kg/L.
// https://green-airlines.com/aircraft/ (2025). Other entries are scenario inputs.
const hourly={A319:2880,A320:2910,A321:3260,A20N:2360,A21N:2690,B737:2630,B738:2880,B739:3000,B38M:2420,B39M:2510,
  A332:5250,A333:6320,A339:5580,A359:6330,B788:5190,B789:5710,B78X:5980,B772:7310,B77W:8430,B752:3760,B763:5100};
const scenario={A35K:7000,A388:12000,B744:10500,B748:9900,AT76:750,DH8D:950,E190:2000,B77L:7900};
const thrust={A319:"CFM56 · 22–27",A320:"CFM56 · 25–27",A321:"CFM56 · 30–33",A20N:"LEAP-1A · 27",A21N:"LEAP-1A · 33",
  B737:"CFM56 · 22–24",B738:"CFM56 · 24–27",B739:"CFM56 · 27",B38M:"LEAP-1B · 28",B39M:"LEAP-1B · 28",
  A332:"Trent 700 · 72",A333:"Trent 700 · 72",A339:"Trent 7000 · 72",A359:"Trent XWB · 84",A35K:"Trent XWB · 97",
  B788:"GEnx · 70",B789:"GEnx · 74",B78X:"GEnx · 76",B77W:"GE90 · 115",B77L:"GE90 · 110",B772:"Trent 800 · 90",
  A388:"Trent 900 · 72",B744:"CF6 · 62",B748:"GEnx · 67",B752:"RB211 · 40",B763:"CF6 · 60",E190:"CF34 · 20"};
export const types=[...Object.keys(hourly),...Object.keys(scenario)].filter(knownType).sort((a,b)=>typeName(a).localeCompare(typeName(b)));
const normal=s=>String(s||"").replace(/[^A-Za-z0-9]/g,"").toUpperCase();
export function profile(type,airline,freighter=false){
  if(!types.includes(type))return null;
  const spec=specFor({t:type}),facts=factsFor(type,airline,spec),cabin=cabinFor(type,airline,{spec,freighter});
  const speed=type==="AT76"?510:type==="DH8D"?650:/^(B78|A35|B74|A38)/.test(type)?900:spec.span>45?870:830;
  const burn=hourly[type]||scenario[type];
  const seats=cabin.total;
  return {type,name:typeName(type),spec,facts,cabin,speed,burn,seats,scenario:!!scenario[type],
    thrust:thrust[type]?thrust[type]+"k lbf":type==="AT76"?"PW127 · 2,750 shp":"PW150 · 5,071 shp",
    perSeat:seats?burn/speed*1000/seats:null};
}
export function trip(plane,km){
  if(!plane || !(km>20) || !Number.isFinite(km) || (plane.facts.range && km>plane.facts.range))return null;
  const kg=km/plane.speed*plane.burn;
  return {kg,co2:kg*3.16};
}
export function registrationRecord(reg,type,now=new Date(),catalog=records){
  const found=catalog.find(r=>normal(r.registration)===normal(reg)&&r.type===type);
  if(!found)return null;
  const [y,m]=found.delivery.split("-").map(Number);
  const months=(now.getUTCFullYear()-y)*12+now.getUTCMonth()+1-m;
  if(months<0)return null;
  return {...found,age:Math.floor(months/12)+" y "+months%12+" mo"};
}
const archiveKey="tinybom.arrivals.v1";
export function mergeArrivals(previous,flights,now=Date.now()){
  const saved=new Map();
  for(const f of [...previous,...flights]){
    const reg=normal(f.reg);
    if(!reg||f.dir!=="arr"||!Number.isFinite(f.runwayTime)||f.runwayTime<=0||f.runwayTime>now||now-f.runwayTime>90*86400000)continue;
    const key=reg+"|"+f.runwayTime;
    saved.set(key,{reg,dir:"arr",runwayTime:f.runwayTime,scheduledTime:f.scheduledTime||null,revisedTime:f.revisedTime||saved.get(key)?.revisedTime||null,label:f.label||f.cs||""});
  }
  return [...saved.values()].sort((a,b)=>b.runwayTime-a.runwayTime).slice(0,3000);
}
let archive=[];
try{const data=JSON.parse(localStorage.getItem(archiveKey));if(Array.isArray(data))archive=mergeArrivals([],data);}catch{}
export function observeBoard(flights){
  archive=mergeArrivals(archive,flights);
  try{localStorage.setItem(archiveKey,JSON.stringify(archive));}catch{}
}
export function historyFor(reg,hex,board,now=Date.now()){
  const key=normal(reg);
  const matches=board.filter(f=>Number.isFinite(f.time) && (f.reg && key?normal(f.reg)===key:hex && normal(f.hex)===normal(hex)));
  const visits=key?archive.filter(f=>f.reg===key && now-f.runwayTime<=90*86400000):[];
  const previous=matches.filter(f=>f.runwayTime && f.runwayTime<=now).sort((a,b)=>b.runwayTime-a.runwayTime).slice(0,4);
  const upcoming=matches.filter(f=>!f.runwayTime && f.time>now && !/cancel/i.test(f.status||"")).sort((a,b)=>a.time-b.time).slice(0,4);
  return {visits,previous,upcoming};
}
export function arrivalEstimate({from,to,here,record,ground,speed,distance,now=Date.now()}){
  if(!from||!to||!here)return null;
  if(record?.dir==="arr" && to.code==="BOM"){
    if(record.runwayTime && record.runwayTime<=now)return {time:record.runwayTime,label:"Recorded landing"};
    if(record.time>now)return {time:record.time,label:record.timeKind==="revised"?"Revised arrival":"Scheduled arrival"};
  }
  if(ground || !Number.isFinite(speed) || speed<=0)return null;
  const left=distance(here,to.ll);
  if(!Number.isFinite(left)||left<1)return null;
  return {time:now+left/speed*3600000,label:"Rough arrival at model cruise speed"};
}
