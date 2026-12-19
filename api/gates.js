// The gate positions learned so far (see _gatemap.js), for the page.
import { getGateMap } from "./_gatemap.js";

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json");
  try {
    const gates = await getGateMap();
    res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=600");
    res.status(200).send(JSON.stringify({ gates }));
  } catch (e) {
    res.setHeader("Cache-Control", "public, s-maxage=120");
    res.status(200).send(JSON.stringify({ gates: {}, note: String(e.message || e) }));
  }
}
