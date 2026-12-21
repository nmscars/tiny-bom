// The last hour of aircraft positions (see _history.js), for the replay.
import { getHistory } from "./_history.js";

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  try {
    const snaps = await getHistory();
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=30");
    res.status(200).send(JSON.stringify({ now: Date.now(), snaps }));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).send(JSON.stringify({ now: Date.now(), snaps: [], note: String(e.message || e) }));
  }
}
