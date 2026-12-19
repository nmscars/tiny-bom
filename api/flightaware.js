// FlightAware AeroAPI check for one Mumbai departure: its latest estimated
// pushback (gate-out) time and status, so a plane parked on the model waits
// for a delay the airport board hasn't caught up with.
//
// The key lives only in the server setting FLIGHTAWARE_KEY (never in the page).
// Cost: one result set ($0.005) per check. To stay inside FlightAware's free
// $5 a month:
//  - only flights on today's Mumbai departures board can be checked, so
//    strangers can't spend the allowance on other flights;
//  - each answer is shared with every visitor for 15 minutes;
//  - each server instance stops after FA_DAILY_CAP checks a day (default 30).

import { getRoutes } from "./routes.js";

const KEY = process.env.FLIGHTAWARE_KEY;
const DAILY_CAP = Number(process.env.FA_DAILY_CAP) || 30;
const BASE = "https://aeroapi.flightaware.com/aeroapi";
const memo = new Map(); // ident -> { t, body }
let day = "", used = 0;

const ms = (iso) => (iso ? Date.parse(iso) || null : null);

export async function checkDeparture(ident) {
  if (!KEY) return { found: false, note: "no key" };
  if (!/^[A-Z0-9]{3,8}$/.test(ident)) return { found: false, note: "bad flight number" };
  const hit = memo.get(ident);
  if (hit && Date.now() - hit.t < 15 * 60e3) return hit.body;

  const board = await getRoutes().catch(() => null);
  const dep = (board?.flights || []).find((f) => f.dir === "dep" && [f.cs, f.num].some((v) => String(v || "").toUpperCase() === ident));
  if (!dep) return { found: false, note: "not on the Mumbai departures board" };

  const today = new Date().toISOString().slice(0, 10);
  if (day !== today) { day = today; used = 0; }
  if (used >= DAILY_CAP) return { found: false, note: "daily allowance used" };
  used++;

  const r = await fetch(`${BASE}/flights/${encodeURIComponent(ident)}?ident_type=designator&max_pages=1`, {
    headers: { Accept: "application/json", "x-apikey": KEY },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = await r.json();
  // The leg out of Mumbai closest to the board's time.
  const planned = dep.scheduledTime || dep.time;
  const legs = (d.flights || []).filter((f) => f.origin?.code_icao === "VABB" || f.origin?.code === "VABB");
  legs.sort((a, b) => Math.abs((ms(a.scheduled_out) || 0) - planned) - Math.abs((ms(b.scheduled_out) || 0) - planned));
  const f = legs[0];
  if (!f || Math.abs((ms(f.scheduled_out) || 0) - planned) > 18 * 3600e3) {
    const body = { found: false, note: "no matching leg", checkedAt: Date.now() };
    memo.set(ident, { t: Date.now(), body });
    return body;
  }
  const body = {
    found: true,
    ident,
    checkedAt: Date.now(),
    status: f.status || null,
    cancelled: !!f.cancelled,
    scheduledOut: ms(f.scheduled_out),
    estimatedOut: ms(f.estimated_out),
    actualOut: ms(f.actual_out),
    estimatedOff: ms(f.estimated_off),
    actualOff: ms(f.actual_off),
    gate: f.gate_origin || null,
    reg: f.registration || null,
  };
  memo.set(ident, { t: Date.now(), body });
  return body;
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  const ident = String(req.query?.ident || "").toUpperCase().replace(/\s+/g, "").trim();
  try {
    const body = await checkDeparture(ident);
    res.setHeader("Cache-Control", body.found || body.note === "no matching leg" ? "public, s-maxage=900, stale-while-revalidate=300" : "public, s-maxage=300");
    res.status(200).send(JSON.stringify(body));
  } catch (e) {
    res.setHeader("Cache-Control", "public, s-maxage=300");
    res.status(200).send(JSON.stringify({ found: false, note: String(e.message || e) }));
  }
}
