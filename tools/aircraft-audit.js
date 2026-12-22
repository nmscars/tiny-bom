import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const source = read("public/js/aircraft.js");
const airlineSource = read("public/js/info.js");
const planesSource = read("public/js/planes.js");
assert.ok(planesSource.includes("aircraftConflict("), "Ground movement must use aircraft footprint conflict checks");
const groundSource = read("public/js/ground.js");
const gateAllocationSource = read("public/js/gate-allocation.js");
const taxiwayControlSource = read("public/js/taxiway-control.js");
const serviceRoutingSource = read("public/js/service-routing.js");
const departureControlSource = read("public/js/departure-control.js");
const turnaroundSource = read("public/js/turnaround.js");
const sceneSource = read("public/js/scene.js");
const appSource = read("public/js/app.js");
const gallerySource = read("tools/livery-gallery.html");
const routesSource = read("api/routes.js");
const flightPlanningSource = read("public/js/flight-planning.js");

const fixedWingTypes = ["A319","A320","A21N","B738","B739","B38M","B788","B789","B77W","A359","A388","AT76","DH8D","E190","E295","BCS1"];
for (const code of fixedWingTypes) assert.ok(source.includes(code + ":"), "Missing fixed-wing specification: " + code);

const phaseThreeTypes = ["A310", "A338", "A342", "A345", "B77F", "B763F", "B744F", "B748F", "E170", "E175", "CRJ1", "CRJX", "DH8A", "DH8B", "DH8C"];
for (const code of phaseThreeTypes) {
  assert.ok(source.includes(code + ":"), "Missing Phase 3 aircraft geometry profile: " + code);
  assert.ok(airlineSource.includes(code + ":"), "Missing Phase 3 aircraft display name: " + code);
}
assert.ok(source.includes('const typeOf = (t) => { t = String(t || "").trim().toUpperCase(); return SIBLING[t] || t; };') && source.includes("const t = typeOf(ac.t);"), "Aircraft type codes should be normalised before geometry lookup");
assert.ok(planesSource.includes('${ac.liveryVariant || ""}'), "Changing a special livery variant must invalidate the cached model");
assert.ok(planesSource.includes('${String(ac.r || "").trim().toUpperCase()}'), "Registration arrival must invalidate the cached model so the tail number is painted");
assert.ok(source.includes("const typeCode = typeOf(ac.t);"), "Model template cache must use normalized aircraft type codes");


// Full livery matrix check: each airline in the lookup must have a defined livery,
// and every fin style must have an actual renderer branch.
const liveryMatch = source.match(/export const LIVERIES = \{([\s\S]*?)\n\};/);
const airlineMatch = airlineSource.match(/export const AIRLINES = \{([\s\S]*?)\n\};/);
assert.ok(liveryMatch && airlineMatch, "Airline and livery tables must be exported");
const liveryBlock = liveryMatch[1], airlineBlock = airlineMatch[1];
const liveryRows = liveryBlock.split("\n").filter((line) => /^\s{2}[A-Z0-9]+:\s*\{/.test(line));
const liveryCodes = liveryRows.map((line) => line.match(/^\s{2}([A-Z0-9]+):/)[1]);
const airlineCodes = [...airlineBlock.matchAll(/^\s{2}([A-Z0-9]+):\s*\{/gm)].map((m) => m[1]);
assert.equal(new Set(liveryCodes).size, liveryCodes.length, "Duplicate airline livery codes");
assert.equal(new Set(airlineCodes).size, airlineCodes.length, "Duplicate airline lookup codes");
assert.deepEqual([...liveryCodes].sort(), [...airlineCodes].sort(), "Every supported airline must have exactly one livery entry");
assert.ok(liveryCodes.length >= 140, "Expected broad international airline coverage");

const drawStart = source.indexOf("function drawFin(liv, mirror = false)");
const drawEnd = source.indexOf("function drawFinBrandMark", drawStart);
assert.ok(drawStart >= 0 && drawEnd > drawStart, "Fin renderer is missing");
const drawFinSource = source.slice(drawStart, drawEnd);
const renderStyles = new Set([...drawFinSource.matchAll(/case\s+["']([^"']+)["']\s*:/g)].map((m) => m[1]));
const liveryStyles = new Set();
const colorPattern = /#([\da-fA-F]{3}|[\da-fA-F]{6})(?![\da-fA-F])/g;
const validHex = (value) => /^#(?:[\da-fA-F]{3}|[\da-fA-F]{6})$/.test(value);
for (const line of liveryRows) {
  const code = line.match(/^\s{2}([A-Z0-9]+):/)[1];
  const style = line.match(/fin:\s*\{[^}]*style:\s*"([^"]+)"/)?.[1];
  const finColors = line.match(/fin:\s*\{[^}]*c:\s*\[([^\]]+)\]/)?.[1];
  assert.ok(style, "Missing fin style for " + code);
  assert.ok(finColors, "Missing tail colour palette for " + code);
  liveryStyles.add(style);
  for (const match of line.matchAll(colorPattern)) assert.ok(validHex("#" + match[1]), "Invalid colour in livery " + code);
  const topToken = line.match(/top:\s*(W|"#[\da-fA-F]{3,6}")/)?.[1];
  const nameColor = line.match(/nameColor:\s*"(#[\da-fA-F]{3,6})"/)?.[1];
  if (topToken && nameColor) {
    // titleBg: the paint the name actually sits on, when that isn't the top colour
    const titleBg = line.match(/titleBg:\s*"(#[\da-fA-F]{3,6})"/)?.[1];
    const background = titleBg || (topToken === "W" ? "#fdfdfb" : topToken.slice(1, -1));
    const luminance = (hex) => {
      let raw = hex.replace("#", "");
      if (raw.length === 3) raw = raw.split("").map((x) => x + x).join("");
      const values = [0, 2, 4].map((n) => parseInt(raw.slice(n, n + 2), 16) / 255)
        .map((v) => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
      return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
    };
    const l1 = luminance(background), l2 = luminance(nameColor);
    const contrast = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    assert.ok(contrast >= 2.4, "Low fuselage title contrast for " + code + ": " + contrast.toFixed(2));
  }
}
for (const style of liveryStyles) assert.ok(renderStyles.has(style), "No tail renderer for livery style: " + style);
const liveryColorValues = [...liveryBlock.matchAll(/#([^"'\s,}\]]+)/g)].map((m) => "#" + m[1]);
for (const value of liveryColorValues) assert.ok(validHex(value), "Malformed livery colour: " + value);

// Selectable legacy/special treatments are explicit and do not replace the
// standard scheme used for live flights unless a variant is supplied.
const variantMatch = source.match(/export const LIVERY_VARIANTS = \{([\s\S]*?)\n\};/);
assert.ok(variantMatch, "Special livery variant table is missing");

// KLM reference check, grounded in KLM's current blue/white aircraft scheme:
// blue upper fuselage, white lower fuselage, dark-blue separating line,
// blue crown/wordmark on a white tail, and a blue nose sweep on the A321neo.
const klmRow = liveryRows.find((line) => /^\s{2}KLM:/.test(line));
assert.ok(klmRow, "KLM livery is missing");
assert.match(klmRow, /top:\s*"#00a1de"/, "KLM upper fuselage must be KLM blue");
assert.match(klmRow, /belly:\s*"#f5f7f7"/, "KLM lower fuselage must be white");
assert.match(klmRow, /bellyLine:\s*-0\.08/, "KLM blue/white separation must sit around the fuselage midline");
assert.match(klmRow, /sweep:\s*\[0\.3,\s*-1\.15\]/, "KLM nose sweep should carry blue down over the nose");
assert.match(klmRow, /signature:\s*"klmwhite"/, "KLM tail must use the white-fin signature");
assert.match(klmRow, /markColor:\s*"#00a1de"/, "KLM crown and wordmark must be KLM light blue");
const signatureRenderer = source.slice(source.indexOf("function drawSignatureFin"), source.indexOf("function titleTexture"));
assert.ok(signatureRenderer.includes("case 'klmwhite':"), "KLM white tail signature renderer is missing");
const klmVariant = variantMatch[1].match(/"KLM:classic":\s*\{([\s\S]*?)\n  \}/);
assert.ok(klmVariant, "KLM classic/alternate scheme must remain available");
assert.match(klmVariant[1], /top:\s*"#009fe3"/, "KLM alternate scheme must also retain a blue upper fuselage");
assert.match(klmVariant[1], /signature:\s*"klmwhite"/, "KLM alternate scheme must retain the white tail");

// Every declared carrier-specific fin signature must have a canvas renderer.
const signatureNames = [...(liveryBlock + "\n" + variantMatch[1]).matchAll(/signature:\s*"([^"]+)"/g)].map((m) => m[1]);
for (const signature of new Set(signatureNames)) {
  assert.ok(signatureRenderer.includes("case '" + signature + "':") || signatureRenderer.includes('case "' + signature + '":'), "Missing tail signature renderer: " + signature);
}

const variantKeys = [...variantMatch[1].matchAll(/^\s{2}"([A-Z0-9]+:[^"]+)":\s*\{/gm)].map((m) => m[1]);
assert.equal(new Set(variantKeys).size, variantKeys.length, "Duplicate special livery variants");
assert.ok(variantKeys.length >= 8, "Expected at least eight special/legacy livery variants");
for (const key of variantKeys) {
  const code = key.split(":")[0];
  assert.ok(liveryCodes.includes(code), "Special variant has no base operator livery: " + key);
  assert.ok(airlineCodes.includes(code), "Special variant has no airline lookup: " + key);
  const marker = '"' + key + '": {';
  const start = variantMatch[1].indexOf(marker);
  const end = variantMatch[1].indexOf("\n  },", start);
  const row = variantMatch[1].slice(start, end > start ? end : undefined);
  const style = row.match(/fin:\s*\{[^}]*style:\s*"([^"]+)"/)?.[1];
  assert.ok(style && renderStyles.has(style), "Special variant has unsupported fin style: " + key);
  assert.ok(row.includes("variantLabel:"), "Special variant needs a visible label: " + key);
}
assert.ok(source.includes("liveryFor(airline, aircraft.r, aircraft.liveryVariant || null)"), "Aircraft builder must accept an explicit special scheme from the normalized aircraft record");
assert.ok(gallerySource.includes("liveryVariant]"), "Livery gallery must parse special scheme choices");
for (const key of variantKeys) assert.ok(gallerySource.includes(":" + key.split(":")[1]), "Gallery missing special scheme " + key);

// Text is side-aware: the +Z side uses the natural texture, while the -Z
// side receives a horizontal flip because the viewer looks from the opposite axis.
const titleStart = source.indexOf("function titleTexture(liv, mirror = false)");
const titleEnd = source.indexOf("\nfunction registrationTexture", titleStart);
assert.ok(titleStart >= 0 && titleEnd > titleStart, "Airline title texture builder is missing");
const titleRenderer = source.slice(titleStart, titleEnd);
assert.ok(titleRenderer.includes("if (mirror) { g.translate(W2, 0); g.scale(-1, 1); }"), "Airline title texture must mirror conditionally by side");
assert.ok(source.includes("titleTexture(liv, strip.side < 0)"), "Fuselage titles must use side-aware orientation");
const regStart = source.indexOf("function registrationTexture(reg, mirror = false)");
const regEnd = source.indexOf("\nfunction windowTexture", regStart);
assert.ok(regStart >= 0 && regEnd > regStart, "Registration texture builder is missing");
const regRenderer = source.slice(regStart, regEnd);
assert.ok(regRenderer.includes("if (mirror) { g.translate(W, 0); g.scale(-1, 1); }"), "Registration texture must mirror conditionally by side");
assert.ok(source.includes("registrationTexture(registration, s.side < 0)"), "Registrations must use side-aware orientation");

// Vertical stabiliser artwork needs independent front/back textures. A single
// canvas on both faces mirrors asymmetric marks such as the Union Flag.
assert.ok(source.includes("geo.addGroup(0, 6, 0)") && source.includes("geo.addGroup(6, 6, 1)") && source.includes("geo.addGroup(12, 24, 2)"), "Tail fin geometry must split both faces and the edge");
assert.ok(source.includes("drawFin(liv, false)") && source.includes("drawFin(liv, true)"), "Tail art must be separately oriented on each face");
assert.ok(source.includes("group.add(new THREE.Mesh(t.fin, [finFront, finBack, finEdge]))"), "Tail fin must use front/back artwork materials");

const bawRow = liveryRows.find((line) => /^\s{2}BAW:/.test(line));
assert.ok(bawRow, "British Airways livery is missing");
assert.match(bawRow, /signature:\s*"british"/, "British Airways tail must use the Union Flag treatment");
assert.ok(!/mark:\s*"BAW"/.test(bawRow), "British Airways tail must not be overprinted with an isolated BA badge");
const britishRenderer = source.slice(source.indexOf("function drawSignatureFin"), source.indexOf("function titleTexture"));
assert.ok(britishRenderer.includes("case 'british':"), "British Airways flag renderer is missing");
assert.ok(britishRenderer.includes("Chatham flag: waving red, white and blue bands"), "British Airways tail should carry the waving Chatham flag bands");

assert.ok(klmRow, "KLM livery is missing");
assert.match(klmRow, /top:\s*"#00a1de"/, "KLM upper fuselage must remain blue");
assert.match(klmRow, /belly:\s*"#f5f7f7"/, "KLM lower fuselage must remain white");
assert.match(klmRow, /signature:\s*"klmwhite"/, "KLM tail must remain white with blue crown");
assert.match(klmRow, /mark:\s*"KLM"/, "KLM tail must carry the KLM wordmark");
const dlhRow = liveryRows.find((line) => /^\s{2}DLH:/.test(line));
assert.ok(dlhRow, "Lufthansa livery is missing");
assert.match(dlhRow, /signature:\s*"lufthansa"/, "Current Lufthansa gold crane roundel is missing");
assert.ok(!/mark:\s*"DLH"/.test(dlhRow), "Do not add a separate Lufthansa wordmark below the tail emblem");
const lufthansaSignature = source.slice(source.indexOf("function drawSignatureFin"), source.indexOf("function titleTexture"));
assert.ok(lufthansaSignature.includes("case 'lufthansa':"), "Current Lufthansa tail signature is missing");
assert.ok(lufthansaSignature.includes("case 'lufthansa-classic':"), "Classic Lufthansa crane signature is missing");
assert.ok(!source.includes("case 'DLH': label('Lufthansa'"), "Do not put the Lufthansa wordmark on the tail");
const classicLufthansa = variantMatch[1].match(/"DLH:retro":\s*\{([\s\S]*?)\n  \}/);
assert.ok(classicLufthansa, "Classic Lufthansa scheme must be available");
assert.match(classicLufthansa[1], /signature:\s*"lufthansa-classic"/, "Classic Lufthansa variant must use the white crane emblem");

// Doors must remain transparent, unfilled perimeter lines only.
const doorStart = source.indexOf("function doorTexture(spec) {");
const doorEnd = source.indexOf("\n}\n// A curved strip", doorStart);
assert.ok(doorStart >= 0 && doorEnd > doorStart, "Door outline renderer is missing");
const doorRenderer = source.slice(doorStart, doorEnd);
assert.equal((doorRenderer.match(/roundRect\(/g) || []).length, 1, "Door renderer must contain only one perimeter outline");
assert.ok(!doorRenderer.includes("g.fill(") && !doorRenderer.includes("g.fillRect(") && !doorRenderer.includes("g.strokeRect("), "Door renderer must not fill or add inset marks");

// Geometry, animation and LOD checks.
for (const marker of ["airfoilPanelGeometry","function buildFlightControls","fanRotors","reverserPoints","buildPushbackTug","beaconPoints","landingLightPoints","closeDetailMeshes"]) {
  assert.ok(source.includes(marker), "Missing aircraft model feature: " + marker);
}
for (const marker of ["gearExtension","highLift","spoilerTarget","reverserOn","this.fanRotors","this.pushbackTug","lodLevel","takeoffPhase","pushing","userData.wheels"]) {
  assert.ok(planesSource.includes(marker), "Missing aircraft animation/LOD feature: " + marker);
}
for (const marker of ["lineupDuration = 3.2","lineupElapsed","lineupComplete","lineupS !== Infinity && !this.lineupComplete","takeoffRoll: true","v: 4, lineup: true"]) {
  assert.ok(groundSource.includes(marker), "Missing explicit departure line-up/take-off stage: " + marker);
}
assert.ok(appSource.includes("lining up · est."), "Departure label should distinguish runway line-up");
assert.ok(appSource.includes("Taking off from"), "Departure details should distinguish the take-off roll");

// Airport departure-board runway selection and arrival holding-pattern tests.
assert.ok(routesSource.includes("runway: here?.runway || null"), "Airport board runway assignment must be exposed to the client");
assert.ok(routesSource.includes("scheduledPushbackAt(dir, revisedTime, scheduledTime, runwayTime)"), "Board-derived pushback timing must use the shared scheduling helper");
assert.ok(flightPlanningSource.includes("export function scheduledPushbackAt"), "Scheduled pushback time helper is missing");
assert.ok(routesSource.includes("scheduledPushbackAt(dir, revisedTime, scheduledTime, runwayTime)"), "Departure-board schedule must drive the pushback window");
assert.ok(routesSource.includes('timeKind: runwayTime ? "runway"'), "Actual runway times must be distinguishable from planned departure times");
assert.ok(flightPlanningSource.includes("export function resolveRunwayDesignation"), "Runway designator resolver is missing");
assert.ok(flightPlanningSource.includes("export function buildHoldingCircuit"), "Finite racetrack holding geometry is missing");
for (const marker of ["chooseDepartureRunway(boardRunway","this.lastLandingAt","runwaySource","plane?.boardArrival === true","buildHoldingCircuit(","holdingStartS","holdingEndS","return \"holding\""]) {
  assert.ok(groundSource.includes(marker), "Missing airport runway/holding planner feature: " + marker);
}
assert.ok(planesSource.includes("p.boardArrival = !!(arrival && p.boardFlight?.dir === \"arr\")"), "Only board-confirmed arrivals should receive the estimated holding circuit");
assert.ok(planesSource.includes('!["approach", "holding", "climb"].includes(ph)'), "Holding aircraft must remain airborne in the animation state");
assert.ok(appSource.includes("BOARD_ARRIVAL_SHOW_KM = 30") && appSource.includes("BOARD_ARRIVAL_KEEP_KM = 36"), "Board-confirmed arrivals must remain visible through the holding circuit");
assert.ok(planesSource.includes("p.boardRunway = p.boardArrival ? p.boardFlight?.runway || null : null"), "Arrival runway assignment must come from the matched board record");
for (const marker of ["pushbackAt","chooseDepartureRunway(d.runway","flightRecord: f","Circling once before landing","[\"approach\", \"holding\"].includes(p.mover.phase)"]) {
  assert.ok(appSource.includes(marker), "Missing departure-board or arrival holding UI behaviour: " + marker);
}

// Stand allocation must be deterministic and nearest-first, not randomly reassigned.
assert.ok(gateAllocationSource.includes("export function rankGateCandidates(gates, near)"), "Stable gate candidate ranking helper is missing");
assert.ok(groundSource.includes("return rankGateCandidates(pool, near)[0]"), "Arrivals must select the nearest compatible gate deterministically");
assert.ok(taxiwayControlSource.includes("export function resolveTaxiwayReservations(candidates)"), "Taxiway reservation controller is missing");
assert.ok(serviceRoutingSource.includes("export function buildApronRouteNetwork"), "Mapped apron route graph is missing");
assert.ok(serviceRoutingSource.includes("export function routeServiceVehicle"), "Service vehicle route planner is missing");
assert.ok(serviceRoutingSource.includes("export function isServiceStandClear"), "Aircraft stand clearance check is missing");
assert.ok(departureControlSource.includes("export function evaluatePushbackClearance"), "Pushback dispatch clearance is missing");
assert.ok(departureControlSource.includes("export function pushbackCorridor"), "Pushback corridor geometry is missing");
assert.ok(departureControlSource.includes("export function sortPushbackQueue"), "FIFO pushback queue ordering is missing");
assert.ok(appSource.includes("sortPushbackQueue([...leave.entries()]"), "Scheduled departures must be dispatched in FIFO order");
assert.ok(appSource.includes("evaluatePushbackClearance("), "Scheduled departures must request pushback clearance");
assert.ok(appSource.includes("p.turnaround?.ready === true"), "Scheduled departures must wait for turnaround readiness");
assert.ok(appSource.includes("lastPushbackStartedAt"), "Pushback queue spacing must be enforced");
assert.ok(sceneSource.includes("routeServiceVehicle(apronRouteNetwork"), "Apron vehicles must follow mapped apron routes");
assert.ok(sceneSource.includes("hasVehicleClearance(next"), "Apron vehicles must maintain vehicle separation");
assert.ok(planesSource.includes("const reservationBlocked = resolveTaxiwayReservations(reservations)"), "Ground traffic must apply taxiway reservations");
assert.ok(appSource.includes("rankGateCandidates(free, centre)[0]") || read("public/js/planes.js").includes("rankGateCandidates(free, centre)[0]"), "Board-only parked aircraft must use stable terminal stand allocation");

// Airport environment, ground operations and camera tests.
assert.ok(turnaroundSource.includes("export function advanceTurnaround"), "Turnaround stage controller is missing");
assert.ok(turnaroundSource.includes("export function turnaroundSnapshot"), "Turnaround stage snapshot is missing");
assert.ok(planesSource.includes("scheduledTurnaround({ arrivedAt, departsAt"), "Parked aircraft must take their ground-handling stage from the real arrival and departure times");
assert.ok(appSource.includes("airportTick(now, dt, fleet.planes)"), "Scene service vehicles must receive live aircraft states");
assert.ok(sceneSource.includes("plane.turnaround.service === item.kind"), "Service vehicles must be dispatched by matching turnaround task");
assert.ok(sceneSource.includes("item.group.position.addScaledVector(delta"), "Dispatched service vehicles must move toward aircraft stands");
assert.ok(sceneSource.includes("item.group.position.distanceTo(stand)"), "Service vehicle selection must use current vehicle position");
assert.ok(appSource.includes("describeGroundOperation(p)"), "Flight details must expose the active turnaround stage");
for (const marker of ["function makeServiceVehicle","function addTerminalWindows","serviceFleet","nightLights","info.setNight","return { group, info, tick }"]) {
  assert.ok(sceneSource.includes(marker), "Missing airport scene feature: " + marker);
}
assert.ok(appSource.includes("GROUND_POSITION_STALE_MS = 12000"), "Ground position staleness threshold is missing");
assert.ok(appSource.includes('return "last seen · stale"'), "Stale live ground tracks must not be labelled as actively taxiing");
assert.ok(appSource.includes("this is where we last saw it"), "Aircraft detail should explain when a live ground position is stale");
for (const marker of ["setNightMode","airportTick","apron:","approach:","spotting:","tower:"]) {
  assert.ok(appSource.includes(marker), "Missing environment/camera control: " + marker);
}

const helicopterBlock = source.match(/const HELI_SPECS = \{([\s\S]*?)\n\};/);
assert.ok(helicopterBlock, "Helicopter specification table is missing");
const helicopterRows = [...helicopterBlock[1].matchAll(/^\s*(\w+):\{heli:true,L:([\d.]+),span:([\d.]+),bodyL:([\d.]+),bodyW:([\d.]+),bodyH:([\d.]+),boomL:([\d.]+),rotorD:([\d.]+),rotorBlades:(\d+)/gm)];
assert.ok(helicopterRows.length >= 12, "Expected at least 12 individually specified helicopter types");
for (const row of helicopterRows) {
  const values = row.slice(2).map(Number);
  assert.ok(values.every((value) => Number.isFinite(value) && value > 0), "Invalid helicopter dimensions for " + row[1]);
}
assert.equal(new Set(helicopterRows.map((row) => row[1])).size, helicopterRows.length, "Duplicate helicopter type codes");

console.log("Aircraft audit passed: " + fixedWingTypes.length + " fixed-wing specification families and " + helicopterRows.length + " helicopter specifications.");
console.log("Livery audit passed: " + liveryCodes.length + " unique airline liveries, " + liveryStyles.size + " rendered fin styles and " + variantKeys.length + " special/legacy variants.");
console.log("Scene audit passed: flight controls, gear/reverser animations, three-stage LOD, ground vehicles, night lighting and camera presets.");
