// The gate positions learned so far (see _gatemap.js), for the page.
import { getGateMap, getParkedSpots } from "./_gatemap.js";

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  try {
    const [gates, parked] = await Promise.all([getGateMap(), getParkedSpots()]);
    res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=300");
    res.status(200).send(JSON.stringify({ gates, parked }));
  } catch (e) {
    res.setHeader("Cache-Control", "public, s-maxage=120");
    res.status(200).send(JSON.stringify({ gates: {}, parked: {}, note: String(e.message || e) }));
  }
}
