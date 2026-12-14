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

async function fetchWithTimeout(url, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "tiny-bom/1.0" } });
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

// Ask both feeds at once and merge them, keeping the freshest report per aircraft.
export async function getFlights() {
  const results = await Promise.allSettled(SOURCES.map((s) => fetchWithTimeout(s.url, 6000)));
  const merged = new Map();
  const used = [];
  results.forEach((r, i) => {
    if (r.status !== "fulfilled") return;
    used.push(SOURCES[i].name);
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
