// Timetable anchors are distinct from the animated, compressed apron scenes.
export const eras=[
  {year:1998,name:"Sahar and the jumbo jet",fleet:[["B744","AIC","heritage"],["A320","IAC"],["B744","BAW","world-tail"]],
   flight:"Air India · Boeing 747-400",route:"Mumbai to London · Illustrative service",
   story:"At Sahar, international travellers used the older terminal complex. Indian Airlines served domestic routes from Santacruz. Look for Air India’s red and gold heritage scheme and the hump of the 747.",
   source:"https://www.airindia.com/in/en/about-us.html",credit:"Air India history"},
  {year:2007,name:"Jet Airways goes long-haul",fleet:[["B77W","JAI"],["A320","IAC"],["B744","AIC","heritage"]],
   flight:"Jet Airways · 9W118",route:"Mumbai 12:45 → London Heathrow 17:55",
   story:"Jet Airways announced the 777 for its daily Heathrow flight. The returning 9W117 left London at 21:25 and was scheduled into Mumbai at 10:50 the following morning.",
   source:"https://www.businesstraveller.com/news/exclusive-jet-airways-new-b777s-will-debut-on-mumbai-london-next-month/",credit:"Published 2007 timetable"},
  {year:2009,name:"Kingfisher at Sahar",fleet:[["A332","KFR"],["B738","JAI"],["B744","AIC","heritage"]],
   flight:"Kingfisher · Airbus A330-200",route:"Mumbai 13:50 → London Heathrow 17:55",
   story:"The airline announced a daily nonstop from Mumbai to Heathrow starting 5 January. It used a two-class A330-200. The gold and navy Jet Airways jet on the apron represents the same era.",
   source:"https://economictimes.indiatimes.com/industry/transportation/airlines-/-aviation/kingfisher-to-launch-mumbai-london-daily-flight-tomorrow/articleshow/3934304.cms",credit:"January 2009 launch schedule"},
  {year:2024,name:"Farewell to Vistara",fleet:[["A21N","VTI"],["A359","AIC"],["B789","VTI"]],
   flight:"Vistara · UK986 · VT-TVF",route:"Mumbai 22:50 → Delhi 01:00 (+1)",
   story:"Scheduled for 11 November, UK986 departed at 00:04 on 12 November and arrived at 01:39. The violet and gold A321neo appears here beside a simplified model of the newer T2.",
   source:"https://www.flightera.net/en/flight/Vistara-Mumbai-Delhi/UK986",credit:"November 2024 flight record"}
];
function historic(code,name,fin,engine,belly,ink,paint){
  return {top:"#fffefa",belly,bellyLine:-.62,engine,winglet:fin,name,nameColor:ink,font:"700",
    fin:{style:"solid",c:[fin],paint:g=>{g.save();paint(g);g.restore();return true;}},
    specialScheme:"archive-"+code,cheat:[{c:ink,y0:-.39,y1:-.32}]};
}
const gold="#ffbd32",navy="#091f48",red="#ce1732";
export const liveries={
  JAI:historic("JAI","JET AIRWAYS",navy,navy,"#dbdfdf",navy,g=>{
    g.fillStyle=gold;g.beginPath();g.arc(78,101,43,0,2*Math.PI);g.fill();
    g.fillStyle=navy;g.beginPath();g.moveTo(0,138);g.quadraticCurveTo(81,62,190,107);g.lineTo(170,155);g.lineTo(0,164);g.fill();
    g.fillStyle=gold;g.beginPath();g.moveTo(0,165);g.quadraticCurveTo(84,69,201,128);g.quadraticCurveTo(82,98,0,187);g.fill();
  }),
  KFR:historic("KFR","KINGFISHER",red,red,red,red,g=>{
    const shape=(color,points)=>{g.fillStyle=color;g.beginPath();points.forEach(([x,y])=>g.lineTo(x,y));g.closePath();g.fill();};
    shape("#fff3da",[[15,177],[66,113],[91,102],[188,96],[109,114],[58,156]]);
    shape("#09b2ce",[[15,179],[60,119],[22,31],[89,108],[67,141]]);
    shape("#11458e",[[12,56],[56,84],[77,122],[39,108]]);
    shape(gold,[[54,145],[85,106],[110,112],[87,135]]);
    shape("#092946",[[89,102],[111,97],[182,97],[111,105]]);
  }),
  IAC:historic("IAC","Indian Airlines","#f06a22","#ddddda","#c9cccd","#34353a",g=>{
    g.fillStyle="white";g.font="italic 900 83px Arial";g.fillText("IA",24,149,113);
    g.fillRect(24,158,126,8);
  })
};
