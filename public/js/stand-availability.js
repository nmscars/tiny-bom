// Summaries for Tiny BOM's modelled stand pool.
// These are local simulation reservations, not the airport's live gate plan.
function describeGroup(gate) {
  const terminal = String(gate?.term || "Other").toUpperCase();
  if (terminal === "GA") return { key: "GA|apron", terminal: "GA", type: "apron", label: "GA apron" };
  const type = gate?.bridge ? "contact" : gate?.remote ? "remote" : gate?.apron ? "apron" : "stand";
  const typeLabel = type === "contact" ? "contact stand"
    : type === "remote" ? "remote stand"
      : type === "apron" ? "apron stand" : "stand";
  return { key: `${terminal}|${type}`, terminal, type, label: `${terminal} ${typeLabel}` };
}

export function describeStandAssignment(gate) {
  if (!gate || typeof gate !== "object") return null;
  return describeGroup(gate);
}

export function summarizeStandAvailability(gates = []) {
  const source = Array.isArray(gates) ? gates.filter((gate) => gate && typeof gate === "object") : [];
  const byKey = new Map();
  let occupied = 0;
  for (const gate of source) {
    const group = describeGroup(gate);
    const current = byKey.get(group.key) || { ...group, total: 0, occupied: 0, available: 0 };
    current.total++;
    if (gate.busy != null && gate.busy !== "") {
      current.occupied++;
      occupied++;
    } else current.available++;
    byKey.set(group.key, current);
  }
  const terminalOrder = { T1: 0, T2: 1, GA: 2 };
  const typeOrder = { contact: 0, remote: 1, apron: 2, stand: 3 };
  const groups = [...byKey.values()].sort((a, b) =>
    (terminalOrder[a.terminal] ?? 9) - (terminalOrder[b.terminal] ?? 9) ||
    (typeOrder[a.type] ?? 9) - (typeOrder[b.type] ?? 9) ||
    a.label.localeCompare(b.label)
  );
  const total = source.length;
  return { total, occupied, available: total - occupied, groups };
}
