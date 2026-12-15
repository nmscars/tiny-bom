// Relay for live aircraft positions around Mumbai airport (BOM / VABB).
// adsb.lol does not let browsers read it directly, so this small function
// fetches it on the server and passes it on. adsb.fi is the fallback.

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

// Ask every feed at once and merge them, keeping the freshest report per aircraft.
export async function getFlights() {
  const asks = [...SOURCES.map((s) => ({ name: s.name, go: () => fetchWithTimeout(s.url, 6000) })), { name: "FlyItalyADSB", go: flyItaly }];
  const results = await Promise.allSettled(asks.map((a) => a.go()));
  const merged = new Map();
  const used = [];
  results.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    used.push(asks[i].name);
    for (const a of clean(r.value.ac || r.value.aircraft || [])) {
      const prev = merged.get(a.hex);
      if (!prev || (a.seen_pos ?? 99) < (prev.seen_pos ?? 99)) merged.set(a.hex, { ...prev, ...a });
    }
  });
  if (!used.length) throw new Error("no source");
  return { source: used.join("+"), now: Date.now(), ac: [...merged.values()] };
}

export default async function handler(req, res) {
  try {
    const body = await getFlights();
    res.setHeader("Cache-Control", "public, s-maxage=4, stale-while-revalidate=10");
    res.setHeader("Content-Type", "application/json");
    res.status(200).send(JSON.stringify(body));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(502).json({ error: "Flight data is taking a nap. Trying again shortly." });
  }
}
