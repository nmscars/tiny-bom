// Small, predictable search matching for the live flight list and airport board.
const normalizeSearch = (value) => String(value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function matchesFlightSearch(query, ...values) {
  const needle = normalizeSearch(query);
  if (!needle) return true;
  const haystack = normalizeSearch(values.filter((value) => value != null && value !== "").join(" "));
  const compactNeedle = needle.replace(/\s+/g, "");
  const compactHaystack = haystack.replace(/\s+/g, "");
  return haystack.includes(needle) || compactHaystack.includes(compactNeedle) || needle.split(" ").every((part) => haystack.includes(part));
}
