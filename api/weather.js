// Mumbai airport's latest weather report (METAR for VABB), from the free
// aviationweather.gov service. No key needed. Cached for 30 minutes so every
// visitor shares one copy.

const URL = "https://aviationweather.gov/api/data/metar?ids=VABB&format=json";
let memo = null; // { t, body }

export function slimMetar(m) {
  if (!m) return null;
  const vrb = m.wdir === "VRB" || m.wdir == null;
  // visibility comes in statute miles ("10+" means 10 or more)
  const visMi = typeof m.visib === "number" ? m.visib : parseFloat(String(m.visib || "").replace("+", ""));
  const clouds = Array.isArray(m.clouds) ? m.clouds : [];
  const order = { FEW: 1, SCT: 2, BKN: 3, OVC: 4, OVX: 4 };
  let cover = 0, base = null;
  for (const c of clouds) {
    const v = order[c.cover] || 0;
    if (v > cover) { cover = v; base = c.base ?? base; }
  }
  return {
    obsTime: m.obsTime ? m.obsTime * 1000 : null,
    temp: m.temp ?? null,
    dewpoint: m.dewp ?? null,
    wdir: vrb ? null : Number(m.wdir),
    wspd: Number(m.wspd) || 0,
    gust: Number(m.wgst) || null,
    visKm: Number.isFinite(visMi) ? Math.round(visMi * 1.609 * 10) / 10 : null,
    wx: m.wxString || "",
    cover, // 0 clear, 1 few, 2 scattered, 3 broken, 4 overcast
    base,
    raw: m.rawOb || null,
  };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=3600");
  if (memo && Date.now() - memo.t < 30 * 60e3) return res.status(200).json(memo.body);
  try {
    const r = await fetch(URL, { headers: { "User-Agent": "TinyBOM/1.0" }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("status " + r.status);
    const list = await r.json();
    const body = { ok: true, wx: slimMetar(list?.[0]) };
    memo = { t: Date.now(), body };
    return res.status(200).json(body);
  } catch (e) {
    if (memo) return res.status(200).json(memo.body);
    return res.status(200).json({ ok: false, wx: null });
  }
}
