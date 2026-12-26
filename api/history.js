// The last three hours of aircraft positions (see _history.js), for the replay.
// With ?airborne=1 it returns only when each aircraft was last heard flying, a
// small answer the page reads on load to know which parked planes have left.
import { getHistory } from "./_history.js";

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  try {
    const snaps = await getHistory();
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=30");
    if (/[?&]airborne=1/.test(req.url || "")) {
      const last = {};
      for (const s of snaps) for (const r of s.a) {
        if (r[3] === "g" || !(r[3] > 200 || r[5] > 60)) continue;
        last[r[0]] = [s.t, r[6] || "", r[8] || "", r[3]];
      }
      return res.status(200).send(JSON.stringify({ now: Date.now(), last }));
    }
    res.status(200).send(JSON.stringify({ now: Date.now(), snaps }));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).send(JSON.stringify({ now: Date.now(), snaps: [], note: String(e.message || e) }));
  }
}
