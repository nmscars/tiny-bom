// The pinned "my flight": reading what was typed, and finding the right day's flight.
const HOUR = 3600e3;
const IATA = { IGO: "6E", AIC: "AI", AXB: "IX", AKJ: "QP", SEJ: "SG", UAE: "EK", ETD: "EY", QTR: "QR", BAW: "BA", SIA: "SQ", DLH: "LH", AFR: "AF", VIR: "VS", THY: "TK", THA: "TG", CPA: "CX", GFA: "GF", OMA: "WY", SVA: "SV", KQA: "KQ", ETH: "ET", ALK: "UL" };

// "6e-5034", "6E 5034", "IGO5034" -> "6E5034"; null when it isn't a flight number
export function readFlightNo(text) {
  const s = String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const long = s.match(/^([A-Z]{3})0*(\d{1,4}[A-Z]?)$/);
  if (long) return (IATA[long[1]] || long[1]) + long[2];
  const m = s.match(/^([A-Z][A-Z0-9]|[0-9][A-Z])0*(\d{1,4}[A-Z]?)$/);
  return m ? m[1] + m[2] : null;
}
// The board can hold the same number twice (a late one and the next). Once pinned to a
// particular departure or arrival we stay with it; at first, take the one still to come.
export function pickPinned(list, pin, now = Date.now()) {
  const same = (list || []).filter((f) => [f.label, f.num, f.cs].some((v) => v && readFlightNo(v) === pin.no));
  if (pin.due) return same.filter((f) => f.dir === pin.dir && Math.abs((f.scheduledTime || f.time) - pin.due) < 6 * HOUR)[0] || null;
  return same.map((f) => ({ f, off: f.time - now })).sort((a, b) => (a.off < -HOUR) - (b.off < -HOUR) || Math.abs(a.off) - Math.abs(b.off))[0]?.f || null;
}
// Let go a few hours after it has landed or left, or if it never turned up.
export const pinIsOver = (pin, now = Date.now()) => (pin.done ? now - pin.done > 4 * HOUR : pin.due ? now - Math.max(pin.due, pin.time || 0) > 8 * HOUR : now - pin.added > 72 * HOUR);
