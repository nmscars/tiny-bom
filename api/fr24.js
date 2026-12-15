// Flightradar24 look-up for one flight (by call-sign): true origin, destination,
// aircraft type and the airline whose paint it wears.
//
// The token lives only in the server setting FR24_TOKEN (never in the page).
// Credits: 8 per flight found, 1 per airport name, 1 for "not found".
// The page only asks about planes the airport board doesn't cover, each answer
// is shared with every visitor for 6 hours, and only call-signs that are flying
// near Mumbai right now are looked up, so strangers can't spend the credits.

import { getFlights } from "./flights.js";

const TOKEN = process.env.FR24_TOKEN;
const BASE = "https://fr24api.flightradar24.com/api";
const airportMemo = new Map();

async function fr24(path) {
  const r = await fetch(BASE + path, {
    headers: { Accept: "application/json", "Accept-Version": "v1", Authorization: `Bearer ${TOKEN}` },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function airport(icao, iata) {
  if (!icao) return null;
  if (!airportMemo.has(icao)) {
    airportMemo.set(icao, fr24(`/static/airports/${encodeURIComponent(icao)}/light`).catch(() => null));
  }
  const a = await airportMemo.get(icao);
  return { icao, iata: iata || a?.iata || null, name: a?.name || null };
}

export async function lookupFr24(cs) {
  if (!TOKEN) return { found: false, note: "no token" };
  if (!/^[A-Z0-9]{3,8}$/.test(cs)) return { found: false, note: "bad call-sign" };
  const live = await getFlights().catch(() => null);
  if (!live || !live.ac.some((a) => (a.flight || "").toUpperCase() === cs)) return { found: false, note: "not near Mumbai" };
  const d = await fr24(`/live/flight-positions/full?callsigns=${encodeURIComponent(cs)}`);
  const f = (d.data || [])[0];
  if (!f) return { found: false };
  const [orig, dest] = await Promise.all([airport(f.orig_icao, f.orig_iata), airport(f.dest_icao, f.dest_iata)]);
  return {
    found: true,
    cs,
    hex: (f.hex || "").toLowerCase(),
    flight: f.flight || null,
    type: f.type || null,
    reg: f.reg || null,
    painted_as: f.painted_as || null,
    operating_as: f.operating_as || null,
    orig,
    dest,
  };
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  const cs = String(req.query?.cs || "").toUpperCase().trim();
  try {
    const body = await lookupFr24(cs);
    res.setHeader("Cache-Control", body.found ? "public, s-maxage=21600" : "public, s-maxage=900");
    res.status(200).send(JSON.stringify(body));
  } catch (e) {
    res.setHeader("Cache-Control", "public, s-maxage=600");
    res.status(200).send(JSON.stringify({ found: false, note: String(e.message || e) }));
  }
}
