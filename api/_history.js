// A rolling hour of aircraft positions around Mumbai, so the page can replay
// what happened while nobody was watching closely. A snapshot is taken at most
// every 20 s whenever the live feed is asked for (that is, while someone has the
// site open), and the hour is kept in Vercel's Runtime Cache.

const KEY = "history-v1";
const EVERY = 20e3, KEEP = 185 * 60e3;
let snaps = null, loadedAt = 0, lastSnap = 0, savedAt = 0;

async function store() {
  try { const { getCache } = await import("@vercel/functions"); return getCache({ namespace: "tinybom" }); }
  catch { return null; }
}

function merge(a, b) {
  const byT = new Map();
  for (const s of [...(a || []), ...(b || [])]) byT.set(s.t, s);
  const cut = Date.now() - KEEP;
  return [...byT.values()].filter((s) => s.t >= cut).sort((x, y) => x.t - y.t);
}

export async function getHistory() {
  if (!snaps || Date.now() - loadedAt > 5e3) {
    const cache = await store();
    const saved = await cache?.get(KEY).catch((e) => { console.warn("history read failed", e?.message); return null; });
    snaps = merge(saved, snaps);
    loadedAt = Date.now();
  }
  return snaps;
}

const r5 = (v) => Math.round(v * 1e5) / 1e5;

export async function recordHistory(acList, now = Date.now()) {
  if (now - lastSnap < EVERY) return;
  lastSnap = now;
  const list = await getHistory();
  // one row per aircraft: hex, lat, lon, altitude (ft, or "g" on the ground), track, speed, call sign, type, registration
  const a = acList
    .filter((x) => typeof x.lat === "number" && (x.seen_pos ?? 0) < 60)
    .filter((x) => x.alt_baro === "ground" || (typeof x.alt_baro === "number" ? x.alt_baro : x.alt_geom ?? 0) < 20000)
    .map((x) => [x.hex, r5(x.lat), r5(x.lon), x.alt_baro === "ground" ? "g" : Math.round(typeof x.alt_baro === "number" ? x.alt_baro : x.alt_geom ?? 0),
      Math.round(x.track ?? 0), Math.round(x.gs ?? 0), x.flight || "", x.t || "", x.r || ""]);
  list.push({ t: now, a });
  snaps = merge(list, []);
  // Save every snapshot straight away: visits can be a minute apart (the
  // outside recorder), and each may land on a different server instance.
  savedAt = now;
  const cache = await store();
  if (!cache) { console.warn("history: no runtime cache"); return; }
  const saved = await cache.get(KEY).catch((e) => { console.warn("history read failed", e?.message); return null; });
  snaps = merge(saved, snaps);
  await cache.set(KEY, snaps, { ttl: 4 * 3600, name: "position-history" }).catch((e) => console.warn("history save failed", e?.message));
}
