// Pure, metre-scale geometry helpers shared by the renderer and regression tests.
export function noseSection(u, spec) {
  u = Math.max(0, Math.min(1, u));
  const k = Math.pow(Math.max(0, 1 - u * u), spec.noseRoundness ?? 0.5);
  return {
    top: k * (1 - (spec.noseTop ?? 0.45) * u * u),
    bottom: k,
    width: k,
    center: (spec.noseTip ?? -0.22) * u * u,
  };
}

// Reserve the horizontal projection of a procedural wingtip within the
// published span. An imported wing has its own measured extent.
export function tipReach(kind, span) {
  const h = span * 0.065;
  switch (kind) {
    case "raked": return span * 0.04;
    case "curved": return h * 0.55;
    case "sharklet": return h * 0.30;
    case "blended": return h * 0.315;
    case "winglet": return h * 0.14;
    case "scimitar": return 0.35;
    default: return 0;
  }
}

export function wingtipStations(spec, base, chord, dihedral, imported = false) {
  const kind = spec.tip, span = spec.span, h = span * 0.065;
  const reach = Math.min(base.reach ?? tipReach(kind, span), Math.max(0, span / 2 - base.z));
  // Many imported swept wings already contain their raked extension as
  // part of the wing mesh rather than a separately labelled winglet.
  if (kind === "raked" && imported && reach < span * 0.012) return [];
  if (kind === "raked" && reach < 0.01) return [];
  const make = (rows) => rows.map(([sx, sy, sz, c]) => ({
    x: base.x - sx * chord, y: base.y + sy, z: base.z + sz, chord: chord * c,
  }));
  const root = [0, 0, 0, 1];
  switch (kind) {
    case "raked": return [make([root,
      [0.37, reach * dihedral * 0.42, reach * 0.42, 0.73],
      [0.78, reach * dihedral * 0.76, reach * 0.76, 0.40],
      [1.12, reach * dihedral, reach, 0.13]])];
    case "curved": return [make([root,
      [0.10, h * 0.07, reach * 0.28, 0.88],
      [0.24, h * 0.23, reach * 0.55, 0.74],
      [0.40, h * 0.49, reach * 0.78, 0.57],
      [0.61, h * 0.78, reach * 0.94, 0.35],
      [0.75, h, reach, 0.16]])];
    case "sharklet": return [make([root,
      [0.08, h * 0.13, reach * 0.36, 0.91],
      [0.25, h * 0.43, reach * 0.70, 0.72],
      [0.53, h, reach, 0.30]])];
    case "blended": return [make([root,
      [0.09, h * 0.12, reach * 0.38, 0.86],
      [0.27, h * 0.45, reach * 0.76, 0.68],
      [0.59, h * 1.05, reach, 0.28]])];
    case "winglet": return [make([root,
      [0.20, h * 0.27, reach * 0.55, 0.80],
      [0.55, h * 0.70, reach, 0.34]])];
    case "scimitar": return [
      make([root, [0.12, h * 0.20, reach * 0.44, 0.82],
        [0.38, h * 0.68, reach * 0.83, 0.53], [0.72, h * 1.13, reach, 0.15]]),
      make([[0.06, 0, 0, 0.84], [0.22, -h * 0.24, reach * 0.60, 0.54],
        [0.56, -h * 0.51, reach * 0.90, 0.18]]),
    ];
    case "fence": return [make([root, [0.12, Math.min(1, h * 0.45), 0, 0.60]]),
      make([root, [0.12, -Math.min(0.6, h * 0.27), 0, 0.60]])];
    default: return [];
  }
}

// Continuous airfoil-like cross sections. A single loft avoids disconnected
// panels at the bends; mirrored wings use the same outward winding.
export function wingtipMeshData(stations, side, radial = 12) {
  const positions = [], indices = [];
  for (let j = 0; j < stations.length; j++) {
    const p = stations[j], a = stations[Math.max(0, j - 1)], b = stations[Math.min(stations.length - 1, j + 1)];
    const dy = b.y - a.y, dz = side * (b.z - a.z), len = Math.hypot(dy, dz) || 1;
    const thickness = p.chord * (j === 0 ? 0.105 : 0.075) / 2;
    for (let i = 0; i < radial; i++) {
      const t = i / radial * Math.PI * 2, off = thickness * Math.sin(t);
      positions.push(p.x - p.chord * (1 - Math.cos(t)) / 2, p.y + off * dz / len, side * p.z - off * dy / len);
    }
    if (j > 0) for (let i = 0; i < radial; i++) {
      const q = (i + 1) % radial, prev = (j - 1) * radial, curr = j * radial;
      indices.push(prev + i, prev + q, curr + i, prev + q, curr + q, curr + i);
    }
  }
  const end = (stations.length - 1) * radial;
  for (let i = 1; i < radial - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1);
  return { positions, indices };
}

// Recover the actual outboard leading edge from imported geometry even
// when older metadata does not supply a measured wing section.
export function measuredWingTip(arrays, side) {
  let z = 0;
  for (const a of arrays) for (let i = 2; i < a.length; i += 3) z = Math.max(z, a[i] * side);
  if (z <= 0) return null;
  const band = Math.min(0.20, z * 0.015);
  let x = -Infinity, trail = Infinity, y = 0;
  for (const a of arrays) for (let i = 0; i < a.length; i += 3) {
    if (a[i + 2] * side < z - band) continue;
    if (a[i] > x) { x = a[i]; y = a[i + 1]; }
    trail = Math.min(trail, a[i]);
  }
  return { x, y, z, chord: Math.max(0.15, x - trail) };
}

// A pointed imported wing can have a near-zero chord at the outermost
// vertex. Attach a missing upright winglet at the last measured full
// chord instead of extruding a tiny sliver from the point.
export function wingletAttachment(spec, measured, wing) {
  if (!measured || !wing || spec.tip === "raked" || spec.tip === "none" || spec.tip === "fence") return measured;
  const chord = wing.tip_le - wing.tip_te;
  if (chord < 0.3 || measured.chord >= chord * 0.55 || wing.zt >= measured.z) return measured;
  return { x: wing.tip_le, y: wing.tip_y, z: wing.zt, chord,
    reach: Math.max(0, spec.span / 2 - wing.zt) };
}

export function nacelleVerticalScale(spec) {
  return spec.nacelleFlatten ?? (spec.flatEngine ? 0.85 : 1);
}
