// /api/track?hex=800be6&at=<minutes since 1970>: see _track.js
import { getTrack } from "./_track.js";

export default async function handler(req, res) {
  const q = new URL(req.url, "http://x").searchParams, hex = (q.get("hex") || "").toLowerCase(), min = Number(q.get("at"));
  res.setHeader("Content-Type", "application/json");
  const at = min * 60e3, now = Date.now();
  if (!/^[0-9a-f]{6}$/.test(hex) || !Number.isInteger(min) || at > now + 5 * 60e3 || at < now - 8 * 86400e3) {
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    return res.status(400).send('{"rows":[]}');
  }
  try {
    const d = await getTrack(hex, at);
    res.setHeader("Cache-Control", d.final ? "public, s-maxage=86400" : "public, s-maxage=90");
    res.status(200).send(JSON.stringify(d));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).send(JSON.stringify({ hex, at, rows: [], note: String(e?.message || e) }));
  }
}
