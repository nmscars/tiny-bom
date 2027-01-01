// Schematic teaching models. Inputs are normalised demonstrations, never telemetry.
const topics = {
  engine:["Engine airflow","Separate stages",100,42],
  wing:["Lift, drag and wing flex","Flap setting",3,1],
  gear:["Landing gear and brakes","Landing sequence",100,55],
  fuel:["Fuel distribution","Fuel remaining",100,80],
  tail:["Rudder and yaw","Rudder deflection",60,30],
  air:["Cabin air and pressure","Climb altitude",40,26],
  exit:["Emergency slide","Deployment",100,65],
  seats:["Seat comparison","Recline",100,45],
  instruments:["Flight instruments","Bank angle",60,40]
};
const blue="#60d8f7", gold="#ffc175", white="#e4eff7", grey="#55728b";
const path=(d,c=white,w=2,fill="none")=>`<path d="${d}" stroke="${c}" stroke-width="${w}" fill="${fill}" stroke-linejoin="round" stroke-linecap="round"/>`;
const bar=(x,y,w,h,c,r=3)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
const dot=(x,y,r,c)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const label=(x,y,s,c=white)=>`<text x="${x}" y="${y}" fill="${c}" text-anchor="middle">${s}</text>`;
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join("");
const turn=(x,y,a,s)=>`<g transform="rotate(${a} ${x} ${y})">${s}</g>`;
const flow=(d,c)=>`<g class="eng-flow">${path(d,c,3)}</g>`;
export function diagram(id,v,prop=false) {
  const f=v/topics[id][2], angle=v-30;
  let svg="",value=v+"%",note="";
  switch(id){
    case "engine": {
      const a=92-36*f,b=136-10*f,c=177+14*f,d=213+43*f;
      svg=path("M32 44 Q45 23 90 35 L265 48 M32 106 Q45 127 90 115 L265 102",grey,7)
        +bar(a-5,prop?14:39,10,prop?122:72,white)+dot(a,75,9,grey)
        +repeat(5,i=>bar(b-14+7*i,54+i*2,4,42-4*i,blue))
        +path(`M${c-15} 75 q16 -34 34 0 q-16 34 -34 0`,gold,2,"#a74c33")
        +repeat(3,i=>bar(d-8+8*i,60-i*3,5,30+i*6,white))
        +flow(`M5 75 H${c-12}`,blue)+flow(`M${c-8} 75 H295`,gold)
        +flow(prop?"M4 18 H295":"M4 51 Q80 33 155 47 L295 53",blue)
        +label(a,151,prop?"Prop":"Fan")+label(b,16,"Compress",blue)+label(c,145,"Burn",gold)+label(d,128,"Turbine");
      note=prop?"The turbine drives the propeller through a gearbox. Most thrust comes from air pushed back by the propeller.":"Blue paths show the incoming air. Inside, compressors squeeze air before fuel burns. Hot gas drives the turbines and the fan. Pull the stages apart to follow the flow.";
      break;
    }
    case "wing":
      value=["Clean","Takeoff","Approach","Landing"][v];
      svg=path("M42 87 Q62 48 189 80 L187 91 Q18 110 42 87Z",white,2,grey)
        +turn(190,86,28*f,path("M192 85 L256 90 L192 94Z",gold,2,gold))
        +flow(`M6 74 Q55 20 176 62 Q229 69 295 ${78+29*f}`,blue)
        +path(`M124 76 V${41-28*f} m-5 6 l5 -6 5 6`,blue,4)
        +path(`M125 85 h${20+41*f} l-6 -4 m6 4 l-6 4`,gold,3)
        +label(87,28,"Lift",blue)+label(158,112,"Drag",gold)
        +path(`M19 ${145-16*f} Q79 151 145 151 Q210 151 281 ${145-16*f}`,white,3);
      note="At the same speed and angle, extending flaps adds lift and drag. The lower sketch exaggerates how a loaded wing bends upward. Actual flex also depends on speed, weight and gusts.";
      break;
    case "gear": {
      const angle=90*Math.max(0,1-v/44),s=Math.min(1,Math.max(0,(v-55)/20)),y=115-16*s;
      value=v<44?"Extending":v<55?"Down":v<75?"Touchdown":"Braking";
      svg=bar(42,16,216,16,grey)+turn(110,32,-angle,path(`M110 32 V${y}`,white,8)+bar(102,42,16,37,blue)
        +dot(110,y,19,"#030910")+dot(110,y,11,v>=75?gold:grey)+turn(110,y,v*9,path(`M102 ${y} h16`,white)))
        +path(`M14 ${y+19+Math.max(0,55-v)} h272`,grey,4)
        +label(206,65,v<44?"Pivot":v<75?"Shock strut":"Brake discs",gold)
        +bar(174,83,100,6,grey)+bar(174,83,Math.min(100,4*(100-v)),6,blue)+label(224,105,"Speed");
      note="Move left to retract or right to land. The shock strut compresses under load. Brakes convert wheel rotation into heat during rollout.";
      break;
    }
    case "fuel": {
      const side=Math.min(v,70)/2,center=Math.max(0,v-70);
      svg=path("M12 92 L128 41 H172 L288 92 V112 L170 83 H130 L12 112Z",white,2,grey)
        +bar(127,10,46,132,grey,22)+bar(132,76-center,36,center,gold)
        +repeat(2,i=>turn(0,0,0,`<g transform="translate(${i*300} 0) scale(${i?-1:1} 1)">${path(`M122 54 l${-side*2.85} ${side*1.23} v${22-side*.55} L122 76Z`,blue,1,blue)}</g>`))
        +label(56,137,side+"%",blue)+label(244,137,side+"%",blue)+label(150,94,center+"%",gold);
      note="Each number is a share of total capacity. This example uses centre fuel first and balances both wings. Tank layouts and transfer sequences vary.";
      break;
    }
    case "tail":
      value=Math.abs(angle)+"° "+(angle>0?"right":angle<0?"left":"neutral");
      svg=turn(150,76,angle*.62,bar(141,8,18,120,white,9)+path("M49 98 L150 44 L251 98 L150 70Z",white,2,grey)
        +path("M110 129 L150 107 L190 129Z",white,2,grey)+turn(150,111,-angle,path("M150 111 V148",gold,6)))
        +flow(`M150 106 L${150+angle*1.8} 156`,blue)+label(49,29,"Top view");
      note="The rudder deflects air sideways. The tail moves the opposite way and the nose yaws. A coordinated turn also uses bank.";
      break;
    case "air": {
      const alt=Math.min(8,v*.22);
      value=(v*1000).toLocaleString("en-IN")+" ft";
      svg=bar(77,12,146,118,grey,55)+bar(84,19,132,103,"#142638",48)
        +repeat(2,i=>flow(`M150 28 q${i?102:-102} 18 ${i?33:-33} 81 H150`,blue)
        +bar(112+54*i,65,20,30,white))+flow("M150 115 V145 H260",gold)
        +label(150,53,"Supply")+label(73,149,"Cabin "+Math.round(alt*1000)+" ft")+label(251,125,"Outflow",gold);
      note="Conditioned air enters above the seats and returns near the floor. An outflow valve regulates pressure. This example keeps cabin altitude below the aircraft during climb.";
      break;
    }
    case "exit":
      svg=bar(14,10,84,131,grey,12)+bar(44,22,44,65,"#152839")+path("M12 142 H288",white)
        +path(`M95 81 q${60*f} ${-14*f} ${165*f} ${50*f}`,gold,10+10*f)
        +path(`M95 81 q${60*f} ${-14*f} ${165*f} ${50*f}`,"#915c35",4)+label(194,39,"Inflatable rails",gold);
      note="Inflation stiffens the side rails to support the sliding surface. Door height and aircraft attitude change the angle. Follow crew directions in an emergency.";
      break;
    case "seats":
      svg=repeat(2,i=>{const x=56+i*123;return bar(x,85,47,11,blue)+bar(x+10,96,24,20,grey)
        +turn(x,90,-(10+f*(i?80:12)),bar(x-6,25,12,65,white,5))
        +turn(x+45,90,i?74*(1-f):74,bar(x+45,85,41,10,gold))+label(x+20,139,i?"Lie-flat":"Recliner");});
      note="Compare the same control setting on two seat designs. A bed needs space for the backrest and leg rest. Check Seats below for the selected layout.";
      break;
    case "instruments":
      value=angle===0?"Level":Math.abs(angle)+"° "+(angle>0?"right":"left");
      svg='<clipPath id="eng-dial"><circle cx="150" cy="80" r="65"/></clipPath><g clip-path="url(#eng-dial)">'
        +turn(150,80,-angle,bar(48,-22,204,102,"#267aa2")+bar(48,80,204,102,"#86533b")+path("M48 80 H252 M133 60 H167 M133 100 H167"))+"</g>"
        +path("M103 80 H131 L150 90 L169 80 H197",gold,4)+label(41,54,"Sky",blue)+label(256,110,"Ground",gold);
      note="The yellow aircraft symbol stays fixed. As you bank, the horizon rotates in the opposite direction. The angle between them shows the bank.";
  }
  return {svg,value,note};
}

export function engineeringLab(host,cabin,facts){
  const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text||"";return node;};
  const box=make("details"),summary=make("summary","Engineering lab"),menu=make("select"),drawing=make("div"),caption=make("label"),readout=make("output"),slider=make("input"),note=make("p");
  box.className="eng-lab";
  menu.setAttribute("aria-label","Aircraft system");
  drawing.setAttribute("role","img");
  const prop=facts.engines.some(q=>q.prop);
  for(const [key,[name]] of Object.entries(topics)){
    if(cabin.kind==="cargo" && ["exit","seats"].includes(key))continue;
    const option=make("option",name);option.value=key;menu.append(option);
  }
  slider.type="range";slider.min=0;slider.id="eng-control";caption.htmlFor=slider.id;
  function draw(){
    const {svg,value,note:description}=diagram(menu.value,+slider.value,prop);
    drawing.innerHTML='<svg viewBox="0 0 300 160" aria-hidden="true">'+svg+'</svg>';
    drawing.setAttribute("aria-label",topics[menu.value][0]+", "+value);
    slider.setAttribute("aria-valuetext",value);
    readout.textContent=value;note.textContent=description;
  }
  function change(){
    const [,title,max,start]=topics[menu.value];
    slider.setAttribute("aria-label",title);slider.max=max;slider.value=start;caption.replaceChildren(title,readout,slider);draw();
  }
  slider.oninput=draw;menu.onchange=change;
  box.append(summary,menu,drawing,caption,note,make("small","Illustrative models · Not live aircraft data"));
  host.append(box);change();
  return id=>{menu.value=id;change();box.open=true;summary.focus({preventScroll:true});box.scrollIntoView({block:"nearest"});};
}
