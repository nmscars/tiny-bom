// Pure traffic-category counts shared by the live airport overview.
export const TRAFFIC_CATEGORIES = Object.freeze(["arr", "dep", "ground", "other"]);

export function summarizeTraffic(planes = [], classify = (plane) => plane.category) {
  const counts = { arr: 0, dep: 0, ground: 0, other: 0 };
  for (const plane of planes) {
    const category = classify(plane);
    if (Object.hasOwn(counts, category)) counts[category] += 1;
  }
  return { ...counts, total: counts.arr + counts.dep + counts.ground + counts.other };
}
