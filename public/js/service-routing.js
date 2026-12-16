// Deterministic routing for apron service vehicles over mapped airport roads.
// Coordinates use world-space x/z (northing is negated by the scene loader).

const keyFor = (x, z, tolerance) => `${Math.round(x / tolerance)},${Math.round(z / tolerance)}`;

export function buildServiceRoadNetwork(roads = [], snapTolerance = 5) {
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
  for (const road of roads) {
    const p = road?.p || [];
    for (let i = 0; i + 3 < p.length; i += 2) {
      const a = getNode(p[i], -p[i + 1]);
      const b = getNode(p[i + 2], -p[i + 3]);
      if (a === b) continue;
      const weight = Math.hypot(nodes[a].x - nodes[b].x, nodes[a].z - nodes[b].z);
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
    const node = network.nodes[i];
    const distance = Math.hypot(node.x - point.x, node.z - point.z);
    if (distance < best) { best = distance; index = i; }
  }
  return best <= maxDistance ? { index, distance: best } : null;
}

export function routeServiceVehicle(network, from, to, maxConnector = 180) {
  if (!network?.nodes?.length || !from || !to) return null;
  const start = nearestNode(network, from, maxConnector);
  const finish = nearestNode(network, to, maxConnector);
  if (!start || !finish) return null;
  const count = network.nodes.length;
  const distances = new Float64Array(count).fill(Infinity);
  const previous = new Int32Array(count).fill(-1);
  const open = [[0, start.index]];
  distances[start.index] = 0;
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]);
    const [distance, node] = open.shift();
    if (distance !== distances[node]) continue;
    if (node === finish.index) break;
    for (const edge of network.edges[node]) {
      const next = distance + edge.weight;
      if (next < distances[edge.to]) {
        distances[edge.to] = next;
        previous[edge.to] = node;
        open.push([next, edge.to]);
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
