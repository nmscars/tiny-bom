// What is inside each aircraft type: seats, engines, wing tips, and what each type is
// good and less good at. Used by the "Know more" cut-open view (cutaway.js).
//
// Seats by airline were looked up in December 2026 from the airlines' own pages or
// published seat maps. Anything else is a TYPICAL layout and is labelled so on screen.
// Classes: f first, j business, w premium economy, y economy. deck "u" is the upper deck.

const c = (k, n, ab, deck) => ({ k, n, ab, ...(deck ? { deck } : {}) });
export const CLASS_NAMES = { f: "First", j: "Business", w: "Premium economy", y: "Economy" };
export const CLASS_COLOURS = { f: "#e8c15a", j: "#ea7a45", w: "#3fb8a6", y: "#6a93e6" };

// "AIRLINE|TYPE" -> { seats, also }
const BY_AIRLINE = {
  "IGO|A20N": { seats: [c("y", 186, "3-3")], also: "Some of IndiGo's A320neos have 180 seats." },
  "IGO|A21N": { seats: [c("y", 232, "3-3")], also: "Some have 222 seats. The IndiGoStretch version has 220, with 12 in business." },
  "IGO|AT76": { seats: [c("y", 78, "2-2")] },
  "AIC|A20N": { seats: [c("j", 8, "2-2"), c("w", 24, "3-3"), c("y", 132, "3-3")], also: "Air India has been refitting its fleet, so some planes differ." },
  "AIC|A21N": { seats: [c("j", 12, "2-2"), c("w", 24, "3-3"), c("y", 152, "3-3")], also: "One published seat map shows 189 seats, one more in economy." },
  "AIC|B788": { seats: [c("j", 18, "2-2-2"), c("y", 238, "3-3-3")], also: "Refitted planes have premium economy as well." },
  "AIC|B789": { seats: [c("j", 30, "1-2-1"), c("w", 28, "2-3-2"), c("y", 238, "3-3-3")], also: "Another published version has 299 seats." },
  "AIC|A359": { seats: [c("j", 28, "1-2-1"), c("w", 24, "2-4-2"), c("y", 264, "3-3-3")] },
  "AXB|B38M": { seats: [c("y", 189, "3-3")], also: "Some have 176 seats, with 8 in business." },
  "AXB|A320": { seats: [c("y", 180, "3-3")] },
  "AXB|A20N": { seats: [c("y", 186, "3-3")] },
  "AKJ|B38M": { seats: [c("y", 189, "3-3")], also: "Akasa's higher-density version has 197 seats." },
  "SDG|E75L": { seats: [c("j", 12, "1-2"), c("y", 64, "2-2")], also: "A published 88-seat version is all economy." },
  "UAE|B77W": { seats: [c("f", 8, "1-2-1"), c("j", 42, "2-3-2"), c("y", 304, "3-4-3")], also: "Emirates flies several versions of this plane." },
  "UAE|A359": { seats: [c("j", 32, "1-2-1"), c("w", 21, "2-3-2"), c("y", 259, "3-3-3")] },
  "UAE|A388": { seats: [c("f", 14, "1-2-1", "u"), c("j", 76, "1-2-1", "u"), c("w", 56, "2-4-2"), c("y", 338, "3-4-3")], also: "Emirates flies several versions of this plane, some with far more seats." },
  "SIA|A388": { seats: [c("f", 6, "1-1", "u"), c("j", 78, "1-2-1", "u"), c("w", 44, "2-4-2"), c("y", 343, "3-4-3")] },
  "SIA|A359": { seats: [c("j", 40, "1-2-1"), c("y", 263, "3-3-3")], also: "The long-haul version has 253 seats in three classes." },
  "RXI|B789": { seats: [c("j", 28, "1-2-1"), c("w", 39, "2-3-2"), c("y", 223, "3-3-3")], also: "Four of the business seats are larger front-row suites." },
  "ETD|B789": { seats: [c("j", 28, "1-2-1"), c("y", 262, "3-3-3")], also: "Etihad has several versions, up to 303 seats." },
  "MAS|A333": { seats: [c("j", 27, "1-2-1"), c("y", 263, "2-4-2")] },
  "HVN|A359": { seats: [c("j", 29, "1-2-1"), c("w", 45, "2-4-2"), c("y", 231, "3-3-3")] },
  "DLH|A359": { seats: [c("j", 48, "2-2-2"), c("w", 21, "2-3-2"), c("y", 224, "3-3-3")], also: "Planes with Lufthansa's newer Allegris cabin differ." },
  "QTR|B77W": { seats: [c("j", 42, "1-2-1"), c("y", 312, "3-4-3")] },
  "CPA|B77W": { seats: [c("j", 40, "1-2-1"), c("w", 32, "2-4-2"), c("y", 296, "3-4-3")] },
};

const Y33 = (n) => [c("y", n, "3-3")];
const TYPICAL = {
  A19N: Y33(140), A318: Y33(117), A319: Y33(144), A20N: Y33(180), A320: Y33(180), A21N: Y33(220), A321: Y33(210),
  B37M: Y33(150), B38M: Y33(180), B39M: Y33(193), B3XM: Y33(204), B736: Y33(119), B737: Y33(143), B738: Y33(180), B739: Y33(186),
  B732: Y33(120), B733: Y33(140), B734: Y33(160), B735: Y33(122), B752: Y33(200), B753: Y33(243),
  B762: [c("j", 24, "2-1-2"), c("y", 190, "2-3-2")], B763: [c("j", 24, "2-1-2"), c("y", 230, "2-3-2")], B764: [c("j", 30, "2-1-2"), c("y", 245, "2-3-2")],
  A306: [c("j", 24, "2-2-2"), c("y", 236, "2-4-2")], A310: [c("j", 20, "2-2-2"), c("y", 200, "2-4-2")],
  A332: [c("j", 24, "1-2-1"), c("y", 232, "2-4-2")], A333: [c("j", 30, "1-2-1"), c("y", 260, "2-4-2")], A338: [c("j", 24, "1-2-1"), c("y", 230, "2-4-2")], A339: [c("j", 30, "1-2-1"), c("y", 260, "2-4-2")],
  A342: [c("j", 30, "2-2-2"), c("y", 220, "2-4-2")], A343: [c("j", 30, "2-2-2"), c("y", 245, "2-4-2")], A345: [c("j", 42, "2-2-2"), c("y", 230, "2-4-2")], A346: [c("j", 44, "1-2-1"), c("y", 270, "2-4-2")],
  A359: [c("j", 40, "1-2-1"), c("w", 24, "2-4-2"), c("y", 240, "3-3-3")], A35K: [c("j", 54, "1-2-1"), c("w", 48, "2-4-2"), c("y", 234, "3-3-3")],
  B788: [c("j", 24, "1-2-1"), c("y", 222, "3-3-3")], B789: [c("j", 30, "1-2-1"), c("w", 21, "2-3-2"), c("y", 240, "3-3-3")], B78X: [c("j", 36, "1-2-1"), c("y", 298, "3-3-3")],
  B772: [c("j", 48, "1-2-1"), c("w", 32, "2-4-2"), c("y", 200, "3-4-3")], B77L: [c("j", 42, "1-2-1"), c("y", 230, "3-4-3")], B773: [c("j", 42, "1-2-1"), c("y", 320, "3-4-3")], B77W: [c("j", 42, "1-2-1"), c("w", 24, "2-4-2"), c("y", 290, "3-4-3")],
  B744: [c("j", 20, "2-2", "u"), c("j", 40, "2-2-2"), c("y", 300, "3-4-3")], B748: [c("j", 32, "2-2", "u"), c("j", 48, "2-2-2"), c("y", 284, "3-4-3")],
  A388: [c("j", 76, "1-2-1", "u"), c("y", 100, "2-4-2", "u"), c("y", 340, "3-4-3")],
  AT43: [c("y", 48, "2-2")], AT45: [c("y", 48, "2-2")], AT46: [c("y", 48, "2-2")], AT72: [c("y", 70, "2-2")], AT75: [c("y", 72, "2-2")], AT76: [c("y", 72, "2-2")],
  DH8A: [c("y", 37, "2-2")], DH8B: [c("y", 37, "2-2")], DH8C: [c("y", 50, "2-2")], DH8D: [c("y", 78, "2-2")],
  E170: [c("y", 72, "2-2")], E175: [c("y", 78, "2-2")], E75L: [c("y", 78, "2-2")], E75S: [c("y", 78, "2-2")], E190: [c("y", 100, "2-2")], E195: [c("y", 116, "2-2")], E290: [c("y", 106, "2-2")], E295: [c("y", 136, "2-2")],
  E135: [c("y", 37, "1-2")], E145: [c("y", 50, "1-2")], CRJ1: [c("y", 50, "2-2")], CRJ2: [c("y", 50, "2-2")], CRJ7: [c("y", 70, "2-2")], CRJ9: [c("y", 86, "2-2")], CRJX: [c("y", 100, "2-2")],
  BCS1: [c("y", 120, "2-3")], BCS3: [c("y", 145, "2-3")],
};
const FREIGHTERS = /^(A21F|B77F|B763F|B744F|B748F)$/;
const FREIGHT_AIRLINES = new Set(["BDA", "UPS", "FDX", "DHX", "DHK", "BCS", "GEC", "CLX", "CAO", "QKC", "IQC", "ABD", "GTI", "CKK", "ICL"]);
const MILITARY = /^(C17|C130|C30J|IL76|C295|AN\d\d|A124|K35R|P8|A400)$/;

// spec: the site's own shape for this plane (aircraft.js), for sizes the table lacks.
export function cabinFor(type, airline, { freighter = false, spec = {} } = {}) {
  const t = String(type || "").toUpperCase(), a = airline?.code || "";
  if (freighter || FREIGHTERS.test(t) || FREIGHT_AIRLINES.has(a)) return { kind: "cargo", seats: [], total: 0, source: "cargo" };
  if (MILITARY.test(t)) return { kind: "cargo", seats: [], total: 0, source: "special" };
  const hit = BY_AIRLINE[`${a}|${t}`];
  const wrap = (seats, source, also) => ({ kind: "seats", seats, total: seats.reduce((s, x) => s + x.n, 0), source, also: also || "" });
  if (hit) return wrap(hit.seats, "airline", hit.also);
  if (TYPICAL[t]) return wrap(TYPICAL[t], "typical");
  // private jets and small planes: a few big seats either side of an aisle
  const L = spec.L || 20, rows = Math.max(2, Math.min(8, Math.round((L * 0.36) / 1.5)));
  return { ...wrap([c("j", rows * 2, "1-1")], "private"), kind: "private" };
}

// ---------------------------------------------------------------- engines
const E = {
  leap1a: { name: "CFM LEAP-1A", fan: 1.98, bpr: 11, note: "Fan blades are woven carbon fibre, so the big fan stays light." },
  gtf: { name: "Pratt & Whitney PW1100G", fan: 2.06, bpr: 12, note: "A gearbox lets the big fan turn slower than the turbine that drives it. It's quiet and saves fuel, but faulty metal in some engines grounded many planes for checks from 2023." },
  leap1b: { name: "CFM LEAP-1B", fan: 1.76, bpr: 9, note: "A smaller fan than the Airbus version, because the 737 sits lower to the ground." },
  cfm56_5: { name: "CFM56-5B", fan: 1.73, bpr: 6, note: "An older, well-proven engine: simple to look after, but thirstier than today's." },
  v2500: { name: "IAE V2500", fan: 1.61, bpr: 5, note: "An older, well-proven engine: dependable, but thirstier than today's." },
  cfm56_7: { name: "CFM56-7B", fan: 1.55, bpr: 5, note: "Flattened at the bottom to clear the ground, as the 737 sits so low." },
  jt8: { name: "Pratt & Whitney JT8D or CFM56-3", fan: 1.4, bpr: 3, note: "An early design: noisy and thirsty by today's standards." },
  genx: { name: "GE GEnx-1B", fan: 2.82, bpr: 9, note: "Carbon-fibre fan blades and casing. The scalloped rear edge cuts noise." },
  trent1000: { name: "Rolls-Royce Trent 1000", fan: 2.84, bpr: 10, note: "Hollow titanium fan blades. Early versions needed extra checks because parts wore out too soon." },
  xwb: { name: "Rolls-Royce Trent XWB", fan: 3.0, bpr: 9.6, note: "Built only for the A350, and among the most fuel-efficient large engines flying." },
  ge90: { name: "GE90-115B", fan: 3.25, bpr: 9, note: "One of the most powerful airliner engines ever built. Its casing is nearly as wide as a 737's body." },
  t7old: { name: "GE90, Trent 800 or PW4000", fan: 2.95, bpr: 7, note: "The airline picked one of three makers." },
  a330: { name: "Rolls-Royce Trent 700, GE CF6 or PW4000", fan: 2.47, bpr: 5, note: "The airline picked one of three makers. Dependable, but thirstier than newer designs." },
  trent7000: { name: "Rolls-Royce Trent 7000", fan: 2.84, bpr: 10, note: "Related to the 787's Trent 1000, and much bigger than the older A330's engines." },
  a380: { name: "Rolls-Royce Trent 900 or Engine Alliance GP7200", fan: 2.95, bpr: 9, note: "Four of them. The inner two carry the reverse thrust used after landing." },
  cf6: { name: "GE CF6, PW4000 or RB211", fan: 2.36, bpr: 5, note: "The workhorse big engines of the 1980s and 90s." },
  genx2: { name: "GE GEnx-2B", fan: 2.66, bpr: 8, note: "A smaller cousin of the 787's engine." },
  a340: { name: "CFM56-5C or Trent 500", fan: 1.84, bpr: 6, note: "Four smaller engines, rather than two big ones." },
  rb211: { name: "Rolls-Royce RB211 or PW2000", fan: 1.88, bpr: 5, note: "Unusually strong for the plane's size, so it climbs hard." },
  pw127: { name: "Pratt & Whitney Canada PW127", prop: 3.93, note: "A small jet turbine that turns a big six-blade propeller. Very thrifty on short trips." },
  pw150: { name: "Pratt & Whitney Canada PW150", prop: 4.11, note: "A powerful turbine turning a six-blade propeller." },
  pw120: { name: "Pratt & Whitney Canada PW120 series", prop: 3.96, note: "A small jet turbine turning a propeller." },
  cf34: { name: "GE CF34", fan: 1.35, bpr: 5, note: "The standard engine for regional jets: compact and dependable." },
  pw1900: { name: "Pratt & Whitney PW1900G", fan: 1.85, bpr: 12, note: "A geared engine: the big fan turns slower than its turbine, for less noise and fuel." },
  pw1500: { name: "Pratt & Whitney PW1500G", fan: 1.85, bpr: 12, note: "A geared engine: the big fan turns slower than its turbine, for less noise and fuel." },
  ae3007: { name: "Rolls-Royce AE 3007", fan: 0.98, bpr: 5, note: "Mounted at the back, which keeps the front of the cabin quiet." },
  small: { name: "small turbofans", note: "The make depends on the exact model." },
  mil: { name: "heavy-lift engines", note: "The make depends on the exact model." },
};
const ENGINE_BY_AIRLINE = {
  "AIC|neo": "leap1a", "AXB|neo": "leap1a", "AIC|787": "genx", "RXI|787": "genx", "ETD|787": "genx",
};

// ---------------------------------------------------------------- wing tips
const TIPS = {
  sharklet: { name: "Sharklets", text: "The upturned tips, about 2.4 m tall, stop air spilling round the end of the wing. Airbus puts the saving at up to 4% of fuel, mostly on longer flights.", cost: "They add weight, so they pay off least on short hops." },
  fence: { name: "Wingtip fences", text: "Small arrow-shaped plates above and below the tip that calm the swirl of air there.", cost: "They save less than the taller sharklets that came later." },
  blended: { name: "Blended winglets", text: "The wing curves smoothly upwards at the end, which cuts drag and saves fuel on longer flights.", cost: "They add weight, so they pay off least on short hops." },
  split: { name: "Split-tip winglets", text: "One blade points up and one points down, getting more from the same space at the gate.", cost: "The lower blade sits closer to the ground, so crews and vehicles must watch for it." },
  raked: { name: "Raked wingtips", text: "Instead of turning up, the tip sweeps back to a point. It works like a longer, thinner wing and suits long flights.", cost: "They make the wing wider, so the plane needs a bigger parking stand." },
  curved: { name: "Curved wingtips", text: "The whole tip bends gently up and back in one piece, as part of the wing rather than an add-on.", cost: "Shaping them in carbon fibre is costly, and so is repairing them." },
  winglet: { name: "Upright winglets", text: "Tall fins at the ends of the wing that cut the drag from swirling air.", cost: "An older shape that saves less than today's blended or raked tips." },
  plain: { name: "Winglets", text: "Upturned ends on the wings cut the drag from swirling air and save fuel on longer flights.", cost: "They add weight, so they pay off least on short hops." },
  none: { name: "No winglets", text: "Plain wing ends. Winglets help most on long, fast flights, so here the extra weight often isn't worth it.", cost: "A little more drag at the tip." },
};

// ---------------------------------------------------------------- families
const F = {
  neo: { cabin: 3.70, engines: ["leap1a", "gtf"], pax: [["Wider cabin than a 737, by about 15 cm", "Quieter than the older A320", "Large bag lockers on newer planes"], ["One aisle, so boarding and trolleys are slow", "Tight legroom when an airline fits the most seats", "Middle seats for a third of passengers"]],
    air: [["At least 20% less fuel per seat than the older A320, says Airbus", "Pilots can move easily between A320-family planes", "Long enough range to reach the Gulf and South-East Asia"], ["Engine checks and parts shortages have kept some planes on the ground", "Dearer to buy than the older version", "Long waiting list for new ones"]] },
  ceo: { cabin: 3.70, engines: ["cfm56_5", "v2500"], pax: [["Wider cabin than a 737, by about 15 cm", "A proven, steady ride"], ["Noisier than the newer A320neo", "One aisle, so boarding is slow", "Older planes may have smaller bag lockers"]],
    air: [["Cheap to buy or rent", "Parts and mechanics are easy to find", "Pilots can move easily between A320-family planes"], ["Burns noticeably more fuel than the neo", "Older planes need more upkeep"]] },
  max: { cabin: 3.54, engines: ["leap1b"], pax: [["Quieter than the older 737", "Sky-style interior with larger bag lockers"], ["Seats are a little narrower than on an A320", "One aisle, so boarding is slow", "Small toilets on high-density versions"]],
    air: [["Clearly less fuel than the older 737-800", "Easy step for pilots who fly the older 737", "Sits low, so bags load without special lifts"], ["Grounded worldwide from 2019 after two fatal crashes, until its flight-control software was fixed", "Production limits have slowed deliveries", "Carries loose bags only, not containers"]] },
  ng: { cabin: 3.54, engines: ["cfm56_7"], pax: [["A proven plane that has flown for decades", "Many have the brighter sky-style interior"], ["Seats are a little narrower than on an A320", "Noisier than the newer MAX", "One aisle, so boarding is slow"]],
    air: [["Tough and dependable", "Parts and mechanics are easy to find", "Sits low, so bags load without special lifts"], ["Burns more fuel than the MAX or A320neo", "Carries loose bags only, not containers"]] },
  classic: { cabin: 3.54, engines: ["jt8"], pax: [["A simple, sturdy plane"], ["Loud by today's standards", "Small windows and bag lockers"]], air: [["Very cheap to buy", "Handles short runways well"], ["Thirsty", "Parts are getting scarce"]] },
  a330: { cabin: 5.28, engines: ["a330"], pax: [["2-4-2 seating: couples can sit without a stranger", "Only the middle block has seats away from both window and aisle", "Steady and fairly quiet"], ["Cabin air is drier and thinner than on a 787 or A350", "Older cabins on some planes"]],
    air: [["Cheaper to buy than newer big jets", "Good cargo space under the floor", "Works well on both medium and long routes"], ["Burns more fuel than an A350 or 787", "Shorter range than the newest jets"]] },
  a330neo: { cabin: 5.28, engines: ["trent7000"], pax: [["2-4-2 seating: couples can sit without a stranger", "Newer, quieter cabin"], ["Metal body, so the cabin air is thinner than on a 787 or A350"]], air: [["Much thriftier than the older A330", "Easy step for A330 pilots", "Cheaper to buy than an A350"], ["Only one engine choice", "Heavier than the all-new carbon-fibre jets"]] },
  a350: { cabin: 5.61, engines: ["xwb"], pax: [["One of the quietest big jets", "Cabin air feels closer to the ground: about 6,000 ft, not the usual 8,000", "Large windows and high ceilings"], ["3-3-3 economy leaves middle seats in every block", "Some airlines squeeze in ten seats per row"]],
    air: [["Body and wings are mostly light materials that don't rust", "Very long range", "Far less fuel than the older big jets it replaces"], ["Expensive to buy", "Only one engine choice", "Carbon-fibre repairs need special skills"]] },
  b787: { cabin: 5.49, engines: ["genx", "trent1000"], pax: [["Cabin air feels closer to the ground: about 6,000 ft, not the usual 8,000", "The biggest windows on any large airliner, dimmed by a button", "Less dry air on long flights"], ["Nine seats per row makes economy seats narrow", "Window dimming doesn't go fully dark on some planes"]],
    air: [["Carbon-fibre body is light and doesn't rust", "Makes long routes pay with fewer passengers", "About 20% less fuel than the 767 it replaced"], ["Rolls-Royce versions had long spells out of service for engine checks", "Production faults paused deliveries for a time", "Carbon-fibre repairs need special skills"]] },
  b777: { cabin: 5.87, engines: ["ge90"], pax: [["Roomy, tall cabin", "Smooth in rough air, because it is so heavy"], ["Ten seats per row on most airlines makes economy tight", "Louder than a 787 or A350", "Drier cabin air"]],
    air: [["Carries a lot of people and cargo together", "Very dependable", "Two engines do the work that once took four"], ["Heavy, so it burns more fuel than an A350", "Its wide wings need a large stand"]] },
  b777old: { cabin: 5.87, engines: ["t7old"], pax: [["Roomy, tall cabin", "Smooth in rough air"], ["Louder than a 787 or A350", "Drier cabin air"]], air: [["Very dependable", "Good cargo space"], ["Heavier and thirstier than its modern rivals"]] },
  a380: { cabin: 6.50, engines: ["a380"], pax: [["Remarkably quiet and smooth", "Roomiest economy seats of the big jets", "Upstairs cabin feels like a smaller plane"], ["Boarding and collecting bags take longer", "Only large airports can take it"]],
    air: [["Moves the most people per landing slot", "Passengers will choose a flight for it"], ["Four engines burn a lot of fuel", "Hard to fill outside the busiest routes", "No longer made, so parts will get scarcer"]] },
  b747: { cabin: 6.10, engines: ["cf6"], pax: [["Upper deck feels private", "Nose cabin has no cockpit in front of it"], ["Older, louder cabin", "Drier cabin air"]], air: [["Huge capacity", "Freighters load through a lifting nose"], ["Four thirsty engines", "No longer made"]] },
  b748: { cabin: 6.10, engines: ["genx2"], pax: [["Upper deck feels private", "Quieter than the older 747"], ["Drier cabin air than a 787"]], air: [["Huge capacity, and thriftier than the older 747", "Freighters load through a lifting nose"], ["Four engines to feed and maintain", "No longer made"]] },
  a340: { cabin: 5.28, engines: ["a340"], pax: [["2-4-2 seating: couples can sit without a stranger", "Quiet cabin"], ["Slow to climb on the smaller versions", "Older cabins"]], air: [["Free of the extra rules for twin-engine ocean flights", "Shares much with the A330"], ["Four engines cost more to run than two", "No longer made"]] },
  b757: { cabin: 3.54, engines: ["rb211"], pax: [["Climbs quickly"], ["Long single aisle: slow to board", "Older cabins"]], air: [["Strong engines suit short, hot or high runways", "Popular as a freighter"], ["Thirstier than an A321neo", "No longer made"]] },
  b767: { cabin: 4.72, engines: ["cf6"], pax: [["2-3-2 seating: only one middle seat per row"], ["Older cabins", "Smaller bag lockers"]], air: [["Dependable", "Popular as a freighter"], ["Thirstier than the 787 that replaced it", "Narrow hold takes fewer container types"]] },
  a300: { cabin: 5.28, engines: ["cf6"], pax: [["2-4-2 seating"], ["Old, noisy cabins"]], air: [["Wide hold makes it a fine freighter"], ["Thirsty", "No longer made"]] },
  atr: { cabin: 2.57, engines: ["pw127"], pax: [["2-2 seating: no middle seats at all", "Reaches small airports that jets can't use", "Good views under the high wing"], ["Slower than a jet: about 500 km/h", "Propeller noise and vibration near the wing", "Flies lower, so it feels bumps more", "Small bag lockers"]],
    air: [["Far less fuel than a small jet on short hops", "Uses short runways", "Has its own stairs, so it needs no jet bridge"], ["Too slow for longer routes", "Few seats to spread the costs over"]] },
  dash: { cabin: 2.51, engines: ["pw150"], pax: [["2-2 seating: no middle seats at all", "Faster than an ATR"], ["Propeller noise near the wing", "Small bag lockers"]], air: [["Uses short runways", "Quick for a propeller plane"], ["Burns more fuel than an ATR", "Not currently in production"]] },
  dashold: { cabin: 2.51, engines: ["pw120"], pax: [["2-2 seating: no middle seats at all"], ["Propeller noise near the wing", "Small bag lockers"]], air: [["Uses very short runways", "Tough"], ["Old, with few seats"]] },
  ejet: { cabin: 2.74, engines: ["cf34"], pax: [["2-2 seating: no middle seats at all", "Feels roomy for its size", "Quick to board"], ["Smaller bag lockers than an A320", "Fewer toilets"]], air: [["Right size for smaller cities", "Jet speed on thin routes"], ["Costs more per seat than an A320", "Older engines than the E2 version"]] },
  e2: { cabin: 2.74, engines: ["pw1900"], pax: [["2-2 seating: no middle seats at all", "Very quiet"], ["Smaller bag lockers than an A320"]], air: [["Much thriftier than the first E-Jets"], ["Geared engines have needed extra checks"]] },
  a220: { cabin: 3.28, engines: ["pw1500"], pax: [["2-3 seating: only one middle seat per row", "Wide seats and large windows"], ["One aisle"]], air: [["Very low fuel burn for its size"], ["Engine shortages have grounded some", "Few pilots trained on it"]] },
  crj: { cabin: 2.53, engines: ["cf34"], pax: [["No middle seats", "Quiet at the front, as the engines are at the back"], ["Low ceiling and small windows", "Cabin bags often go in the hold"]], air: [["Cheap way to serve thin routes at jet speed"], ["Costly per seat", "No longer made"]] },
  erj: { cabin: 2.10, engines: ["ae3007"], pax: [["1-2 seating: some seats are window and aisle at once"], ["Narrow cabin", "Cabin bags often go in the hold"]], air: [["Cheap way to serve small towns"], ["Costly per seat", "No longer made"]] },
  biz: { cabin: null, engines: ["small"], pax: [["Leaves when you are ready", "Big seats and a private cabin", "Uses small airports near where you're going"], ["Very expensive per person", "Smaller planes have low ceilings"]], air: [["Fast, and flies above most traffic"], ["Burns far more fuel per person than an airliner", "Often flies empty to collect its next passengers"]] },
  mil: { cabin: null, engines: ["mil"], pax: [["Carries what nothing else can"], ["Loud and bare inside"]], air: [["Loads vehicles straight in through a ramp", "Handles rough or short runways"], ["Thirsty", "Needs a trained loading crew"]] },
};
const FAMILY = [
  [/^A(19N|20N|21N|21F)$/, "neo"], [/^A(318|319|320|321)$/, "ceo"], [/^B3[789X]M$/, "max"], [/^B73[6789]$/, "ng"], [/^B73[2345]$/, "classic"],
  [/^A33[23]$/, "a330"], [/^A33[89]$/, "a330neo"], [/^A35/, "a350"], [/^B78/, "b787"], [/^B77[WLF]/, "b777"], [/^B77/, "b777old"], [/^A38/, "a380"], [/^B748/, "b748"], [/^B74/, "b747"], [/^A34/, "a340"],
  [/^B75/, "b757"], [/^B76/, "b767"], [/^A(306|30B|310)$/, "a300"], [/^AT[47]/, "atr"], [/^DH8D$/, "dash"], [/^DH8/, "dashold"], [/^E(170|175|75L|75S|190|195)$/, "ejet"], [/^E29/, "e2"], [/^BCS/, "a220"], [/^CRJ/, "crj"], [/^E1[34]5$/, "erj"],
  [/^(C17|C130|C30J|IL76|C295|AN\d\d|A124|K35R|P8|A400)$/, "mil"],
];
// Maker's range with a normal load of passengers, rounded (km).
const RANGE = { A19N: 6900, A20N: 6300, A21N: 7400, A319: 6900, A320: 6100, A321: 5900, B37M: 7000, B38M: 6500, B39M: 6100, B737: 5500, B738: 5400, B739: 5400, A332: 13400, A333: 11700, A338: 15000, A339: 13300, A359: 15300, A35K: 16100, B788: 13500, B789: 14000, B78X: 11700, B772: 9700, B77L: 15800, B773: 11100, B77W: 13600, A388: 14800, B744: 13400, B748: 14300, B752: 7200, B763: 11000, A343: 13500, AT76: 1300, AT75: 1300, AT72: 1300, DH8D: 2000, E170: 3900, E175: 3700, E75L: 3700, E75S: 3700, E190: 4500, E195: 4200, BCS1: 6300, BCS3: 6200 };

export function factsFor(type, airline, spec = {}) {
  const t = String(type || "").toUpperCase();
  const fam = FAMILY.find(([re]) => re.test(t))?.[1] || "biz", f = F[fam];
  const own = ENGINE_BY_AIRLINE[`${airline?.code}|${fam === "b787" ? "787" : fam}`];
  const engines = (own ? [own] : f.engines).map((k) => E[k]);
  let tip = spec.tip || "none";
  if (fam === "max") tip = "split";
  else if (tip === "sharklet" && fam !== "neo" && fam !== "ceo") tip = "plain";
  return { family: fam, cabinWidth: f.cabin, range: RANGE[t] || null, engines, engineCount: spec.eng || 2, engineNote: airline?.code === "IGO" && fam === "neo" ? "IndiGo flies both. Planes delivered in recent years have the CFM engine." : "",
    tip: TIPS[tip] || TIPS.none, tipKind: tip, pax: { good: f.pax[0], bad: f.pax[1] }, airline: { good: f.air[0], bad: f.air[1] } };
}
// ---------------------------------------------------------------- cockpit
const CONTROL = {
  stick: { label: "Side-stick", text: "Each pilot flies with a small side-stick, like a joystick, by the outer arm. That leaves room for a fold-out table in front." },
  yoke: { label: "Control wheel", text: "Each pilot flies with a control wheel on a column. The two are linked, so each pilot sees and feels what the other does." },
  horn: { label: "Ram's-horn wheel", text: "Each pilot flies with a control wheel shaped like a ram's horn, an Embraer hallmark. The two are linked." },
};
const COCKPIT = {
  neo: ["stick", "Six big screens. The layout matches the rest of the A320 family, so pilots switch between them with little extra training."],
  ceo: ["stick", "Six big screens. The A320 was the first airliner flown wholly by electronic signals, not cables."],
  max: ["yoke", "Four wide screens replace the older 737's six, while the switches overhead stay familiar."],
  ng: ["yoke", "Six screens. The switches overhead still follow the 737s of the 1960s, which suits pilots who have flown them for years."],
  classic: ["yoke", "Mostly round dials, with a few small screens on later planes."],
  a330: ["stick", "Six screens, laid out much like the A320's to make training shorter."], a330neo: ["stick", "Six screens, laid out much like the older A330's."],
  a340: ["stick", "Six screens, almost the same as the A330's, but with four thrust levers."],
  a350: ["stick", "Six very large screens, all the same size, so one can stand in for another if it fails."],
  b787: ["yoke", "Five very large screens, plus a clear glass display at each pilot's eye level that shows flight details over the view outside."],
  b777: ["yoke", "Six screens. It flies by electronic signals but keeps the traditional control wheel."], b777old: ["yoke", "Six screens. It was Boeing's first airliner flown by electronic signals."],
  a380: ["stick", "It sits between the two passenger decks. The pilots' screens can show electronic charts as well as the instruments."],
  b747: ["yoke", "Up on the top deck, behind the famous hump. Four thrust levers, one for each engine."], b748: ["yoke", "Up on the top deck, with newer screens and four thrust levers."],
  b757: ["yoke", "A mix of screens and round dials. Nearly the same as the 767's, so pilots can fly both."], b767: ["yoke", "A mix of screens and round dials. Nearly the same as the 757's, so pilots can fly both."],
  a300: ["yoke", "Screens in the middle with round dials beside them. An Airbus from before side-sticks."],
  atr: ["yoke", "Five screens on the newer -600 planes; older ATRs have more round dials."], dash: ["yoke", "Five screens, in a snug two-seat cockpit."], dashold: ["yoke", "Mostly round dials, in a snug two-seat cockpit."],
  ejet: ["horn", "Five large screens and a clear, quiet layout."], e2: ["horn", "Four large screens, an update of the first E-Jets."], erj: ["horn", "Five screens, in a narrow cockpit."],
  a220: ["stick", "Five large screens and side-sticks, in one of the most modern small-airliner cockpits."], crj: ["yoke", "Six small screens, in a compact cockpit that grew out of a business jet."],
  biz: ["yoke", "Most fly with two pilots. The screens and controls depend on the exact model."], mil: ["yoke", "Two pilots, often with a loadmaster looking after the cargo. The layout depends on the exact model."],
};
const STICK_TOO = /^(C17|FA7X|FA8X|F6X|FA6X|GLF6|GA5C|GA6C|GA7C|GA8C)$/;
export function cockpitFacts(type) {
  const t = String(type || "").toUpperCase(), fam = FAMILY.find(([re]) => re.test(t))?.[1] || "biz", [k, text] = COCKPIT[fam], control = STICK_TOO.test(t) ? "stick" : k;
  return { control, label: CONTROL[control].label, controlText: CONTROL[control].text, text };
}
export const allData = { BY_AIRLINE, TYPICAL, F, TIPS, E, COCKPIT };
