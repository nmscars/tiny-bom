// Local preview server: serves public/ and the /api/flights relay.
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getFlights } from "../api/flights.js";
import { getHistory, recordHistory } from "../api/_history.js";
import { getRoutes } from "../api/routes.js";
import { lookupFr24 } from "../api/fr24.js";
import { checkDeparture } from "../api/flightaware.js";
import trackHandler from "../api/track.js";
import weatherHandler from "../api/weather.js";
import { getGateMap } from "../api/_gatemap.js";
const root = path.resolve("public");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/flights") {
    try { const d = await getFlights(); recordHistory(d.ac).catch(() => {}); res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(d)); }
    catch (e) { res.writeHead(502); res.end("{}"); }
    return;
  }
  if (url.pathname === "/api/routes") {
    try { const d = await getRoutes(); res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(d)); }
    catch (e) { res.writeHead(200); res.end('{"flights":[]}'); }
    return;
  }
  if (url.pathname === "/api/fr24") {
    try { const d = await lookupFr24((url.searchParams.get("cs") || "").toUpperCase()); res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(d)); }
    catch (e) { res.writeHead(200); res.end('{"found":false}'); }
    return;
  }
  if (url.pathname === "/api/flightaware") {
    try { const d = await checkDeparture((url.searchParams.get("ident") || "").toUpperCase()); res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(d)); }
    catch (e) { res.writeHead(200); res.end('{"found":false}'); }
    return;
  }
  if (url.pathname === "/api/weather") {
    const fake = { setHeader() {}, status() { return fake; }, json(d) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(d)); } };
    return weatherHandler(req, fake);
  }
  if (url.pathname === "/api/track") {
    const fake = { setHeader() {}, status() { return fake; }, send(d) { res.writeHead(200, { "content-type": "application/json" }); res.end(d); } };
    return trackHandler(req, fake);
  }
  if (url.pathname === "/api/history") {
    // ?fake=1 makes up an hour from the live picture, to try the replay locally
    let snaps = await getHistory().catch(() => []);
    if (url.searchParams.get("fake") && snaps.length < 10) {
      const d = await getFlights().catch(() => ({ ac: [] })), now = Date.now();
      snaps = [];
      for (let k = 180; k >= 0; k--) snaps.push({ t: now - k * 20e3, a: d.ac.filter((x) => typeof x.lat === "number").map((x) => {
        const back = (k * 20 * (x.gs || 0) * 0.514) / 111000, tr = ((x.track || 0) * Math.PI) / 180;
        return [x.hex, x.lat - Math.cos(tr) * back * (x.alt_baro === "ground" ? 0 : 1), x.lon - Math.sin(tr) * back * (x.alt_baro === "ground" ? 0 : 1), x.alt_baro === "ground" ? "g" : x.alt_baro ?? 3000, x.track || 0, x.gs || 0, x.flight || "", x.t || "", x.r || ""];
      }) });
    }
    res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ now: Date.now(), snaps }));
    return;
  }
  if (url.pathname === "/api/gates") {
    try { const gates = await getGateMap(); res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ gates })); }
    catch (e) { res.writeHead(200); res.end('{"gates":{}}'); }
    return;
  }
  if (url.pathname === "/gallery") { res.writeHead(200, { "content-type": "text/html" }); return res.end(await readFile(path.resolve("tools/gallery.html"))); }
  let p = path.join(root, url.pathname === "/" ? "index.html" : url.pathname);
  if (!p.startsWith(root)) { res.writeHead(403); return res.end(); }
  try { const b = await readFile(p); res.writeHead(200, { "content-type": types[path.extname(p)] || "application/octet-stream" }); res.end(b); }
  catch { res.writeHead(404); res.end("not found"); }
}).listen(process.env.PORT || 5173, () => console.log("http://localhost:" + (process.env.PORT || 5173)));
