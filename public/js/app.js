import {observeBoard} from "./flight-insights.js";
import {queueText} from "./operations.js";
import {createSpotter} from "./spotter.js";
import { cabinControls } from "./cabin-room.js";
import { standClear } from "./turnaround.js";
import { createRouteMap } from "./route-map.js";
import { pickPinned, pinIsOver, readFlightNo } from "./my-flight.js";
import * as THREE from "three";
import { t, applyStatic, setLang, getLang, LANGS } from "./i18n.js";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { buildScene } from "./scene.js";
import { Fleet, standsOnSpot, toWorld } from "./planes.js";
import { Airport, Mover } from "./ground.js";
import { evaluatePushbackClearance, sortPushbackQueue } from "./departure-control.js";
import { AIRPORT_CITY, cityIn, tidyCity } from "./cities.js";
import { summarizeStandAvailability } from "./stand-availability.js";
import { airlineFor, prettyFlight, typeName, isHeli } from "./info.js";
import { AircraftRegistry, arrivalHasLanded, collectFlightMatches, flightRecordMatchesAircraft, flightRecordMatchesLiveAircraft, guessArrivals, normalizeAircraftIdentifier, pairedReturnLeg, sameAircraftIdentity } from "./flight-identity.js";
import { matchesFlightSearch } from "./flight-search.js";
import { summarizeTraffic } from "./traffic-summary.js";
import { describeFeedHealth, describeFeedFailure } from "./feed-health.js";
import { nextTabIndex } from "./tab-navigation.js";
import { createAtmosphere, skyClock } from "./atmosphere.js";
import { createReplay } from "./replay.js";
import { createWindowSeat } from "./window-seat.js";
import { createDirector } from "./director.js";
import { createSound } from "./sound.js";
import { createWeather, describeWeather, isDarkInMumbai } from "./weather.js";
import { describeWeatherFreshness } from "./weather-freshness.js";
import { summarizeGroundTraffic } from "./ground-traffic-summary.js";
import {
  describeGroundOperation, GROUND_OPERATION_FILTERS, matchesGroundOperationFilter,
} from "./ground-operation-status.js";
import { loadAircraftModels, onAircraftModel, setAircraftEnvironment, setAircraftNight, specFor } from "./aircraft.js";

window.__tinyBomStarted = true;
const $ = (s) => document.querySelector(s);
const POLL_MS = 5000;
const GROUND_POSITION_STALE_MS = 12000;
window.__timeScale = +new URLSearchParams(location.search).get("timescale") || 1; // testing aid: fast-forward estimated movement
const BOM = toWorld(19.0887, 72.8679);

// Ask for the first plane positions straight away, while the model is still being built.
let firstFlights = fetch("/api/flights", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// ---------------- renderer, scene, camera ----------------
const canvasWrap = $("#stage");
const isMobileDevice = matchMedia('(max-width: 760px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
// The finer depth mode stops the graphics chip from skipping hidden surfaces, so phones do without it.
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, logarithmicDepthBuffer: !isMobileDevice || /[?&]fine/.test(location.search) });
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
let sharpest = isMobileDevice ? 1.35 : 1.75; // stepped down by watchSpeed() on slower devices
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, sharpest));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
setAircraftEnvironment(renderer);
canvasWrap.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe7e3da, 14000, 60000);
const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 5, 160000);

const hemi = new THREE.HemisphereLight(0xfdfbf6, 0xc9c2b2, 1.7);
scene.add(hemi);
const ambient = new THREE.AmbientLight(0xffffff, 0.55);
scene.add(ambient);
const sun = new THREE.DirectionalLight(0xfff4e6, 1.9);
sun.position.set(-3500, 5200, 2600);
sun.castShadow = true;
sun.shadow.mapSize.set(isMobileDevice ? 1536 : 2048, isMobileDevice ? 1536 : 2048);
const sc = sun.shadow.camera;
sc.left = -6500; sc.right = 6500; sc.top = 6500; sc.bottom = -6500; sc.near = 100; sc.far = 16000;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 1.5;
scene.add(sun, sun.target);
const weather = createWeather(scene, { mobile: isMobileDevice });
const atmosphere = createAtmosphere(scene, { sun, hemi, ambient });
const sunDir = new THREE.Vector3();
// Night follows the real sky over Mumbai until someone presses Night/Day themselves.
const sunTest = new URLSearchParams(location.search).get("sun"); // testing aid, see atmosphere.js
let nightMode = sunTest ? +sunTest < -4 : isDarkInMumbai();
let nightChosen = false, photoLight=null, previousLight=null;
setInterval(() => { if (!nightChosen && !sunTest) setNightMode(isDarkInMumbai(skyClock.at ?? Date.now())); }, 60 * 1000); // the light changes through the day
let airportInfo = null;
let airportTick = () => {};
function setNightMode(enabled) {
  nightMode = !!enabled;
  const wxState = weather.apply(null, nightMode); // haze, cloud and rain
  atmosphere.apply({ golden: photoLight==="gold", night: nightMode, chosen: nightChosen, wx: state.weather, state: wxState }); // sky, sun and sea
  setAircraftNight(nightMode);
  if (airportInfo?.setNight) airportInfo.setNight(nightMode);
  const button = $("#btn-night");
  if (button) {
    button.classList.toggle("on", nightMode);
    button.setAttribute("aria-pressed", String(nightMode));
    button.textContent = nightMode ? t("Day") : t("Night");
  }
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = !reduceMotion;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 26;
controls.maxDistance = 26000;
controls.autoRotateSpeed = 0.5;
controls.screenSpacePanning = false;

// ---------------- state ----------------
// Last time each aircraft was heard flying (hex -> { ac, t }). A plane heard
// in the air well after its arrival landed has taken off again, so its parked
// stand-in must not linger once the real transponder drops out of range.
const airborneSeen = new Map();
function noteAirborne(list, t) {
  for (const x of list || []) {
    if (!x || !x.hex) continue;
    const alt = x.alt_baro;
    const flying = (typeof alt === "number" && alt > 200) || (alt !== "ground" && (x.gs ?? 0) > 60);
    if (!flying) continue;
    const prev = airborneSeen.get(x.hex);
    if (!prev || prev.t < t) airborneSeen.set(x.hex, { ac: { hex: x.hex, r: x.r || "", flight: x.flight || "" }, t, alt: typeof alt === "number" ? alt : null });
  }
}
// Seed from the server's recorded hour, so a page opened after a take-off knows about it.
fetch("/api/history?airborne=1").then((r) => (r.ok ? r.json() : null)).then((d) => {
  for (const [hex, [t, flight, r, alt]] of Object.entries(d?.last || {})) noteAirborne([{ hex, alt_baro: alt ?? 1000, gs: 200, flight, r }], t);
  const first = Math.min(...Object.values(d?.last || {}).map((v) => v[0]));
  if (Number.isFinite(first)) { airborneFrom = first; scheduleList(); }
}).catch(() => {});
// Recordings reach back about three hours before the page opened, once they have loaded.
let airborneFrom = Infinity;
function lastAirborne(record) {
  let last = null;
  for (const x of airborneSeen.values()) if (!(last?.t >= x.t) && flightRecordMatchesAircraft(record, x.ac, x.ac.hex)) last = x;
  return last;
}
function tookOffAfter(records, since) {
  const [arr] = records, inbound = arr && { cs: arr.cs, num: arr.num, label: arr.label };
  for (const { ac, t } of airborneSeen.values()) {
    if (t <= since) continue;
    if (inbound && flightRecordMatchesAircraft(inbound, ac, null)) continue; // the arrival itself, running late
    if (records.some((f) => f && flightRecordMatchesAircraft(f, ac, ac.hex))) return true;
  }
  return false;
}

const state = {
  labels: true,
  follow: null, // hex being followed
  selected: null,
  tab: "arr",
  routes: new Map(), // callsign -> route | null
  gone: new Set(), // departures we've waved off above 5,000 ft ("hex|callsign")
  lastData: null,
  lastOk: 0,
  search: "",
  groundFilter: "all",
};
const fleet = new Fleet(scene);
fleet.weatherState = weather.state;
// A Blender-built model that arrives after a plane was drawn replaces its stand-in shape
onAircraftModel((type) => {
  for (const p of fleet.planes.values()) if (String(p.ac?.t || p.fr24?.type || "").trim().toUpperCase() === type) p.applyLivery(p.ac);
});
const aircraftRegistry = new AircraftRegistry();
window.__fleet = fleet; // handy for debugging in the browser console
window.__camera = camera; window.__controls = controls; window.__scene = scene; window.__renderer = renderer;

// ---------------- camera moves ----------------
let tween = null;
function flyTo(target, offset, ms = 1700) {
  // Tall phone screens: come in a little closer so the airport fills more of the view.
  if (window.innerWidth / window.innerHeight < 0.8 && offset.length() > 2000) offset = offset.clone().multiplyScalar(0.72);
  const fromPos = camera.position.clone();
  const fromTgt = controls.target.clone();
  const toTgt = target.clone();
  const toPos = target.clone().add(offset);
  if (reduceMotion) {
    camera.position.copy(toPos);
    controls.target.copy(toTgt);
    controls.update();
    tween = null;
    return;
  }
  tween = { t0: performance.now(), ms, fromPos, fromTgt, toPos, toTgt };
}
function stepTween(now) {
  if (!tween) return;
  let k = Math.min(1, (now - tween.t0) / tween.ms);
  const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
  controls.target.lerpVectors(tween.fromTgt, tween.toTgt, e);
  if (k >= 1) tween = null;
}

let VIEWS = {};
function setupViews(info) {
  const r27 = info.runways["09/27"];
  const r14 = info.runways["14/32"];
  const t2 = info.places.T2 || new THREE.Vector3();
  const t1 = info.places.T1 || new THREE.Vector3();
  VIEWS = {
    // Phones open close enough to see the planes at Terminal 2; bigger screens show it all.
    home: () => (phoneLayout.matches ? flyTo(t2.clone().setY(10), new THREE.Vector3(-760, 900, 1180)) : VIEWS.overview()),
    overview: () => flyTo(new THREE.Vector3(-300, 0, 200), new THREE.Vector3(-4300, 1800, 4700)),
    t2: () => flyTo(t2.clone().setY(10), new THREE.Vector3(-520, 380, 640)),
    t1: () => flyTo(t1.clone().setY(8), new THREE.Vector3(420, 300, 520)),
    runway: () => {
      // stand just past the 27 threshold, low, looking down the runway to the west
      const tgt = r27.mid.clone().setY(10);
      const off = r27.dir.clone().multiplyScalar(r27.len * 0.62).add(new THREE.Vector3(0, 70, 0)).add(new THREE.Vector3(r27.dir.z, 0, -r27.dir.x).multiplyScalar(-120));
      flyTo(tgt, off);
    },
    crossing: () => {
      const tgt = r14.mid.clone().setY(5);
      flyTo(tgt, new THREE.Vector3(900, 750, 1300));
    },
    juhu: () => flyTo(new THREE.Vector3(-3640, 5, -1000), new THREE.Vector3(-890, 540, 810)),
    coast: () => flyTo(new THREE.Vector3(-2900, 8, 0), new THREE.Vector3(-3100, 410, 100)),
    highway: () => flyTo(new THREE.Vector3(-2250, 3, -365), new THREE.Vector3(-160, 125, 250)),
    mithi: () => flyTo(new THREE.Vector3(1060, 5, 690), new THREE.Vector3(240, 300, 510)),
    maintenance: () => flyTo(new THREE.Vector3(-47, 4, 313), new THREE.Vector3(120, 66, -80)),
    canopy: () => flyTo(new THREE.Vector3(700, 23, -1270), new THREE.Vector3(208, 95, -260)),
    apron: () => flyTo(t2.clone().setY(9), new THREE.Vector3(-260, 230, 360)),
    approach: () => {
      const tgt = r27.a.clone().setY(8);
      const off = r27.dir.clone().multiplyScalar(-r27.len * 0.28).add(new THREE.Vector3(460, 720, 560));
      flyTo(tgt, off);
    },
    spotting: () => {
      const tgt = r27.mid.clone().setY(32);
      const side = new THREE.Vector3(r27.dir.z, 0, -r27.dir.x).normalize();
      flyTo(tgt, side.multiplyScalar(620).add(r27.dir.clone().multiplyScalar(-180)).add(new THREE.Vector3(0, 260, 0)));
    },
    tower: () => {
      const tgt = (info.places.tower || t2).clone().setY(45);
      flyTo(tgt, new THREE.Vector3(180, 130, 220));
    },
  };
}

// ---------------- labels ----------------
const labelLayer = $("#labels");
const labelEls = new Map();
function labelFor(hex) {
  let el = labelEls.get(hex);
  if (!el) {
    el = document.createElement("button");
    el.className = "label";
    el.type = "button";
    el.addEventListener("click", (e) => { e.stopPropagation(); select(hex, true); });
    labelLayer.appendChild(el);
    labelEls.set(hex, el);
  }
  return el;
}
const v3 = new THREE.Vector3();
// The panels on screen, re-measured a few times a second, so labels can keep clear of them.
let panelRects = [], panelsAt = 0;
function measurePanels(now) {
  if (now - panelsAt < 250) return;
  panelsAt = now; panelRects = [];
  for (const q of [".brand", ".dock", ".views", ".tools", ".camctl", "#panel", "#card"]) {
    const el = document.querySelector(q);
    if (el?.offsetWidth) panelRects.push({ q, r: el.getBoundingClientRect() });
  }
}
function updateLabels() {
  measurePanels(performance.now());
  const w = window.innerWidth, h = window.innerHeight;
  const placed = []; // labels on screen this frame, for the overlap check
  for (const [hex, el] of labelEls) if (!fleet.planes.has(hex)) { el.remove(); labelEls.delete(hex); }
  for (const p of fleet.planes.values()) {
    const el = labelFor(p.hex);
    const show = p.shown !== false && p.group.visible && !seat.on && !director.on && (state.labels || p.hex === state.selected);
    v3.copy(p.pos);
    v3.y += ((p.height || 12) + 3) * p.group.scale.y;
    v3.project(camera);
    const dist = camera.position.distanceTo(p.pos);
    if (!show || v3.z > 1 || v3.z < -1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1 || dist > 70000) {
      el.style.display = "none";
      continue;
    }
    el.style.display = "";
    let x = (v3.x * 0.5 + 0.5) * w; const y = (-v3.y * 0.5 + 0.5) * h;
    const rank = p.hex === state.selected ? 0 : (!p.onGround || p.mover?.done === false || (p.ac?.gs ?? 0) > 3) ? 1 : 2;
    el.style.zIndex = String(100000 - Math.round(dist / 10));
    const ac = p.ac || {};
    const remembered = aircraftRegistry.get(ac.hex);
    const name = ac.flight ? flightLabel(p) : ac.r || remembered?.registration || ac.hex;
    // parked planes: just the flight number, unless it's the one you picked
    const resting = p.onGround && rank === 2;
    const txt = resting ? name : `${name}<small>${t(altText(p) || "")}</small>`;
    if (el._txt !== txt) { el.innerHTML = txt; el._txt = txt; }
    el.classList.toggle("sel", p.hex === state.selected);
    el.classList.toggle("far", dist > 20000 && p.hex !== state.selected);
    el.style.setProperty("--c", p.color);
    if (el._w === undefined || el._wTxt !== el._txt) { el._w = el.offsetWidth || 120; el._h = el.offsetHeight || 24; el._wTxt = el._txt; }
    // keep the whole label on screen, or drop it once its plane has left the view
    if (x < -8 || x > w + 8) { el.style.display = "none"; continue; }
    let right = w - 6;
    for (const { q, r } of panelRects) if (q === ".camctl" && r.left > w / 2 && y > r.top - 4 && y - el._h < r.bottom + 4) right = r.left - 6;
    if (x > right + 24 && right < w - 6 && rank) { el.style.display = "none"; continue; } // its plane is behind the buttons
    x = Math.min(Math.max(x, el._w / 2 + 6), right - el._w / 2);
    const l = x - el._w / 2, rt = x + el._w / 2, tp = y - el._h;
    if (rank && panelRects.some(({ r }) => l < r.right && rt > r.left && tp < r.bottom && y > r.top)) { el.style.display = "none"; continue; }
    placed.push({ el, x, y, rank, dist });
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }
  // When labels overlap, keep the most useful one: the selected plane, then
  // moving planes, then parked ones, nearest first. The rest hide until there's room.
  placed.sort((a, b) => a.rank - b.rank || a.dist - b.dist);
  const kept = [];
  for (const L of placed) {
    const r = { l: L.x - L.el._w / 2, r: L.x + L.el._w / 2, t: L.y - L.el._h, b: L.y };
    const clash = L.rank > 0 && kept.some((k) => r.l < k.r + 2 && r.r > k.l - 2 && r.t < k.b + 2 && r.b > k.t - 2);
    if (clash) { L.el.style.display = "none"; continue; }
    kept.push(r);
  }
}

function altText(p) {
  const ac = p.ac || {};
  if (p.departing && p.mover) {
    const ph = p.mover?.phase;
    if (ph === "climb") return `${Math.max(0, Math.round((p.pos.y - 25) / 0.3048 / 50) * 50)} ft · est.`;
    return { pushback: "pushing back · est.", taxi: "taxiing to runway · est.", lineup: "lining up · est.", takeoff: "take-off roll · est." }[ph] || "departing · est.";
  }
  if (p.scheduled) return p.pushbackWaitReason === "turnaround incomplete" ? "at gate" : p.pushbackWaitReason ? "at gate · waiting" : "at gate";
  if (p.mover) return { approach: "landing · est.", rollout: "landing · est.", taxi: "taxiing · est.", parked: p.plan?.gate?.term === "GA" ? "by the hangars" : "at gate" }[p.mover.phase];
  if (p.onGround) {
    const positionAge = p.fix ? Date.now() - p.fix.t : 0;
    if (positionAge > GROUND_POSITION_STALE_MS) return "last seen · stale";
    return (ac.gs ?? 0) > 3 ? "taxiing" : "parked";
  }
  const ft = typeof ac.alt_baro === "number" ? ac.alt_baro : ac.alt_geom;
  if (ft == null) return "";
  return ft >= 10000 ? `FL${Math.round(ft / 100)}` : `${Math.round(ft / 50) * 50} ft`;
}

// ---------------- selection & details ----------------
const card = $("#card");
const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: 0x1b1b1b, transparent: true, opacity: 0.55, depthWrite: false }));
ring.rotation.x = -Math.PI / 2;
ring.visible = false;
scene.add(ring);
const dropGeo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0], 3));
const drop = new THREE.Line(dropGeo, new THREE.LineDashedMaterial({ color: 0x333333, dashSize: 12, gapSize: 10, transparent: true, opacity: 0.6 }));
drop.visible = false;
drop.frustumCulled = false;
scene.add(drop);

function select(hex, fly) {
  state.selected = hex;
  const p = fleet.planes.get(hex);
  if (!p) return closeCard();
  card.hidden = false;
  setMore(false);
  renderCard();
  if (fly) {
    // small jets and turboprops get a closer camera, so they don't look like specks
    const scale = Math.max(0.5, p.size);
    let off;
    if (p.onGround) {
      off = new THREE.Vector3(-Math.cos(p.heading), 0, Math.sin(p.heading)).multiplyScalar(180 * scale).add(new THREE.Vector3(0, 90 * scale, 0));
    } else {
      // stand on the far side of the plane, looking back at it with the airport behind
      const away = new THREE.Vector3(p.pos.x - BOM.x, 0, p.pos.z - BOM.z);
      if (away.length() < 500) away.set(-Math.cos(p.heading), 0, Math.sin(p.heading));
      away.normalize();
      const d = 380 * scale;
      off = away.multiplyScalar(d).add(new THREE.Vector3(0, d * 0.45, 0));
    }
    flyTo(p.pos.clone(), off, 1500);
    state.follow = hex;
    $("#btn-follow").classList.add("on");
  }
  lookupRoute(p.ac && p.ac.flight).then(renderCard);
  renderList();
}

// ---------- "alert me when it lands" ----------
// Watches are kept in the browser, so a reload keeps them. Each is a flight
// number; we tell the visitor when that flight lands and when it reaches a gate.
const watches = new Map(Object.entries(JSON.parse(localStorage.getItem("tinybom-watch") || "{}")));
const saveWatches = () => localStorage.setItem("tinybom-watch", JSON.stringify(Object.fromEntries(watches)));
function watchKeyFor(p) {
  return p.board?.flightRecord?.num || p.boardFlight?.num || (p.ac?.flight || "").trim() || null;
}
function toggleWatch(key, label) {
  if (!key) return;
  if (watches.has(key)) { watches.delete(key); toast(t("Alert cancelled for {f}.", { f: label })); }
  else {
    watches.set(key, { label, air: false, landed: false, added: Date.now() });
    toast(t("We'll tell you when {f} lands. Keep this tab open.", { f: label }));
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  }
  saveWatches(); renderCard(); if (state.tab === "board") renderList();
}
function announce(msg) {
  toast(msg);
  try { if ("Notification" in window && Notification.permission === "granted" && document.hidden) new Notification("Tiny BOM", { body: msg }); } catch {}
  // a short two-note chime, gentle enough not to startle anyone
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [660, 880].forEach((hz, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = hz; g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.25);
      g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + i * 0.25 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.25 + 0.6);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + i * 0.25); o.stop(ctx.currentTime + i * 0.25 + 0.7);
    });
  } catch {}
}
function checkWatches() {
  if (!watches.size) return;
  const now = Date.now();
  let changed = false;
  for (const [key, w] of watches) {
    const f = (state.boardList || []).find((x) => x.dir === "arr" && (x.num === key || x.cs === key || x.label === key));
    let p = f ? planeForBoard(f) : null;
    if (!p) for (const q of fleet.planes.values()) if ((q.ac?.flight || "").trim() === key) { p = q; break; }
    if (p && !p.onGround) w.air = true;
    const boardSaysLanded = f && boardNote(f, now, p).text === "Landed";
    const atGate = p && ((p.mover?.done && p.plan?.gate) || (p.scheduled && !p.departing));
    if (!w.landed && (boardSaysLanded || (p && p.onGround && (w.air || p.landedHere)))) {
      w.landed = true; changed = true;
      announce(t("{f} has landed at Mumbai.", { f: w.label }));
    }
    if (w.landed && atGate) {
      announce(t("{f} has reached its gate.", { f: w.label }));
      watches.delete(key); changed = true;
    } else if (now - w.added > 12 * 3600e3) { watches.delete(key); changed = true; }
  }
  if (changed) { saveWatches(); renderCard(); }
}
setInterval(checkWatches, 5000);

// ---------- "Today at Mumbai", from the airport board ----------
const BIG = [[/A380/, 100, "Airbus A380"], [/747/, 90, "Boeing 747"], [/777/, 80, "Boeing 777"], [/A350/, 76, "Airbus A350"], [/787/, 70, "Boeing 787"], [/A340/, 68, "Airbus A340"], [/A330/, 65, "Airbus A330"], [/767/, 60, "Boeing 767"], [/A321/, 40, "Airbus A321"], [/737/, 35, "Boeing 737"], [/A320/, 34, "Airbus A320"], [/A319/, 30, "Airbus A319"], [/Embraer|E1\d\d/, 22, "Embraer"], [/ATR/, 15, "ATR"]];
function sizeOf(model) { for (const [re, n] of BIG) if (re.test(model || "")) return n; return 0; }
function kmBetween(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180, a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
function todaySummary(now) {
  const list = state.boardList || [];
  if (!list.length) return "";
  const dayStart = now - ((now + 19800e3) % 86400e3); // midnight in Mumbai
  const today = list.filter((f) => f.time >= dayStart && f.time < dayStart + 86400e3 && !/cancel/i.test(f.status || ""));
  if (!today.length) return "";
  const done = (f) => f.time <= now;
  const arr = today.filter((f) => f.dir === "arr" && done(f)).length, dep = today.filter((f) => f.dir === "dep" && done(f)).length;
  const since = Math.max(dayStart, Math.min(...list.map((f) => f.time || Infinity)));
  const byAl = {};
  for (const f of today) if (f.airline) byAl[f.airline] = (byAl[f.airline] || 0) + 1;
  const top = Object.entries(byAl).sort((a, b) => b[1] - a[1])[0];
  const big = today.reduce((m, f) => (sizeOf(f.model) > sizeOf(m?.model) ? f : m), null);
  const far = today.reduce((m, f) => {
    const k = f.ap?.lat != null ? kmBetween(19.0887, 72.8679, f.ap.lat, f.ap.lon) : 0;
    return k > (m?.k || 0) ? { f, k } : m;
  }, null);
  const esc = (x) => String(x ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const city = (f) => esc(cityIn(getLang(), f.ap?.name || f.ap?.iata || ""));
  const where = (f) => t(f.dir === "arr" ? "from {c}" : "to {c}", { c: city(f) });
  const rows = [
    [t("Landed so far"), `${arr}`], [t("Taken off so far"), `${dep}`],
    top ? [t("Busiest airline"), `${esc(top[0])} · ${top[1]} ${t("flights")}`] : null,
    big && sizeOf(big.model) >= 60 ? [t("Biggest plane"), `${esc(big.model)} · ${esc(big.label)} ${where(big)}`] : null,
    far ? [t("Furthest flight"), `${esc(far.f.label)} ${where(far.f)} · ${Math.round(far.k).toLocaleString("en-IN")} ${t("km")}`] : null,
  ].filter(Boolean);
  const note = since > dayStart ? ` <span>${t("since {t}", { t: hmIST(since) })}</span>` : "";
  return `<li class="today"><h3>${t("Today at Mumbai")}${note}</h3><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></li>`;
}

// ---------- route line: which way the other end of the flight lies ----------
const routeGeo = new THREE.BufferGeometry();
routeGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(41 * 3), 3));
const routeLine = new THREE.Line(routeGeo, new THREE.LineDashedMaterial({ color: 0x222831, dashSize: 600, gapSize: 400, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
routeLine.frustumCulled = false; routeLine.visible = false; routeLine.renderOrder = 3;
scene.add(routeLine);
const routeTag = document.createElement("div");
routeTag.className = "route-tag"; routeTag.hidden = true;
document.body.appendChild(routeTag);
const routeEnd = new THREE.Vector3(), routeDir = new THREE.Vector3();
let routeHex = null;
const mapEnd = (a) => a?.icao_code === "VABB" ? { code: "BOM", ll: BOM_LL, city: "Mumbai" }
    : a?.latitude != null && a.longitude != null ? { code: String(a.iata_code || a.icao_code || "").slice(0, 4), ll: [+a.latitude, +a.longitude], city: tidyCity(a.municipality || a.name || a.iata_code || "") } : null;
// The map on the card: the whole flight, with the plane where it is now.
const routeMap = createRouteMap($("#c-map canvas"));
function showRouteMap(p, route) {
  const box = $("#c-map");
  const from = mapEnd(route?.origin), to = mapEnd(route?.destination), km = from && to ? gcKm(from.ll, to.ll) : 0;
  box.hidden = !(km > 20);
  if (box.hidden) return;
  // how much of it is behind us
  const here = [BOM_LL[0] - p.pos.z / 110650, BOM_LL[1] + p.pos.x / 105250], gone = gcKm(from.ll, here), left = gcKm(here, to.ll);
  const canvas = $("#c-map canvas");
  canvas.setAttribute("aria-label", `${t("from {c}", { c: city(from.city) })}, ${t("to {c}", { c: city(to.city) })}`);
  $("#c-map figcaption").textContent = `${Math.round(km).toLocaleString("en-IN")} ${t("km")} · ${t("shortest path, not the exact route")}`;
  routeMap.show(from, to, p.onGround && gone < 8 ? 0 : p.onGround && left < 8 ? 1 : gone / Math.max(1, gone + left));
}
function showRouteLine(p, route) {
  const other = route && (route.origin?.icao_code === "VABB" ? route.destination : route.origin);
  if (!other || other.latitude == null || other.icao_code === "VABB") { routeLine.visible = false; routeTag.hidden = true; routeHex = null; return; }
  const lat1 = 19.0887 * Math.PI / 180, lat2 = other.latitude * Math.PI / 180, dl = (other.longitude - 72.8679) * Math.PI / 180;
  const brg = Math.atan2(Math.sin(dl) * Math.cos(lat2), Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dl));
  routeDir.set(Math.sin(brg), 0, -Math.cos(brg));
  routeLine.material.color.set(p.color || "#222831");
  routeHex = p.hex;
  const km = Math.round(kmBetween(19.0887, 72.8679, other.latitude, other.longitude));
  const name = other.municipality || other.name || other.iata_code || other.icao_code;
  const inbound = route.destination?.icao_code === "VABB";
  routeTag.textContent = `${t(inbound ? "from {c}" : "to {c}", { c: city(name) })} · ${km.toLocaleString("en-IN")} ${t("km")}`;
  routeTag.hidden = false;
}
// Each frame: a dashed arc from the selected plane towards the far end of its
// flight, sized to the view so it stays on screen whether zoomed in or out.
const rtV = new THREE.Vector3();
function placeRouteTag() {
  const p = routeHex && fleet.planes.get(routeHex);
  if (!p || card.hidden) { routeLine.visible = false; routeTag.hidden = true; return; }
  const L = THREE.MathUtils.clamp(camera.position.distanceTo(controls.target) * 0.6, 600, 30000);
  const arr = routeGeo.attributes.position.array;
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    arr[i * 3] = p.pos.x + routeDir.x * L * u;
    arr[i * 3 + 1] = p.pos.y + 3 + Math.sin(Math.PI * u * 0.85) * L * 0.12;
    arr[i * 3 + 2] = p.pos.z + routeDir.z * L * u;
  }
  routeGeo.attributes.position.needsUpdate = true;
  routeLine.computeLineDistances();
  routeLine.material.dashSize = L / 40; routeLine.material.gapSize = L / 60;
  routeLine.visible = true;
  // the tag sits along the line, at the furthest point still on screen (the
  // view often looks along the line, as when following an arriving plane)
  let off = true;
  for (const i of [40, 30, 20, 12, 6]) {
    routeEnd.set(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]);
    rtV.copy(routeEnd).project(camera);
    off = rtV.z > 1 || Math.abs(rtV.x) > 0.92 || Math.abs(rtV.y) > 0.92;
    if (!off) break;
  }
  routeTag.style.visibility = off ? "hidden" : "visible";
  if (!off) routeTag.style.transform = `translate(${((rtV.x + 1) / 2) * innerWidth}px, ${((1 - rtV.y) / 2) * innerHeight}px) translate(-50%, -120%)`;
}

function closeCard() {
  state.selected = null;
  state.follow = null;
  card.hidden = true;
  ring.visible = drop.visible = false;
  routeLine.visible = false; routeTag.hidden = true; routeHex = null;
  $("#btn-follow").classList.remove("on");
  renderList();
}

function kmFromBom(p) {
  return Math.hypot(p.pos.x - BOM.x, p.pos.z - BOM.z) / 1000;
}

// The free route database maps flight numbers to routes, and airlines reuse
// numbers, so a route can be stale. Only believe it when it fits what the
// plane is actually doing over Mumbai.
const BOM_LL = [19.0887, 72.8679];
function gcKm(a, b) {
  const r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}
// how far a point is from the straight (great-circle) path between two airports
function offPathKm(o, d, p) {
  const R = 6371, r = Math.PI / 180;
  const brg = (a, b) => Math.atan2(Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r), Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r));
  const d13 = gcKm(o, p) / R;
  const xt = Math.abs(Math.asin(Math.sin(d13) * Math.sin(brg(o, p) - brg(o, d)))) * R;
  const along = Math.acos(Math.max(-1, Math.min(1, Math.cos(d13) / Math.cos(xt / R)))) * R;
  if (along > gcKm(o, d)) return Math.min(gcKm(o, p), gcKm(d, p));
  return xt;
}
// Mumbai's real arrivals/departures board (AeroDataBox, via /api/routes)
const MUMBAI = { icao_code: "VABB", iata_code: "BOM", municipality: "Mumbai", latitude: 19.0887, longitude: 72.8679 };
state.board = { byHex: new Map(), byReg: new Map(), byCs: new Map() };
// Gate positions the server has learned from parked planes (see api/_gatemap.js).
state.gateMap = {};
async function loadGateMap() {
  try { const d = await (await fetch("/api/gates")).json(); state.gateMap = d.gates || {}; state.parkedSpots = d.parked || {}; state.airlineSeen = d.airlines || null; } catch {}
}
state.parkedSpots = {};
function gateHint(...recs) {
  // Best: where a receiver last heard this very aircraft standing still, after
  // this arrival landed (so it's the stand it is on now).
  const arr = recs.find((f) => f?.dir === "arr") || recs[recs.length - 1];
  for (const f of recs) {
    const key = String(f?.reg || f?.hex || "").toUpperCase().replace(/[\s-]+/g, "");
    const s = key && state.parkedSpots[key];
    if (s && (!arr?.time || s.t > arr.time - 10 * 60e3)) { const w = toWorld(s.lat, s.lon); return { x: w.x, z: w.z, seen: true }; }
  }
  for (const f of recs) {
    if (!f?.gate) continue;
    const g = state.gateMap[`T${f.terminal || "?"}|${String(f.gate).toUpperCase()}`];
    if (g) { const w = toWorld(g.lat, g.lon); return { x: w.x, z: w.z, gate: f.gate }; }
  }
  return null;
}

// Airlines whose operations are suspended. Their timetable entries still
// appear on the airport's board as "Expected", so without this the site
// would park ghost planes for them. A real transponder still shows normally.
const SUSPENDED_AIRLINES = new Set(["SEJ"]); // SpiceJet
const SUSPENDED_IATA = { SEJ: "SG" };
function suspendedFlight(f) {
  const ids = [f.num, f.cs].map((x) => String(x || "").replace(/\s+/g, "").toUpperCase());
  for (const code of SUSPENDED_AIRLINES) {
    const iata = SUSPENDED_IATA[code];
    if (ids.some((x) => x.startsWith(code) || (iata && new RegExp("^" + iata + "\\d").test(x)))) return true;
  }
  return false;
}

// Automatic check: an airline is treated as not flying when at least two of
// its timetabled flights at Mumbai should have happened in the last day and
// none of its planes has been heard anywhere near Mumbai since before then.
// Needs a day of sightings first, so a new deployment never hides anyone.
const csCode = (f) => {
  for (const v of [f.cs, f.num]) {
    const m = /^([A-Z]{3})\d/.exec(String(v || "").replace(/\s+/g, "").toUpperCase());
    if (m) return m[1];
  }
  return null;
};
function autoSuspended(flights) {
  const s = state.airlineSeen, now = Date.now(), out = new Set();
  if (!s?.since || now - s.since < 26 * 3600e3) return out;
  const due = new Map();
  for (const f of flights) {
    const code = csCode(f), t = f.time;
    if (!code || !t || t > now - 3600e3 || t < now - 24 * 3600e3) continue;
    if (!due.has(code)) due.set(code, []);
    due.get(code).push(t);
  }
  for (const [code, times] of due) {
    if (times.length < 2) continue;
    const earliest = Math.min(...times);
    if (!(s.seen?.[code] > earliest - 3 * 3600e3)) out.add(code);
  }
  return out;
}

async function loadBoard() {
  try {
    const r = await fetch("/api/routes?v=4");
    const d = await r.json();
    state.boardQuota = d.quota || state.boardQuota || null;
    state.boardNote = d.note || null; state.boardEvery = d.every || 14400;
    const boardTab = $('.tabs button[data-tab="board"]');
    if (boardTab) boardTab.classList.toggle("warn", !!quotaWarning());
    if (d.flights) {
      const quiet = autoSuspended(d.flights);
      state.autoSuspended = [...quiet];
      d.flights = d.flights.filter((f) => !suspendedFlight(f) && !quiet.has(csCode(f)));
    }
    if (!d.flights?.length) { state.boardList ||= []; scheduleList(); return; }
    for (const f of d.flights) if (f.ap?.name) f.ap.name = tidyCity(f.ap.name);
    const byHex = new Map(), byReg = new Map(), byCs = new Map();
    const push = (m, k, f) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(f); };
    for (const f of d.flights || []) {
      push(byHex, normalizeAircraftIdentifier(f.hex).toLowerCase(), f);
      push(byReg, normalizeAircraftIdentifier(f.reg), f);
      push(byCs, normalizeAircraftIdentifier(f.cs), f);
      if (normalizeAircraftIdentifier(f.num) !== normalizeAircraftIdentifier(f.cs)) push(byCs, normalizeAircraftIdentifier(f.num), f);
    }
    state.board = { byHex, byReg, byCs };
    state.boardList = d.flights || [];
    observeBoard(state.boardList);
    state.boardFetchedAt = d.t || Date.now();
    state.boardSource = d.source || "AeroDataBox";
    syncScheduled();
    scheduleList(); drawMine();
  } catch {}
}
// ---- planes the board says have landed and are still at the gate ----
// Most aircraft switch their transponders off once parked, so receivers stop hearing them.
const BOARD_TYPES = [
  [/A320\s*NEO|A320N/i, "A20N"], [/A321\s*NEO|A321N/i, "A21N"], [/A320/i, "A320"], [/A321/i, "A321"], [/A319/i, "A319"],
  [/737 MAX 8|737-8 MAX|737 MAX/i, "B38M"], [/737/i, "B738"], [/777-300ER|777-300/i, "B77W"], [/777-200/i, "B772"], [/777/i, "B77W"],
  [/787-10/i, "B78X"], [/787-8/i, "B788"], [/787/i, "B789"], [/A350-1000/i, "A35K"], [/A350/i, "A359"], [/A380/i, "A388"],
  [/A330-200/i, "A332"], [/A330/i, "A333"], [/A340/i, "A346"], [/747-8/i, "B748"], [/747/i, "B744"], [/Embraer 17|E17/i, "E75L"],
  [/Embraer 19|E19/i, "E190"], [/ATR 72|ATR72/i, "AT76"], [/Q400|Dash 8/i, "DH8D"],
];
const boardType = (model) => (BOARD_TYPES.find(([re]) => re.test(model || "")) || [])[1];

// Keep all duplicate checks on the same identity rules. A live ADS-B message can
// omit its tail even though the browser registry or FR24 has already identified it.
function liveMatchesBoardRecord(record, plane) {
  const remembered = aircraftRegistry.get(plane.hex)?.registration;
  const fr24Identity = state.identityByHex?.get(String(plane.hex || "").toLowerCase());
  if (flightRecordMatchesLiveAircraft(record, plane, remembered || fr24Identity?.r || null)) return true;
  return !!guessFor(plane) && record.dir === "arr" && guessedKeys.get(plane.hex).key === arrivalKey(record);
}

// Landing planes linked to a board flight by elimination: hex -> { key, cs, record, at }.
// Shown with a question mark, and dropped as soon as a lookup gives the real answer.
const guessedKeys = new Map(), unnamedSince = new Map();
function guessFor(p) {
  const g = guessedKeys.get(p.hex);
  if (!g || p.scheduled || p.departing) return null;
  return g.cs === p.ac?.flight && !state.fr24.get(g.cs)?.flight ? g : null;
}
function refreshGuesses(now = Date.now()) {
  for (const [hex, g] of guessedKeys) {
    const p = fleet.planes.get(hex);
    if (now - g.at > 4 * 3600e3 || (p && !p.scheduled && !guessFor(p))) guessedKeys.delete(hex);
  }
  const planes = [], live = [...fleet.planes.values()].filter((p) => !p.scheduled);
  for (const p of live) {
    const cs = p.ac?.flight;
    if (!cs || p.onGround || p.departing || guessFor(p) || state.fr24.get(cs)?.flight || boardRoute(p) || kmFromBom(p) > 30 || classify(p) !== "arr") continue;
    // give the flight-number lookup a quarter of a minute to answer first
    const seen = unnamedSince.get(p.hex) || now; unnamedSince.set(p.hex, seen);
    const wait = landingMinutes(p) ?? 8, o = state.routes.get(cs)?.origin?.icao_code;
    planes.push({ id: p.hex, cs, reg: p.ac.r, type: p.ac.t, eta: now + wait * 60e3, origin: o && o !== "VABB" ? o : null, ready: now - seen > 15e3 });
  }
  if (!planes.length) return;
  const free = (state.boardList || []).filter((f) => f.dir === "arr" && Math.abs(f.time - now) < 45 * 60e3 && !f.runwayTime
    && !/cancel|divert|landed|arrived/i.test(f.status || "") && !arrivalsSeen.has(arrivalKey(f)) && !live.some((p) => liveMatchesBoardRecord(f, p)));
  const found = guessArrivals(planes, free.map((f) => ({ key: arrivalKey(f), num: f.num, reg: f.reg, type: boardType(f.model), time: f.time, origin: f.ap?.icao || null })));
  for (const [hex, key] of found) {
    const q = planes.find((x) => x.id === hex);
    if (!q.ready) continue;
    guessedKeys.set(hex, { key, cs: q.cs, record: free.find((f) => arrivalKey(f) === key), at: now });
    dropScheduledTwins(); scheduleList();
    if (state.selected === hex) renderCard();
  }
}

// A plane placed from the airport board is only a stand-in. As soon as the real
// aircraft is heard (same tail, transponder or flight-number alias), the stand-in
// goes, so the same flight never shows twice.
function dropScheduledTwins() {
  const live = [...fleet.planes.values()].filter((p) => !p.scheduled);
  if (!live.length) return;
  for (const [hex, p] of [...fleet.planes]) {
    if (!p.scheduled) continue;
    const recs = [p.board, p.arrival, p.nextDep].filter(Boolean);
    const twin = live.find((q) => recs.some((f) => liveMatchesBoardRecord(f, q)));
    if (!twin) continue;
    handOver(p, twin);
    fleet.airport?.release(hex); fleet.remove(hex);
    if (state.selected === hex) select(twin.hex);
    if (state.follow === hex) state.follow = twin.hex;
  }
}

// The real aircraft has switched its transponder on. If it is on the ground
// close to where we drew the stand-in, glide it over from there instead of
// letting one plane vanish and another pop up.
function handOver(standIn, live) {
  if (!live?.onGround || !standIn.pos || !live.pos) return;
  const dx = standIn.pos.x - live.pos.x, dz = standIn.pos.z - live.pos.z;
  if (Math.hypot(dx, dz) > 900) return;
  live.offset.x += dx; live.offset.z += dz;
  live.handoffUntil = Date.now() + 6000;
}

// ---- FlightAware check on departures that are about to go ----
// The board is only re-read every few hours and can miss late delays, so for a
// parked plane whose departure is near we ask FlightAware (via /api/flightaware)
// for the latest estimated pushback. Answers are kept here by flight number.
const faInfo = new Map(); // ident -> answer
const faAskedAt = new Map(); // ident -> when we last asked
const faIdent = (d) => normalizeAircraftIdentifier(d?.cs || d?.num);
function withFlightAware(d) {
  const fa = d && faInfo.get(faIdent(d));
  if (!fa?.found) return d;
  const out = { ...d, faCheckedAt: fa.checkedAt, faStatus: fa.status };
  if (fa.cancelled) out.status = "Cancelled";
  else if (fa.actualOff) out.runwayTime = fa.actualOff;
  else if (fa.actualOut) { out.pushbackAt = fa.actualOut; out.faConfirmed = true; }
  else if (fa.estimatedOut) {
    out.pushbackAt = fa.estimatedOut;
    out.time = fa.estimatedOff || out.time;
    out.faConfirmed = Date.now() - fa.checkedAt < 20 * 60e3;
  }
  return out;
}
let faOff = false; // set once the server says no key is configured
function askFlightAware(deps) {
  if (faOff) return;
  const now = Date.now();
  const due = deps
    .filter((d) => d.pushbackAt && now >= d.pushbackAt - 45 * 60e3 && now <= d.pushbackAt + 3 * 3600e3)
    .filter((d) => { const id = faIdent(d); return id && !(now - (faAskedAt.get(id) || 0) < 15 * 60e3); })
    .sort((a, b) => a.pushbackAt - b.pushbackAt)
    .slice(0, 3);
  for (const d of due) {
    const id = faIdent(d);
    faAskedAt.set(id, now);
    fetch(`/api/flightaware?ident=${encodeURIComponent(id)}`)
      .then((r) => r.json())
      .then((a) => { if (a?.note === "no key") faOff = true; else if (a?.found) faInfo.set(id, a); })
      .catch(() => {});
  }
}

function syncScheduled() {
  const ap = fleet.airport;
  if (!ap) return;
  const now = Date.now();
  const list = state.boardList || [];
  const deps = list.filter((f) => f.dir === "dep" && !/cancelled|canceled|diverted/i.test(f.status || ""));
  const live = [...fleet.planes.values()].filter((p) => !p.scheduled);
  // Registration/hex link consecutive legs; callsign and FR24 flight aliases
  // prevent a second board-only stand-in for an aircraft already on the map.
  const heard = (f) => f && live.some((p) => liveMatchesBoardRecord(f, p));
  const want = new Map(); // aircraft that should remain parked at the gate
  const leave = new Map(); // aircraft whose listed pushback window has opened
  const claimed = new Set(); // departures already linked to an arrival
  const linkedDeps = []; // departures of planes we have parked, for the FlightAware check
  for (const f of list) {
    if (f.dir !== "arr" || !f.time) continue;
    const age = now - f.time;
    const air = lastAirborne(f);
    if (age > 8 * 3600e3 || !arrivalHasLanded(f, { now, heardAt: air?.t, heardAlt: air?.alt, boardReadAt: state.boardFetchedAt, coveredSince: airborneFrom })) continue;
    // Same tail first; failing that, the return leg numbered one away (LH 766 -> LH 767)
    // when the board doesn't say which aircraft flies that departure.
    let d = (f.reg || f.hex) && deps.find((x) => sameAircraftIdentity(f, x) && !claimed.has(x));
    if (!d) {
      d = deps.filter((x) => !claimed.has(x) && !(x.reg || x.hex) && pairedReturnLeg(f, x)).sort((a, b) => a.time - b.time)[0];
      if (d) d = { ...d, reg: d.reg || f.reg, hex: d.hex || f.hex, pairedGuess: true, _src: d };
    }
    if (d) claimed.add(d._src || d);
    if (d) { linkedDeps.push(d); d = withFlightAware(d); }
    const key = "sched-" + (f.reg || f.hex || f.label || f.cs || f.num);
    if (heard(f) || heard(d)) continue; // a receiver can hear it: the live plane wins
    if (tookOffAfter([f, d], f.time + 15 * 60e3)) continue; // heard flying again since landing: it has left

    const known = !!(f.reg || f.hex);
    const alreadyDeparted = d && (
      // a take-off time later than our board reading is only a forecast, which we can check for a known tail
      (d.runwayTime && d.runwayTime <= now && !(known && d.runwayTime > (state.boardFetchedAt || Infinity))) || /departed|en.?route/i.test(d.status || "")
    );
    if (alreadyDeparted) continue; // never replay an actual departure as a simulated pushback

    if (d && d.pushbackAt) {
      // The board's scheduled/revised departure time drives pushback. A runwayTime
      // is actual take-off data and must never be replayed as a new departure.
      const pushbackAt = d.pushbackAt;
      // The board is only re-read every few hours. If our copy is older than half
      // an hour before this pushback, a delay may not be in it, so the plane waits
      // at the gate until its real transponder shows it moving (then we hand over).
      // Only a board that says boarding / gate closed confirms the plane is about to go;
      // "check-in" or "expected" at departure time usually means a delay not yet posted.
      const confirmed = /boarding|gate.?closed/i.test(d.status || "") || d.faConfirmed;
      const lastRead = Math.max(state.boardFetchedAt || 0, d.faCheckedAt || 0);
      const boardOld = !confirmed || pushbackAt - lastRead > 30 * 60e3;
      if (now < pushbackAt) {
        want.set(key, { f, d }); // it is still waiting for its next flight, however long ago it landed
      } else if (boardOld) {
        if (now - pushbackAt < 3 * 3600e3) want.set(key, { f, d, holding: true });
      } else if (now - pushbackAt < 18 * 60e3) {
        leave.set(key, { f, d });
      }
      continue;
    }

    // If the board has no planned departure time, do not invent one. Known tails
    // can remain parked (night stop/maintenance); unidentifiable arrivals fade out.
    // One already on this page stays put: only a real take-off should make it go.
    if (!d && known && (age <= 3 * 3600e3 || fleet.planes.has(key))) want.set(key, { f, d: null });
  }
  // A real plane has pulled into a spot where we only guessed one: the guess moves elsewhere.
  for (const [hex, p] of [...fleet.planes]) {
    if (!p.scheduled || p.departing || !live.some((q) => standsOnSpot(q, p.pos))) continue;
    ap.release(hex); fleet.remove(hex);
  }
  askFlightAware(linkedDeps);
  const pushbackQueue = sortPushbackQueue([...leave.entries()].map(([hex, { d }]) => ({ hex, pushbackAt: d.pushbackAt, d })));
  for (const item of pushbackQueue) {
    const plane = fleet.planes.get(item.hex);
    if (!plane?.scheduled || plane.departing) continue;
    if (startDeparture(plane, item.d)) break;
  }
  for (const [hex, p] of fleet.planes) {
    if (!p.scheduled) continue;
    if (p.departing) {
      // the real aircraft switched its transponder on: hand over to it
      const real = live.find((q) => [p.board, p.arrival].some((f) => f && liveMatchesBoardRecord(f, q)));
      if (real) {
        handOver(p, real); fleet.remove(hex);
        if (state.selected === hex) select(real.hex);
        if (state.follow === hex) state.follow = real.hex;
      }
      continue;
    }
    if (want.has(hex)) {
      p.nextDep = want.get(hex).d || null;
      p.holdForLive = !!want.get(hex).holding;
      setPushbackWait(p, null);
      continue;
    }
    if (leave.has(hex)) {
      if (!p.pushbackWaitReason) setPushbackWait(p, "pushback queue");
      continue;
    }
    ap.release(hex); fleet.remove(hex); if (state.selected === hex) closeCard();
  }
  let n = [...fleet.planes.values()].filter((p) => p.scheduled).length;
  // Planes whose pushback window has opened are drawn too, so a page opened
  // just before departure still shows them at the gate and pushing back.
  for (const [key, { f, d }] of [...want, ...leave]) {
    if (fleet.planes.has(key) || n >= 60) continue;
    const t = boardType(f.model);
    const ac = { hex: key, flight: f.cs || f.num || undefined, r: f.reg || undefined, t, category: t ? undefined : "A3", alt_baro: "ground", gs: 0, intl: isForeign(f.ap?.icao), gateHint: gateHint(d, f) };
    if (fleet.addParked(ac)) {
      const p = fleet.planes.get(key);
      p.board = f;
      p.arrival = f;
      p.nextDep = d || null;
      p.holdForLive = !!want.get(key)?.holding;
      p.setShown?.(true);
      checkRegType(p);
      n++;
    }
  }
  scheduleList();
}
// The airport board's aircraft model is sometimes wrong (it listed SWISS's A330 HB-JHJ as
// an A340-600). When the board gives a registration, look the airframe up in the public
// aircraft database and use its real type. Results are remembered on this device.
const REGTYPE_KEY = "tinybom.regtypes.v1";
const regTypes = new Map(Object.entries((() => { try { return JSON.parse(localStorage.getItem(REGTYPE_KEY) || "{}"); } catch { return {}; } })()));
const regQueue = [];
let regBusy = 0;
function applyRealType(p, t) {
  if (!t || !p.ac || p.ac.t === t) return;
  p.ac = { ...p.ac, t, category: undefined };
  p.applyLivery(p.ac);
  if (state.selected === p.hex) renderCard();
}
function checkRegType(p) {
  const reg = (p.ac?.r || "").toUpperCase();
  if (!reg || !p.scheduled) return;
  if (regTypes.has(reg)) { applyRealType(p, regTypes.get(reg)); return; }
  if (!regQueue.includes(reg)) regQueue.push(reg);
  pumpRegTypes();
}
function pumpRegTypes() {
  while (regBusy < 2 && regQueue.length) {
    const reg = regQueue.shift();
    regBusy++;
    fetch(`https://api.adsbdb.com/v0/aircraft/${encodeURIComponent(reg)}`)
      .then((r) => (r.ok ? r.json() : r.status === 404 ? {} : null))
      .then((d) => {
        if (d == null) return; // network trouble: try again another time
        const t = d?.response?.aircraft?.icao_type || "";
        regTypes.set(reg, t);
        try { localStorage.setItem(REGTYPE_KEY, JSON.stringify(Object.fromEntries([...regTypes].slice(-800)))); } catch {}
        for (const q of fleet.planes.values()) if ((q.ac?.r || "").toUpperCase() === reg) applyRealType(q, t);
      })
      .catch(() => {})
      .finally(() => { regBusy--; setTimeout(pumpRegTypes, 250); });
  }
}

let lastPushbackStartedAt = 0;
function setPushbackWait(p, reason, blockedBy = null) {
  if (!reason) {
    p.pushbackWaitReason = null;
    p.pushbackWaitBlockedBy = null;
    p.pushbackWaitSince = null;
    return;
  }
  const blocker = blockedBy || null;
  if (p.pushbackWaitReason !== reason || p.pushbackWaitBlockedBy !== blocker) {
    p.pushbackWaitSince = Date.now();
  }
  p.pushbackWaitReason = reason;
  p.pushbackWaitBlockedBy = blocker;
}

function startDeparture(p, d) {
  const ap = fleet.airport;
  const gate = p.plan?.gate;
  if (!d || !d.pushbackAt || /cancelled|canceled|diverted/i.test(d.status || "")) return false;
  const clearance = evaluatePushbackClearance(
    { hex: p.hex, gate, ready: p.turnaround?.ready === true && standClear(p, airportInfo?.bridges) },
    [...fleet.planes.values()],
    lastPushbackStartedAt,
    Date.now(),
  );
  if (!clearance.allowed) {
    setPushbackWait(p, clearance.reason, clearance.blockedBy || null);
    return false;
  }
  const selectedRunway = ap.chooseDepartureRunway(d.runway, state.boardList || []);
  const plan = gate && selectedRunway && ap.planTaxiOut(gate, selectedRunway.name, selectedRunway.source);
  // No taxi route from this stand: keep it parked rather than making it vanish.
  if (!plan) { setPushbackWait(p, "no taxi route"); return false; }
  lastPushbackStartedAt = Date.now();
  setPushbackWait(p, null);
  p.departing = true; // only a listed departure with a clear pushback lane can start
  p.board = d;
  p.boardRunway = d.runway || null;
  p.ac = { ...p.ac, flight: d.cs || d.num || p.ac.flight };
  p.startEstimate(new Mover(plan));
  p.plan = plan;
  if (state.selected === p.hex) renderCard();
  return true;
}
setInterval(syncScheduled, 60 * 1000);

function boardRoute(p) {
  const ac = p.ac || {};
  if (p.scheduled && p.board && !p.nextUnknown) {
    const f = p.board, other = { icao_code: f.ap.icao, iata_code: f.ap.iata, municipality: f.ap.name, latitude: f.ap.lat, longitude: f.ap.lon };
    return { board: true, flightRecord: f, runway: f.runway || null, label: f.label, airline: { name: f.airline }, origin: f.dir === "arr" ? other : MUMBAI, destination: f.dir === "arr" ? MUMBAI : other };
  }
  const b = state.board;
  const remembered = aircraftRegistry.get(ac.hex);
  const identifiedAircraft = ac.r || remembered?.registration ? { ...ac, r: ac.r || remembered.registration } : ac;
  // Search all identity keys together. A callsign can match the inbound leg
  // while the registration matches the next outbound leg for the same airframe.
  const c = collectFlightMatches(b, identifiedAircraft);
  if (!c.length) return null;
  // What is the plane actually doing? The board lists an aircraft's flight in and its
  // next flight out, so a landing plane can match only its next departure (and vice
  // versa). Never show a route that contradicts what the plane is doing.
  const rate = ac.baro_rate ?? ac.geom_rate ?? 0;
  const alt = typeof ac.alt_baro === "number" ? ac.alt_baro : null;
  const km = kmFromBom(p);
  const landing = (p.mover && !p.departing) || p.landedHere ||
    (!p.onGround && ((km < 60 && rate < -200) || (km < 15 && alt != null && alt < 4000 && rate <= 200)));
  const leaving = (p.mover && p.departing) || (!p.onGround && km < 60 && rate > 200);
  const want = landing ? "arr" : leaving ? "dep" : null;
  let f;
  if (want) {
    f = c.find((x) => x.dir === want);
    if (!f) return null; // only the other leg is on the board: don't guess
  } else {
    f = c.find((x) => x.dir === "dep" && !/departed/i.test(x.status || "")) || c[0];
  }
  const other = { icao_code: f.ap.icao, iata_code: f.ap.iata, municipality: f.ap.name, latitude: f.ap.lat, longitude: f.ap.lon };
  return { board: true, flightRecord: f, runway: f.runway || null, label: f.label, airline: { name: f.airline }, origin: f.dir === "arr" ? other : MUMBAI, destination: f.dir === "arr" ? MUMBAI : other };
}

// Type and registration learned from Flightradar24 for airframes whose transponder
// doesn't broadcast them (new deliveries often aren't in the public databases yet).
state.identityByHex = new Map();
function fillIdentity(ac) {
  if (!ac || (ac.t && ac.r)) return ac;
  const k = state.identityByHex.get(String(ac.hex || "").toLowerCase());
  if (!k) return ac;
  return { ...ac, t: ac.t || k.t || undefined, r: ac.r || k.r || undefined, category: ac.t || !k.t ? ac.category : undefined };
}
// Flightradar24 answers for planes the board doesn't cover (via /api/fr24)
state.fr24 = window.__fr24 = new Map(); // call-sign -> answer (or null while waiting / not found)
let fr24Busy = false;
const fr24Queue = [];
function wantFr24(p) {
  const cs = p.ac?.flight;
  // the board covers the route, but ask anyway when the transponder doesn't say
  // what the aircraft is (the board's type can be stale after an aircraft swap)
  if (!cs || state.fr24.has(cs) || (boardRoute(p) && p.ac?.t)) return;
  // only planes that matter here: on the ground, or low and close
  const km = kmFromBom(p), alt = altFt(p.ac || {});
  if (!(p.onGround || p.mover || (km < 30 && alt < 15000))) return;
  state.fr24.set(cs, null);
  fr24Queue.push(cs);
  pumpFr24();
}
function pumpFr24() {
  if (fr24Busy || !fr24Queue.length) return;
  fr24Busy = true;
  const cs = fr24Queue.shift();
  fetch(`/api/fr24?cs=${encodeURIComponent(cs)}`)
    .then((r) => r.json())
    .then((d) => {
      if (!d.found) return;
      state.fr24.set(cs, d);
      if (d.hex && (d.type || d.reg)) state.identityByHex.set(d.hex, { t: d.type || null, r: d.reg || null });
      for (const p of fleet.planes.values()) if (p.ac?.flight === cs) {
        p.fr24 = d;
        const filled = fillIdentity(p.ac);
        if (filled !== p.ac) { p.ac = filled; }
        p.applyLivery(p.ac);
        if (state.selected === p.hex) renderCard();
      }
      scheduleList();
    })
    .catch(() => {})
    .finally(() => { fr24Busy = false; setTimeout(pumpFr24, 300); });
}
// the printed flight number, e.g. "AI 2618", even when the radio call-sign is "AIC3AM"
function flightLabel(p) {
  const ac = p.ac || {};
  if (!ac.flight) return null;
  const d = state.fr24.get(ac.flight);
  if (d?.flight) return d.flight.replace(/^([A-Z0-9]{2})(\d+[A-Z]?)$/, "$1 $2");
  const b = boardRoute(p);
  if (b?.label) return b.label;
  const g = guessFor(p);
  if (g?.record?.label) return `${g.record.label}?`; // our best guess: see refreshGuesses
  return prettyFlight(ac.flight);
}
const TWO_WORD = /^(New|Port|Kuala|Abu|Hong|Sao|São|San|Los|Ras|Al|Ho|Sharm|Addis|Dar|Kota|Bandar|Phnom|Siem|Cape)\s/;
function cityOf(ap) {
  if (!ap) return null;
  if (ap.icao === "VABB") return "Mumbai";
  if (AIRPORT_CITY[ap.icao]) return AIRPORT_CITY[ap.icao];
  for (const list of state.board.byCs.values()) for (const f of list) if (f.ap?.icao === ap.icao && f.ap.name) return f.ap.name;
  const n = (ap.name || "").trim();
  if (!n) return ap.iata || ap.icao;
  const w = n.split(/\s+/);
  return TWO_WORD.test(n) ? w.slice(0, 2).join(" ") : w[0];
}
function fr24Route(p) {
  const d = p.ac?.flight && state.fr24.get(p.ac.flight);
  if (!d || !d.orig || !d.dest) return null;
  if (p.fr24 !== d) { p.fr24 = d; p.applyLivery(p.ac); }
  const al = airlineFor(p.ac.flight);
  const ap = (a) => ({ icao_code: a.icao, iata_code: a.iata, municipality: cityOf(a) });
  return { fr24: true, airline: { name: al?.name || null }, origin: ap(d.orig), destination: ap(d.dest) };
}

// India's airports all have ICAO codes starting VA, VE, VI or VO
function isForeign(icao) { return !!icao && !/^V[AEIO]/.test(icao); }

// international flights use Terminal 2, even for IndiGo
fleet.isIntl = (p) => {
  const r = routeFor(p);
  if (!r) return false;
  const other = r.origin?.icao_code === "VABB" ? r.destination : r.origin;
  return isForeign(other?.icao_code);
};

function routeFor(p) {
  const ac = p.ac || {};
  if (p.scheduled && p.nextUnknown) return null; // leaving again, next flight not on the board
  const fromBoard = boardRoute(p);
  if (fromBoard) { if (!ac.t) wantFr24(p); return fromBoard; }
  const fromFr24 = fr24Route(p);
  if (fromFr24) return fromFr24;
  const g = guessFor(p)?.record;
  if (g?.ap) { wantFr24(p); return { board: true, guessed: true, flightRecord: g, runway: g.runway || null, label: g.label, airline: { name: g.airline }, origin: { icao_code: g.ap.icao, iata_code: g.ap.iata, municipality: g.ap.name, latitude: g.ap.lat, longitude: g.ap.lon }, destination: MUMBAI }; }
  wantFr24(p);
  const r = state.routes.get(ac.flight);
  if (!r || !r.origin || !r.destination) return null;
  const o = r.origin.icao_code, d = r.destination.icao_code;
  const alt = altFt(ac), rate = ac.baro_rate ?? ac.geom_rate ?? 0;
  const km = kmFromBom(p);
  const descendingIn = !p.onGround && km < 60 && alt < 12000 && rate < -300;
  const climbingOut = !p.onGround && km < 60 && alt < 15000 && rate > 300;
  const lowNear = !p.onGround && km < 30 && alt < 8000;
  if (d === "VABB") return climbingOut ? null : r;
  if (o === "VABB") return descendingIn ? null : r;
  // a route that doesn't touch Mumbai: only believable for a plane high up and on that path
  if (p.onGround || lowNear || descendingIn || climbingOut) return null;
  if (typeof ac.lat !== "number" || r.origin.latitude == null || r.destination.latitude == null) return null;
  const off = offPathKm([r.origin.latitude, r.origin.longitude], [r.destination.latitude, r.destination.longitude], [ac.lat, ac.lon]);
  return off < 120 ? r : null;
}

function place(ap) {
  if (!ap) return null;
  return { code: ap.iata_code || ap.icao_code, city: AIRPORT_CITY[ap.icao_code] || tidyCity(ap.municipality || ap.name), name: ap.name };
}

function renderCard() {
  const p = fleet.planes.get(state.selected);
  if (!p || card.hidden) return;
  const ac = p.ac || {};
  const aircraftRecord = aircraftRegistry.get(ac.hex);
  const registration = ac.r || aircraftRecord?.registration || null;
  const recentLegs = (aircraftRecord?.flights || []).slice(-4).map((leg) => leg.callsign).join(" → ");
  const al = airlineFor(ac.flight);
  const route = routeFor(p);
  let from = place(route?.origin), to = place(route?.destination);
  if (!route) {
    // route unknown or out of date: say what we can be sure of
    const k = classify(p);
    const here = { code: "BOM", city: "Mumbai" }, unk = { code: "?", city: "Not known" };
    if (p.departing) { from = here; to = unk; }
    else if (k === "arr" || (k === "ground" && p.landedHere) || p.mover) { from = unk; to = here; }
    else if (k === "dep") { from = here; to = unk; }
  }
  // Parked with a next flight on the board: show where it's going, not where it's been.
  const nd = p.scheduled && !p.departing && p.nextDep?.ap?.name ? p.nextDep : null;
  let came = "", shownRoute = route;
  if (nd) {
    const bits = [];
    if (from && from.code !== "BOM" && from.code !== "?") bits.push(t("Came from {c}", { c: city(from.city) }));
    if (nd.label && nd.label !== flightLabel(p)) bits.push(t("next flight {f}", { f: nd.label }));
    came = bits.join(" · ");
    from = { code: "BOM", city: "Mumbai" }; to = { code: nd.ap.iata || nd.ap.icao || "", city: nd.ap.name };
    shownRoute = { origin: { icao_code: "VABB" }, destination: { icao_code: nd.ap.icao, iata_code: nd.ap.iata, municipality: nd.ap.name, latitude: nd.ap.lat, longitude: nd.ap.lon } };
  }
  $("#c-flight").textContent = ac.flight ? flightLabel(p) : ac.r || t("Mystery aircraft");
  $("#c-airline").textContent = route?.airline?.name || state.routes.get(ac.flight)?.airline?.name || al?.name || (isHeli(ac) ? t("Helicopter") : ac.r ? `${t("Registration")} ${ac.r}` : t("Private or unlisted"));
  $("#card").style.setProperty("--c", p.color);
  const rt = $("#c-route");
  if (from && to) {
    rt.innerHTML = `<div><b>${from.code || "—"}</b><span>${t(city(from.city))}</span></div><i></i><div><b>${to.code || "—"}</b><span>${t(city(to.city))}</span></div>${came ? `<small>${came}</small>` : ""}`;
  } else {
    rt.innerHTML = `<div class="unknown">${ac.flight ? t("Route not published. It's keeping secrets.") : t("No flight number, so no route. Probably a local hop.")}</div>`;
  }
  $("#c-status").textContent = statusLine(p, route) + (guessFor(p) ? ` ${t("Probably {f}: our best guess from the airport board.", { f: guessFor(p).record.label })}` : "");
  showRouteLine(p, shownRoute);
  showRouteMap(p, shownRoute);
  const watchKey = watchKeyFor(p);
  const ab = $("#btn-alert");
  ab.hidden = !watchKey || (p.onGround && !p.mover) || classify(p) === "dep" || !!p.departing;
  ab.classList.toggle("on", !!(watchKey && watches.has(watchKey)));
  ab.textContent = watchKey && watches.has(watchKey) ? t("Alert on") : t("Alert");
  $("#btn-replay").hidden = !replayable(p);
  $("#btn-seat").hidden = !!p.heli;
  $("#btn-know").hidden = !!p.heli || !ac.t;
  if (!$("#btn-know").hidden && document.body.classList.contains("ready")) loadKnow().catch(() => {});
  const kt = p.mover ? p.mover.speed / 0.514444 : ac.gs ?? 0;
  const kmh = Math.round(kt * 1.852);
  const rate = p.mover ? null : ac.baro_rate ?? ac.geom_rate;
  const altNow = p.mover ? Math.max(0, Math.round((p.pos.y - 25) / 0.3048 / 50) * 50) : typeof ac.alt_baro === "number" ? ac.alt_baro : ac.alt_geom ?? 0;
  $("#c-grid").innerHTML = [
    ["Aircraft", typeName(ac.t)],
    ["Registration", registration || "—"],
    ["How we know", howWeKnow(p)],
    recentLegs && ["Recent flight legs", recentLegs],
    !(p.onGround && kt < 1) && ["Altitude", p.onGround ? t("On the ground") : `${altNow.toLocaleString("en-IN")} ${t("ft")}${p.mover ? ` (${t("est.")})` : ""}`],
    !(p.onGround && kt < 1) && ["Speed", `${kmh.toLocaleString("en-IN")} ${t("km/h")} (${Math.round(kt)} kt)${p.mover ? ` ${t("est.")}` : ""}`],
    ["Climb / descent", rate == null || p.onGround ? "—" : `${rate > 0 ? "▲" : rate < 0 ? "▼" : ""} ${Math.abs(rate).toLocaleString("en-IN")} ${t("ft/min")}`],
    ["Heading", ac.track != null ? `${Math.round(ac.track)}°` : "—"],
    ["From BOM", `${kmFromBom(p).toFixed(1)} ${t("km")}`],
    ["Squawk", ac.squawk || "—"],
  ].filter((row) => row && row[1] !== "—").map(([k, v]) => `<dt>${t(k)}</dt><dd>${v}</dd>`).join("");
}

// "2:05 pm", Mumbai time
const clock = (ms) => new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
const city = (name) => cityIn(getLang(), tidyCity(name));
const parkedSpot = (p) => t(p.plan?.gate?.term === "GA" ? "Parked by the hangars." : "At the gate.");

// One short line for the Details list: where this plane's position comes from.
function howWeKnow(p) {
  if (p.scheduled) return `${p.board?.time && !p.departing ? t("Airport board, landed {t}.", { t: clock(p.board.time) }) : t("Airport board.")} ${t("The exact gate is our guess.")}`;
  if (p.mover) return t("Our estimate: its signal has gone quiet");
  if (!p.fix) return t("Live signal");
  const s = Math.max(0, Math.round((Date.now() - p.fix.t) / 1000));
  return s < 60 ? t("Live signal") : t("Last heard {n} min ago", { n: Math.round(s / 60) });
}

// The sentence on a plane's card. Short and plain; the rest lives under Details.
function statusLine(p, route) {
  if(p.mover?.plan?.divert)return "Simulated diversion after two missed approaches.";
  if(p.mover?.plan?.attempts){
    if(p.mover.phase==="climb")return "Simulated go-around · "+(p.plan.reason==="occupied"?"Runway occupied":"Wake separation");
    if(p.mover.phase==="holding")return "Simulated missed approach · Circling back to final";
  }
  if(p.runwayHoldReason)return queueText(p,fleet.lastRunwayMovement);
  if (p.groundHoldReason) return t("Paused to let another plane pass.");
  if (!p.mover && !p.scheduled && p.onGround && p.fix && Date.now() - p.fix.t > GROUND_POSITION_STALE_MS) return t("On the ground. Its signal has gone quiet, so this is where we last saw it.");
  const v = { rw: p.plan?.runway ? t("runway {n}", { n: p.plan.runway }) : t("the runway") };
  if (p.departing && p.mover) {
    const due = p.board?.time && !p.nextUnknown;
    return t({
      pushback: due ? "Pushing back for its {t} departure." : "Pushing back.",
      taxi: "Taxiing out to {rw}.",
      lineup: "Lined up on {rw}, about to go.",
      takeoff: "Taking off from {rw}.",
      climb: "Climbing away. We wave it off at 5,000 ft.",
    }[p.mover.phase] || "Getting ready to leave.", { ...v, t: due ? clock(p.board.time) : "" });
  }
  if (p.scheduled) {
    const nd = p.nextDep, spot = parkedSpot(p);
    if (!nd?.time) return `${spot} ${t("No next flight listed yet.")}`;
    const w = { c: nd.ap?.name ? city(nd.ap.name) : t("its next stop"), t: clock(nd.time) };
    const say = p.holdForLive || nd.time < Date.now() - 60e3 ? "It was due to leave for {c} at {t}, so it may be running late."
      : p.pushbackWaitReason && p.pushbackWaitReason !== "turnaround incomplete" ? "Ready to leave for {c}, waiting for room to push back."
      : nd.pairedGuess ? "Probably leaves for {c} at {t}." : "Leaves for {c} at {t}.";
    return `${spot} ${t(say, w)}`;
  }
  if (p.mover) {
    if (p.mover.phase === "parked") return `${parkedSpot(p)} ${t("Welcome to Mumbai!")}`;
    return t({
      holding: "Circling once before landing on {rw}.",
      approach: "Coming in to land on {rw}.",
      rollout: "Just touched down on {rw}.",
      taxi: p.plan?.gate?.term === "GA" ? "Taxiing to the hangars." : "Taxiing to its gate.",
    }[p.mover.phase] || "On the ground", v);
  }
  const kind = classify(p);
  const km = kmFromBom(p);
  const ac = p.ac || {};
  if (p.onGround) return t((ac.gs ?? 0) > 3 ? "Taxiing around the airfield." : "Parked and resting.");
  const mins = ac.gs ? Math.max(1, Math.round((km / ((ac.gs * 1.852) / 60)))) : null;
  if (kind === "arr") return km < 12 ? t("On final approach. Wheels down soon.") : mins ? t("Inbound to Mumbai, about {n} min out.", { n: mins }) : t("Inbound to Mumbai.");
  if (kind === "dep") return t(km < 15 ? "Just took off from Mumbai." : "Climbing away from Mumbai.");
  return t(isHeli(ac) ? "Buzzing about the city." : "Passing overhead.");
}

// arrival / departure / other
function classify(p) {
  const ac = p.ac || {};
  if (p.mover?.phase==="climb" && p.mover.plan?.attempts)return p.mover.plan.divert?"other":"arr";
  if (p.mover && p.departing) return ["takeoff", "climb"].includes(p.mover.phase) ? "dep" : "ground";
  if (p.mover) return ["approach", "holding"].includes(p.mover.phase) ? "arr" : "ground";
  if (p.onGround) return "ground";
  const r = routeFor(p);
  if (r) {
    const o = r.origin.icao_code, d = r.destination.icao_code;
    if (d === "VABB") return "arr";
    if (o === "VABB") return "dep";
    return "other"; // genuinely passing over
  }
  const rate = ac.baro_rate ?? ac.geom_rate ?? 0;
  const km = kmFromBom(p);
  const alt = typeof ac.alt_baro === "number" ? ac.alt_baro : 99999;
  if (km < 40 && alt < 12000 && rate < -200) return "arr";
  if (km < 40 && alt < 15000 && rate > 200) return "dep";
  if (km < 15 && alt < 4000) return "arr"; // low and close: in the circuit for Mumbai
  return "other";
}

// ---------------- routes (adsbdb) ----------------
const routeQueue = [];
let routeBusy = 0;
const ROUTE_KEY = "tinybom.routes.v1";
try {
  const saved = JSON.parse(localStorage.getItem(ROUTE_KEY) || "{}");
  const now = Date.now();
  for (const [cs, v] of Object.entries(saved)) if (now - v.t < (v.r ? 12 : 1) * 3600e3) state.routes.set(cs, v.r);
} catch {}
function saveRoutes() {
  try {
    const o = {};
    const now = Date.now();
    for (const [cs, r] of state.routes) o[cs] = { r, t: now };
    localStorage.setItem(ROUTE_KEY, JSON.stringify(o));
  } catch {}
}
const routePromises = new Map();
function lookupRoute(cs) {
  if (!cs || !/^[A-Z]{3}\d/.test(cs)) return Promise.resolve(null);
  if (state.routes.has(cs)) return Promise.resolve(state.routes.get(cs));
  if (routePromises.has(cs)) return routePromises.get(cs);
  const pr = new Promise((resolve) => routeQueue.push({ cs, resolve }));
  routePromises.set(cs, pr);
  pumpRoutes();
  return pr;
}
function pumpRoutes() {
  while (routeBusy < 2 && routeQueue.length) {
    const { cs, resolve } = routeQueue.shift();
    routeBusy++;
    fetch(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cs)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.response?.flightroute || null)
      .catch(() => undefined)
      .then((route) => {
        if (route !== undefined) { state.routes.set(cs, route); saveRoutes(); }
        routePromises.delete(cs);
        resolve(route || null);
      })
      .finally(() => { routeBusy--; setTimeout(pumpRoutes, 250); pruneDepartures(); if (!state.tabChosen) autoTab(); scheduleList(); });
  }
}

// ---------------- arrivals / departures list ----------------
let listTimer = null;
function scheduleList() {
  if (listTimer) return;
  listTimer = setTimeout(() => { listTimer = null; renderList(); }, 400);
}
// ---- the airport's own board: next flights in and out, with delays ----
const hmIST = (ms) => new Date(ms).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" });
function boardRows(now = Date.now()) {
  return (state.boardList || [])
    .filter((f) => f.scheduledTime || f.time)
    .map((f) => ({ f, at: f.time || f.scheduledTime }))
    .filter((x) => x.at >= now - 15 * 60e3 && x.at <= now + 6 * 3600e3)
    .sort((a, b) => a.at - b.at)
    .slice(0, 14);
}
function boardNote(f, now = Date.now(), plane = null) {
  const st = String(f.status || "");
  if (plane && f.dir === "arr" && !plane.departing && plane.onGround && !/cancel/i.test(st)) return { text: "Landed", cls: "" };
  if (plane && f.dir === "arr" && !plane.departing && !plane.onGround) return { text: "Landing soon", cls: "ok" };
  if (plane && f.dir === "dep" && plane.departing && !plane.onGround) return { text: "Departed", cls: "" };
  if (/cancel/i.test(st)) return { text: "Cancelled", cls: "bad" };
  const late = f.scheduledTime && f.revisedTime ? Math.round((f.revisedTime - f.scheduledTime) / 60e3) : 0;
  if (f.dir === "arr" && (f.runwayTime || /arrived|landed/i.test(st))) return { text: "Landed", cls: "" };
  if (f.dir === "dep" && (f.runwayTime || /departed/i.test(st))) return { text: "Departed", cls: "" };
  if (/boarding/i.test(st)) return { text: "Boarding", cls: "ok" };
  if (/gate.?closed/i.test(st)) return { text: "Gate closed", cls: "ok" };
  if (late >= 10) return { text: `${late >= 90 ? `${Math.floor(late / 60)} h ${late % 60} min` : `${late} min`} late`, cls: "bad" };
  if (/delay/i.test(st)) return { text: "Delayed", cls: "bad" };
  // Only the timetable to go on: don't promise more than that.
  return { text: f.revisedTime ? "On time" : "Scheduled", cls: "" };
}
function planeForBoard(f, now = Date.now()) {
  // A plane parked here can also be down to come back later today. That later arrival
  // hasn't happened yet, so it must not be shown as landed or hidden from "Next to land".
  if (f.dir === "arr" && f.time > now + 45 * 60e3) return null;
  for (const p of fleet.planes.values()) {
    if (p.boardFlight === f || p.nextDep === f || p.board?.flightRecord === f) return p;
  }
  // Many crews use a different radio call-sign (AI 2478 flies as "AIC1LE"), so this
  // also compares the printed flight number and tail we looked up for the plane.
  for (const p of fleet.planes.values()) if (liveMatchesBoardRecord(f, p)) return p;
  return null;
}
// Arrivals already seen on final approach or landed. If the receivers lose the plane
// on the ground, it must not go back to being listed as still to come.
const arrivalsSeen = new Map();
const arrivalKey = (f) => `${f.num || f.cs || f.label}@${f.scheduledTime || f.time}`;
function noteArrivalsSeen(now = Date.now()) {
  refreshGuesses(now);
  for (const [k, at] of arrivalsSeen) if (now - at > 3 * 3600e3) arrivalsSeen.delete(k);
  for (const f of state.boardList || []) {
    if (f.dir !== "arr" || Math.abs(f.time - now) > 40 * 60e3 || arrivalsSeen.has(arrivalKey(f))) continue;
    const p = planeForBoard(f);
    if (p && !p.departing && (p.landedHere || (p.mover && !p.onGround) || (!p.onGround && kmFromBom(p) < 12 && (p.ac?.baro_rate ?? 0) < -200))) arrivalsSeen.set(arrivalKey(f), now);
  }
}
setInterval(noteArrivalsSeen, 5000);
// Only touch the list when its contents change, so a tap isn't lost to a redraw.
function setListHTML(ul, html) {
  if (ul._html === html) return;
  ul._html = html;
  ul.innerHTML = html;
}
// A note when the board's monthly allowance runs low or out (each read costs 2 units).
function quotaWarning() {
  const q = state.boardQuota;
  const renews = q?.resetAt ? new Date(q.resetAt).toLocaleDateString({ hi: "hi-IN-u-nu-latn", mr: "mr-IN-u-nu-latn" }[getLang()] || "en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" }) : null;
  const out = (q && q.remaining <= 1) || /allowance used up|HTTP 429/i.test(state.boardNote || "");
  if (out) return `${t("The airport board's free monthly allowance is used up, so arrival and departure times are our own guesses.")}${renews ? ` ${t("It renews on {d}.", { d: renews })}` : ""}`;
  if (q && q.remaining <= 40) return `${t("Heads-up: the airport board has about {n} reads left this month (one every {h} hours).", { n: Math.floor(q.remaining / 2), h: Math.round((state.boardEvery || 14400) / 3600) })}${renews ? ` ${t("It renews on {d}.", { d: renews })}` : ""}`;
  return null;
}
function renderBoard(ul) {
  const now = Date.now();
  const rows = boardRows(now).filter(({ f }) => matchesFlightSearch(state.search, f.label, f.num, f.cs, f.reg, f.ap?.municipalityName, f.ap?.name, f.ap?.iata, f.status));
  const warn = quotaWarning();
  const warnLi = warn ? `<li class="note">${warn}</li>` : "";
  if (!rows.length) {
    setListHTML(ul, warnLi + `<li class="empty">${state.boardList ? t("Nothing on the board for the next few hours.") : t("Reading the airport's board…")}</li>`);
    return;
  }
  const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const today = todaySummary(now);
  setListHTML(ul, today + rows.map(({ f, at }, i) => {
    const plane = planeForBoard(f);
    const note = boardNote(f, now, plane);
    const moved = f.scheduledTime && Math.abs(at - f.scheduledTime) >= 10 * 60e3;
    const where = f.ap?.municipalityName || f.ap?.name || f.ap?.iata || "";
    const onMap = !!plane;
    const key = f.num || f.cs || f.label;
    const bell = f.dir === "arr" && note.text !== "Landed" && note.text !== "Cancelled"
      ? `<button class="bell${watches.has(key) ? " on" : ""}" data-bell="${i}" aria-label="${t("Alert me when it lands")}" title="${t("Alert me when it lands")}">${watches.has(key) ? "🔔" : "🔕"}</button>` : "";
    return `<li class="brow-li">${bell}<button data-board="${i}" class="brow${onMap ? "" : " off"}" title="${t(onMap ? "Show this plane" : "Not on the map yet")}">
      <span class="bt">${moved ? `<s>${hmIST(f.scheduledTime)}</s>` : ""}${hmIST(at)}</span>
      <span class="bd" aria-label="${t(f.dir === "arr" ? "Arriving" : "Departing")}">${f.dir === "arr" ? "↘" : "↗"}</span>
      <span class="f">${esc(f.label || f.num || f.cs)}</span>
      <span class="w">${t(f.dir === "arr" ? "from {c}" : "to {c}", { c: where ? esc(city(where)) : "?" })}</span>
      <span class="bn ${note.cls}">${note.text.endsWith(" late") ? t("{d} late", { d: note.text.slice(0, -5).replace("min", t("min")).replace(" h ", ` ${t("h")} `) }) : t(note.text)}</span></button></li>`;
  }).join("") + recentReplays() + warnLi);
  replay.load();
  state.boardShown = rows.map((r) => r.f);
}

function formatGroundCountdown(seconds) {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return t("now");
  if (value < 60) return t("under 1 min");
  const minutes = Math.ceil(value / 60);
  if (minutes < 60) return `${minutes} ${t("min")}`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder ? `${hours} ${t("h")} ${remainder} ${t("min")}` : `${hours} ${t("h")}`;
}

function renderGroundTrafficPulse(summary) {
  return `<li class="ground-pulse" aria-label="${t("Planes moving on the ground")}">
    <div class="ground-pulse-heading"><strong>${t("Moving about")}</strong></div>
    <div class="ground-pulse-counts"><span><b>${summary.moving}</b> ${t("moving")}</span><span><b>${summary.holding}</b> ${t("waiting")}</span></div>
    <p class="ground-pulse-note">${t("Movements on the ground are our best estimate.")}</p>
  </li>`;
}

const SPOT_NAMES = { contact: "At a jet bridge", remote: "Away from the building", apron: "Private jets", stand: "Other" };
function renderStandAvailability(summary) {
  const kinds = new Map();
  for (const g of summary.groups) {
    const k = kinds.get(g.type) || { total: 0, available: 0 };
    k.total += g.total; k.available += g.available; kinds.set(g.type, k);
  }
  const rows = [...kinds].map(([type, k]) => `<div class="stand-availability-row">
      <span>${t(SPOT_NAMES[type] || type)}</span><strong>${t("{n} of {m}", { n: k.available, m: k.total })}</strong>
      <span class="stand-availability-track"><span style="width:${k.total ? Math.round(k.available / k.total * 100) : 0}%"></span></span>
    </div>`).join("");
  return `<li class="stand-availability" aria-label="${t("Free parking spots")}">
    <div class="stand-availability-heading"><strong>${t("Free parking spots")}</strong><b>${t("{n} of {m}", { n: summary.available, m: summary.total })}</b></div>
    <div class="stand-availability-grid">${rows}</div>
    <p class="ground-pulse-note">${t("On our model only, not the airport's own gate plan.")}</p>
  </li>`;
}

function renderGroundOperationFilters(planes) {
  const counts = Object.fromEntries(GROUND_OPERATION_FILTERS.map(({ id }) => [
    id,
    id === "all" ? planes.filter((plane) => plane?.onGround).length
      : planes.filter((plane) => matchesGroundOperationFilter(plane, id)).length,
  ]));
  return `<li class="ground-filters"><div role="group" aria-label="${t("Filter ground aircraft by operation")}">
    ${GROUND_OPERATION_FILTERS.map(({ id, label }) => `<button type="button" class="ground-filter-btn" data-ground-filter="${id}" aria-pressed="${String(state.groundFilter === id)}">${t(label)}<span>${counts[id]}</span></button>`).join("")}
  </div></li>`;
}

// Minutes until a plane on the map touches down, from its own distance and speed.
function landingMinutes(p) {
  if (p.onGround || p.departing || !(p.mover || (p.ac?.gs > 60 && p.ac?.baro_rate < -100))) return null;
  const km = Math.max(0, kmFromBom(p) - 1.5), kt = p.ac?.gs > 60 ? p.ac.gs : 140;
  return Math.max(1, Math.round(km / (((kt + 140) / 2) * 1.852 / 60))); // everyone slows to about 140 knots
}

// Arrivals tab: the next few from the airport board that aren't on the map yet.
function renderNextToLand(now = Date.now()) {
  state.nextShown = [];
  if (state.tab !== "arr") return "";
  const rows = (state.boardList || [])
    .filter((f) => f.dir === "arr" && f.time > now - 5 * 60e3 && f.time < now + 3 * 3600e3 && !f.runwayTime && !/cancel|divert|landed|arrived/i.test(f.status || ""))
    .filter((f) => matchesFlightSearch(state.search, f.label, f.num, f.cs, f.reg, f.airline, f.ap?.name, f.ap?.iata) && !arrivalsSeen.has(arrivalKey(f)) && !planeForBoard(f))
    .sort((a, b) => a.time - b.time).slice(0, 5);
  if (!rows.length) return "";
  state.nextShown = rows;
  const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  return `<li class="next-head">${t("Next to land")}</li>` + rows.map((f, i) => {
    // The board is only read every few hours, so give its time, not a countdown.
    const due = t(f.revisedTime ? "Expected {t}" : "Scheduled {t}", { t: clock(f.time) });
    return `<li><button data-next="${i}" class="next" style="--c:${airlineFor(f.cs || f.num)?.color || "#9a978f"}">
      <span class="dot"></span><span class="f">${esc(f.label || f.num || f.cs)}</span>
      <span class="w">${f.ap?.name ? t("from {c}", { c: esc(city(f.ap.name)) }) : esc(f.airline)}</span>
      <span class="a">${due}</span></button></li>`;
  }).join("");
}

function renderList() {
  const ul = $("#list");
  if (state.tab === "board") { placeTabInd(); renderBoard(ul); return; }
  const visible = visiblePlanes();
  const items = [];
  for (const p of visible) {
    const k = classify(p);
    if (k !== state.tab) continue;
    const ac = p.ac || {};
    const remembered = aircraftRegistry.get(ac.hex);
    const route = routeFor(p);
    if (!matchesFlightSearch(state.search, ac.flight, ac.r, remembered?.registration, ac.t, airlineFor(ac.flight)?.name, route?.origin?.municipality, route?.origin?.name, route?.destination?.municipality, route?.destination?.name, ac.hex)) continue;
    if (state.tab === "ground" && !matchesGroundOperationFilter(p, state.groundFilter)) continue;
    items.push(p);
  }
  items.sort((a, b) => kmFromBom(a) - kmFromBom(b));
  const traffic = summarizeTraffic(visible, classify);
  $("#count-arr").textContent = traffic.arr;
  $("#count-dep").textContent = traffic.dep;
  $("#count-ground").textContent = traffic.ground;
  $("#count-other").textContent = traffic.other;
  const groundFilters = state.tab === "ground" ? renderGroundOperationFilters(visible) : "";
  const groundPulse = state.tab === "ground" ? renderGroundTrafficPulse(summarizeGroundTraffic(visible)) : "";
  const standAvailability = state.tab === "ground"
    ? renderStandAvailability(summarizeStandAvailability(fleet.airport?.gates || []))
    : "";
  const groundIntro = groundFilters + groundPulse + standAvailability;
  const nextUp = renderNextToLand();
  placeTabInd();
  if (!items.length) {
    if (nextUp && state.search.trim()) { setListHTML(ul, nextUp); return; }
    if (state.search.trim()) { setListHTML(ul, groundIntro + `<li class="empty">${t("No flights match “{q}”. Try a flight number, registration, airline or destination.", { q: state.search.replace(/[&<>"]/g, "") })}</li>`); return; }
    if (state.tab === "ground" && state.groundFilter !== "all") {
      setListHTML(ul, groundIntro + `<li class="empty">${t("None right now.")}</li>`);
      return;
    }
    const msg = { arr: "Nobody within 10 km of landing right now. The sky is having a quiet moment.", dep: "No departures climbing out right now. We wave them off at 5,000 ft.", ground: "Nothing on the ground is broadcasting right now.", other: "No other aircraft are passing overhead right now." }[state.tab];
    setListHTML(ul, groundIntro + `<li class="empty">${state.lastOk ? t(msg) : t("Looking for planes…")}</li>` + nextUp);
    return;
  }
  setListHTML(ul, groundIntro + items.map((p) => {
    const ac = p.ac || {};
    const remembered = aircraftRegistry.get(ac.hex);
    const registration = ac.r || remembered?.registration || null;
    const r = routeFor(p);
    const inbound = state.tab === "arr" || r?.destination?.icao_code === "VABB";
    const other = inbound ? place(r?.origin) : place(r?.destination);
    const al = airlineFor(ac.flight);
    const whereBase = other ? t(inbound ? "from {c}" : "to {c}", { c: city(other.city) }) : (al?.name || typeName(ac.t));
    const where = registration ? `${whereBase} · ${registration}` : whereBase;
    const groundStatus = state.tab === "ground" ? describeGroundOperation(p) : null;
    const waitMeta = groundStatus?.waitSeconds != null ? ` · ~${groundStatus.waitSeconds}s` : "";
    const progressMeta = groundStatus?.progressPercent != null && groundStatus.kind === "servicing"
      ? ` · ${groundStatus.progressPercent}%`
      : "";
    const stageTimeMeta = groundStatus?.kind === "servicing" && groundStatus.stageRemainingSeconds != null
      ? ` · ${t("done in {d}", { d: formatGroundCountdown(groundStatus.stageRemainingSeconds) })}`
      : "";
    const pushbackMeta = groundStatus?.kind === "ready" && groundStatus.pushbackInSeconds != null
      ? (groundStatus.pushbackInSeconds > 0
        ? ` · ${t("leaves in {d}", { d: formatGroundCountdown(groundStatus.pushbackInSeconds) })}`
        : ` · ${t("due out now")}`)
      : "";
    const pushbackWaitMeta = groundStatus?.pushbackWaitLabel
      ? ` · ${t(groundStatus.pushbackWaitLabel)}${groundStatus.pushbackWaitSeconds == null ? "" : ` · ${t("waiting ~{d}", { d: formatGroundCountdown(groundStatus.pushbackWaitSeconds) })}`}`
      : "";
    const progressBar = groundStatus?.kind === "servicing" && groundStatus.progressPercent != null
      ? `<span class="ground-state-progress" role="progressbar" aria-label="${t(groundStatus.label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${groundStatus.progressPercent}"><span style="width:${groundStatus.progressPercent}%"></span></span>`
      : "";
    const groundMeta = groundStatus
      ? `<small class="ground-state ${groundStatus.kind}">${t(groundStatus.label)}${waitMeta}${progressMeta}${stageTimeMeta}${pushbackMeta}${pushbackWaitMeta}</small>${progressBar}`
      : "";
    return `<li><button data-hex="${p.hex}" class="${p.hex === state.selected ? "sel" : ""}" style="--c:${p.color}">
      <span class="dot"></span>
      <span class="f">${ac.flight ? flightLabel(p) : registration || ac.hex}</span>
      <span class="w">${where}${groundMeta}</span>
      <span class="a">${p.onGround ? (p.scheduled && p.nextDep?.time ? t("out {t}", { t: clock(p.nextDep.time) }) : t(altText(p) || "")) : `${kmFromBom(p).toFixed(0)} ${t("km")}${state.tab === "arr" && landingMinutes(p) ? ` · ~${landingMinutes(p)} ${t("min")}` : ""}`}</span></button></li>`;
  }).join("") + nextUp);
  // kick off route lookups for visible planes
  for (const p of fleet.planes.values()) lookupRoute(p.ac?.flight);
}
$("#list").addEventListener("click", (e) => {
  const groundFilter = e.target.closest("button[data-ground-filter]");
  if (groundFilter) {
    const filter = groundFilter.dataset.groundFilter;
    if (GROUND_OPERATION_FILTERS.some(({ id }) => id === filter)) {
      state.groundFilter = filter;
      renderList();
    }
    return;
  }
  const nx = e.target.closest("button[data-next]");
  if (nx) {
    const f = state.nextShown?.[+nx.dataset.next];
    if (f) toast(t("{f} isn't on the map yet. It'll appear about 10 km out, shortly before {t}.", { f: f.label || f.num, t: clock(f.time) }));
    return;
  }
  const bell = e.target.closest("button[data-bell]");
  if (bell) {
    const f = state.boardShown?.[+bell.dataset.bell];
    if (f) toggleWatch(f.num || f.cs || f.label, f.label || f.num || f.cs);
    return;
  }
  const again = e.target.closest("button[data-replay]");
  if (again) {
    const row = state.replayShown?.[+again.dataset.replay];
    if (row) playReplay(row, { pick: row.m, p: fleet.planes.get(row.hex) || null, title: prettyFlight(row.m.flight) });
    return;
  }
  const bb = e.target.closest("button[data-board]");
  if (bb) {
    const f = state.boardShown?.[+bb.dataset.board];
    const p = f && planeForBoard(f);
    if (p) { select(p.hex, true); openSheet(null); }
    else if (f) toast(t(f.dir === "arr"
      ? "{f} isn't on the map yet. It'll appear about 10 km out, shortly before {t}."
      : "{f} isn't on the map yet: its plane hasn't reached a gate here. It's due out at {t}.", { f: f.label || f.num || f.cs, t: clock(f.time || f.scheduledTime) }));
    return;
  }
  const b = e.target.closest("button[data-hex]");
  if (b) { select(b.dataset.hex, true); openSheet(null); }
});
// slide the highlight under the chosen tab
function placeTabInd() {
  const on = document.querySelector(".tabs button.on"), ind = document.querySelector(".tabs-ind");
  const tabs = on?.closest(".tabs");
  if (!on || !ind || !tabs || !on.offsetWidth) return;
  const left = on.offsetLeft;
  if (left < tabs.scrollLeft) tabs.scrollLeft = left;
  else if (left + on.offsetWidth > tabs.scrollLeft + tabs.clientWidth) tabs.scrollLeft = left + on.offsetWidth - tabs.clientWidth;
  ind.style.width = `${on.offsetWidth}px`;
  ind.style.transform = `translateX(${left}px)`;
}
const searchInput = $("#flight-search");
searchInput?.addEventListener("input", () => { state.search = searchInput.value.trim(); renderList(); });
searchInput?.addEventListener("keydown", (event) => {
  if (event.key === "Escape") { searchInput.value = ""; state.search = ""; renderList(); searchInput.blur(); }
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
  if (card && !card.hidden) return;
  event.preventDefault();
  searchInput?.focus();
});
const tabButtons = [...document.querySelectorAll(".tabs button")];
function activateTab(button, { focus = false } = {}) {
  if (!button) return;
  state.tab = button.dataset.tab;
  state.tabChosen = true;
  tabButtons.forEach((x) => {
    const active = x === button;
    x.classList.toggle("on", active);
    x.setAttribute("aria-selected", String(active));
    x.tabIndex = active ? 0 : -1;
  });
  if (focus) button.focus();
  placeTabInd();
  renderList();
}
tabButtons.forEach((button, index) => {
  button.tabIndex = index === 0 ? 0 : -1;
  button.addEventListener("click", () => activateTab(button));
  button.addEventListener("keydown", (event) => {
    const nextIndex = nextTabIndex(index, event.key, tabButtons.length);
    if (nextIndex === index) return;
    event.preventDefault();
    activateTab(tabButtons[nextIndex], { focus: true });
  });
});
window.addEventListener("resize", placeTabInd);
requestAnimationFrame(placeTabInd);

// ---------------- how far out we track ----------------
// Arrivals (and anything just passing by) appear once they're within 10 km of a
// runway; once shown they stay until 20 km so circling planes don't flicker.
const SHOW_KM = 10, KEEP_KM = 20;
const BOARD_ARRIVAL_SHOW_KM = 30, BOARD_ARRIVAL_KEEP_KM = 36;
function kmToRunway(p) {
  const ends = fleet.airport ? fleet.airport.ends : [];
  let d = Infinity;
  for (const e of ends) d = Math.min(d, Math.hypot(p.pos.x - e.thr.x, p.pos.z - e.thr.y));
  return (isFinite(d) ? d : Math.hypot(p.pos.x, p.pos.z)) / 1000;
}
function inRange(p) {
  if (p.onGround || (p.mover && p.mover.phase !== "approach")) return true;
  const c = classify(p);
  if (c === "other") {
    // neither landing nor taking off here (overflights): not part of the model
    if (p.mover) p.exitEstimate();
    return false;
  }
  if (c === "dep") return true; // departures leave at 5,000 ft instead
  // Show board-confirmed inbound traffic early enough to see the complete
  // racetrack before it turns back onto final. Other aircraft keep the closer limit.
  const boardArrival = c === "arr" && boardRoute(p)?.flightRecord?.dir === "arr";
  if (boardArrival) return kmToRunway(p) < (p.shown ? BOARD_ARRIVAL_KEEP_KM : BOARD_ARRIVAL_SHOW_KM);
  return kmToRunway(p) < (p.shown ? KEEP_KM : SHOW_KM);
}
function applyRange() {
  for (const p of fleet.planes.values()) {
    const v = inRange(p);
    if (v !== p.shown) p.setShown(v);
    if (!v && state.selected === p.hex) closeCard();
  }
}
const visiblePlanes = () => [...fleet.planes.values()].filter((p) => p.shown !== false);

// ---------------- waving off departures ----------------
// Once a flight leaving Mumbai climbs through 5,000 ft we stop tracking it.
const WAVE_OFF_FT = 5000;
const goneKey = (ac) => `${ac.hex}|${ac.flight || ""}`;
function altFt(ac) {
  return typeof ac.alt_baro === "number" ? ac.alt_baro : typeof ac.alt_geom === "number" ? ac.alt_geom : 0;
}
function pruneDepartures() {
  for (const p of [...fleet.planes.values()]) {
    const ac = p.ac || {};
    if (p.onGround || altFt(ac) < WAVE_OFF_FT || classify(p) !== "dep") continue;
    state.gone.add(goneKey(ac));
    if (state.selected === p.hex) {
      closeCard();
      toast(t("{f} has climbed past 5,000 ft. Off it goes. Bon voyage! ✈", { f: flightLabel(p) || p.ac?.r || p.hex }));
    }
    fleet.remove(p.hex);
  }
}

// open on whichever list has something in it, until the visitor picks a tab
function autoTab() {
  const n = (k) => visiblePlanes().filter((p) => classify(p) === k).length;
  const pick = n("arr") ? "arr" : n("dep") ? "dep" : n("ground") ? "ground" : n("other") ? "other" : "arr";
  if (pick !== state.tab) {
    state.tab = pick;
    tabButtons.forEach((x) => {
      const active = x.dataset.tab === pick;
      x.classList.toggle("on", active);
      x.setAttribute("aria-selected", String(active));
      x.tabIndex = active ? 0 : -1;
    });
    placeTabInd();
  }
}

// ---------------- data polling ----------------
const pill = $("#status");
async function poll() {
  if (document.hidden) return;
  try {
    let d = firstFlights && (await firstFlights);
    firstFlights = null;
    if (!d) {
      const r = await fetch("/api/flights", { cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      d = await r.json();
    }
    state.lastData = d;
    state.lastOk = Date.now();
    const receivedAt = Date.now();
    if (d.ac) d.ac = d.ac.map((a) => (a.flight && !/[A-Z0-9]/i.test(a.flight) ? { ...a, flight: undefined } : a)).map(fillIdentity); // "@@@@@@@@" = no call sign
    for (const ac of d.ac || []) aircraftRegistry.observe(ac, receivedAt);
    noteAirborne(d.ac, receivedAt);
    fleet.update(d.ac, receivedAt, (ac) => state.gone.has(goneKey(ac)));
    dropScheduledTwins();
    pruneDepartures();
    applyRange();
    const traffic = summarizeTraffic(visiblePlanes(), classify);
    const feedHealth = describeFeedHealth(d, receivedAt);
    pill.className = feedHealth.level === "stale" || feedHealth.level === "unknown" ? "warn" : "live";
    const sourceInfo = feedHealth.sourceDetails.length ? feedHealth.sourceDetails.join(" · ") : "Provider details unavailable";
    pill.title = `Position snapshot ${feedHealth.ageLabel} · ${sourceInfo} · ${traffic.arr} arrivals · ${traffic.dep} departures · ${traffic.ground} on ground · ${traffic.other} overhead`;
    if (getLang() !== "en") pill.title = t("Plane positions, refreshed every few seconds."); // the English note lists each data source
    pill.innerHTML = `<i></i>${t(feedHealth.statusLabel)} · ${t("{n} tracked", { n: traffic.total })} · ${t("{n} arr", { n: traffic.arr })} · ${t("{n} dep", { n: traffic.dep })}`;
    for (const a of d.ac) lookupRoute(a.flight);
    if (!state.tabChosen) autoTab();
    renderList();
    renderCard();
    if (state.selected && !fleet.planes.has(state.selected)) closeCard();
  } catch (e) {
    const failure = describeFeedFailure(state.lastOk);
    pill.className = "warn";
    const lastCount = state.lastData?.ac?.length;
    const suffix = Number.isFinite(lastCount) ? ` · ${t("{n} planes last time", { n: lastCount })}` : "";
    pill.title = state.lastOk ? `Last successful position snapshot ${failure.ageSeconds}s ago. Live positions may be outdated.` : "Waiting for the first successful aircraft position snapshot.";
    pill.innerHTML = `<i></i>${t(failure.statusLabel)}${failure.ageSeconds == null ? "" : ` · ${t("{n}s since update", { n: failure.ageSeconds })}`}${suffix}`;
  }
}
setInterval(poll, POLL_MS);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  fleet.snapUntil = Date.now() + 8000; // next position updates jump rather than glide
  poll();
  syncScheduled();
});

// ---------------- picking ----------------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener("pointerdown", (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!knowScreen.hidden) return;
  if (seat.on || replay.state.active) return;
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  ndc.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(fleet.hitTargets(), false);
  if (hits.length) select(hits[0].object.userData.hex, false);
});
// stop following when the user drags the camera around a lot? keep following but let them orbit.
controls.addEventListener("start", () => { tween = null; });

// ---------------- buttons ----------------
function toggle(btn, on) { btn.classList.toggle("on", on); btn.setAttribute("aria-pressed", on); }
$("#btn-labels").addEventListener("click", (e) => { state.labels = !state.labels; toggle(e.currentTarget, state.labels); });
// ---- on-screen camera pad: rotate, zoom, tilt. A tap moves one step; holding keeps going.
const pad = { kind: null, dir: 0, until: 0, btn: null };
const sph = new THREE.Spherical();
const off = new THREE.Vector3();
function stepCamPad(dt) {
  if (!pad.kind) return;
  if (!pad.btn && performance.now() > pad.until) { pad.kind = null; return; }
  off.copy(camera.position).sub(controls.target);
  sph.setFromVector3(off);
  if (pad.kind === "rot") sph.theta += pad.dir * dt * 1.1;
  if (pad.kind === "tilt") sph.phi = THREE.MathUtils.clamp(sph.phi - pad.dir * dt * 0.6, 0.08, controls.maxPolarAngle);
  if (pad.kind === "zoom") sph.radius = THREE.MathUtils.clamp(sph.radius * Math.exp(-pad.dir * dt * 1.4), controls.minDistance, controls.maxDistance);
  off.setFromSpherical(sph);
  camera.position.copy(controls.target).add(off);
}
for (const b of document.querySelectorAll(".camctl button")) {
  const start = (e) => {
    e.preventDefault();
    tween = null; // stop any preset-view flight in progress
    pad.kind = b.dataset.cam; pad.dir = +b.dataset.dir; pad.btn = b; pad.until = performance.now() + 320;
    b.classList.add("held");
    b.setPointerCapture?.(e.pointerId);
  };
  const stop = () => { if (pad.btn === b) pad.btn = null; b.classList.remove("held"); };
  b.addEventListener("pointerdown", start);
  b.addEventListener("pointerup", stop);
  b.addEventListener("pointercancel", stop);
  b.addEventListener("lostpointercapture", stop);
  b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tween = null; pad.kind = b.dataset.cam; pad.dir = +b.dataset.dir; pad.btn = null; pad.until = performance.now() + 320; } });
}

$("#btn-turn").addEventListener("click", (e) => { controls.autoRotate = !controls.autoRotate; toggle(e.currentTarget, controls.autoRotate); });
$("#btn-night").addEventListener("click", () => { nightChosen = true; setNightMode(!nightMode); });

$("#btn-reset").addEventListener("click", () => { closeCard(); VIEWS.home(); });
$("#card-close").addEventListener("click", closeCard);
$("#btn-follow").addEventListener("click", (e) => {
  state.follow = state.follow ? null : state.selected;
  e.currentTarget.classList.toggle("on", !!state.follow);
});
// Share: a link that opens the site straight onto this plane, e.g. /?flight=EK500
const squash = (v) => String(v || "").toUpperCase().replace(/[\s?-]+/g, "");
$("#btn-alert").addEventListener("click", () => {
  const p = fleet.planes.get(state.selected);
  if (p) toggleWatch(watchKeyFor(p), p.ac?.flight ? flightLabel(p) : watchKeyFor(p));
});
const langBtn = $("#btn-lang");
const showLang = () => { searchInput?.setAttribute("placeholder", t("Search flights, tails, airlines…")); renderWeather(); langBtn.textContent = LANGS.find(([k]) => k === getLang())[1]; };
langBtn.addEventListener("click", () => {
  const i = LANGS.findIndex(([k]) => k === getLang());
  setLang(LANGS[(i + 1) % LANGS.length][0]); showLang(); drawMine();
  $("#btn-night").textContent = nightMode ? t("Day") : t("Night");
  $("#btn-details").textContent = card.classList.contains("more") ? t("Less") : t("Details");
  $("#list")._html = null; renderList(); renderCard(); placeTabInd();
});
applyStatic(); showLang();
// "Know more": the plane on the card, cut open. Its code only loads when first asked for.
let know = null, knowFrom = 0, knowFiles = null, knowTry = 0, knowAsk = 0;
// Fetched as soon as a card opens, so the button answers at once. A failed download is tried afresh next time.
const loadKnow = () => (knowFiles ||= import(`./know-more.js${knowTry ? `?try=${knowTry}` : ""}`).catch((e) => { knowFiles = null; knowTry++; throw e; }));
const knowScreen = $("#know");
function shutKnow() {
  knowAsk++;
  if (know?.on) know.close();
  knowScreen.hidden = true; knowScreen.classList.remove("loading"); document.body.classList.remove("knowing"); controls.enabled = true;
}
function knowFailed(e) { console.warn("know more", e); shutKnow(); toast(t("Couldn't open this plane up. Please try again.")); }
$("#btn-know").addEventListener("click", async () => {
  const p = fleet.planes.get(state.selected);
  if (!p?.ac?.t) return toast(t("This plane has just left the map. Pick another one."));
  const ask = ++knowAsk, ac = { ...p.ac, r: p.ac.r || aircraftRegistry.get(p.ac.hex)?.registration || "" };
  try {
    // the screen comes up straight away, and the plane follows
    $("#k-title").textContent = typeName(ac.t); $("#k-sub").textContent = ""; $("#k-body").replaceChildren();
    knowScreen.hidden = false; knowScreen.classList.add("loading"); document.body.classList.add("knowing");
    const { createKnowMore } = await loadKnow();
    await new Promise((r) => setTimeout(r, 40)); // let it be drawn before the heavy work
    if (ask !== knowAsk) return;
    if (!know) {
      know = createKnowMore({ renderer, reduced: reduceMotion, mobile: isMobileDevice, onClose: () => { knowAsk++; controls.enabled = true; tween = null; fleet.fastForward((performance.now() - knowFrom) / 1000); } });
      if (/[?&]debug/.test(location.search)) window.__know = know;
    }
    controls.enabled = false; controls.autoRotate = false; $("#btn-turn").classList.remove("on"); knowFrom = performance.now();
    await know.open({ ac: {...ac,freighter:p.freighter}, airline: airlineFor(p.airline ? p.airline+"0" : ac.flight), name: typeName(ac.t), spec: specFor(ac) });
  } catch (e) { if (ask === knowAsk) knowFailed(e); }
});
$("#k-close").addEventListener("click", () => { if (!know?.on) shutKnow(); });
window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !knowScreen.hidden) { e.stopImmediatePropagation(); shutKnow(); } }, true);
$("#btn-share").addEventListener("click", async () => {
  const p = fleet.planes.get(state.selected);
  if (!p) return;
  const label = flightLabel(p)?.replace("?", "");
  const reg = p.ac?.r;
  const url = new URL(location.origin + "/");
  if (label) url.searchParams.set("flight", squash(label)); else if (reg) url.searchParams.set("reg", squash(reg)); else return toast(t("This plane has no flight number or registration to share."));
  const text = label ? `${label} on Tiny BOM, a live model of Mumbai airport` : `${reg} on Tiny BOM`;
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: "Tiny BOM", text, url: url.href }); return; }
    await navigator.clipboard.writeText(url.href);
    toast(t("Link copied. Whoever opens it lands on this plane."));
  } catch (e) {
    if (e?.name !== "AbortError") prompt("Copy this link:", url.href);
  }
});
// Opening a shared link: wait for the plane to show up, then fly to it and follow it.
(function openSharedPlane() {
  const q = new URLSearchParams(location.search);
  const want = squash(q.get("flight")), wantReg = squash(q.get("reg"));
  if (!want && !wantReg) return;
  const started = Date.now();
  const find = () => [...fleet.planes.values()].find((p) => {
    if (wantReg) return squash(p.ac?.r) === wantReg;
    return [flightLabel(p), p.ac?.flight, p.board?.label, p.board?.num].some((v) => squash(v) === want);
  });
  const look = () => {
    if (!document.body.classList.contains("ready")) return setTimeout(look, 800);
    const p = find();
    if (p) {
      select(p.hex, true);
      state.follow = p.hex;
      $("#btn-follow").classList.add("on");
      return;
    }
    if (Date.now() - started < 45000) return setTimeout(look, 1500);
    toast(t("{f} isn't at or near Mumbai right now. It shows up here about 10 km out, and while it's at the gate.", { f: q.get("flight") || q.get("reg") }));
  };
  look();
})();
function setMore(on) {
  card.classList.toggle("more", on);
  $("#btn-details").textContent = on ? t("Less") : t("Details");
  $("#card-grip").setAttribute("aria-expanded", String(on));
  if (!on) card.scrollTop = 0;
}
$("#btn-details").addEventListener("click", () => { setMore(!card.classList.contains("more")); renderCard(); });
$("#card-grip").addEventListener("click", () => { setMore(!card.classList.contains("more")); renderCard(); });
// Phones: swipe the card up for the map and details, down to shrink it, and down again to close.
{
  let from = null;
  card.addEventListener("touchstart", (e) => { from = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, top: card.scrollTop } : null; }, { passive: true });
  card.addEventListener("touchend", (e) => {
    if (!from) return;
    const dx = e.changedTouches[0].clientX - from.x, dy = e.changedTouches[0].clientY - from.y, more = card.classList.contains("more"), start = from;
    from = null;
    if (!matchMedia("(max-width: 760px)").matches || Math.abs(dy) < 45 || Math.abs(dy) < Math.abs(dx) * 1.3) return;
    if (dy < 0 && !more) { setMore(true); renderCard(); }
    else if (dy > 0 && more && start.top <= 0) setMore(false);
    else if (dy > 0 && !more) closeCard();
  }, { passive: true });
}
document.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => {
  closeRide();
  state.follow = null;
  $("#btn-follow").classList.remove("on");
  VIEWS[b.dataset.view]();
}));
$("#btn-show").addEventListener("click", () => {
  const all = visiblePlanes();
  const score = (p) => {
    const k = classify(p);
    const km = kmFromBom(p);
    let s = 0;
    if (k === "arr") s += 3; else if (k === "dep") s += 2; else if (k === "ground") s += (p.ac?.gs ?? 0) > 3 ? 1.5 : 0.2;
    if (routeFor(p)) s += 1;
    s -= km / 25;
    return s + Math.random() * 0.8;
  };
  const best = all.filter((p) => kmFromBom(p) < 60).sort((a, b) => score(b) - score(a))[0];
  if (best) select(best.hex, true);
  else toast(t("No planes nearby yet. Try again in a moment."));
});
// Phones: the bottom bar opens one sheet at a time.
function openSheet(name) {
  for (const k of ["flights", "more"]) {
    document.body.classList.toggle("sheet-" + k, k === name);
    $("#dock-" + k).setAttribute("aria-expanded", String(k === name));
  }
  if (name === "flights") requestAnimationFrame(placeTabInd);
}
for (const k of ["flights", "more"]) $("#dock-" + k).addEventListener("click", () => openSheet(document.body.classList.contains("sheet-" + k) ? null : k));
$("#dock-show").addEventListener("click", () => { openSheet(null); $("#btn-show").click(); });
document.querySelector(".views").addEventListener("click", (e) => { if (e.target.closest("button")) openSheet(null); });
$("#stage").addEventListener("pointerdown", () => openSheet(null));
window.addEventListener("keydown", (e) => { if (e.key === "Escape") openSheet(null); });

// Phones: the plane card covers the lower half, so slide the picture up until the
// chosen plane sits in the middle of the part you can still see.
const phoneLayout = matchMedia("(max-width: 760px)");
let lift = 0, liftGoal = 0, liftCheck = 0;
function keepPlaneInView(now) {
  if (now - liftCheck > 250) {
    liftCheck = now; liftGoal = 0;
    if (phoneLayout.matches && !card.hidden && card.offsetHeight) {
      const top = document.querySelector(".brand").getBoundingClientRect().bottom, end = card.getBoundingClientRect().top;
      liftGoal = Math.max(0, window.innerHeight / 2 - (top + end) / 2);
    }
  }
  if (!lift && !liftGoal) return;
  lift += (liftGoal - lift) * 0.18;
  if (Math.abs(liftGoal - lift) < 0.5) lift = liftGoal;
  if (lift) camera.setViewOffset(window.innerWidth, window.innerHeight, 0, lift, window.innerWidth, window.innerHeight);
  else camera.clearViewOffset();
}
$("#btn-about").addEventListener("click", (e) => { e.preventDefault(); $("#about").showModal(); });
$("#about-close").addEventListener("click", () => $("#about").close());

let toastT;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add("show"));
  clearTimeout(toastT);
  toastT = setTimeout(() => {
    t.classList.remove("show");
    toastT = setTimeout(() => (t.hidden = true), 260);
  }, 3600);
}

// ---------------- window seat and replay ----------------
const seat = createWindowSeat({ camera, controls, dom: renderer.domElement, phone: isMobileDevice });
const replay = createReplay({ scene, airport: () => fleet.airport, bridges: () => airportInfo?.bridges });
const towerTop = () => { const c = airportInfo?.places?.tower; return c ? new THREE.Vector3(c.x + 13, 88, c.z + 13) : null; }; // just outside the cab
let towerAt = null;
const director = createDirector({ camera, controls, airport: () => fleet.airport, tower: () => (towerAt ??= towerTop()), seatPose: seat.pose });
const sound = createSound({ camera });
const ride = $("#ride");
const rideOpen = () => seat.on || replay.state.active;
let rideFrom = null; // the live plane to go back to afterwards

const replayFor = (p) => (p && !p.heli ? replay.find({ hex: p.ac?.hex || p.hex, reg: p.ac?.r || aircraftRegistry.get(p.hex)?.registration, flight: p.ac?.flight }) : null);
// Only offered once there is a finished landing, or a take-off, to show.
const replayable = (p) => !!replayFor(p) && !(p.mover?.phase === "approach");

const refreshTour=cabinControls($("#r-tour"),seat.state,seat.layout,()=>{
  $("#r-slide").value=Math.round(seat.row*100);
  $("#r-seat-controls").hidden=seat.cockpit || seat.state.mode!=="window";
});
let spoken=null;
function stopSpeech(){
  if(spoken && window.speechSynthesis) window.speechSynthesis.cancel();
  spoken=null; $("#r-caption").hidden=true;
}
function cabinAnnouncement(atc) {
  const p=seat.plane(); if(!p)return;
  stopSpeech();
  const phase=p.mover?.phase, ground=p.onGround;
  const line=atc ? (ground ? "Mumbai Ground, traffic in sight. Standing by for taxi." :
    "Mumbai Approach, field in sight. Monitoring traffic.") :
    (phase==="takeoff" ? "Cabin crew, please take your seats for departure." :
    phase==="approach" ? "We are approaching Mumbai. Please stow your tray table and fasten your seat belt." :
    ground ? "This is your captain. Please remain seated while we are moving on the ground." :
      "This is your captain speaking. Welcome aboard. We hope you enjoy the view.");
  $("#r-caption").hidden=false;
  $("#r-caption").textContent="Simulation · "+line;
  if(sound.on && window.speechSynthesis && window.SpeechSynthesisUtterance) {
    const voice=new SpeechSynthesisUtterance(line);
    voice.lang="en-IN";voice.rate=atc?1.16:.94;voice.pitch=atc?1.08:.9;
    voice.onend=()=>{if(spoken===voice) spoken=null;};
    spoken=voice; window.speechSynthesis.speak(voice);
  }
}
$("#r-pa").onclick=()=>cabinAnnouncement(false);
$("#r-atc").onclick=()=>cabinAnnouncement(true);
$("#r-instruments").onclick=()=>{seat.state.yaw=.45;seat.state.pitch=-.48;};
$("#r-wipers").onclick=()=>{
  seat.state.wipers=seat.state.wipers===false;
  $("#r-wipers").setAttribute("aria-pressed",String(seat.state.wipers));
};
function showRide() {
  const on = rideOpen();
  document.body.classList.toggle("riding", on);
  document.body.classList.toggle("seated", seat.on);
  ride.hidden = !on;
  drawReplayMap();
  $("#r-replay").hidden = !replay.state.active;
  $("#r-window").hidden = !seat.on;
  $("#r-cockpit").textContent = t(seat.cockpit ? "Window seat" : "Cockpit");
  $("#r-center").hidden = !seat.on;
  $("#r-cabin-menu").hidden = !seat.on || seat.cockpit || !seat.layout()?.blocks.length;
  $("#r-radio").hidden=!seat.on;
  if (!seat.on) { stopSpeech(); $("#r-cabin-menu").open=false; }
  $("#r-instruments").hidden=$("#r-wipers").hidden=!seat.cockpit;
  if(seat.on)refreshTour();
  $("#r-seat-controls").hidden = seat.cockpit || seat.state.mode!=="window";
  $("#r-deck-note").hidden = !seat.cockpit;
  $("#r-sound2").hidden = replay.state.active;
  $("#r-auto").setAttribute("aria-pressed", director.on);
  $("#r-auto").classList.toggle("on", director.on);
  if (replay.state.active) $("#r-note").textContent = t(replay.state.fine && replay.state.taxiHeard > 1 ? "In the air this follows recorded positions a few seconds apart. The route on the ground follows the few places where it was heard taxiing; the rest is our best guess." : replay.state.fine ? "In the air this follows recorded positions a few seconds apart. The route on the ground is our best guess." : "Made from positions recorded about once a minute. The path between them, and on the ground, is our best guess.");
  $("#r-seat").hidden = seat.on;
  $("#r-side").textContent = "⇄ " + t(seat.side < 0 ? "Left side" : "Right side");
  $("#r-slide").value = Math.round(seat.row * 100);
}
function chase(p, ms) {
  // from behind and a little to one side, near enough to see the wheels
  const k = Math.max(0.6, p.size), back = new THREE.Vector3(-Math.cos(p.heading), 0, Math.sin(p.heading));
  const side = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
  flyTo(p.pos.clone(), back.multiplyScalar(105 * k).addScaledVector(side, -62 * k).add(new THREE.Vector3(0, 40 * k, 0)), ms);
}
function takeSeat() {
  const live = state.selected;
  const get = replay.state.active ? () => replay.state.plane : () => fleet.planes.get(live) || null;
  if (!get()) return;
  if (!replay.state.active) rideFrom = live;
  director.stop();
  seat.enter(get);
  openSheet(null); showRide();
}
function leaveSeat() {
  const p = seat.plane();
  seat.leave();
  showRide();
  if (p) { lastFollowPos = null; controls.target.copy(p.pos); chase(p, 900); if (!replay.state.active && fleet.planes.has(p.hex)) { state.follow = p.hex; $("#btn-follow").classList.add("on"); } }
  else VIEWS.home();
}
async function playReplay(found, { pick = null, p = null, title = "" } = {}) {
  if (!found) return;
  // the finer track, if it comes quickly; a second tap meanwhile takes over
  const mine = (playReplay.turn = (playReplay.turn || 0) + 1), aim = pick || found.list[found.list.length - 1];
  if (!found.min) {
    toast(t("Fetching the track…"));
    const better = await replay.detail(found.hex, aim.kind, aim.at, found);
    if (mine !== playReplay.turn) return;
    if (better !== found) { found = better; pick = better.m; }
  }
  const latest = found.list[found.list.length - 1];
  const gate = p?.plan?.gate && (!pick || pick === latest) ? p.plan.gate.home || p.plan.gate : null;
  const ac = p?.ac ? { t: p.ac.t, r: p.ac.r, category: p.ac.category, liveryVariant: p.ac.liveryVariant, flight: (pick || latest).flight || p.ac.flight } : { flight: (pick || latest).flight };
  rideFrom = p?.hex || null;
  const name = title || (p ? flightLabel(p)?.replace("?", "") : null) || prettyFlight(ac.flight) || (pick || latest).reg;
  if (seat.on) seat.leave();
  closeCard(); openSheet(null);
  if (!replay.start(found, { pick, ac, knownGate: gate, intl: p?.intl, title: name })) return toast(t("We don't have enough recorded for that one."));
  $("#r-chapters").replaceChildren(...replay.chapters().map((c) => {
    const b = document.createElement("button");
    b.textContent = t(c.name); b.onclick = () => { jump(c.t); replay.state.playing = true; };
    b._c = c;
    return b;
  }));
  endWelcome(); setSky(); director.start(); showRide();
}
function takeOver() { // the visitor wants the camera
  if (!director.on) return;
  director.stop(); lastFollowPos = null; tween = null;
  chase(replay.state.plane, 500); showRide();
}
function jump(at) {
  const before = replay.state.plane.pos.clone(), h = replay.state.plane.heading;
  replay.seek(at);
  setSky();
  // a long jump: come round behind the plane again rather than keep the old angle
  if (director.on) { director.recut(); return; }
  if (!seat.on && (before.distanceTo(replay.state.plane.pos) > 400 || Math.abs(h - replay.state.plane.heading) > 0.8)) { lastFollowPos = null; chase(replay.state.plane, 1); }
}
// The sky shows the time of day being replayed (a finished landing may have been at dusk).
let skyFor = null;
function setSky() {
  const at = replay.state.active ? replay.info().clock : null;
  if (at === null ? skyFor === null : skyFor !== null && Math.abs(at - skyFor) < 4 * 60e3) return;
  skyFor = skyClock.at = at;
  if (!nightChosen && !sunTest) setNightMode(isDarkInMumbai(at ?? Date.now()));
}
function closeRide() {
  if (!rideOpen()) return;
  if (seat.on) seat.leave();
  director.stop(); playReplay.turn = (playReplay.turn || 0) + 1;
  const back = rideFrom;
  if (replay.state.active) {
    replay.stop();
    for (const p of fleet.planes.values()) { p.group.visible = p.trail.visible = p.shown !== false; }
    setSky();
  }
  rideFrom = null; lastFollowPos = null; showRide();
  if (back && fleet.planes.has(back)) select(back, true); else VIEWS.home();
}
// During a replay the live planes that are moving, or standing where the replayed
// plane goes, step out of the picture.
function hideForReplay() {
  const me = replay.state.plane, ap = fleet.airport, gate = me.plan.gate, spot = ap.footprint(gate, me.span, me.len);
  for (const p of fleet.planes.values()) {
    const g = p.plan?.gate;
    const still = p.onGround && p.mover?.done && g;
    p.group.visible = !!(still && p.shown !== false && g.door !== gate.door && !ap.clash(spot, ap.footprint(g, p.span, p.len)));
    p.trail.visible = false;
  }
}
function drawRide(now) {
  const s = replay.state, p = s.active ? s.plane : seat.plane();
  if (!p || now - (ride._at || 0) < 150) return;
  ride._at = now;
  if (s.active) {
    const i = replay.info();
    $("#r-title").textContent = s.title;
    $("#r-info").textContent = [`${t("Replay")} · ${clock(i.clock)}`, i.ft ? `${i.ft.toLocaleString("en-IN")} ${t("ft")}` : t("On the ground"), `${i.kmh} ${t("km/h")}`, s.rate === "auto" && s.playing && i.speed > 1.6 ? `▸▸ ${Math.round(i.speed)}×` : ""].filter(Boolean).join(" · ");
    $("#r-play").textContent = s.playing ? "❚❚" : "▶";
    $("#r-rate").textContent = s.rate === "auto" ? t("Auto") : `${s.rate}×`;
    if (!ride._drag) $("#r-time").value = Math.round((i.t / i.dur) * 1000);
    let cur = null;
    for (const b of $("#r-chapters").children) if (b._c.t <= i.t + 0.3) cur = b;
    for (const b of $("#r-chapters").children) if (b.classList.toggle("on", b === cur) && b !== ride._cur) { ride._cur = b; b.parentNode.scrollTo?.({ left: b.offsetLeft - 40, behavior: "smooth" }); }
    setSky(); drawReplayMap();
  } else {
    const kt = p.mover ? p.mover.speed / 0.514444 : p.ac?.gs || 0;
    $("#r-title").textContent = p.ac?.flight ? flightLabel(p) : p.ac?.r || "";
    $("#r-info").textContent = [p.onGround ? t("On the ground") : `${(Math.round(p.pos.y / 0.3048 / 50) * 50).toLocaleString("en-IN")} ${t("ft")}`, `${Math.round(kt * 1.852)} ${t("km/h")}`].join(" · ");
  }
}
$("#btn-seat").addEventListener("click", takeSeat);
$("#btn-replay").addEventListener("click", () => { const p = fleet.planes.get(state.selected); if (p) playReplay(replayFor(p), { p }); });
$("#r-seat").addEventListener("click", takeSeat);
$("#r-auto").addEventListener("click", () => { if (director.on) return takeOver(); if (seat.on) seat.leave(); director.start(); showRide(); });
renderer.domElement.addEventListener("pointerdown", () => { if (director.on) takeOver(); });
renderer.domElement.addEventListener("wheel", () => { if (director.on) takeOver(); }, { passive: true });
document.querySelectorAll(".btn-sound").forEach((b) => b.addEventListener("click", () => {
  if (!sound.toggle()) return toast(t("This browser can't play sound here."));
  if(!sound.on) stopSpeech();
  document.querySelectorAll(".btn-sound").forEach((q) => { q.classList.toggle("on", sound.on); q.setAttribute("aria-pressed", sound.on); });
}));
$("#r-share").addEventListener("click", async () => {
  const s = replay.state, kind = s.link.endsWith("a") ? "arr" : "dep";
  const url = new URL(location.origin + "/"); url.searchParams.set("replay", s.link);
  const text = kind === "arr" ? `Watch ${s.title} land at Mumbai, on Tiny BOM` : `Watch ${s.title} take off from Mumbai, on Tiny BOM`;
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: "Tiny BOM", text, url: url.href }); return; }
    await navigator.clipboard.writeText(url.href);
    toast(t("Replay link copied. It should work for about a week."));
  } catch (e) { if (e?.name !== "AbortError") prompt("Copy this link:", url.href); }
});
// Opening a shared replay: ?replay=<aircraft>-<minute>-<a or d>
(function openSharedReplay() {
  const m = (new URLSearchParams(location.search).get("replay") || "").match(/^([0-9a-f]{6})-(\d{8})-([ad])$/);
  if (!m) return;
  const kind = m[3] === "a" ? "arr" : "dep", at = m[2] * 60e3;
  const go = async () => {
    if (!document.body.classList.contains("ready") || !fleet.airport) return setTimeout(go, 500);
    await replay.load();
    const had = replay.find({ hex: m[1] }), near = had?.list.find((q) => q.kind === kind && Math.abs(q.at - at) < 8 * 60e3);
    const found = await replay.detail(m[1], kind, at, near ? { hex: m[1], list: had.list, m: near } : null, 12000);
    if (!found) return toast(t("That replay isn't available any more. Pick a recent one from the Board."));
    found.min ??= +m[2];
    playReplay(found, { pick: found.m, title: prettyFlight(found.m.flight) });
  };
  go();
})();
$("#r-leave").addEventListener("click", leaveSeat);
$("#r-close").addEventListener("click", closeRide);
$("#r-cockpit").addEventListener("click", () => { seat.cockpit = !seat.cockpit; showRide(); });
$("#r-center").addEventListener("click", () => seat.recenter());
$("#r-side").addEventListener("click", () => { seat.side = -seat.side; showRide(); });
$("#r-slide").addEventListener("input", (e) => { seat.row = e.target.value / 100; refreshTour(); });
$("#r-play").addEventListener("click", () => { const s = replay.state; if (!s.playing && s.t >= s.seq.dur - 0.1) jump(0); s.playing = !s.playing; ride._at = 0; });
$("#r-rate").addEventListener("click", () => { const s = replay.state, all = ["auto", 1, 2, 4, 8]; s.rate = all[(all.indexOf(s.rate) + 1) % all.length]; ride._at = 0; });
$("#r-time").addEventListener("input", (e) => { ride._drag = true; jump((e.target.value / 1000) * replay.state.seq.dur); });
$("#r-time").addEventListener("change", () => { ride._drag = false; });
window.addEventListener("keydown", (e) => {
  if (!rideOpen() || /INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== "range") return;
  if (e.key === "Escape") { if (seat.on) leaveSeat(); else closeRide(); }
  if (e.key === " " && replay.state.active && e.target.tagName !== "BUTTON") { e.preventDefault(); $("#r-play").click(); }
});
window.__ride = { seat, replay, director, sound, info: () => airportInfo, playReplay, takeSeat, jump, closeRide }; // handy for debugging

// The few flights most worth watching again.
function boardFor(m) {
  const n = squashNo(prettyFlight(m.flight)), at = m.at;
  return (state.boardList || []).filter((f) => f.dir === m.kind && (squashNo(f.label) === n || squashNo(f.num) === n || squashNo(f.cs) === squashNo(m.flight))).sort((a, b) => Math.abs(a.time - at) - Math.abs(b.time - at))[0];
}
const squashNo = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "") || "?";
let momentsAt = 0, momentsKept = [];
function replayMoments() {
  if (Date.now() - momentsAt < 60e3 && momentsKept.length) return momentsKept;
  momentsAt = Date.now();
  return (momentsKept = replay.moments({
    isAirline: (m) => !!airlineFor(m.flight),
    sizeOf: (m) => sizeOf(typeName(m.type) || ""),
    kmOf: (m) => { const a = boardFor(m)?.ap; return a?.lat != null ? kmBetween(19.0887, 72.8679, a.lat, a.lon) : 0; },
  }));
}
function momentNote(q) {
  const ap = boardFor(q.m)?.ap, city = ap ? String(cityIn(getLang(), ap.name || ap.iata || "")).replace(/[&<>"]/g, "") : "";
  if (q.what === "Quickest turnaround") return t("{n} min on the ground", { n: q.note });
  if (q.what === "Longest flight") return `${city ? t(q.m.kind === "arr" ? "from {c}" : "to {c}", { c: city }) + " · " : ""}${q.note.toLocaleString("en-IN")} ${t("km")}`;
  if (q.what === "Biggest plane") return typeName(q.m.type);
  return t("went round for another try");
}

// A short hello on the first visit.
const TIPS_KEY = "tinybom-hello";
function welcome() {
  const box = $("#hello");
  let seen = true;
  try { seen = !!localStorage.getItem(TIPS_KEY); } catch {}
  if (seen || /[?&](replay|sun|wx|flight)=/.test(location.search) && !/[?&]hello/.test(location.search) || rideOpen() || state.selected) return;
  box.hidden = false;
}
function endWelcome() { if ($("#hello").hidden) return; $("#hello").hidden = true; try { localStorage.setItem(TIPS_KEY, "1"); } catch {} }
$("#hello-ok").addEventListener("click", endWelcome);
$("#hello-show").addEventListener("click", async () => {
  endWelcome();
  await replay.load();
  const q = replayMoments()[0] || replay.recent().find(({ m }) => airlineFor(m.flight));
  if (q) playReplay(q, { pick: q.m, title: prettyFlight(q.m.flight) });
  else toast(t("Nothing recorded yet. Try again in a few minutes."));
});

// During a replay: a small map of the whole flight in the corner.
const replayMap = createRouteMap($("#r-map canvas"));
let replayMapOff = false; try { replayMapOff = localStorage.getItem("tinybom-rmap") === "off"; } catch {}
const replayEnds = new Map();
function replayFarEnd(leg) { // the other airport: from the board, else from the flight-number lookup
  const key = leg.kind + leg.flight;
  if (replayEnds.get(key)) return replayEnds.get(key);
  const ap = boardFor({ flight: leg.flight, kind: leg.kind, at: leg.startsAt + (leg.event || 0) * 1000 })?.ap;
  let end = ap?.lat != null ? mapEnd({ iata_code: ap.iata, icao_code: ap.icao, municipality: ap.name, latitude: ap.lat, longitude: ap.lon }) : null;
  if (!end) {
    const r = state.routes.get(leg.flight), near = leg.kind === "arr" ? r?.destination : r?.origin, far = leg.kind === "arr" ? r?.origin : r?.destination;
    if (near?.icao_code === "VABB") end = mapEnd(far);
    if (!replayEnds.has(key)) { replayEnds.set(key, null); lookupRoute(leg.flight); }
  }
  if (end) replayEnds.set(key, end);
  return end;
}
function drawReplayMap() {
  const s = replay.state, box = $("#r-map"), far = s.active && s.leg ? replayFarEnd(s.leg) : null;
  $("#r-map-on").hidden = !far || !replayMapOff;
  box.hidden = !far || replayMapOff;
  if (box.hidden) return;
  const home = { code: "BOM", ll: BOM_LL }, inbound = s.leg.kind === "arr", p = s.plane, km = gcKm(far.ll, BOM_LL);
  const here = [BOM_LL[0] - p.pos.z / 110650, BOM_LL[1] + p.pos.x / 105250], out = gcKm(BOM_LL, here), share = p.onGround ? 0 : Math.min(1, out / Math.max(1, out + gcKm(here, far.ll)));
  const label = `${t(inbound ? "from {c}" : "to {c}", { c: city(far.city) })} · ${Math.round(km).toLocaleString("en-IN")} ${t("km")}`;
  $("#r-map canvas").setAttribute("aria-label", label); $("#r-map figcaption").textContent = label;
  replayMap.show(inbound ? far : home, inbound ? home : far, inbound ? 1 - share : share);
}
const showReplayMap = (on) => { replayMapOff = !on; try { localStorage.setItem("tinybom-rmap", on ? "on" : "off"); } catch {} drawReplayMap(); };
$("#r-map-x").addEventListener("click", () => showReplayMap(false));
$("#r-map-on").addEventListener("click", () => showReplayMap(true));

// ---------------- my flight: one flight number, pinned at the top ----------------
const MINE_KEY = "tinybom-mine";
const mineMap = createRouteMap($("#mine-map canvas"));
let mineMapWanted = false; // stays true while we wait for the board to say where the flight is from
let mine = null; try { mine = JSON.parse(localStorage.getItem(MINE_KEY) || "null"); } catch {}
const saveMine = () => { try { mine ? localStorage.setItem(MINE_KEY, JSON.stringify(mine)) : localStorage.removeItem(MINE_KEY); } catch {} };
function drawMine() {
  const row = $("#mine-row");
  if (mine && pinIsOver(mine)) { mine = null; mineMapWanted = false; saveMine(); }
  row.hidden = !mine; $("#mine-add").hidden = !!mine || !$("#mine-form").hidden;
  if (!mine) { $("#mine-map").hidden = true; return; }
  const f = pickPinned(state.boardList, mine), was = JSON.stringify(mine);
  if (f) Object.assign(mine, { label: f.label || mine.label, dir: f.dir, due: f.scheduledTime || f.time, time: f.time, ap: f.ap });
  const p = (f && planeForBoard(f)) || (!f && !mine.due && [...fleet.planes.values()].find((q) => q.shown !== false && [flightLabel(q), q.ac?.flight].some((v) => v && squash(v) === mine.no))) || null;
  const note = f ? boardNote(f, Date.now(), p) : null, over = note && /Landed|Departed/.test(note.text);
  if (over && !mine.done) mine.done = Date.now();
  if (JSON.stringify(mine) !== was) saveMine();
  const b = $("#mine-open");
  b._hex = p?.hex || null;
  b.querySelector("b").textContent = mine.label || mine.no;
  b.querySelector("span").textContent = mine.ap?.name ? t(mine.dir === "arr" ? "from {c}" : "to {c}", { c: city(mine.ap.name) }) : "";
  const when = mine.time ? t(mine.done ? "at {t}" : mine.dir === "arr" ? "lands about {t}" : "leaves about {t}", { t: clock(mine.time) }) : "";
  const say = f ? [t(note.text), when] : p ? [t("On the map now")] : mine.due ? [when, state.boardList ? t("not on the board just now") : ""] : [t(state.boardList ? "Not on the airport board yet. It lists the next nine hours or so; we'll keep looking." : "Reading the airport's board…")];
  b.querySelector("small").textContent = say.filter(Boolean).join(" · ") + (p ? ` · ${t("tap to see it")}` : "");
  b.classList.toggle("here", !!p); b.classList.toggle("bad", note?.cls === "bad");
  if (p && !mine.told && !p.onGround && mine.dir === "arr") { mine.told = true; saveMine(); announce(t("{f} is nearly here. Tap it at the top to watch.", { f: mine.label })); }
  drawMineMap(p);
}
function drawMineMap(p = null) {
  const box = $("#mine-map"), far = mine?.ap?.lat != null ? mapEnd({ iata_code: mine.ap.iata, icao_code: mine.ap.icao, municipality: mine.ap.name, latitude: mine.ap.lat, longitude: mine.ap.lon }) : null;
  box.hidden = !far || !mineMapWanted;
  $("#mine-open").setAttribute("aria-expanded", String(!box.hidden));
  if (box.hidden) return;
  const home = { code: "BOM", ll: BOM_LL }, inbound = mine.dir === "arr", landed = inbound && (mine.done || p?.onGround);
  const label = `${Math.round(gcKm(far.ll, BOM_LL)).toLocaleString("en-IN")} ${t("km")} · ${t("shortest path, not the exact route")}`;
  $("#mine-map canvas").setAttribute("aria-label", label); $("#mine-map figcaption").textContent = p || mine.done ? label : `${label}. ${t("We can only see planes near Mumbai.")}`;
  // no plane is drawn while we can't see it
  mineMap.show(inbound ? far : home, inbound ? home : far, landed ? 1 : p ? (inbound ? 0.99 : 0.01) : null);
}
const mineForm = (on) => { $("#mine-form").hidden = !on; $("#mine-add").hidden = on || !!mine; if (on) $("#mine-no").focus(); };
$("#mine-add").addEventListener("click", () => mineForm(true));
$("#mine-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const no = readFlightNo($("#mine-no").value);
  if (!no) return toast(t("That doesn't look like a flight number. Try something like 6E 5034."));
  mine = { no, label: no.replace(/^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/, "$1 $2"), added: Date.now() };
  $("#mine-no").value = ""; $("#mine-no").blur(); saveMine(); mineForm(false); mineMapWanted = true; drawMine();
});
$("#mine-no").addEventListener("keydown", (e) => { if (e.key === "Escape") mineForm(false); });
$("#mine-off").addEventListener("click", () => { mine = null; mineMapWanted = false; saveMine(); drawMine(); });
$("#mine-open").addEventListener("click", (e) => {
  const hex = e.currentTarget._hex;
  if (hex && fleet.planes.has(hex)) { mineMapWanted = false; drawMine(); openSheet(null); select(hex, true); return; }
  mineMapWanted = !mineMapWanted; drawMine();
});
setInterval(drawMine, 4000); drawMine();

// The Board tab's list of finished landings and take-offs that can be watched again.
function recentReplays() {
  if (!replay.ready) return "";
  const rows = replay.recent().filter(({ m }) => airlineFor(m.flight) && matchesFlightSearch(state.search, m.flight, prettyFlight(m.flight), m.reg)).slice(0, 8);
  const best = state.search ? [] : replayMoments();
  state.replayShown = [...rows, ...best];
  if (!rows.length) return "";
  const picks = best.length ? `<li class="again"><h3>${t("Moments from the last three hours")}</h3></li>` + best.map((q, i) => `<li class="brow-li"><button data-replay="${rows.length + i}" class="brow moment" title="${t("Replay")}">
      <span class="bd">▶</span><span class="f">${t(q.what)}</span><span class="w">${prettyFlight(q.m.flight)} · ${momentNote(q)}</span></button></li>`).join("") : "";
  return picks + `<li class="again"><h3>${t("Watch again")}</h3></li>` + rows.map(({ m }, i) => `<li class="brow-li"><button data-replay="${i}" class="brow" title="${t("Replay")}">
      <span class="bt">${hmIST(m.at)}</span><span class="bd">▶</span><span class="f">${prettyFlight(m.flight)}</span>
      <span class="w">${typeName(m.type) || ""}</span><span class="bn">${t(m.kind === "arr" ? "Landed" : "Departed")}</span></button></li>`).join("");
}

// ---------------- resize & loop ----------------
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  know?.resize();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, sharpest));
});

// Heading strip at the top: which way you are looking.
const compassCanvas = $("#compass canvas");
let compassShown = null;
function drawCompass() {
  if (!compassCanvas || window.innerWidth <= 1080) return;
  const dx = controls.target.x - camera.position.x, dz = controls.target.z - camera.position.z;
  const deg = Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360) % 360;
  if (deg === compassShown) return;
  compassShown = deg;
  const g = compassCanvas.getContext("2d"), W = 520, px = 5.2;
  const names = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" };
  g.clearRect(0, 0, W, 92); g.textAlign = "center"; g.font = '500 22px "JetBrains Mono", monospace';
  for (let o = -50; o <= 50; o++) {
    const d = (deg + o + 360) % 360; if (d % 5) continue;
    const x = W / 2 + o * px, big = d % 15 === 0;
    g.fillStyle = `rgba(241,243,246,${(1 - Math.abs(o) / 52) * (big ? 0.95 : 0.55)})`;
    g.fillRect(x - 1, big ? 62 : 68, 2, big ? 16 : 10);
    if (big && Math.abs(o) > 10) g.fillText(names[d] || String(d).padStart(3, "0"), x, 48);
  }
  g.fillStyle = "rgba(13,17,25,.88)"; g.strokeStyle = "#ffbf5f"; g.lineWidth = 2;
  g.beginPath(); g.roundRect(W / 2 - 48, 12, 96, 46, 7); g.fill(); g.stroke();
  g.fillStyle = "#ffbf5f"; g.font = '700 27px "JetBrains Mono", monospace'; g.fillText(String(deg).padStart(3, "0") + "°", W / 2 + 4, 45);
}

// If the picture is struggling to keep up, draw it a little less sharply.
let slowMs = 0, slowN = 0;
function watchSpeed(ms) {
  if (ms > 1000) return; // back from another tab, not a slow device
  slowMs += ms;
  if (++slowN < 60) return;
  const avg = slowMs / slowN; slowMs = slowN = 0;
  const now = renderer.getPixelRatio();
  if (avg > 48 && now > 0.85) { sharpest = Math.max(0.85, now * 0.8); renderer.setPixelRatio(sharpest); }
}

let last = performance.now();
let shadowTurn = 0;
let lastFollowPos = null;
let lastFollowHex = null;
// Phones draw at most 30 frames a second: smooth enough for taxiing planes, and it
// roughly halves the battery the page uses.
// Keep the live fleet authoritative. The explorer only reads a snapshot.
function readFlight(hex){
  const p=fleet.planes.get(hex);
  if(!p)return null;
  const ac=p.ac||{},memo=aircraftRegistry.get(ac.hex||hex),route=routeFor(p);
  return {type:ac.t||p.fr24?.type,reg:ac.r||memo?.registration,flight:flightLabel(p),
    airline:airlineFor(ac.flight),freighter:p.freighter,ground:p.onGround,divert:p.mover?.plan?.divert,
    observed:memo?.flights||[],board:state.boardList||[],record:route?.flightRecord,guessed:!!route?.guessed,
    from:mapEnd(route?.origin),to:mapEnd(route?.destination),
    here:[BOM_LL[0]-p.pos.z/110650,BOM_LL[1]+p.pos.x/105250]};
}
let aircraftExplorer;
for(const b of document.querySelectorAll("[data-aviation]"))b.addEventListener("click",async()=>{
  const hex=state.selected;
  try{
    const {explorer}=await import("./aviation-explorer.js");
    aircraftExplorer??=explorer({read:readFlight,distance:gcKm});
    if(!$("#ax-panel").open)aircraftExplorer.open(b.dataset.aviation,hex);
  }catch(error){
    console.warn("Explorer unavailable",error);$("#ax-panel").close();toast("Could not open the aircraft explorer.");
  }
});
const spotter=createSpotter({
  renderer,scene,fleet,toast,getSelected:()=>state.selected,
  recent:p=>(aircraftRegistry.get(p.hex)?.flights||[]).slice(-8).map(leg=>leg.callsign).filter(Boolean),
  describe:p=>({reg:p.ac.r||aircraftRegistry.get(p.hex)?.registration||"",flight:flightLabel(p)||"",type:p.ac.t||p.fr24?.type||""}),
  lighting(mode){
    if(!previousLight)previousLight={nightMode,nightChosen};
    photoLight=mode;
    if(!mode || mode==="current"){
      nightChosen=previousLight.nightChosen;setNightMode(previousLight.nightMode);
      if(!mode)previousLight=null;
    }else{nightChosen=true;setNightMode(mode==="night");}
  }
});
const MIN_FRAME_MS = isMobileDevice ? 1000 / 31 : 0;
function frame(now) {
  if (document.hidden) { requestAnimationFrame(frame); return; }
  if (MIN_FRAME_MS && now - last < MIN_FRAME_MS) { requestAnimationFrame(frame); return; }
  const real = (now - last) / 1000;
  if (document.body.classList.contains("ready")) watchSpeed(now - last);
  const dt = Math.min(0.1, real);
  last = now;
  if (know?.on) { try { know.tick(dt); } catch (e) { knowFailed(e); } requestAnimationFrame(frame); return; } // the airport waits, and catches up after
  // Back from another tab (or the page stalled): the browser paused us, so move the
  // estimated planes on by the time we missed, and jump live ones to where they are now.
  if (real > 1) fleet.fastForward(real - dt);
  fleet.tick(dt, spotter.active ? spotter.camera : camera, state.labels && !spotter.active);
  spotter.scan(now);
  const rp = replay.state;
  let replayDt = 0;
  if (rp.active) { replayDt = replay.tick(dt, camera); hideForReplay(); }
  airportTick(now, dt, fleet.planes);
  airportInfo?.bridges?.tick(rp.active && replayDt ? replayDt : dt, rp.active ? [...[...fleet.planes.values()].filter((p) => p.group.visible), rp.plane] : fleet.planes.values());
  weather.tick(dt, controls.target, camera.position.distanceTo(controls.target));
  airportInfo?.setWet?.(weather.state.wet);
  placeRouteTag();

  // follow mode: carry the camera along with the plane, but let the user orbit
  const fp = rp.active ? rp.plane : state.follow && fleet.planes.get(state.follow);
  // a different plane (or the same flight handed to a new record): start afresh,
  // or the distance between the two would be added to the camera as a jump
  const followKey = rp.active ? rp.plane.hex : state.follow;
  if (followKey !== lastFollowHex) { lastFollowPos = null; lastFollowHex = followKey; }
  if (fp) {
    if (lastFollowPos && !tween) {
      const delta = fp.pos.clone().sub(lastFollowPos);
      camera.position.add(delta);
      controls.target.add(delta);
    } else if (tween) {
      // the camera's end point moves with the plane too, so a fast plane is
      // still centred and at the right distance when the glide finishes
      tween.toPos.add(fp.pos.clone().sub(tween.toTgt));
      tween.toTgt.copy(fp.pos);
    }
    lastFollowPos = fp.pos.clone();
  } else lastFollowPos = null;

  const sp = state.selected && fleet.planes.get(state.selected);
  if (sp) {
    ring.visible = true;
    ring.position.set(sp.pos.x, 1.2, sp.pos.z);
    ring.scale.setScalar(((sp.span || 36) * 0.65 + 4) * (sp.zoom || 1));
    drop.visible = sp.pos.y > 20;
    const a = drop.geometry.attributes.position.array;
    a[0] = sp.pos.x; a[1] = 0; a[2] = sp.pos.z; a[3] = sp.pos.x; a[4] = sp.pos.y; a[5] = sp.pos.z;
    drop.geometry.attributes.position.needsUpdate = true;
    drop.computeLineDistances();
    drop.material.dashSize = drop.material.gapSize = Math.max(6, camera.position.distanceTo(sp.pos) / 120);
    if (Math.floor(now / 1000) !== Math.floor((now - dt * 1000) / 1000)) renderCard();
  }

  if (seat.on) {
    tween = null;
    ring.visible = drop.visible = routeLine.visible = false; routeTag.hidden = true;
    if (!seat.update()) { leaveSeat(); toast(t("That plane has left the model, so we've put you back outside.")); }
  }
  else if (director.on && rp.active) {
    tween = null; ring.visible = drop.visible = routeLine.visible = false; routeTag.hidden = true;
    const i = replay.info();
    director.update(dt, rp.plane, { phase: i.phase, toEvent: rp.rate === "auto" ? i.toEvent : i.toEvent / rp.rate, playing: rp.playing, speed: i.speed });
  } else {
    stepTween(now);
    stepCamPad(dt);
    controls.update();
    keepPlaneInView(now);
  }
  if (rideOpen()) drawRide(now);
  if (sound.on) sound.update(dt, rp.active ? [rp.plane] : visiblePlanes(), { inside: seat.on ? seat.plane() : director.on && director.shot === "seat" ? rp.plane : null, still: rp.active && !rp.playing });
  // shadow camera follows the view target so shadows stay crisp where you look
  sun.target.position.set(controls.target.x * 0.5, 0, controls.target.z * 0.5);
  sun.position.copy(sun.target.position).addScaledVector(sunDir.copy(atmosphere.light), 7500);
  atmosphere.tick(now);
  // keep fine ground markings steady when looking from far away
  const near = director.on && director.shot === "seat" ? (isMobileDevice ? 1.1 : 0.5) : Math.max(2, Math.min(THREE.MathUtils.clamp(camera.position.y * 0.05, 5, 220), camera.position.distanceTo(controls.target) * 0.2));
  if (!seat.on && Math.abs(near - camera.near) > camera.near * 0.15) { camera.near = near; camera.updateProjectionMatrix(); }
  // Shadows creep along slowly: phones refresh them every third picture.
  if (isMobileDevice) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = shadowTurn++ % 3 === 0; }
  if(spotter.active){
    ring.visible=drop.visible=routeLine.visible=false;
    try{
      if(!spotter.render(dt))renderer.render(scene,camera);
    }catch(error){
      console.warn("Spotter preview unavailable",error);
      $("#photo-panel").close();toast("Camera unavailable on this device.");
    }
  }else seat.render(renderer, scene, nightMode, weather.state.rain, reduceMotion);
  updateLabels();
  drawCompass();
  requestAnimationFrame(frame);
}

// ---------------- weather ----------------
// Mumbai's latest airport weather report: haze, cloud, rain on the model, and the
// wind decides which way the runway is used when no flight tells us.
async function loadWeather() {
  try {
    const d = await fetch("/api/weather").then((r) => r.json());
    if (!d?.wx) return;
    const force = new URLSearchParams(location.search).get("wx"); // testing aid: ?wx=RA or ?wx=BKN
    if (force) Object.assign(d.wx, /^(FEW|SCT|BKN|OVC)$/.test(force) ? { cover: ["", "FEW", "SCT", "BKN", "OVC"].indexOf(force) } : { wx: force, cover: 3, visKm: 4 });
    state.weather = d.wx;
    weather.apply(d.wx, nightMode);
    setNightMode(nightMode); // re-light for the new sky
    fleet.airport?.setWind(d.wx);
    renderWeather();
  } catch (e) { /* keep the last sky */ }
}
function renderWeather() {
  const el = $("#wx");
  const wx = state.weather;
  if (!el || !wx) return;
  const rw = fleet.airport?.defaultEnd()?.name;
  airportInfo?.setActiveRunway?.(rw);
  const text = describeWeather(wx, t);
  const freshness = describeWeatherFreshness(wx);
  const reportLabel = t(freshness.stale ? "weather report out of date" : wx.obsTime && freshness.ageMs >= 60e3 ? "weather report {n} min ago" : "weather report just in", { n: Math.floor((freshness.ageMs || 0) / 60e3) });
  el.hidden = false;
  // phones have room for one line, so the age of the report is left out there
  const extra = document.createElement("span"); extra.className = "wx-extra"; extra.textContent = ` · ${reportLabel}`;
  el.replaceChildren(text || "", extra, rw ? ` · ${t("runway {n}", { n: rw })}` : "");
  if (rw) { const use = document.createElement("span"); use.className = "wx-extra"; use.textContent = ` ${t("in use")}`; el.append(use); }
  el.title = wx.raw ? `${t("Airport weather report")}: ${wx.raw}` : reportLabel;
}
setInterval(renderWeather, 60 * 1000);

// ---------------- boot ----------------
const LOAD_STEPS = ["Unrolling the runways…", "Folding the paper planes…", "Raising the terminals and the tower…", "Tuning in to the planes…"];
function loadStep(i) {
  const el = $("#loading");
  if (!el) return;
  el.querySelector(".load-text").textContent = t(LOAD_STEPS[i]);
  el.querySelector(".load-step").textContent = t("Step {n} of {m}", { n: i + 1, m: LOAD_STEPS.length });
  el.querySelector(".load-bar i").style.width = `${Math.round(((i + 0.5) / LOAD_STEPS.length) * 100)}%`;
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30))); // let it paint
}
const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);

async function boot() {
  camera.position.set(-9000, 11000, 14000);
  await loadStep(0);
  controls.target.set(0, 0, 0);
  // Blender-built aircraft models: wait briefly, never block the airport for them
  const models = Promise.race([loadAircraftModels(), new Promise((r) => setTimeout(r, 2500))]);
  const data = await fetch("/data/bom.json").then((r) => r.json());
  await loadStep(1);
  await models;
  await loadStep(2);
  // The airport layout first: it works out where each plane parks and adds the
  // jet-bridge arms that reach out to them, which the scene then draws.
  fleet.airport = new Airport(data);
  const { group, info, tick } = buildScene(data, renderer, { mobile: isMobileDevice });
  scene.add(group);
  airportInfo = info;
  airportTick = tick || (() => {});
  setNightMode(nightMode);
  // a parked plane placed from the schedule can make room for a live arrival
  fleet.airport.evict = (hex) => {
    const q = fleet.planes.get(hex);
    if (!q || !q.scheduled || q.departing) return false;
    fleet.remove(hex);
    if (state.selected === hex) closeCard();
    return true;
  };
  fleet.isArrival = (p) => {
    const board = boardRoute(p);
    p.boardFlight = board?.board ? board.flightRecord : null;
    p.boardRunway = board?.board ? board.runway || null : null;
    return classify(p) === "arr";
  };
  fleet.isDepartingGround = (p) => { const r = routeFor(p); return !!(r && r.origin?.icao_code === "VABB" && r.destination?.icao_code !== "VABB"); };
  fleet.isOverflight = (p) => classify(p) === "other";
  fleet.onGaveUp = (p) => {
    if (state.selected === p.hex) {
      closeCard();
      toast(t("We lost track of {f} on the ground, so we've taken our estimate off the map.", { f: flightLabel(p) || p.ac?.r || p.hex }));
    }
  };
  fleet.onDeparted = (p) => {
    if (state.selected === p.hex) {
      closeCard();
      toast(t("{f} has climbed past 5,000 ft. Off it goes. Bon voyage! ✈", { f: flightLabel(p) || p.ac?.r || p.hex }));
    }
  };
  setupViews(info);
  setTimeout(() => replay.load().then(renderCard), 9000); // so the Replay button is ready
  requestAnimationFrame(frame);
  VIEWS.home();
  loadWeather();
  await loadStep(3);
  await within(poll(), 6000);
  $("#loading .load-bar i").style.width = "100%";
  await new Promise((r) => setTimeout(r, 150));
  document.body.classList.add("ready");
  setTimeout(welcome, 3500);
  // The detailed terminals keep loading on their own; the city fills in next.
  setTimeout(() => info.buildCity?.({ mobile: isMobileDevice }), 120);
  loadGateMap().finally(loadBoard);
  setInterval(loadWeather, 30 * 60 * 1000);
  setInterval(loadBoard, 30 * 60 * 1000);
  setInterval(loadGateMap, 10 * 60 * 1000);
}
boot().catch((e) => {
  console.error(e);
  $("#loading").textContent = t("The model fell off the shelf. Please refresh.");
});
