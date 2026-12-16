import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const aircraft = readFileSync(new URL("../public/js/aircraft.js", import.meta.url), "utf8");
const info = readFileSync(new URL("../public/js/info.js", import.meta.url), "utf8");

function objectBlock(source, marker) {
  const start = source.indexOf(marker);
  assert.ok(start >= 0, "Missing object declaration: " + marker);
  const end = source.indexOf("\n};", start);
  assert.ok(end > start, "Could not find closing brace for " + marker);
  return source.slice(start, end);
}
function keys(block) {
  return [...block.matchAll(/^\s{2}([A-Z0-9]{3}):\s*\{/gm)].map((match) => match[1]);
}
function unique(items, label) {
  assert.equal(new Set(items).size, items.length, "Duplicate " + label);
}
function hexColors(block, label) {
  const colors = [...block.matchAll(/#[0-9a-fA-F]+/g)].map((match) => match[0]);
  assert.ok(colors.length > 0, label + " must define at least one colour");
  for (const color of colors) {
    assert.ok(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(color), "Malformed colour " + color + " in " + label);
  }
}

const airlineBlock = objectBlock(info, "export const AIRLINES = {");
const liveryBlock = objectBlock(aircraft, "export const LIVERIES = {");
const variantBlock = objectBlock(aircraft, "export const LIVERY_VARIANTS = {");
const airlineCodes = keys(airlineBlock);
const liveryCodes = keys(liveryBlock);
unique(airlineCodes, "airline lookup codes");
unique(liveryCodes, "livery codes");

const missingLiveries = airlineCodes.filter((code) => !liveryCodes.includes(code));
const orphanLiveries = liveryCodes.filter((code) => !airlineCodes.includes(code));
assert.deepEqual(missingLiveries, [], "Airline codes without livery definitions");
assert.deepEqual(orphanLiveries, [], "Liveries without matching airline lookup entries");
hexColors(liveryBlock, "base livery catalogue");

const finStart = aircraft.indexOf("function drawFin(liv)");
const signatureStart = aircraft.indexOf("function drawSignatureFin", finStart);
const titleStart = aircraft.indexOf("function titleTexture", signatureStart);
assert.ok(finStart >= 0 && signatureStart > finStart && titleStart > signatureStart, "Could not locate fin renderers");
const finRenderer = aircraft.slice(finStart, signatureStart);
const signatureRenderer = aircraft.slice(signatureStart, titleStart);
const finStyles = new Set([...finRenderer.matchAll(/case\s+"([^"]+)"\s*:/g)].map((match) => match[1]));
const signatureStyles = new Set([...signatureRenderer.matchAll(/case\s+"([^"]+)"\s*:/g)].map((match) => match[1]));
const declaredStyles = [...liveryBlock.matchAll(/style:\s*"([^"]+)"/g)].map((match) => match[1]);
const declaredSignatures = [...liveryBlock.matchAll(/signature:\s*"([^"]+)"/g)].map((match) => match[1]);
unique(declaredStyles, "distinct fin styles");
unique(declaredSignatures, "distinct signature artwork names");
for (const style of new Set(declaredStyles)) {
  assert.ok(style === "solid" || finStyles.has(style), "Livery fin style has no renderer: " + style);
}
for (const signature of new Set(declaredSignatures)) {
  assert.ok(signatureStyles.has(signature), "Livery signature has no renderer: " + signature);
}

const variantCodes = keys(variantBlock);
unique(variantCodes, "heritage variant carrier codes");
for (const code of variantCodes) {
  assert.ok(airlineCodes.includes(code), "Heritage variant uses an unknown airline: " + code);
  assert.ok(liveryCodes.includes(code), "Heritage variant has no base livery: " + code);
}
const variantNames = [...variantBlock.matchAll(/^\s{4}"([^"]+)":\s*\{/gm)].map((match) => match[1]);
unique(variantNames, "heritage variant names");
assert.ok(variantNames.length >= 10, "Expected a meaningful heritage/special livery gallery");
hexColors(variantBlock, "heritage livery variants");
for (const style of [...variantBlock.matchAll(/style:\s*"([^"]+)"/g)].map((match) => match[1])) {
  assert.ok(style === "solid" || finStyles.has(style), "Heritage variant fin style has no renderer: " + style);
}
for (const signature of [...variantBlock.matchAll(/signature:\s*"([^"]+)"/g)].map((match) => match[1])) {
  assert.ok(signatureStyles.has(signature), "Heritage variant signature has no renderer: " + signature);
}

const iataStart = info.indexOf("const IATA = {");
const iataEnd = info.indexOf("};", iataStart);
assert.ok(iataStart >= 0 && iataEnd > iataStart, "IATA display table is missing");
const iataBlock = info.slice(iataStart, iataEnd);
const iataEntries = [...iataBlock.matchAll(/([A-Z0-9]{3}):\s*"([A-Z0-9]{2})"/g)];
const iataCodes = iataEntries.map((match) => match[1]);
const iataValues = iataEntries.map((match) => match[2]);
unique(iataCodes, "IATA mapping keys");
const unmappedMatch = info.match(/export const IATA_UNMAPPED = \[([^\]]*)\]/);
assert.ok(unmappedMatch, "Explicit IATA unmapped-code list is missing");
const unmappedCodes = [...unmappedMatch[1].matchAll(/"([A-Z0-9]{3})"/g)].map((match) => match[1]);
unique(unmappedCodes, "IATA unmapped codes");
for (const code of iataCodes) assert.ok(airlineCodes.includes(code), "IATA map contains an unknown airline: " + code);
for (const code of unmappedCodes) assert.ok(airlineCodes.includes(code), "IATA unmapped list contains an unknown airline: " + code);
for (const code of airlineCodes) {
  assert.ok(iataCodes.includes(code) || unmappedCodes.includes(code), "Airline missing IATA mapping or explicit no-code exception: " + code);
}
for (const code of [...iataCodes, ...unmappedCodes]) {
  assert.ok(!(iataCodes.includes(code) && unmappedCodes.includes(code)), "IATA code is both mapped and marked unmapped: " + code);
}
for (const value of iataValues) assert.ok(/^[A-Z0-9]{2}$/.test(value), "Invalid IATA display designator: " + value);

const doorStart = aircraft.indexOf("function doorTexture(spec) {");
const doorEnd = aircraft.indexOf("\n}\n// A curved strip", doorStart);
assert.ok(doorStart >= 0 && doorEnd > doorStart, "Door outline renderer is missing");
const doorRenderer = aircraft.slice(doorStart, doorEnd);
assert.equal((doorRenderer.match(/roundRect\(/g) || []).length, 1, "Door renderer must contain one perimeter outline only");
assert.ok(!doorRenderer.includes("g.fill(") && !doorRenderer.includes("g.fillRect(") && !doorRenderer.includes("g.strokeRect("), "Door renderer must not fill or add inset marks");

console.log(
  "Livery audit passed: " + airlineCodes.length + " airline/livery pairs, " +
  finStyles.size + " fin renderers, " + signatureStyles.size + " signature marks, " +
  variantNames.length + " heritage variants, " + iataCodes.length + " IATA display mappings and " +
  unmappedCodes.length + " explicit no-IATA-code exceptions."
);
