// The swept fin occupies only part of its square UV atlas. Place emblems
// around (90,130) and reserve the full canvas for edge-to-edge ribbons.
// drawFin handles the second face's lettering independently of the paint.
export function drawFleetFin(g, code) {
  const white = "#ffffff", blue = "#103569", red = "#ce1232", gold = "#f4bc25";
  let background;
  const field = ink => { background = ink; g.fillStyle = ink; g.fillRect(0, 0, 256, 256); };
  function shape(ink, ...points) {
    g.beginPath(); g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
    g.closePath(); g.fillStyle = ink; g.fill();
  }
  function stroke(ink, width, ...points) {
    g.strokeStyle = ink; g.lineWidth = width; g.beginPath(); g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i+1]);
    g.stroke();
  }
  function oval(ink, x, y, rx, ry = rx * 1.3, angle = 0) {
    g.fillStyle = ink; g.beginPath(); g.ellipse(x, y, rx, ry, angle, 0, Math.PI*2); g.fill();
  }
  function label(word, ink, size, width = 116, tilt = 0, x = 95, y = 136) {
    g.save(); g.translate(x,y); g.rotate(tilt); g.fillStyle = ink;
    g.font = "italic 800 " + size + "px Arial, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(word,0,0,width); g.restore();
  }
  function star(ink,x,y,r,n=5) {
    const pts=[];
    for(let i=0;i<2*n;i++) {
      const a=i*Math.PI/n, d=i%2 ? r*.4 : r;
      pts.push(x+Math.sin(a)*d,y-Math.cos(a)*d*1.3);
    }
    shape(ink,...pts);
  }
  function globe(ink, ground) {
    oval(ink,91,129,51); oval(ground,91,129,48);
    for(const r of [16,34]) { oval(ink,91,129,r,63); oval(ground,91,129,r-3,61); }
    for(const i of [-2,-1,0,1,2]) {
      const dx = Math.sqrt(49**2-(i*18)**2);
      stroke(ink,3,91-dx,129+i*23,91+dx,129+i*23);
    }
  }
  function wing(ink,x,y) {
    for (let i=0;i<4;i++) shape(ink,x+i*6,y+i*13,x+76,y+42+i*6,x+40,y+44+i*9);
  }
  function bloom(ink,centre,n,r) {
    for (let i=0;i<n;i++) {
      const a = i*Math.PI*2/n;
      oval(ink,91+Math.sin(a)*r,127-Math.cos(a)*r*1.2, r*.62,r*.97,a);
    }
    oval(centre,91,127,9);
  }
  switch(code) {
    case "KAC":
      field("#1d489f");
      shape("#2daae5",0,0,35,0,231,256,0,256);
      shape(white,16,68,87,132,142,109,91,163);break;
    case "CSN":
      field("#1685cb");bloom("#e01a31","#ffe47b",5,25);break;
    case "FDX":
      field("#4d148c");label("Fed",white,42,69,0,65,134);label("Ex","#ff6200",42,51,0,123,134);break;
    case "SAS":
      field("#1d3fb1");label("SAS",white,58,139,.81);break;
    case "VTI":
      field("#491b39");
      g.save(); g.translate(95,143); g.scale(.81,1);
      for(let i=0;i<8;i++){
        stroke("#c39a61",5,-18,-43,-18,-90,0,-124,18,-90,18,-43);
        stroke("#c39a61",5,-8,-33,-8,-83,0,-98,8,-83,8,-33);
        g.rotate(Math.PI/4);
      }
      g.restore(); break;
    case "AKJ":
      field("#ff6816");
      g.fillStyle="#40236c"; g.beginPath(); g.moveTo(21,218);
      g.bezierCurveTo(64,179,74,62,89,48);
      g.bezierCurveTo(96,115,132,160,205,191);
      g.quadraticCurveTo(125,185,87,125); g.quadraticCurveTo(71,184,21,218); g.fill();
      oval("#40236c",87,158,11); break;
    case "SDG":
      field("#0d3977"); shape(red,0,204,256,147,256,256,0,256);
      star(white,84,116,39); stroke(white,6,19,184,112,115,149,106); break;
    case "FLG":
      field("#156bab");
      for (const [x,y,a,ink] of [[64,92,-.52,"#ffc638"],[113,110,.6,"#ff9033"],[71,157,.66,"#5dc2ed"],[113,159,-.67,"#8ccee5"]])
        oval(ink,x,y,19,42,a);
      break;
    case "SIA": case "SQC":
      field("#132954"); stroke("#ee9424",9,4,0,43,256);
      for(let i=0;i<4;i++) {
        g.strokeStyle="#e4b65c"; g.lineWidth=7; g.beginPath();
        g.moveTo(32+i*12,49+i*2); g.bezierCurveTo(122+i*8,103,39+i*14,163,111+i*12,205-i*4); g.stroke();
      }
      shape("#e4b65c",96,138,151,122,125,145,118,178); break;
    case "QTR":
      field("#dedfe0");
      for(let i=0;i<6;i++) stroke("#c5c6c8",3,0,4+i*16,120,82+i*16);
      g.fillStyle="#600e34";
      for(const d of [0,15]) {
        g.beginPath();g.moveTo(99,142+d);g.quadraticCurveTo(67,51+d,1,7+d);
        g.quadraticCurveTo(89,48+d,115,141+d);g.fill();
      }
      shape("#600e34",26,256,82,160,51,122,103,141,124,134,195,224,175,244,112,204,89,256);
      oval("#dedfe0",127,164,6,3,.42); break;
    case "JAL":
      field(white); oval("#cd0a2e",91,131,54);
      for(const d of [-1,1]) for(let j=0;j<4;j++)
        shape(white,91+d*(48-j*4),78-j*6,91+d*(61-j*5),94-j*8,91+d*12,151);
      oval(white,91,96,18,34); oval("#cd0a2e",94,109,11,29,.34);
      shape("#cd0a2e",96,84,114,99,95,94); label("JAL",white,25,60,0,91,167); break;
    case "KAL":
      field("#81c7ee"); oval("#092352",91,128,51);
      g.fillStyle="#81c7ee";g.beginPath();g.moveTo(36,115);
      g.bezierCurveTo(61,47,106,190,145,108);g.bezierCurveTo(127,218,68,72,36,146);g.fill();break;
    case "AAL":
      field("#dfe6e9");
      for(let i=0;i<12;i++) shape(["#ba1432","#f8f8f5","#e82239","#e1e4e5"][i%4],0,i*22,256,i*22-31,256,i*22-9,0,i*22+22);
      shape("#0c4386",0,0,22,0,153,256,0,256);
      for(let i=0;i<6;i++) stroke("#277ac1",12,0,18+i*42,26+i*20,14+i*42);
      break;
    case "IAD": case "AXM": case "AIQ": case "XAX":
      field("#dc001b"); label("AirAsia",white,46,148,.73,91,125);
      if(code==="XAX") label("X",white,50,56,0,132,201);
      break;
    case "AAR":
      field("#d1c3ad");
      for(const [i,c] of ["#eeac13","#da2336","#643d8c","#1474ae","#283969"].entries())
        shape(c,0,55+i*36,111+i*30,222,183+i*23,256,0,256);
      break;
    case "AUA": field("#e01020"); shape(white,25,116,148,145,72,167,93,144); break;
    case "FIN":
      field(white); shape("#111951",14,52,121,52,131,86,75,86,90,118,138,118,144,143,103,143,139,226,95,226);
      break;
    case "PIA": field("#075838");oval(white,89,126,44);oval("#075838",103,107,41);star(white,112,105,19);break;
    case "ELY":
      field(white);stroke("#124487",17,0,24,174,97);stroke("#124487",18,0,162,256,253);
      for (const d of [-1,1]) stroke("#124487",5,89,132+d*46,121,132-d*24,57,132-d*24,89,132+d*46);
      break;
    case "GIA":
      field("#073965");
      for(const [i,c] of ["#086390","#078db3","#0eafbe","#6bcbbc","#c4e5da"].entries())
        shape(c,0,15+i*45,254,230+i*14,256,256,0,256);
      break;
    case "ITY": field("#1360ac");shape(white,0,0,24,0,111,256,0,256);shape("#009863",0,0,8,0,74,256,0,256);shape(red,24,0,41,0,150,256,111,256);break;
    case "IBE": field("#f7ba12");shape(red,0,60,256,179,256,256,0,256);stroke("#ee7324",12,0,59,256,178);break;
    case "SAA":
      field("#15378c");shape(red,0,0,256,0,256,191,0,68);
      for(const [c,w] of [[white,70],["#008451",52]]) stroke(c,w,0,5,104,145,256,201);
      shape(gold,0,22,91,151,0,239);shape("#111",0,39,75,150,0,217);break;
    case "UBG":field("#01478c");shape(white,0,24,180,177,0,138);shape("#df1738",0,56,152,167,0,110);label("US",white,42,84,0,103,202);break;
    case "JZR":
      field("#1376bd");
      for(let i=0;i<9;i++)for(let j=0;j<9;j++)shape(["#18aadb","#47c4ea","#1268bb","#188dcc"][(i*3+j*j+j*i)%4],i*32,j*32,i*32+32,j*32,i*32+32,j*32+32);
      label("Jazeera",white,32,121,.75);break;
    case "CLX": case "ICV":
      field(white);
      for(const [x,y] of [[74,97],[112,128],[74,159]]) {
        stroke("#cd1237",10,x+18,y-12,x,y-24,x-18,y-12,x-18,y+12,x,y+24,x+18,y+12);
        stroke("#cd1237",7,x-16,y-12,x,y,x+18,y-12);
      } break;
    case "AZG":field("#054776");wing("#54bec6",34,70);wing(white,47,102);label("SW",white,33,78,0,108,182);break;
    case "IRA":field(white);wing("#133e81",25,75);shape("#133e81",52,183,94,109,127,84,146,111,124,106,121,176);break;
    case "MDV":field("#06a699");shape("#ee542b",0,0,256,0,256,190,0,96);stroke(white,13,0,92,66,149,99,143,200,104);break;
    case "SXS":field(white);oval("#faaa11",80,108,38);for(let i=0;i<4;i++)stroke("#096db3",9,0,160+i*19,165,101+i*17);break;
    case "VOZ":field("#c31435");label("Virgin",white,47,144,.79);stroke(white,5,23,113,118,211);break;
    case "RNA":field("#093686");shape(red,0,0,0,256,180,256,41,126,124,126);star(white,62,182,23,12);oval(white,38,84,15);oval(red,39,74,14);break;
    case "VJT":field("#cdd1d3");stroke("#97122e",7,0,232,256,205);label("VistaJet","#941429",24,107,.66);break;
    case "ABW":field("#0c4782");label("ABC",white,46,104);stroke(red,8,48,173,150,162);break;
    case "BTK":
      field("#951c28");
      for(let y=0;y<300;y+=38)for(let x=0;x<290;x+=34) {
        const u=x+(y%76?17:0);star("#e19d54",u,y,15,8);oval("#771a25",u,y,5);
      }break;
    case "ADY":field(white);stroke("#d31639",15,20,66,82,147,144,85);stroke("#b0b4b9",9,11,84,82,165,151,106);break;
    case "TGW":field("#ffda00");oval(white,93,132,58);label("scoot","#202024",34,106);break;
    case "TLM":field(white);oval(red,86,132,39);oval(white,85,130,23);wing(red,18,54);shape(red,67,156,82,90,120,109,135,143,96,127);break;
    case "DRK": case "BTN":
      field("#f5b820");shape("#ef681b",0,222,175,34,256,256,0,256);
      if(code==="DRK") {stroke(white,10,49,193,99,147,73,129,116,101,89,82);star(white,91,77,15,7);}
      else wing(white,38,91);
      break;
    case "RBA":field("#ffd328");stroke("#17191b",6,0,183,256,66);label("RB","#19181a",49,92,0,77,93);break;
    case "LOT":field("#103775");oval(white,91,128,47);oval("#103775",91,128,43);shape(white,48,126,135,120,116,133,76,133,57,158,71,129);break;
    case "MGL":field(white);oval("#1474ad",89,130,47);wing(gold,41,88);label("MIAT",gold,22,70,0,94,164);break;
    case "GTI":field("#122e69");globe("#dfa943","#122e69");shape(gold,23,131,148,77,102,151,87,129);break;
    case "CKS":field(white);stroke(red,18,0,83,256,198);stroke(gold,12,0,107,256,222);label("K",red,97,79,0,91,140);break;
    case "CKK":field(white);wing(red,39,70);wing(blue,48,112);break;
    case "MPH":field(red);label("MP",white,58,103);stroke(white,6,29,172,158,166);break;
    case "SWA":
      field("#284898");shape(white,0,31,256,151,256,256,0,256);
      shape("#df1937",0,37,256,157,256,256,0,256);
      shape(white,0,119,256,217,256,256,0,256);shape("#ffbc25",0,125,256,223,256,256,0,256);break;
    case "RYR":
      field("#082756");oval(gold,119,116,10);
      for(let i=0;i<6;i++)stroke(gold,3,40+i*12,72+i*9,85+i*5,171+i*7);
      stroke(gold,7,34,56,69,96,108,122,126,147,105,204,67,171,34,56);break;
    case "EZY":field("#ff6600");label("easyJet",white,42,151,.78);break;
    case "EIN":
      field("#008376");
      for(const [x,y,a] of [[65,128,-.85],[85,91,0],[117,124,.85]])oval("#80cc54",x,y,21,35,a);
      stroke("#80cc54",9,89,125,94,165,116,192);break;
    case "TAP":field("#74bd32");shape("#008656",0,70,110,164,144,256,0,256);shape("#e31a3c",52,0,256,0,256,256,163,256);label("TAP",white,50,138,.72);break;
    case "WZZ":field("#cd0077");shape("#451579",0,0,13,0,150,256,0,256);label("W!",white,82,109,.55);break;
    case "ICE":field("#182e6a");stroke(gold,14,41,62,86,135,146,162);stroke(gold,14,32,98,73,167,126,187);break;
    case "NAX":field(white);stroke("#203552",13,0,203,256,165);stroke(red,6,0,216,256,178);label("norwegian",red,26,117,.74);break;
    case "AEE":field("#092952");for(const d of [0,24])stroke(white,8,28,88+d,81,126+d,135,100+d);break;
    case "CFG":field("#edbe15");oval(white,91,128,49);oval("#1d2022",91,128,40);oval(white,91,128,36);wing("#1d2022",53,94);break;
    case "NKS":field("#ffdf00");label("spirit","#141414",57,165,.84);break;
    case "FFT":field(white);oval("#ba976c",94,130,52);oval("#e4cfad",94,149,40);oval("#463629",94,163,18,13);
      for(const x of [64,123]) {oval("#8d694a",x,73,20);oval("#352c28",x+3,119,6);}break;
    case "ASA":field("#09345d");oval(white,91,132,54);oval("#12365a",91,139,44);oval(white,90,131,35,37);
      stroke("#103356",7,60,122,79,124,87,146,95,144);stroke("#103356",7,97,123,117,120);
      stroke("#103356",4,74,151,88,155,104,149);break;
    case "GLO":field("#fc7312");for (const x of [72,108]){oval(white,x,127,31);oval("#fc7312",x,127,23);}break;
    case "AZU":
      field("#092d58");
      for(const [i,row] of ["  x x   "," xxxxx  ","xxxxxxx "," xxxxxxx","  xxxxx ","   xxx  ","   xx   ","  xx    "].entries())
        [...row].forEach((v,j)=>{if(v==="x"){g.fillStyle=["#50bbdf","#ffbe25","#eb4560","#51bb78","#a572af"][(i*2+j*3)%5];g.fillRect(37+j*14,64+i*18,13,17);}});
      break;
    case "AVA":field("#d61130");shape("#ef4333",0,64,183,159,0,147);shape("#ad0c39",0,166,211,199,0,256);break;
    case "AMX":field("#0d2b50");wing(white,23,45);shape(white,65,179,82,89,118,111,138,148,116,143,116,178);stroke(blue,6,87,123,112,130);break;
    case "EVA":field("#008659");oval(white,90,129,54);globe("#008659",white);star("#f57224",98,122,31,4);break;
    case "CAL":field("#e9f1f8");bloom("#e57897","#ac203f",5,28);break;
    case "RWD":field("#133c84");oval("#40adde",89,125,44);wing("#60ac44",25,99);wing(gold,36,120);break;
    case "SFR":field("#122c51");label("FlySafair",white,32,132,.75);stroke("#e93c83",9,22,130,114,218);break;
    case "BEL":field(white);for(let i=0;i<3;i++)for(let j=0;j<3;j++)oval("#db1534",35+i*38+j*16,50+j*62+i*13,13);break;
    case "EWG":field(white);stroke("#8f155d",33,0,19,131,149,248,189);stroke("#36acd0",17,0,61,123,177,228,217);break;
    case "VLG":
      field("#95989a");for(let i=0;i<10;i++)for(let j=0;j<10;j++)oval((i+j)%5===0?"#ffda00":"#eceeee",i*28+(j%2)*14,j*29,Math.max(2,10-i),Math.max(2,11-i));break;
    case "TRA":field("#00be73");oval(white,90,127,49);label("t","#00be73",96,67,0,90,123);break;
    case "EXS":field(red);label("Jet2.com",white,39,158,.82);break;
    case "PGT":field("#ffd029");label("PEGASUS","#cd122e",33,148,.8);break;
    case "BTI":field("#c6df31");label("airBaltic","#112b54",36,134,.76);break;
    case "ASL":field("#0a356e");for(const x of [44,93])wing(x===44?white:red,x,82);star(white,91,167,22,4);break;
    case "AEA":field("#0b3676");label("ae",white,80,103);break;
    case "CMP":field("#123975");globe("#ddb679","#123975");break;
    case "ARG":field("#5ab5e0");shape(white,12,64,85,117,143,105,94,144,72,145);stroke(blue,8,0,172,256,209);break;
    case "LAN":
      field("#281b54");for(let i=0;i<4;i++)stroke(i===3?"#d62461":"#e91e52",16,0,30+i*32,85,117+i*32,212,74+i*32);break;
    case "LAM":field(white);wing("#d81236",31,74);wing("#05815a",52,110);break;
    case "TUI":
      field("#9bd8f2");g.lineCap="round";g.lineWidth=11;g.strokeStyle="#d70d32";
      g.beginPath();g.moveTo(36,89);g.lineTo(85,89);g.lineTo(74,144);
      g.bezierCurveTo(68,191,125,177,140,115);g.stroke();oval("#d70d32",129,89,9);break;
    default: return false;
  }
  return background;
}

// The title canvas has already been reflected for the port side. Position
// directional symbols relative to the nose while keeping text readable.
export function fleetTitle(g, liv, mirror, height) {
  const code=liv.fleetCode;
  if(!code) return false;
  const text=(word,x,y,w,size,ink=liv.nameColor,font="700",family="Arial, sans-serif")=>{
    g.fillStyle=ink;g.font=font+" "+size+"px "+family;
    g.fillText(word,x,y,w);
  };
  const y=height/2;
  switch(code) {
    case "UAE": case "QTR": case "ETD": {
      const gulf=code==="UAE", arabicWidth=gulf?242:310;
      const englishWidth=970-arabicWidth;
      text(liv.name,mirror?englishWidth/2+14:1010-englishWidth/2,y+10,englishWidth,code==="QTR"?211:175,liv.nameColor,liv.font,liv.fontFamily);
      g.direction="rtl";
      text(liv.nameArabic,mirror?1006-arabicWidth/2:18+arabicWidth/2,y+7,arabicWidth,103,liv.nameColor,"700","serif");
      g.direction="inherit";return true;
    }
    case "SDG":text("STAR",314,y,603,210,"#f32526","italic 900");text("air",817,y,353,213,"#073a80","italic 700");return true;
    case "FLG":text("FLY",312,y,591,213,"#146ab8","800");text("91",800,y,376,218,"#e99c17","800");return true;
    case "VTI":text("V I S T A R A",512,y,960,150,"#491b39","500","Georgia, serif");return true;
    case "SEJ":text("SpiceJet",512,y,992,218,"#c41224","italic 800");return true;
    case "AFR":
      text("AIRFRANCE",453,y,861,154,"#112852","800");
      g.fillStyle="#e00023";g.beginPath();g.moveTo(885,157);g.lineTo(960,37);g.lineTo(1017,37);g.lineTo(933,157);g.fill();return true;
    case "DAL":
      text("D E L T A",615,y,770,148,"#132d52","700");
      g.fillStyle="#d61939";g.beginPath();g.moveTo(14,159);g.lineTo(108,25);g.lineTo(199,159);g.lineTo(108,122);g.fill();return true;
    case "SIA": case "SQC":
      text(liv.name,512,y,994,134,"#102d58","700","Georgia, serif");return true;
    case "DHK":case "BCS":case "DHX":case "BOX":
      text("DHL",512,y,630,259,"#d40511","italic 900");
      for(const x of [10,812])for(let i=0;i<3;i++)g.fillRect(x,99+26*i,201,14);return true;
    case "FDX":
      text("Fed",300,y,562,255,"#4d148c","900");text("Ex",774,y,431,255,"#ff6200","900");return true;
    default:return false;
  }
}
