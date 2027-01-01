// Month of first delivery, assembly site and documented operator milestones.
// Add sourced records here. Always match registration and aircraft type together.
export const records=[
  {
    "registration": "VT-JRA",
    "type": "A359",
    "delivery": "2023-12",
    "assembly": "Toulouse",
    "operators": "Air India · Dec 2023",
    "source": "https://www.airindia.com/in/en/newsroom/press-release/airbus-a350-new-brand-livery.html"
  },
  {
    "registration": "VT-JRP",
    "type": "A35K",
    "delivery": "2026-12",
    "assembly": "Toulouse",
    "operators": "Air India · Dec 2026",
    "source": "https://www.airindia.com/in/en/newsroom/press-release/air-india-first-airbus-a350-1000-arrives-delhi-india.html"
  },
  {
    "registration": "VT-TVF",
    "type": "A21N",
    "delivery": "2023-02",
    "assembly": "Hamburg",
    "operators": "Vistara · Feb 2023 → Air India · Nov 2024",
    "source": "https://www.planespotters.net/airframe/airbus-a321neo-vt-tvf-air-india/rz6jom"
  },
  {
    "registration": "VT-TNC",
    "type": "A20N",
    "delivery": "2017-07",
    "assembly": "Toulouse",
    "operators": "Vistara · Jul 2017 → Air India · Nov 2024",
    "source": "https://www.planespotters.net/airframe/airbus-a320neo-vt-tnc-air-india/e2wd9d"
  },
  {
    "registration": "VT-YAA",
    "type": "B38M",
    "delivery": "2022-06",
    "assembly": "Renton",
    "operators": "Akasa Air · Jun 2022",
    "source": "https://www.planespotters.net/airframe/boeing-737-max-8-vt-yaa-akasa-air/rqjlgy"
  },
  {
    "registration": "VT-EXA",
    "type": "A320",
    "delivery": "2015-02",
    "assembly": "Hamburg",
    "operators": "Air India · Feb 2015 → Air India Express · Feb 2025",
    "source": "https://www.planespotters.net/airframe/airbus-a320-200-vt-exa-air-india-express/e0y7o1"
  }
];

export function parseAirframes(text){
  const rows=JSON.parse(text);
  if(!Array.isArray(rows) || !rows.length || rows.length>10000)throw Error("Choose a JSON array of 1 to 10,000 records.");
  const seen=new Set();
  return rows.map((row,i)=>{
    const fail=()=>{throw Error("Check row "+(i+1)+" against the example file.");};
    if(!row || !["registration","type","delivery","assembly","operators","source"].every(k=>typeof row[k]==="string" && row[k].trim() && row[k].length<=800))fail();
    const registration=row.registration.trim().toUpperCase(),type=row.type.trim().toUpperCase();
    if(!/^[A-Z0-9-]{2,12}$/.test(registration)||!/^[A-Z0-9]{2,4}$/.test(type)||!/^19\d\d-(0[1-9]|1[012])$|^20\d\d-(0[1-9]|1[012])$/.test(row.delivery))fail();
    let url;try{url=new URL(row.source);}catch{fail();}
    if(url.protocol!=="https:" || url.username || url.password)fail();
    const key=registration.replaceAll("-","")+"|"+type;
    if(seen.has(key))throw Error("Repeated registration and type in row "+(i+1));
    seen.add(key);
    return {registration,type,delivery:row.delivery,assembly:row.assembly,operators:row.operators,source:url.href,local:true};
  });
}
