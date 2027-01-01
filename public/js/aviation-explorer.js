import {records,parseAirframes} from "./airframe-records.js";
import {profile,trip,types,registrationRecord,historyFor,arrivalEstimate} from "./flight-insights.js";
import {typeName,airlineFor} from "./info.js";
import {allData} from "./cabin-data.js";
import {createRouteMap} from "./route-map.js";
import {stage} from "./aviation-stage.js";
import {eras} from "./eras.js";
const $=id=>document.getElementById("ax-"+id);
const node=(tag,s)=>{const n=document.createElement(tag);n.textContent=s;return n;};
function link(url,s){const a=node("a",s);a.href=url;a.target="_blank";a.rel="noopener noreferrer";return a;}
const number=v=>Math.round(v).toLocaleString("en-IN");
const stamp=v=>new Date(v).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hour12:false});
function example(type,code){
  const data=profile(type,code?airlineFor(code+"0"):null);
  return {...data,code};
}
function row(table,label,...values){
  const tr=node("tr",""),th=node("th",label);th.scope="row";tr.append(th);
  for(const v of values)tr.append(node("td",v??"Unavailable"));
  table.append(tr);
}
export function explorer({read,distance}){
  const panel=$("panel"),map=createRouteMap($("map"));
  let view,hex,timer,prior="",catalog=records;
  function fillLookup(){
    $("lookup").replaceChildren(new Option("Selected flight",""));
    const list=document.createDocumentFragment();
    catalog.forEach((r,i)=>list.append(new Option(r.registration+" · "+r.type+(r.local?" · Imported":""),String(i))));
    $("lookup").append(list);
  }
  fillLookup();
  $("lookup").onchange=intelligence;
  $("example").href="data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify(records.slice(0,2),null,2));
  $("file").onchange=async()=>{
    const file=$("file").files[0];if(!file)return;
    try{
      if(file.size>5000000)throw Error("Choose a file smaller than 5 MB.");
      const extra=parseAirframes(await file.text());
      const key=r=>r.registration.replaceAll("-","")+"|"+r.type;
      const keys=new Set(extra.map(key));
      catalog=[...extra,...records.filter(r=>!keys.has(key(r)))];
      fillLookup();$("feedback").textContent=extra.length+" imported records available in this tab.";
      intelligence();
    }catch(error){$("feedback").textContent=error instanceof SyntaxError?"The file is not valid JSON.":error.message;}
    finally{$("file").value="";}
  };
  $("reset").onclick=()=>{catalog=records;fillLookup();$("feedback").textContent="Imported records cleared.";intelligence();};
  const typeMenus=[$("left"),$("right")],layouts=[$("first"),$("second")];
  function options(i,preferred){
    const type=typeMenus[i].value,menu=layouts[i];
    menu.replaceChildren(new Option("Typical layout",""));
    for(const id of Object.keys(allData.BY_AIRLINE)){
      const [code,t]=id.split("|");if(type!==t)continue;
      menu.add(new Option(airlineFor(code+"0")?.name||code,code));
    }
    if([...menu.options].some(o=>o.value===preferred))menu.value=preferred;
  }
  function compare(){
    const pair=typeMenus.map((menu,i)=>example(menu.value,layouts[i].value));
    const [a,b]=pair,table=$("numbers");
    table.replaceChildren();
    const add=(title,format)=>row(table,title,...pair.map(format));
    add("Aircraft",p=>p.name);
    add("Length",p=>p.spec.L+" m");
    add("Wingspan",p=>p.spec.span+" m");
    add("Cabin width",p=>p.facts.cabinWidth+" m");
    add("Seats",p=>p.seats+" · "+(p.cabin.source==="airline"?"Airline example":"Typical"));
    add("Economy layout",p=>p.cabin.seats.find(s=>s.k==="y")?.ab);
    add("Comfort",p=>p.facts.pax.good[0]);
    add("Trade-off",p=>p.facts.pax.bad[0]);
    add("Engines",p=>p.facts.engineCount+" × "+p.facts.engines.map(e=>e.name).join(" / "));
    add("Example takeoff rating per engine",p=>p.thrust);
    add("Range",p=>p.facts.range?number(p.facts.range)+" km":null);
    add("Model cruise",p=>p.speed+" km/h");
    add("Fuel per hour",p=>number(p.burn)+" kg"+(p.scenario?" *":""));
    add("Fuel per seat per 1,000 km",p=>p.perSeat?.toFixed(1)+" kg");
    add("Fuel cost per hour",p=>"US$"+number(p.burn*+$("cost").value));
    add("Operator benefit",p=>p.facts.airline.good[0]);
    add("Operator trade-off",p=>p.facts.airline.bad[0]);
    $("price").textContent="US$"+(+$("cost").value).toFixed(2)+"/kg";
    const gap=Math.abs(a.spec.span-b.spec.span);
    $("gap").textContent=(gap<.01?"Equal wingspans":(a.spec.span>b.spec.span?a.type:b.type)+" has a "+Number(gap.toFixed(2))+" m wider span")+" · "+Math.abs(a.seats-b.seats)+" seats apart";
    const id=pair.map(p=>p.type+p.code).join("|");
    if(prior!==id){view.compare(a,b,+$("tilt").value);prior=id;}
  }
  function historic(){
    const e=eras[+$("year").value];
    $("play").textContent="Play taxi";
    $("era-name").textContent=e.name;
    $("timeline").value=50;
    $("era-info").replaceChildren(node("h3",e.flight),node("strong",e.route),node("p",e.story),link(e.source,e.credit));
    view.era(e,.5);
  }
  function intelligence(){
    const item=$("lookup").value===""?null:catalog[+$("lookup").value];
    const snap=item?{reg:item.registration,type:item.type,observed:[],board:[],ground:true}:read(hex),table=$("report");
    if(!snap){$("identity").textContent="Select an aircraft on the map to inspect its flight.";table.replaceChildren();$("map").hidden=true;$("source").replaceChildren();return;}
    const {type,reg,airline,from,to,here,record,ground,board,observed,freighter,flight,guessed,divert}=snap;
    const stats=profile(type,airline,freighter),airframe=registrationRecord(reg,type,new Date(),catalog);
    const {visits,previous,upcoming}=historyFor(reg,item?null:hex,board);
    $("identity").textContent=[flight,reg,typeName(type)].filter(Boolean).join(" · ");
    table.replaceChildren();$("source").replaceChildren();
    const add=(label,value)=>row(table,label,value||"Unavailable");
    const km=from&&to?distance(from.ll,to.ll):0;
    const show=Number.isFinite(km) && km>20;
    $("map").hidden=!show;
    if(show){
      const gone=distance(here,from.ll),left=distance(here,to.ll);
      map.show(from,to,divert?null:Math.min(1,gone/Math.max(1,gone+left)));
      add(guessed?"Possible route":"Great-circle route",from.code+" → "+to.code+" · "+number(km)+" km");
    }
    const eta=!divert && show && arrivalEstimate({from,to,here,ground,record,speed:stats?.speed,distance});
    if(!item){
      if(divert)add("Flight state","Simulated diversion");
      else add(eta?.label||"Arrival",eta?stamp(eta.time)+" IST":null);
      const burn=show&&!divert&&!guessed?trip(stats,km):null;
      add("Estimated trip fuel",burn?number(burn.kg)+" kg"+(stats.scenario?" *":""):null);
      add("Estimated direct CO₂",burn?number(burn.co2)+" kg":null);
    }
    add("First delivery",airframe?.delivery);
    add("Age since delivery",airframe?.age);
    add("Final assembly",airframe?.assembly);
    add("Operator history",airframe?.operators);
    if(airframe)$("source").append(link(airframe.source,airframe.local?"Imported source ↗":"Airframe record ↗"));
    const leg=f=>[f.label||f.cs,f.dir==="arr"?"from":"to",f.ap?.iata||f.ap?.name,stamp(f.time)].filter(Boolean).join(" ");
    if(!item){
      add("Previous movements",previous.map(leg).join(" · "));
      add("Next on board",upcoming.map(leg).join(" · "));
      add("Recent callsigns",observed.slice(-6).map(f=>f.callsign).join(" → "));
    }
    add("Mumbai visits",visits.length?visits.length+" recorded arrivals":"No local arrival records");
    const actual=visits.filter(f=>f.scheduledTime).slice(0,6);
    if(actual.length)add("Landing offsets",actual.map(f=>{
      const min=Math.round((f.runwayTime-f.scheduledTime)/60000);
      return [f.label,stamp(f.runwayTime),(min>0?"+":"")+min+" min"].join(" ");
    }).join(" · "));
    const delay=visits.filter(f=>f.scheduledTime&&f.revisedTime).slice(0,6);
    add("Arrival revisions",delay.map(f=>{
      const min=Math.round((f.revisedTime-f.scheduledTime)/60000);
      return [f.label,stamp(f.scheduledTime),(min>0?"+":"")+min+" min"].join(" ");
    }).join(" · "));
  }
  function switchTo(id){
    clearInterval(timer);view?.clear();prior="";
    for(const b of panel.querySelectorAll("[data-explore]"))b.setAttribute("aria-pressed",String(b.dataset.explore===id));
    for(const section of panel.querySelectorAll("[data-section]"))section.hidden=section.dataset.section!==id;
    $("canvas").hidden=id==="intel";$("notes").hidden=id==="history";
    $("body").scrollTop=0;
    if(id==="intel"){intelligence();timer=setInterval(intelligence,10000);return;}
    if(!view)view=stage($("canvas"));
    if(id==="compare")compare();else historic();
  }
  function open(id,selected){
    hex=selected;$("lookup").value="";
    const snap=hex && read(hex);
    if(snap && types.includes(snap.type)){
      typeMenus[0].value=snap.type;options(0,snap.airline?.code);
      if(typeMenus[1].value===snap.type){typeMenus[1].value=snap.type==="A359"?"B789":"A359";options(1);}
    }
    panel.showModal();switchTo(id);
  }
  typeMenus.forEach((menu,i)=>{
    for(const t of types)menu.add(new Option(typeName(t),t));
    menu.value=i?"A388":"A20N";options(i);
    menu.onchange=()=>{options(i);compare();};layouts[i].onchange=compare;
  });
  $("year").replaceChildren(...eras.map((e,i)=>new Option(e.year+" · "+e.name,i)));
  $("year").value="2";$("year").onchange=historic;
  $("tilt").oninput=()=>view.tilt(+$("tilt").value);
  $("cost").oninput=compare;
  $("play").onclick=()=>{$("play").textContent=view.toggle(v=>{
    $("timeline").value=Math.round(v*100);if(v>=1)$("play").textContent="Play taxi";
  })?"Pause":"Play taxi";};
  $("timeline").oninput=()=>view.position(+$("timeline").value/100);
  for(const b of panel.querySelectorAll("[data-explore]"))b.onclick=()=>switchTo(b.dataset.explore);
  $("close").onclick=()=>panel.close();
  panel.onclose=()=>{clearInterval(timer);view?.clear();};
  return {open};
}
