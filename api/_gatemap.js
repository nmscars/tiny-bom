// Learns where Mumbai's numbered gates really are.
//
// Open map data has no gate numbers for Mumbai, but the airport board names a
// gate for many departures. When a plane's transponder is heard standing still
// on the ground and the board names its gate, we note that spot. Each gate's
// position is the running average of what we've seen, saved in Vercel's
// Runtime Cache so it survives new deployments and builds up over the days.

import { getRoutes } from "./routes.js";

const LAT = 19.0887, LON = 72.8679;
const KEY = "gatemap-v1";
let learned = null;        // { "T2|45A1": { lat, lon, n, t } }
let loadedAt = 0, dirty = false, savedAt = 0;
const lastSeen = new Map(); // hex -> time we last counted it

// Where each aircraft was last heard standing still at Mumbai, by registration
// (or transponder code). When the board later lists it with its transponder off,
// the page parks it on that real spot instead of a guessed stand.
const PARKED_KEY = "parked-v1";
const PARKED_KEEP = 30 * 3600e3;
let parked = null, parkedLoadedAt = 0, parkedDirty = false, parkedSavedAt = 0;
export async function getParkedSpots() {
  if (!parked || Date.now() - parkedLoadedAt > 10 * 60e3) {
    const cache = await store();
    const saved = await cache?.get(PARKED_KEY).catch(() => null);
    parked = { ...(saved || {}), ...(parked || {}) };
    parkedLoadedAt = Date.now();
  }
  const cut = Date.now() - PARKED_KEEP;
  for (const [k, v] of Object.entries(parked)) if (v.t < cut) delete parked[k];
  return parked;
}
async function rememberParked(acList) {
  const map = await getParkedSpots();
  const now = Date.now();
  for (const a of acList) {
    if (a.alt_baro !== "ground" || (a.gs ?? 99) > 1 || typeof a.lat !== "number" || km(a.lat, a.lon) > 4) continue;
    const key = norm(a.r) || norm(a.hex);
    if (!key) continue;
    const old = map[key];
    // the same spot again only refreshes the time now and then
    if (old && Math.hypot((a.lat - old.lat) * 111000, (a.lon - old.lon) * 105000) < 15 && now - old.t < 15 * 60e3) continue;
    map[key] = { lat: +a.lat.toFixed(6), lon: +a.lon.toFixed(6), t: now };
    parkedDirty = true;
  }
  if (parkedDirty && now - parkedSavedAt > 3 * 60e3) {
    const cache = await store();
    const saved = (await cache?.get(PARKED_KEY).catch(() => null)) || {};
    for (const [k, v] of Object.entries(map)) if (!saved[k] || saved[k].t <= v.t) saved[k] = v;
    const cut = now - PARKED_KEEP;
    for (const [k, v] of Object.entries(saved)) if (v.t < cut) delete saved[k];
    await cache?.set(PARKED_KEY, saved, { ttl: 2 * 86400, name: "parked-spots" }).catch(() => {});
    parked = saved; parkedDirty = false; parkedSavedAt = now;
  }
}

// When each airline's planes were last heard near Mumbai (by call-sign prefix,
// e.g. "SEJ" for SpiceJet). The page uses it to spot airlines whose timetable
// still lists flights that never turn up, such as one that has stopped flying.
const SEEN_KEY = "airline-seen-v1";
let airSeen = null, airLoadedAt = 0, airDirty = false, airSavedAt = 0;
export async function getAirlineSeen() {
  if (!airSeen || Date.now() - airLoadedAt > 10 * 60e3) {
    const cache = await store();
    const saved = await cache?.get(SEEN_KEY).catch(() => null);
    const mine = airSeen || { since: Date.now(), seen: {} };
    airSeen = { since: Math.min(saved?.since || Infinity, mine.since), seen: { ...(saved?.seen || {}) } };
    for (const [k, t] of Object.entries(mine.seen)) if (!(airSeen.seen[k] >= t)) airSeen.seen[k] = t;
    airLoadedAt = Date.now();
  }
  return airSeen;
}
async function rememberAirlines(acList) {
  const d = await getAirlineSeen();
  const now = Date.now();
  for (const a of acList) {
    const m = /^([A-Z]{3})\d/.exec(String(a.flight || "").trim().toUpperCase());
    if (!m || typeof a.lat !== "number" || km(a.lat, a.lon) > 80) continue;
    if (now - (d.seen[m[1]] || 0) > 5 * 60e3) { d.seen[m[1]] = now; airDirty = true; }
  }
  if (airDirty && now - airSavedAt > 5 * 60e3) {
    const cache = await store();
    const saved = (await cache?.get(SEEN_KEY).catch(() => null)) || { since: d.since, seen: {} };
    saved.since = Math.min(saved.since || d.since, d.since);
    for (const [k, t] of Object.entries(d.seen)) if (!(saved.seen[k] >= t)) saved.seen[k] = t;
    await cache?.set(SEEN_KEY, saved, { ttl: 60 * 86400, name: "airline-seen" }).catch(() => {});
    airSeen = saved; airDirty = false; airSavedAt = now;
  }
}

async function store() {
  try { const { getCache } = await import("@vercel/functions"); return getCache({ namespace: "tinybom" }); }
  catch { return null; }
}

// The two terminals are 2 km apart. A "Terminal 2" gate learned beside Terminal 1
// (a bus gate, or the board listing the plane's next flight) says nothing useful.
const BETWEEN_LON = 72.8641;
export function wrongTerminal(key, lon) {
  return (key.startsWith("T2|") && lon < BETWEEN_LON) || (key.startsWith("T1|") && lon > BETWEEN_LON);
}
function dropWrong(map) {
  for (const [k, v] of Object.entries(map)) if (wrongTerminal(k, v.lon)) delete map[k];
  return map;
}

export async function getGateMap() {
  if (!learned || Date.now() - loadedAt > 10 * 60e3) {
    const cache = await store();
    const saved = await cache?.get(KEY).catch(() => null);
    learned = dropWrong({ ...(saved || {}), ...(learned || {}) });
    loadedAt = Date.now();
  }
  return learned;
}

const norm = (v) => String(v || "").toUpperCase().replace(/[\s-]+/g, "");
const km = (lat, lon) => Math.hypot((lat - LAT) * 111, (lon - LON) * 105);

let testBoard = null;
export function __setBoardForTest(b) { testBoard = b; }

export async function learnGates(acList) {
  try { await rememberParked(acList); } catch { /* best-effort */ }
  try { await rememberAirlines(acList); } catch { /* best-effort */ }
  try {
    const board = testBoard || await getRoutes().catch(() => null);
    const flights = (board?.flights || []).filter((f) => f.gate && f.time);
    if (!flights.length) return;
    const map = await getGateMap();
    const now = Date.now();
    for (const a of acList) {
      if (a.alt_baro !== "ground" || (a.gs ?? 99) > 1 || km(a.lat, a.lon) > 4) continue;
      if (now - (lastSeen.get(a.hex) || 0) < 10 * 60e3) continue;
      const hex = norm(a.hex), reg = norm(a.r);
      const f = flights.find((x) => Math.abs(x.time - now) < 5 * 3600e3 &&
        ((hex && norm(x.hex) === hex) || (reg && norm(x.reg) === reg)));
      if (!f) continue;
      lastSeen.set(a.hex, now);
      const key = `T${f.terminal || "?"}|${String(f.gate).toUpperCase()}`;
      if (wrongTerminal(key, a.lon)) continue;
      const g = map[key] || { lat: a.lat, lon: a.lon, n: 0 };
      // A spot far from the running average is a different stand (or a wrong
      // gate on the board); start afresh only if the old one was a single sighting.
      if (g.n > 1 && Math.hypot((a.lat - g.lat) * 111000, (a.lon - g.lon) * 105000) > 150) continue;
      const n = Math.min(g.n, 29);
      map[key] = { lat: (g.lat * n + a.lat) / (n + 1), lon: (g.lon * n + a.lon) / (n + 1), n: g.n + 1, t: now };
      dirty = true;
    }
    if (dirty && now - savedAt > 5 * 60e3) {
      const cache = await store();
      const saved = (await cache?.get(KEY).catch(() => null)) || {};
      for (const [k, v] of Object.entries(map)) if (!saved[k] || saved[k].n <= v.n) saved[k] = v;
      dropWrong(saved);
      await cache?.set(KEY, saved, { ttl: 180 * 86400, name: "gate-map" }).catch(() => {});
      learned = saved; dirty = false; savedAt = now;
    }
  } catch { /* learning is best-effort */ }
}
