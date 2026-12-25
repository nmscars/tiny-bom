// Today's arrivals and departures board for Mumbai (VABB), from AeroDataBox.
import { scheduledPushbackAt } from "../public/js/flight-planning.js";
// This is where the site gets each flight's real origin / destination.
//
// The key lives only in the server setting AERODATABOX_KEY (never in the page).
// The free plan allows 400 units a month and one board costs 2 units, so the
// board is fetched at most once every 4 hours and shared with every visitor.

const KEY = process.env.AERODATABOX_KEY;
const HOST = "aerodatabox.p.rapidapi.com";
const BOARD_REFRESH_SECONDS = 4 * 3600; // 4-hour refresh uses about 360 of the 400 monthly units
// When the month's allowance is running short, reads are spaced out to last longer, up
// to nine hours apart (each read looks nine hours ahead, so the board never runs dry).
const SLOWEST_SECONDS = 9 * 3600;
export function refreshSeconds(quota, now = Date.now()) {
  if (!quota?.resetAt || quota.resetAt <= now) return BOARD_REFRESH_SECONDS;
  const reads = Math.floor((quota.remaining ?? 400) / 2);
  return Math.round(Math.min(SLOWEST_SECONDS, Math.max(BOARD_REFRESH_SECONDS, (quota.resetAt - now) / 1000 / Math.max(1, reads))));
}
let memo = null; // { t, body } while this server instance stays warm

// The board sometimes files an airline under the wrong company when two share an
// IATA code (Akasa "QP" shows up as "Starlight Airline", Star Air "S5" as "Shuttle America").
// For carriers that fly from Mumbai, trust the IATA code.
const FIX_AIRLINE = {
  QP: { icao: "AKJ", name: "Akasa Air" },
  S5: { icao: "SDG", name: "Star Air" },
  "6E": { icao: "IGO", name: "IndiGo" },
  AI: { icao: "AIC", name: "Air India" },
  IX: { icao: "AXB", name: "Air India Express" },
  SG: { icao: "SEJ", name: "SpiceJet" },
  "9I": { icao: "LLR", name: "Alliance Air" },
  IC: { icao: "FLG", name: "fly91" },
};
function icaoOf(a) {
  return FIX_AIRLINE[a?.iata]?.icao || a?.icao || null;
}

const SMALL = { Adampur: ["VIAX", "AIP", 31.4338, 75.7588], Jalgaon: ["VAJL", "JLG", 20.9619, 75.6267], Durgapur: ["VEDG", "RDP", 23.6225, 87.243] };
function slimAirport(a) {
  if (!a) return null;
  const k = a.location?.lat == null ? SMALL[a.name] : null; // the feed names a few small airports without saying where they are
  if (k) return { icao: k[0], iata: k[1], name: a.name, lat: k[2], lon: k[3] };
  return { icao: a.icao || null, iata: a.iata || null, name: a.name || null, lat: a.location?.lat ?? null, lon: a.location?.lon ?? null };
}

function slim(list, dir) {
  return (list || []).map((f) => {
    const other = dir === "arr" ? f.departure?.airport : f.arrival?.airport;
    const digits = (f.number || "").replace(/^\S+\s*/, "");
    const here = dir === "arr" ? f.arrival : f.departure; // the Mumbai end of the flight
    const parseUtc = (value) => value ? (Date.parse(value.replace(" ", "T")) || null) : null;
    const runwayTime = parseUtc(here?.runwayTime?.utc);
    const revisedTime = parseUtc(here?.revisedTime?.utc);
    const scheduledTime = parseUtc(here?.scheduledTime?.utc);
    const time = runwayTime || revisedTime || scheduledTime;
    // Start the estimated pushback ten minutes before the board's planned
    // departure time. A recorded runwayTime is an actual movement, not a cue
    // to replay a departure that has already happened.
    const pushbackAt = scheduledPushbackAt(dir, revisedTime, scheduledTime, runwayTime);
    return {
      dir,
      hex: (f.aircraft?.modeS || "").toLowerCase() || null,
      reg: f.aircraft?.reg || null,
      cs: f.callSign || null,
      num: icaoOf(f.airline) && digits ? icaoOf(f.airline) + digits : null,
      label: f.number || null,
      airline: FIX_AIRLINE[f.airline?.iata]?.name || f.airline?.name || null,
      ap: slimAirport(other),
      status: f.status || null,
      time,
      timeKind: runwayTime ? "runway" : revisedTime ? "revised" : scheduledTime ? "scheduled" : null,
      scheduledTime,
      revisedTime,
      runwayTime,
      pushbackAt,
      runway: here?.runway || null,
      gate: here?.gate || null,
      terminal: here?.terminal || null,
      model: f.aircraft?.model || null,
    };
  }).filter((f) => f.ap && (f.hex || f.cs || f.num));
}

// A saved copy of the board in Vercel's Runtime Cache survives new deployments,
// so publishing an update doesn't spend another read of the monthly allowance.
async function savedBoard() {
  try { const { getCache } = await import("@vercel/functions"); return getCache({ namespace: "tinybom" }); }
  catch { return null; }
}

// The board service reports the month's allowance with every reply.
export function readQuota(headers) {
  const n = (k) => { const v = headers?.get?.(k); return v == null || v === "" ? null : Number(v); };
  const limit = n("x-ratelimit-api-units-limit"), remaining = n("x-ratelimit-api-units-remaining"), reset = n("x-ratelimit-api-units-reset");
  if (remaining == null || !Number.isFinite(remaining)) return null;
  return { limit, remaining, resetAt: Number.isFinite(reset) ? Date.now() + reset * 1000 : null };
}

export async function getRoutes() {
  if (memo && Date.now() - memo.t < refreshSeconds(memo.body.quota) * 1000) return memo.body;
  const cache = await savedBoard();
  const saved = await cache?.get("board-v1").catch(() => null);
  if (saved?.flights?.length && Date.now() - saved.t < refreshSeconds(saved.quota) * 1000) {
    memo = { t: saved.t, body: saved };
    return saved;
  }
  if (!KEY) return { flights: [], note: "no key" };
  const qs = "offsetMinutes=-180&durationMinutes=720&withLeg=true&direction=Both&withCancelled=false&withCodeshared=false&withCargo=true&withPrivate=false&withLocation=false";
  try {
    const r = await fetch(`https://${HOST}/flights/airports/icao/VABB?${qs}`, { headers: { "X-RapidAPI-Key": KEY, "X-RapidAPI-Host": HOST } });
    const quota = readQuota(r.headers);
    if (r.status === 429) throw Object.assign(new Error("monthly allowance used up"), { quota: { ...(quota || {}), remaining: 0 } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const d = await r.json();
    const body = { t: Date.now(), source: "AeroDataBox", quota, flights: [...slim(d.arrivals, "arr"), ...slim(d.departures, "dep")] };
    if (!body.flights.length) throw new Error("empty board");
    memo = { t: Date.now(), body };
    await cache?.set("board-v1", body, { ttl: 24 * 3600, name: "airport-board" }).catch(() => {});
    return body;
  } catch (error) {
    // A provider hiccup must not erase a previously valid board.
    if (!memo && saved?.flights?.length) memo = { t: saved.t, body: saved };
    if (memo?.body?.flights?.length) return { ...memo.body, stale: true, staleAt: Date.now(), note: String(error.message || error), quota: error.quota || memo.body.quota };
    throw error;
  }
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  try {
    const body = await getRoutes();
    // One shared copy for everyone until the next read is due.
    const every = refreshSeconds(body.quota), due = Math.max(120, Math.round(every - (Date.now() - (body.t || 0)) / 1000));
    res.setHeader("Cache-Control", body.stale ? "public, s-maxage=300, stale-while-revalidate=600" : `public, s-maxage=${due}, stale-while-revalidate=1800`);
    res.status(200).send(JSON.stringify({ ...body, every }));
  } catch (e) {
    // out of allowance or the service is down: the page falls back to its own guesses
    res.setHeader("Cache-Control", "public, s-maxage=1800");
    res.status(200).send(JSON.stringify({ flights: [], note: String(e.message || e), quota: e.quota || null }));
  }
}
