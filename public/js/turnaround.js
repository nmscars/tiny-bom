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

// Ground handling worked out from the real clock: unloading right after
// arrival, then refuelling, catering and boarding counted back from the next
// departure, so a plane leaving in ten minutes is boarding, not unloading.
// Times are wall-clock milliseconds; either may be missing.
const MIN = 60000;
export function scheduledTurnaround({ arrivedAt, departsAt, now = Date.now(), span = 36 } = {}) {
  const f = span >= 60 ? 1.35 : span >= 40 ? 1.15 : span < 25 ? 0.75 : 1;
  const snap = (id, label, service, from, to) => ({
    id, label, service, ready: id === "ready",
    progress: to > from ? Math.max(0, Math.min(1, (now - from) / (to - from))) : 1,
    nextEventAt: Number.isFinite(to) ? to : null,
    nextEventSeconds: Number.isFinite(to) ? Math.max(0, Math.ceil((to - now) / 1000)) : null,
  });
  if (departsAt) {
    const ready = departsAt - 5 * MIN;
    // Fit all four services between the scheduled arrival and the five-minute
    // ready window, even on a short turn. Long stops retain idle time.
    if(arrivedAt && arrivedAt<ready && ready-arrivedAt<105*f*MIN && now<ready){
      const window=ready-arrivedAt;
      const endBags=arrivedAt+window*30/105;
      const endFuel=arrivedAt+window*55/105;
      const endMeals=arrivedAt+window*75/105;
      if(now<endBags)return snap("baggage","Unloading baggage","baggage",arrivedAt,endBags);
      if(now<endFuel)return snap("fuel","Refuelling","fuel",endBags,endFuel);
      if(now<endMeals)return snap("catering","Catering","catering",endFuel,endMeals);
      return snap("boarding","Boarding","bus",endMeals,ready);
    }
    const boarding = ready - 30 * f * MIN;
    const catering = boarding - 20 * f * MIN;
    const fuel = catering - 25 * f * MIN;
    if (now >= ready) return snap("ready", "Ready for departure", null, ready, departsAt);
    if (now >= boarding) return snap("boarding", "Boarding", "bus", boarding, ready);
    if (now >= catering) return snap("catering", "Catering", "catering", catering, boarding);
    if (now >= fuel) return snap("fuel", "Refuelling", "fuel", fuel, catering);
  }
  const unloadEnd = arrivedAt ? arrivedAt + 30 * f * MIN : null;
  if (arrivedAt && now < unloadEnd) return snap("baggage", "Unloading baggage", "baggage", arrivedAt, unloadEnd);
  return { id: "idle", label: departsAt ? "Parked, waiting for its next flight" : "Parked", service: null, progress: 1, ready: false };
}

// Keep the schedule as the source of readiness. Translate it into tasks
// according to the equipment available at the actual stand.
export function standTasks(plane, parked) {
  const stage = plane.turnaround;
  const wanted = new Set();
  const tasks = { wanted, stairs:false, unloading:false };
  if (!parked || !stage || stage.ready || plane.departing) return tasks;
  const gate = plane.plan?.gate;
  const remote = gate?.remote || plane.prop || !gate?.bridge || plane.bridgeAssigned === false;
  const passenger = !plane.freighter && !plane.priv;
  const boarding = stage.id === "boarding";
  tasks.unloading = stage.id === "baggage";
  if (tasks.unloading || boarding) wanted.add("baggage");
  if (stage.id === "fuel") wanted.add("fuel");
  if (stage.id === "catering" && passenger) wanted.add("catering");
  tasks.stairs = !!(remote && passenger && (tasks.unloading || boarding));
  if (tasks.stairs) wanted.add("bus");
  return tasks;
}

export function standClear(plane, bridges) {
  return !plane.services?.list.some(v => v.k > 0 || v.mesh.userData.liftT > 0)
    && !plane.stairTruck?.visible && (bridges?.clearFor?.(plane.plan?.gate) ?? true);
}
