// Deterministic routing for apron service vehicles over mapped taxiway corridors.
// Runway strips are excluded so service vehicles cannot route across runways.
// Coordinates use world-space x/z (northing is negated by the scene loader).

const keyFor = (x, z, tolerance) => `${Math.round(x / tolerance)},${Math.round(z / tolerance)}`;

function pointSegmentDistance(point, a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const length2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / length2));
  return Math.hypot(point.x - (a.x + dx * t), point.z - (a.z + dz * t));
}

function segmentsIntersect(a, b, c, d) {
  const cross = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const on = (p, q, r) => Math.abs(cross(p, q, r)) < 1e-8 && r.x >= Math.min(p.x, q.x) - 1e-8 && r.x <= Math.max(p.x, q.x) + 1e-8 && r.z >= Math.min(p.z, q.z) - 1e-8 && r.z <= Math.max(p.z, q.z) + 1e-8;
  const ab1 = cross(a, b, c), ab2 = cross(a, b, d), cd1 = cross(c, d, a), cd2 = cross(c, d, b);
  if (((ab1 > 0 && ab2 < 0) || (ab1 < 0 && ab2 > 0)) && ((cd1 > 0 && cd2 < 0) || (cd1 < 0 && cd2 > 0))) return true;
  return on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b);
}

function segmentDistance(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d), pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
}

export function buildApronRouteNetwork(ways = [], snapTolerance = 5, restrictedRunways = []) {
  const nodes = [];
  const edges = [];
  const byKey = new Map();
  const getNode = (x, z) => {
    const key = keyFor(x, z, snapTolerance);
    if (!byKey.has(key)) {
      byKey.set(key, nodes.length);
      nodes.push({ x, z });
      edges.push([]);
    }
    return byKey.get(key);
  };
  const runwaySegments = restrictedRunways.map((runway) => ({
    a: { x: runway.a[0], z: -runway.a[1] },
    b: { x: runway.b[0], z: -runway.b[1] },
    clearance: (runway.w || 45) * 0.5 + 8,
  }));
  for (const road of ways) {
    const p = road?.p || [];
    for (let i = 0; i + 3 < p.length; i += 2) {
      const a = getNode(p[i], -p[i + 1]);
      const b = getNode(p[i + 2], -p[i + 3]);
      if (a === b) continue;
      const start = nodes[a], end = nodes[b];
      if (runwaySegments.some((runway) => segmentDistance(start, end, runway.a, runway.b) < runway.clearance)) continue;
      const weight = Math.hypot(start.x - end.x, start.z - end.z);
      if (!edges[a].some((edge) => edge.to === b)) {
        edges[a].push({ to: b, weight });
        edges[b].push({ to: a, weight });
      }
    }
  }
  return { nodes, edges };
}

function nearestNode(network, point, maxDistance) {
  let index = -1, best = Infinity;
  for (let i = 0; i < network.nodes.length; i++) {
    if (!network.edges[i]?.length) continue;
    const node = network.nodes[i];
    const distance = Math.hypot(node.x - point.x, node.z - point.z);
    if (distance < best) { best = distance; index = i; }
  }
  return best <= maxDistance ? { index, distance: best } : null;
}

class MinHeap {
  constructor() { this.items = []; }
  push(distance, node) {
    const items = this.items;
    items.push([distance, node]);
    let index = items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (items[parent][0] <= items[index][0]) break;
      [items[parent], items[index]] = [items[index], items[parent]];
      index = parent;
    }
  }
  pop() {
    const items = this.items;
    if (!items.length) return null;
    const first = items[0], last = items.pop();
    if (items.length) {
      items[0] = last;
      let index = 0;
      for (;;) {
        const left = index * 2 + 1, right = left + 1;
        let smallest = index;
        if (left < items.length && items[left][0] < items[smallest][0]) smallest = left;
        if (right < items.length && items[right][0] < items[smallest][0]) smallest = right;
        if (smallest === index) break;
        [items[index], items[smallest]] = [items[smallest], items[index]];
        index = smallest;
      }
    }
    return first;
  }
  get size() { return this.items.length; }
}

export function routeServiceVehicle(network, from, to, maxConnector = 180) {
  if (!network?.nodes?.length || !from || !to) return null;
  const start = nearestNode(network, from, maxConnector);
  const finish = nearestNode(network, to, maxConnector);
  if (!start || !finish) return null;
  const count = network.nodes.length;
  const distances = new Float64Array(count).fill(Infinity);
  const previous = new Int32Array(count).fill(-1);
  const open = new MinHeap();
  distances[start.index] = 0;
  open.push(0, start.index);
  while (open.size) {
    const [distance, node] = open.pop();
    if (distance !== distances[node]) continue;
    if (node === finish.index) break;
    for (const edge of network.edges[node]) {
      const next = distance + edge.weight;
      if (next < distances[edge.to]) {
        distances[edge.to] = next;
        previous[edge.to] = node;
        open.push(next, edge.to);
      }
    }
  }
  if (!Number.isFinite(distances[finish.index])) return null;
  const indices = [];
  for (let node = finish.index; node !== -1; node = previous[node]) indices.push(node);
  indices.reverse();
  const path = [{ x: from.x, z: from.z }];
  for (const index of indices) {
    const point = network.nodes[index];
    const last = path[path.length - 1];
    if (Math.hypot(point.x - last.x, point.z - last.z) > 1) path.push({ x: point.x, z: point.z });
  }
  if (Math.hypot(to.x - path[path.length - 1].x, to.z - path[path.length - 1].z) > 1) path.push({ x: to.x, z: to.z });
  return path;
}

export function isServiceStandClear(target, assignedHex, planes, vehicleRadius = 3.5) {
  const values = planes?.values ? [...planes.values()] : Array.isArray(planes) ? planes : [];
  for (const plane of values) {
    if (!plane || plane.hex === assignedHex || !plane.onGround || !plane.pos) continue;
    const span = Number.isFinite(plane.span) ? plane.span : 36;
    const clearance = Math.max(12, span * 0.3) + vehicleRadius;
    if (Math.hypot(target.x - plane.pos.x, target.z - plane.pos.z) < clearance) return false;
  }
  return true;
}

export function hasVehicleClearance(next, vehicles, self, separation = 7) {
  for (const vehicle of vehicles || []) {
    if (vehicle === self || !vehicle.position) continue;
    if (Math.hypot(next.x - vehicle.position.x, next.z - vehicle.position.z) < separation) return false;
  }
  return true;
}
