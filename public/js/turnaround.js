// Estimated turnaround sequence for aircraft placed at a stand.
// Durations are simulation values, not airline-specific operating procedures.
export const TURNAROUND_STAGES = [
  { id: "baggage", label: "Baggage handling", service: "baggage", seconds: 75 },
  { id: "fuel", label: "Refuelling", service: "fuel", seconds: 105 },
  { id: "catering", label: "Catering", service: "catering", seconds: 55 },
  { id: "boarding", label: "Boarding", service: "bus", seconds: 150 },
  { id: "ready", label: "Ready for departure", service: null, seconds: Infinity },
];

export function createTurnaround(hex, now, aircraft = {}) {
  const sizeFactor = aircraft.span >= 60 ? 1.35 : aircraft.span >= 40 ? 1.15 : aircraft.span < 25 ? 0.75 : 1;
  return { hex, stageIndex: 0, stageStartedAt: now, elapsed: 0, sizeFactor, completed: false };
}

export function advanceTurnaround(state, elapsedSeconds, { parked = true, departing = false } = {}) {
  if (!state || state.completed || !parked || departing || elapsedSeconds <= 0) return state;
  state.elapsed += elapsedSeconds;
  while (state.stageIndex < TURNAROUND_STAGES.length - 1) {
    const stage = TURNAROUND_STAGES[state.stageIndex];
    if (state.elapsed < stage.seconds * state.sizeFactor) break;
    state.elapsed -= stage.seconds * state.sizeFactor;
    state.stageIndex += 1;
  }
  return state;
}

export function turnaroundSnapshot(state) {
  if (!state) return null;
  const stage = TURNAROUND_STAGES[state.stageIndex];
  const duration = stage.seconds * state.sizeFactor;
  return { id: stage.id, label: stage.label, service: stage.service,
    progress: Number.isFinite(duration) ? Math.min(1, state.elapsed / duration) : 1,
    ready: stage.id === "ready" };
}
