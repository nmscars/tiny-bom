// Cockpit window shapes by aircraft family, taken from the real aircraft's proportions.
// d = distance back from the nose tip in body diameters, h = height above the body's
// centre line in body radii, z = distance out from the middle in body radii.
//   sill / top : bottom and top edges as [d, h] points, front to back
//   front      : where the windscreen ends and the side windows begin (z at the sill, lean inwards)
//   posts      : frames between the side windows, as [d at the sill, d at the top]
//   rear       : back edge, as [d at the sill, d at the top]
//   cut        : how much of the top rear corner is sliced off (Airbus)
//   round      : corner softness;  mask : black surround (A350, A330neo)
const FAMILIES = {
  // Airbus: six panes, level sill, sliced top corner on the last one
  a320: { sill: [[0.3, 0.27], [0.86, 0.29]], top: [[0.3, 0.58], [0.86, 0.6]], front: [0.46, 0.5], posts: [[0.7, 0.7]], rear: [0.86, 0.85], cut: 0.06, round: 0.025 },
  a330: { sill: [[0.27, 0.365], [0.42, 0.41], [0.74, 0.43]], top: [[0.25, 0.63], [0.74, 0.655]], front: [0.38, 0.42], posts: [[0.6, 0.63]], rear: [0.735, 0.755], cut: 0.04, round: 0.02 },
  a380: { sill: [[0.3, 0.34], [0.75, 0.36]], top: [[0.3, 0.54], [0.75, 0.55]], front: [0.3, 0.45], posts: [[0.59, 0.6]], rear: [0.71, 0.7], cut: 0.04, round: 0.02 },
  // A350: panes sit in one black mask with a rounded back edge
  a350: { sill: [[0.2, 0.31], [0.68, 0.33]], top: [[0.2, 0.52], [0.42, 0.565], [0.68, 0.57]], front: [0.33, 0.3], posts: [[0.54, 0.55]], rear: [0.655, 0.65], cut: 0.12, round: 0.07, mask: { grow: 0.045, round: 0.2 } },
  // 737: the sill dips to a shallow V under the first side window; small tapered last pane
  b737: { sill: [[0.42, 0.37], [0.6, 0.32], [0.67, 0.325], [0.82, 0.45]], top: [[0.4, 0.58], [0.78, 0.6]], front: [0.42, 0.75], posts: [[0.67, 0.715]], rear: [0.815, 0.79], cut: 0, round: 0.025 },
  b757: { sill: [[0.4, 0.37], [0.62, 0.35], [0.9, 0.4]], top: [[0.4, 0.63], [0.9, 0.65]], front: [0.45, 0.6], posts: [[0.72, 0.75]], rear: [0.88, 0.855], cut: 0, round: 0.025 },
  b767: { sill: [[0.28, 0.4], [0.5, 0.385], [0.7, 0.42]], top: [[0.28, 0.62], [0.7, 0.635]], front: [0.35, 0.6], posts: [[0.555, 0.58]], rear: [0.69, 0.675], cut: 0, round: 0.022 },
  // 777: three neat side panes packed close to the nose
  b777: { sill: [[0.2, 0.32], [0.6, 0.36]], top: [[0.2, 0.54], [0.6, 0.575]], front: [0.3, 0.6], posts: [[0.495, 0.505]], rear: [0.62, 0.605], cut: 0, round: 0.022 },
  // 787: only four large panes; the side ones slope down at the back to a low point
  b787: { sill: [[0.22, 0.27], [0.6, 0.28], [0.8, 0.34]], top: [[0.22, 0.56], [0.52, 0.585], [0.6, 0.56], [0.8, 0.36]], front: [0.42, 0.12], posts: [], rear: [0.79, 0.76], cut: 0, round: 0.035 },
  // 747: small windows high up on the upper deck
  b747: { sill: [[0.6, 0.925], [0.76, 0.95], [1.12, 0.965]], top: [[0.6, 1.115], [1.12, 1.13]], front: [0.33, 0.62], posts: [[0.955, 0.99]], rear: [1.08, 1.1], cut: 0, round: 0.018 },
  // A220: four big panes with a tapered side window
  a220: { sill: [[0.15, 0.44], [0.45, 0.43], [0.78, 0.55]], top: [[0.15, 0.74], [0.78, 0.76]], front: [0.5, 0.35], posts: [], rear: [0.76, 0.7], cut: 0, round: 0.06 },
  // E-Jets: level sill and brow, wide screens leaning in at the top, slanted back edge
  ejet: { sill: [[0.45, 0.34], [1.04, 0.345]], top: [[0.45, 0.64], [1.04, 0.665]], front: [0.58, 0.42], posts: [], rear: [1.02, 0.9], cut: 0, round: 0.04 },
  crj: { sill: [[0.55, 0.36], [0.8, 0.35], [1.12, 0.47]], top: [[0.55, 0.68], [1.12, 0.7]], front: [0.46, 0.3], posts: [], rear: [1.08, 1.02], cut: 0, round: 0.06 },
  // turboprops: deep windscreen, large opening side window and a small rear one
  atr: { sill: [[0.4, 0.31], [0.62, 0.28], [0.98, 0.29]], top: [[0.4, 0.69], [0.98, 0.7]], front: [0.52, 0.3], posts: [[0.8, 0.7]], rear: [0.95, 0.9], cut: 0.05, round: 0.035 },
  dash8: { sill: [[0.1, 0.36], [0.8, 0.36]], top: [[0.2, 0.7], [0.8, 0.72]], front: [0.5, 0.4], posts: [[0.6, 0.62]], rear: [0.74, 0.71], cut: 0.06, round: 0.035 },
  // business jets: four wide wrap-round panes, swept up at the back
  bizjet: { sill: [[0.25, 0.42], [0.55, 0.41], [0.92, 0.55]], top: [[0.25, 0.7], [0.92, 0.74]], front: [0.46, 0.4], posts: [], rear: [0.9, 0.82], cut: 0, round: 0.07 },
  // King Air and Beech 1900: six panes wrapped round a blunt nose
  kingair: { sill: [[0.1, 0.46], [0.5, 0.44], [0.8, 0.5]], top: [[0.1, 0.8], [0.8, 0.8]], front: [0.5, 0.35], posts: [[0.56, 0.6]], rear: [0.76, 0.7], cut: 0, round: 0.05 },
  // Dornier 228 and Twin Otter: deep screen and a big side door window
  utility: { sill: [[0.1, 0.42], [0.45, 0.36], [0.85, 0.36]], top: [[0.1, 0.8], [0.85, 0.8]], front: [0.52, 0.3], posts: [], rear: [0.82, 0.76], cut: 0.1, round: 0.06 },
  // single propeller: the screen sits behind the engine cowling
  single: { sill: [[0.55, 0.42], [1.5, 0.4]], top: [[0.55, 0.84], [1.5, 0.84]], front: [0.62, 0.2], posts: [[1.14, 1.14]], rear: [1.46, 1.4], cut: 0.08, round: 0.06, screen: [0.52, 0.72], lean: 0.12 },
  // military transports: C-130 greenhouse, C-17, and the Il-76 with its glazed navigator's nose
  hercules: { sill: [[0.1, 0.4], [0.75, 0.4]], top: [[0.1, 0.72], [0.75, 0.74]], front: [0.36, 0.2], posts: [[0.46, 0.5]], rear: [0.67, 0.66], cut: 0, round: 0.035, brow: [0.2, 0.19, 0.34] },
  c17: { sill: [[0.1, 0.5], [0.6, 0.5]], top: [[0.1, 0.74], [0.6, 0.76]], front: [0.36, 0.3], posts: [[0.36, 0.4]], rear: [0.52, 0.5], cut: 0, round: 0.035 },
  il76: { sill: [[0.1, 0.54], [0.6, 0.54]], top: [[0.1, 0.76], [0.6, 0.78]], front: [0.34, 0.3], posts: [[0.38, 0.41]], rear: [0.54, 0.52], cut: 0, round: 0.035, chin: { h0: -0.62, h1: -0.16, d0: 0.03, d1: 0.36 } },
};
FAMILIES.a310 = { ...FAMILIES.a330, front: [0.34, 0.6], posts: [[0.63, 0.65]], rear: [0.78, 0.77] };
FAMILIES.a330neo = { ...FAMILIES.a330, mask: { grow: 0.05, round: 0.1 } };

const MEMBERS = {
  a320: "A319 A320 A321 A19N A20N A21N A21F", a310: "A306 A310", a330: "A332 A333 A342 A343 A345 A346", a330neo: "A338 A339", a350: "A359 A35K", a380: "A388",
  b737: "B737 B737P B738 B739 B37M B38M B39M P8", b747: "B744 B744F B748 B748F", b757: "B752", b767: "B763 B763F",
  b777: "B772 B77F B77L B77W B779", b787: "B788 B789 B78X", a220: "BCS1 BCS3", ejet: "E170 E175 E75L E75S E190 E195 E290 E295",
  crj: "CRJ1 CRJ2 CRJ7 CRJ9 CRJX", atr: "AT43 AT45 AT46 AT72 AT75 AT76", dash8: "DH8A DH8B DH8C DH8D",
  bizjet: "C56X C68A CL35 CL60 E50P E55P F2TH F900 FA7X FA8X GL5T GL7T GLEX GLF4 GLF5 GLF6 H25B LJ45 PC24",
};
Object.assign(MEMBERS, { kingair: "B190 B200 B350", utility: "D228 DHC6", single: "C172 C208 PC12", hercules: "C130 C30J", c17: "C17", il76: "IL76" });
const BY_TYPE = new Map(Object.entries(MEMBERS).flatMap(([k, l]) => l.split(" ").map((t) => [t, FAMILIES[k]])));
export const cockpitFor = (type) => BY_TYPE.get(String(type || "").toUpperCase()) || null;

const along = (pts, d) => {
  if (d <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (d <= pts[i][0]) { const [a, b] = [pts[i - 1], pts[i]]; return a[1] + ((b[1] - a[1]) * (d - a[0])) / (b[0] - a[0]); }
  return pts[pts.length - 1][1];
};
// the smaller of two distances, blended near a corner so the corner comes out rounded
const soft = (a, b, k) => { const t = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - t * t * k * 0.25; };
const all = (k, ...v) => v.reduce((a, b) => soft(a, b, k));

function edges(w, d, h) {
  const lo = along(w.sill, d), hi = along(w.top, d), u = Math.max(0, Math.min(1, (h - lo) / Math.max(0.01, hi - lo)));
  const mix = ([a, b]) => a + (b - a) * u;
  const rear = (mix(w.rear) - d) * 2;
  return { lo: h - lo, hi: hi - h, rear, slice: w.cut ? ((w.rear[1] - d) * 2 + (hi - h) - w.cut) * 0.7 : 9, posts: w.posts.map((p) => (mix(p) - d) * 2), split: w.front[0] - w.front[1] * Math.max(0, h - lo) };
}

// Positive inside a pane, negative outside. R is the body radius in metres.
export function paneField(w, d, h, z, R) {
  const e = edges(w, d, h), k = w.round, bar = Math.max(0.045, R * 0.022) / R, side = Math.abs(z);
  const front = all(k, e.lo, e.hi, side - bar * 0.8, e.split - bar - side);
  let best = front, from = side - e.split - bar;
  if (w.screen) { // windscreen laid across the top, behind a cowling, with its frame leaning back
    const s0 = w.screen[0] + side * side * w.lean, s1 = w.screen[1] + side * side * w.lean;
    best = all(k, (d - s0) * 2, (s1 - d) * 2, side - bar * 0.8, h - w.sill[0][1] - 0.02);
    from = (d - s1) * 2 - bar * 2;
  }
  if (w.brow) best = Math.max(best, all(k, h - w.brow[1], w.brow[2] - h, (w.brow[0] - d) * 2, side - bar * 0.8));
  if (w.chin) {
    const c = w.chin, bay = Math.abs(((((d - c.d0) / 0.11) % 1) + 1) % 1 - 0.5) * 0.22; // ribs
    best = Math.max(best, all(k, h - c.h0, c.h1 - h, (d - c.d0) * 2, (c.d1 - d) * 2, 0.11 - bay - bar * 0.7, side - bar * 0.8));
  }
  for (const p of e.posts) { best = Math.max(best, all(k, e.lo, e.hi, from, p - bar)); from = -p - bar; }
  return Math.max(best, all(k, e.lo, e.hi, from, e.rear, e.slice));
}

// The black surround, for the types that have one.
export function maskField(w, d, h) {
  const e = edges(w, d, h), g = w.mask.grow;
  return all(w.mask.round, e.lo + g, e.hi + g, e.rear + g * 1.6);
}
