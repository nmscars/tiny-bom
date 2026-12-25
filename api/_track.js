// One aircraft's detailed track around a given moment, for the replay. It comes from
// adsb.lol's documented track service (open data, ODbL) and is topped up with our own
// once-a-minute recording. That service has a small daily allowance shared with the live
// feed, so it is only asked when somebody opens a replay, answers are kept for a week,
// and we stop asking well before the allowance runs out.
import { getHistory } from "./_history.js";

const LAT = 19.0887, LON = 72.8679, MIN = 60e3, WINDOW = 100 * MIN;
const KEY = process.env.ADSBLOL_KEY; // optional free key: a bigger allowance of our own
const PER_HOUR = 40, KEEP_BACK = KEY ? 150 : 60;
const asks = { from: 0, n: 0, restUntil: 0 };

async function store() {
  try { const { getCache } = await import("@vercel/functions"); return getCache({ namespace: "tinybom" }); }
  catch { return null; }
}
const r5 = (v) => Math.round(v * 1e5) / 1e5;

// readsb trace -> [[t, lat, lon, ft | "g", track, kt, flight], …], near the airport and thinned
export function rowsFromTrace(d, from, to) {
  const out = [];
  let flight = "", last = null;
  for (const p of d?.trace || []) {
    const t = Math.round((d.timestamp + p[0]) * 1000), [, lat, lon, alt, gs, track] = p;
    if (p[8]?.flight) flight = p[8].flight.trim();
    if (t < from || t > to || typeof lat !== "number" || alt === null || alt === undefined) continue;
    if (Math.hypot((lat - LAT) * 110.65, (lon - LON) * 105.25) > 45) continue;
    const g = alt === "ground";
    if (!g && (typeof track !== "number" || typeof gs !== "number")) continue;
    if (last && last[3] !== "g" === !g && t - last[0] < (g ? 5000 : 2500)) continue;
    out.push(last = [t, r5(lat), r5(lon), g ? "g" : alt, Math.round((track ?? 0) * 10) / 10, Math.round(gs ?? 0), flight]);
  }
  // the call sign arrives a little after the first positions
  let next = "";
  for (let i = out.length - 1; i >= 0; i--) { if (out[i][6]) next = out[i][6]; else out[i][6] = next; }
  return out;
}
export function join(a, b) {
  const seen = new Set(a.map((r) => r[0]));
  return [...a, ...b.filter((r) => !seen.has(r[0]))].sort((x, y) => x[0] - y[0]);
}

async function ask(kind, hex) {
  const now = Date.now();
  if (now < asks.restUntil) throw new Error("resting");
  if (now - asks.from > 3600e3) { asks.from = now; asks.n = 0; }
  if (++asks.n > PER_HOUR) throw new Error("enough for this hour");
  const r = await fetch(`https://api.adsb.lol/1/trace/${kind}/${hex}`, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "tiny-bom/1.0", ...(KEY ? { "x-api-key": KEY } : {}) } });
  const left = Number(r.headers.get("x-ratelimit-remaining") ?? NaN), reset = Number(r.headers.get("x-ratelimit-reset") || r.headers.get("retry-after") || 3600);
  if (r.status === 429 || left < KEEP_BACK) asks.restUntil = now + Math.min(6 * 3600, Math.max(600, reset)) * 1000;
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export async function getTrack(hex, at) {
  const now = Date.now(), from = at - WINDOW, to = Math.min(now, at + WINDOW), key = `track-v1:${hex}:${at}`;
  const cache = await store(), kept = await cache?.get(key).catch(() => null);
  // settled: nothing more to learn, or asked only a moment ago
  if (kept && (kept.final || now - kept.asOf < 2 * MIN)) return kept;

  const mine = [], reg = { type: kept?.type || "", reg: kept?.reg || "" };
  for (const s of await getHistory().catch(() => [])) if (s.t >= from && s.t <= to) for (const r of s.a) if (r[0] === hex) {
    mine.push([s.t, ...r.slice(1, 7)]); reg.type ||= r[7]; reg.reg ||= r[8];
  }
  let rows = kept?.rows || [], fine = !!kept?.fine;
  // Unknown to our own recording: only believe links to roughly today's flights.
  if (now - at < 26 * 3600e3) {
    let recent = null;
    try {
      recent = await ask("recent", hex);
      if (recent) { rows = join(rows, rowsFromTrace(recent, from, to)); reg.type ||= recent.t || ""; reg.reg ||= recent.r || ""; }
      const first = recent?.trace?.length ? (recent.timestamp + recent.trace[0][0]) * 1000 : Infinity;
      if (first > at - 12 * MIN) { const full = await ask("full", hex); if (full) { rows = join(rows, rowsFromTrace(full, from, to)); reg.type ||= full.t || ""; reg.reg ||= full.r || ""; } }
      fine = rows.length > 0;
    } catch (e) { console.warn("track", e?.message); }
  }
  // our own rows fill the gaps the fine track leaves
  const near = (t) => rows.some((r) => Math.abs(r[0] - t) < 25e3);
  const merged = join(rows, mine.filter((r) => !near(r[0])));
  const out = { hex, at, ...reg, fine, final: fine && now > at + 45 * MIN, asOf: now, rows: merged };
  if (merged.length) await cache?.set(key, out, { ttl: 7 * 86400, name: "replay-track" }).catch(() => {});
  return out;
}
