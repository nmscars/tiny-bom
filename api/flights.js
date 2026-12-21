// Relay for live aircraft positions around Mumbai airport (BOM / VABB).
// adsb.lol does not let browsers read it directly, so this small function
// fetches it on the server and passes it on. adsb.fi is the fallback.

import { learnGates } from "./_gatemap.js";
import { recordHistory } from "./_history.js";

const LAT = 19.0887;
const LON = 72.8679;
const RADIUS_NM = 40;

const SOURCES = [
  { name: "adsb.lol", url: `https://api.adsb.lol/v2/point/${LAT}/${LON}/${RADIUS_NM}` },
  { name: "adsb.fi", url: `https://opendata.adsb.fi/api/v2/lat/${LAT}/lon/${LON}/dist/${RADIUS_NM}` },
];

const KEEP = ["hex", "flight", "r", "t", "alt_baro", "alt_geom", "gs", "track", "baro_rate", "geom_rate", "lat", "lon", "seen_pos", "category", "squawk"];

async function fetchWithTimeout(url, ms, headers = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "tiny-bom/1.0", ...headers } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

function clean(list) {
  return list
    .filter((a) => typeof a.lat === "number" && typeof a.lon === "number")
    .map((a) => {
      const o = {};
      for (const k of KEEP) if (a[k] !== undefined) o[k] = a[k];
      if (o.flight) o.flight = o.flight.trim();
      if (o.flight && !/[A-Z0-9]/i.test(o.flight)) delete o.flight; // "@@@@@@@@" means no call sign
      return o;
    });
}

// A third volunteer network, FlyItalyADSB (free key in the server setting FLYITALYADSB_KEY).
// Its free key allows 30 asks a minute, so it is asked at most every 10 s and the
// answer is reused in between (with the ages moved on); after a "too many" it rests a minute.
const FIA_KEY = process.env.FLYITALYADSB_KEY;
const FIA_URL = `https://api.flyitalyadsb.com/v2/lat/${LAT}/lon/${LON}/dist/${Math.round(RADIUS_NM * 1.852)}`;
const fia = { at: 0, data: null, restUntil: 0, pending: null };
function aged() {
  const extra = (Date.now() - fia.at) / 1000;
  return { ac: (fia.data.ac || fia.data.aircraft || []).map((a) => ({ ...a, seen_pos: (a.seen_pos ?? a.seen ?? 0) + extra })) };
}
async function flyItaly() {
  if (!FIA_KEY) throw new Error("no key");
  const now = Date.now();
  const fresh = fia.data && now - fia.at < 10000;
  if (!fresh && now >= fia.restUntil && !fia.pending) {
    fia.pending = fetchWithTimeout(FIA_URL, 6000, { "X-Api-Key": FIA_KEY })
      .then((d) => { fia.data = d; fia.at = Date.now(); })
      .catch((e) => { if (/429/.test(e.message)) fia.restUntil = Date.now() + 60000; })
      .finally(() => { fia.pending = null; });
  }
  if (fia.pending) await fia.pending;
  if (!fia.data || Date.now() - fia.at > 30000) throw new Error("no recent answer");
  return aged();
}

// A fourth volunteer network, OpenSky. Without an account it allows only a few hundred
// asks a day, so it is asked every 4 minutes; with a free account (server settings
// OPENSKY_CLIENT_ID and OPENSKY_CLIENT_SECRET) every 30 s. It can be slow, so we never
// wait more than ~3 s for it: a late answer is kept for the next request.
const OS_ID = process.env.OPENSKY_CLIENT_ID, OS_SECRET = process.env.OPENSKY_CLIENT_SECRET;
const OS_EVERY = OS_ID && OS_SECRET ? 30000 : 240000;
const D = RADIUS_NM / 60;
const OS_URL = `https://opensky-network.org/api/states/all?lamin=${(LAT - D).toFixed(2)}&lamax=${(LAT + D).toFixed(2)}&lomin=${(LON - D * 1.06).toFixed(2)}&lomax=${(LON + D * 1.06).toFixed(2)}&extended=1`;
const os = { at: 0, tried: 0, data: null, restUntil: 0, pending: null, token: null, tokenUntil: 0, err: null };
async function osToken() {
  if (!OS_ID || !OS_SECRET) return null;
  if (os.token && Date.now() < os.tokenUntil) return os.token;
  const r = await fetch("https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: OS_ID, client_secret: OS_SECRET }),
  });
  if (!r.ok) throw new Error(`token HTTP ${r.status}`);
  const j = await r.json();
  os.token = j.access_token;
  os.tokenUntil = Date.now() + Math.max(60, (j.expires_in || 1800) - 120) * 1000;
  return os.token;
}
const CAT = { 2: "A1", 3: "A2", 4: "A3", 5: "A4", 6: "A5", 7: "A6", 8: "A7" };
function fromOpenSky(d, t) {
  const now = Date.now() / 1000;
  return (d.states || []).filter((s) => typeof s[5] === "number" && typeof s[6] === "number").map((s) => ({
    hex: String(s[0]).toLowerCase(),
    flight: (s[1] || "").trim() || undefined,
    lat: s[6], lon: s[5],
    alt_baro: s[8] ? "ground" : typeof s[7] === "number" ? Math.round(s[7] * 3.28084) : undefined,
    alt_geom: typeof s[13] === "number" ? Math.round(s[13] * 3.28084) : undefined,
    gs: typeof s[9] === "number" ? Math.round(s[9] * 1.94384) : undefined,
    track: typeof s[10] === "number" ? s[10] : undefined,
    baro_rate: typeof s[11] === "number" ? Math.round(s[11] * 196.85) : undefined,
    category: CAT[s[17]],
    squawk: s[14] || undefined,
    seen_pos: Math.max(0, now - (s[3] || s[4] || now)) + (Date.now() - t) / 1000,
  }));
}
// OpenSky refuses connections from Vercel's (cloud) servers, so it stays switched off
// unless OPENSKY_ENABLE=1 is set in the server settings.
const OS_ON = process.env.OPENSKY_ENABLE === "1";
async function openSky() {
  if (!OS_ON) throw new Error("off: OpenSky does not accept connections from our server");
  const now = Date.now();
  if (now - os.tried >= OS_EVERY && now >= os.restUntil && !os.pending) {
    os.tried = now;
    os.pending = (async () => {
      const tok = await osToken();
      const d = await fetchWithTimeout(OS_URL, 15000, tok ? { Authorization: `Bearer ${tok}` } : {});
      os.data = d; os.at = Date.now(); os.err = null;
    })()
      .catch((e) => { os.err = e.message; if (/429/.test(e.message)) os.restUntil = Date.now() + 10 * 60000; })
      .finally(() => { os.pending = null; });
  }
  if (os.pending) await Promise.race([os.pending, new Promise((r) => setTimeout(r, 3000))]);
  // positions older than ~5 min are no use (anonymous answers can be up to 4 min old)
  if (!os.data || Date.now() - os.at > 300000) throw new Error(os.err || "no recent answer");
  return { ac: fromOpenSky(os.data, os.at).filter((a) => a.seen_pos < 60) };
}

// Ask every feed at once and merge them, keeping the freshest report per aircraft.
export async function getFlights() {
  const asks = [...SOURCES.map((s) => ({ name: s.name, go: () => fetchWithTimeout(s.url, 6000) })), { name: "FlyItalyADSB", go: flyItaly }, { name: "OpenSky", go: openSky }];
  const results = await Promise.allSettled(asks.map((a) => a.go()));
  const merged = new Map();
  const used = [], counts = {};
  results.forEach((r, i) => {
    if (r.status !== "fulfilled") { counts[asks[i].name] = String(r.reason?.message || "failed").slice(0, 60); return; }
    used.push(asks[i].name);
    const list = clean(r.value.ac || r.value.aircraft || []);
    counts[asks[i].name] = list.length;
    for (const a of list) {
      const prev = merged.get(a.hex);
      if (!prev || (a.seen_pos ?? 99) < (prev.seen_pos ?? 99)) merged.set(a.hex, { ...prev, ...a });
    }
  });
  if (!used.length) throw new Error("no source");
  return { source: used.join("+"), sources: counts, now: Date.now(), ac: [...merged.values()].map(fixReg) };
}

export default async function handler(req, res) {
  try {
    const body = await getFlights();
    await learnGates(body.ac);
    try { await recordHistory(body.ac); } catch (e) { console.warn("history record failed", e?.message); }
    res.setHeader("Cache-Control", "public, s-maxage=4, stale-while-revalidate=10");
    res.setHeader("Content-Type", "application/json");
    res.status(200).send(JSON.stringify(body));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ error: "Flight data is taking a nap. Trying again shortly." });
  }
}

// The free feeds share a community aircraft database that has the odd typo (it lists
// IndiGo's VT-NOC as "VY-NOC"). An aircraft's transponder code is allocated by country,
// so a registration that doesn't carry that country's prefix is a typo. India's block is
// 800000-83FFFF and every Indian registration starts "VT-".
export function fixReg(a) {
  const hex = parseInt(String(a.hex || "").replace(/^~/, ""), 16);
  const r = String(a.r || "").trim().toUpperCase();
  if (!r || !(hex >= 0x800000 && hex <= 0x83ffff)) return a;
  if (r.startsWith("VT-")) return a;
  const m = r.match(/^V[A-Z]-?([A-Z]{3})$/) || r.match(/^VT([A-Z]{3})$/);
  return { ...a, r: m ? `VT-${m[1]}` : undefined };
}
