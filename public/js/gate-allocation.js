export function rankGateCandidates(gates, near) {
  return [...gates].sort((a, b) => {
    const distance = a.door.distanceTo(near) - b.door.distanceTo(near);
    if (Math.abs(distance) > 0.01) return distance;
    const terminal = String(a.term || "").localeCompare(String(b.term || ""));
    if (terminal) return terminal;
    return a.door.x - b.door.x || a.door.y - b.door.y;
  });
}

