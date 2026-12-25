// The small map on a plane's card: the whole flight, from where it began to where it's going.
// Coastlines are Natural Earth's (public domain). The line is the shortest path between
// the two airports; we only hear the plane itself near Mumbai.
const R = Math.PI / 180, EARTH = 6371;
const vec = ([lat, lon]) => [Math.cos(lat * R) * Math.cos(lon * R), Math.cos(lat * R) * Math.sin(lon * R), Math.sin(lat * R)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const mix = (a, b, k, m) => a.map((v, i) => v * k + b[i] * m);

// Points along the shortest path, as unit vectors.
export function pathBetween(a, b, n = 72) {
  const u = vec(a), v = vec(b), w = Math.acos(Math.max(-1, Math.min(1, dot(u, v))));
  return Array.from({ length: n + 1 }, (_, i) => (w < 1e-6 ? u : unit(mix(u, v, Math.sin((1 - i / n) * w) / Math.sin(w), Math.sin((i / n) * w) / Math.sin(w)))));
}
// A flat view of the globe centred a little to one side of the path, north up, so that
// long flights curve the way they do on a globe and nothing breaks at the date line.
export function viewFor(a, b) {
  const u = vec(a), v = vec(b), mid = unit(mix(u, v, 1, 1)), w = Math.acos(Math.max(-1, Math.min(1, dot(u, v))));
  let side = unit(cross(u, v)); if (side[2] > 0) side = side.map((q) => -q); // the southern side
  const lean = Math.min(24 * R, w * 0.3), c = unit(mix(mid, side, Math.cos(lean), Math.sin(lean)));
  const east = unit(cross([0, 0, 1], c)), north = cross(c, east), edge = Math.cos(115 * R);
  const see = (p) => {
    const z = dot(p, c); let x = dot(p, east), y = dot(p, north), k = Math.sqrt(2 / Math.max(1e-6, 1 + z));
    if (z < edge) { const l = Math.hypot(x, y) || 1; k = Math.sqrt(2 * (1 - edge)) / l; } // the far side of the globe stays off the picture
    return [x * k, -y * k];
  };
  see.near = (p) => dot(p, c) > edge;
  return see;
}

let land = null, asked = null;
const loadLand = () => (asked ||= fetch("/data/land.json").then((r) => r.json()).then((d) => {
  land = d.rings.map((r) => { let x = 0, y = 0; const out = []; for (let i = 0; i < r.length; i += 2) out.push(vec([(y += r[i + 1]) * d.unit, (x += r[i]) * d.unit])); return out; });
}).catch(() => { asked = null; }));

// from, to: { code, ll: [lat, lon] }. done: how much is flown, 0 to 1.
export function createRouteMap(canvas) {
  let shown = "";
  function draw(from, to, done) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1), key = [from.code, to.code, from.ll, to.ll, done === null ? "-" : done.toFixed(2), w, h, dpr, !!land].join();
    if (key === shown) return;
    shown = key;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const g = canvas.getContext("2d"); g.scale(dpr, dpr);
    const css = getComputedStyle(canvas), amber = css.getPropertyValue("--amber").trim() || "#ffbf5c";
    const see = viewFor(from.ll, to.ll), line = pathBetween(from.ll, to.ll).map(see);
    const xs = line.map((p) => p[0]), ys = line.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    // fill the box, but never closer than about 700 km across
    const s = Math.min((w - 76) / Math.max(x1 - x0, 1e-6), (h - 58) / Math.max(y1 - y0, 1e-6), w / (700 / EARTH));
    const at = ([x, y]) => [w / 2 + (x - (x0 + x1) / 2) * s, h / 2 + (y - (y0 + y1) / 2) * s + 2];
    if (land) {
      const mid = at([0, 0]);
      g.save(); g.beginPath(); g.arc(mid[0], mid[1], s * Math.sqrt(2 * (1 - Math.cos(113 * R))), 0, 7); g.clip(); // nothing from the edge of the view
      g.fillStyle = "#2b3546"; g.beginPath();
      for (const ring of land) {
        if (!ring.some(see.near)) continue;
        // (what lies beyond the edge is left out, unless the land itself reaches the picture)
        const pts = (ring.length < 60 ? ring.filter(see.near) : ring).map((p) => at(see(p)));
        if (!pts.some(([x, y]) => x > -w && x < 2 * w && y > -h && y < 2 * h)) continue;
        pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
      }
      g.fill(); g.restore();
    }
    const pts = line.map(at), n = pts.length - 1, here = Math.max(0, Math.min(n, done * n)), i = Math.min(n - 1, Math.floor(here)), f = here - i;
    const pos = [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
    const stroke = (list, dash) => { g.setLineDash(dash); g.beginPath(); list.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]); };
    g.strokeStyle = amber; g.lineWidth = 2; g.lineCap = "round"; g.lineJoin = "round";
    stroke([...pts.slice(0, i + 1), pos], []);                       // flown
    g.globalAlpha = 0.75; stroke([pos, ...pts.slice(i + 1)], [2, 5]); g.globalAlpha = 1; // still to go
    // the plane, pointing along the line
    if (done !== null) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n, i + 2)];
    g.save(); g.translate(...pos); g.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    g.beginPath();
    [[9, 0], [6, 1.5], [2, 1.6], [-2.5, 8], [-5, 8], [-2.6, 1.6], [-6, 1.4], [-8, 3.8], [-9.6, 3.8], [-8.4, 0]].forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    [[-8.4, 0], [-9.6, -3.8], [-8, -3.8], [-6, -1.4], [-2.6, -1.6], [-5, -8], [-2.5, -8], [2, -1.6], [6, -1.5]].forEach(([x, y]) => g.lineTo(x, y));
    g.closePath(); g.lineWidth = 3; g.strokeStyle = "rgba(10,14,21,.9)"; g.stroke(); g.fillStyle = amber; g.fill(); g.restore();
    }
    // the two airports, named on the side away from the line
    g.font = "700 11.5px ui-monospace, Menlo, monospace"; g.textBaseline = "middle"; g.lineWidth = 3.5;
    for (const [end, p, q] of [[from, pts[0], pts[Math.min(6, n)]], [to, pts[n], pts[Math.max(0, n - 6)]]]) {
      g.fillStyle = "#fff";
      if (done === null || Math.hypot(p[0] - pos[0], p[1] - pos[1]) > 11) { g.beginPath(); g.arc(p[0], p[1], 3.2, 0, 7); g.fill(); } // not on top of the plane
      const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, tw = g.measureText(end.code).width;
      const x = Math.max(5 + tw / 2, Math.min(w - 5 - tw / 2, p[0] + ((p[0] - q[0]) / l) * (12 + tw / 2))), y = Math.max(10, Math.min(h - 10, p[1] + ((p[1] - q[1]) / l) * 21));
      g.textAlign = "center"; g.strokeStyle = "rgba(10,14,21,.85)"; g.strokeText(end.code, x, y); g.fillText(end.code, x, y);
    }
  }
  return {
    show(from, to, done) { draw(from, to, done); if (!land) loadLand().then(() => land && canvas.isConnected && canvas.offsetParent && draw(from, to, done)); },
    get drawn() { return shown; },
  };
}
