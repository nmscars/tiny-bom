// Stable, direction-independent resources for a taxiway segment.
// Coordinates are rounded to decimetres so points from the same airport graph
// share a key despite harmless floating-point noise.
function coordinateKey(point) {
  return `${Math.round(point.x * 10) / 10},${Math.round(point.z * 10) / 10}`;
}

export function taxiwayEdgeKey(a, b) {
  const first = coordinateKey(a), second = coordinateKey(b);
  return first < second ? `e:${first}|${second}` : `e:${second}|${first}`;
}

export function taxiwayNodeKey(point) {
  return `n:${coordinateKey(point)}`;
}

// Grant each active aircraft its current edge and both junctions. Earlier
// movers retain priority; callsign/hex provides a deterministic tie-break.
export function resolveTaxiwayReservations(candidates) {
  const ordered = [...candidates].sort((a, b) =>
    (a.startedAt || 0) - (b.startedAt || 0) || String(a.id).localeCompare(String(b.id)));
  const claimed = new Set();
  const blocked = new Set();
  for (const candidate of ordered) {
    const resources = [candidate.edgeKey, candidate.startNodeKey, candidate.nodeKey].filter(Boolean);
    if (resources.some((resource) => claimed.has(resource))) {
      blocked.add(candidate.id);
      continue;
    }
    for (const resource of resources) claimed.add(resource);
  }
  return blocked;
}
