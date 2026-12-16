// Today's arrivals and departures board for Mumbai (VABB), from AeroDataBox.
import { scheduledPushbackAt } from "../public/js/flight-planning.js";
// This is where the site gets each flight's real origin / destination.
//
// The key lives only in the server setting AERODATABOX_KEY (never in the page).
// The free plan allows 400 units a month and one board costs 2 units, so the
// board is fetched at most once every 6 hours and shared with every visitor.

const KEY = process.env.AERODATABOX_KEY;
const HOST = "aerodatabox.p.rapidapi.com";
const BOARD_REFRESH_SECONDS = 3 * 3600; // 3-hour refresh uses about 240 of the 400 monthly units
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

function slimAirport(a) {
  if (!a) return null;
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
    const plannedDepartureTime = dir === "dep" ? (revisedTime || scheduledTime) : null;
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

export async function getRoutes() {
  if (memo && Date.now() - memo.t < BOARD_REFRESH_SECONDS * 1000) return memo.body;
  if (!KEY) return { flights: [], note: "no key" };
  const qs = "offsetMinutes=-180&durationMinutes=720&withLeg=true&direction=Both&withCancelled=false&withCodeshared=false&withCargo=true&withPrivate=false&withLocation=false";
  const r = await fetch(`https://${HOST}/flights/airports/icao/VABB?${qs}`, { headers: { "X-RapidAPI-Key": KEY, "X-RapidAPI-Host": HOST } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  try {
    const d = await r.json();
    const body = { t: Date.now(), source: "AeroDataBox", flights: [...slim(d.arrivals, "arr"), ...slim(d.departures, "dep")] };
    if (!body.flights.length) throw new Error("empty board");
    memo = { t: Date.now(), body };
    return body;
  } catch (error) {
    if (memo?.body?.flights?.length) return { ...memo.body, stale: true, staleAt: Date.now(), note: String(error.message || error) };
    throw error;
  }
}

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  try {
    const body = await getRoutes();
    // Shared copy for everyone for three hours to stay within the documented monthly allowance.
    res.setHeader("Cache-Control", body.stale ? "public, s-maxage=300, stale-while-revalidate=600" : `public, s-maxage=${BOARD_REFRESH_SECONDS}, stale-while-revalidate=1800`);
    res.status(200).send(JSON.stringify(body));
  } catch (e) {
    // out of allowance or the service is down: the page falls back to its own guesses
    res.setHeader("Cache-Control", "public, s-maxage=1800");
    res.status(200).send(JSON.stringify({ flights: [], note: String(e.message || e) }));
  }
}
