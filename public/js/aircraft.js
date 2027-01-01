import { drawFleetFin, fleetTitle } from "./fleet-art.js";
import { setNightLighting, cabinLight, windowMask } from "./aircraft-lighting.js";
import { addFlex, bendAt, surfacePanels, createSurfaces } from "./wing-motion.js";
// Builds small but properly proportioned aircraft models, by ICAO type code,
// painted in a simplified version of each airline's colour scheme.
// Body axes: x = forward (nose), y = up, z = right wing. Units: metres. y = 0 is the ground.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";
import { softenHighlights, refineSkin, measureSkin, fairNose, findIntakes, clearIntakes, intakeParts, fanGeometry, wingSkin } from "./aircraft-detail.js";
import { cockpitFor, paneField, maskField } from "./cockpit-windows.js";
import { noseSection, tipReach, wingtipStations, wingtipMeshData, measuredWingTip, wingletAttachment, nacelleVerticalScale } from "./aircraft-geometry.js";

// --------------------------------------------------------------------------
// Aircraft types (approximate real dimensions)
// --------------------------------------------------------------------------
const NB = { L: 37.6, D: 3.95, span: 35.8, sweep: 27, cr: 0.17, taper: 0.25, eng: 2, engPos: "wing", engR: 0.94, engL: 4.3, engZ: 0.34, wing: "low", tail: "conv", tip: "sharklet", finH: 0.19, nose: 1.25, windowPitch: 0.96, doors: [0.06, 0.3, 0.7, 0.94], exits: [0.44, 0.56] };
const B737 = { ...NB, L: 39.5, D: 3.76, span: 35.8, sweep: 28, cr: 0.19, engR: 0.98, engL: 4.2, engZ: 0.3, tip: "blended", nose: 1.45, finH: 0.17, flatEngine: true, windowPitch: 0.94 };
const WB = { L: 58.8, D: 5.64, span: 60.3, sweep: 31, cr: 0.17, taper: 0.22, eng: 2, engPos: "wing", engR: 1.55, engL: 6.5, engZ: 0.33, wing: "low", tail: "conv", tip: "sharklet", finH: 0.17, nose: 1.25, windowPitch: 1.08, doors: [0.045, 0.27, 0.73, 0.955] };
const B78 = { ...WB, L: 56.7, D: 5.77, span: 60.1, sweep: 32, engR: 1.48, engL: 7.0, tip: "raked", nose: 1.3, noseTop: 0.37, noseTip: -0.14, noseRoundness: 0.56 };
const B77 = { ...WB, L: 73.9, D: 6.2, span: 64.8, sweep: 31.6, engR: 1.78, engL: 7.6, engZ: 0.31, tip: "raked", finH: 0.19, nose: 1.2 };
const A35 = { ...WB, L: 66.8, D: 5.96, span: 64.75, sweep: 31.9, engR: 1.7, engL: 7.2, tip: "curved", nose: 1.5, noseTop: 0.62, noseTip: -0.28, noseRoundness: 0.58, noseShift: 0.25 };
const QUAD = { ...WB, L: 70.7, D: 6.5, span: 64.4, sweep: 37.5, eng: 4, engR: 1.3, engL: 5.6, engZ: 0.36, engZ2: 0.64, tip: "winglet", hump: 0.38, upperDeck: 0.42, nose: 1.15, finH: 0.14, windowPitch: 0.9 };
const A380 = { ...QUAD, L: 72.7, D: 7.1, span: 79.75, sweep: 33.5, cr: 0.16, taper: 0.22, engR: 1.55, engL: 6.4, engZ: 0.3, engZ2: 0.55, tip: "fence", hump: 1, upperDeck: 0.72, nose: 1.05, finH: 0.19, windowPitch: 0.92 };
const TPROP = { L: 27.2, D: 2.8, span: 27.05, sweep: 3, cr: 0.13, taper: 0.55, eng: 2, engPos: "prop", engR: 0.6, engL: 3.5, engZ: 0.3, wing: "high", tail: "conv", tip: "none", finH: 0.2, nose: 1.1, prop: 1.97, propBlades: 6, windowPitch: 0.72, doors: [0.07, 0.93] };
const RJ = { ...NB, L: 36.2, D: 3.0, span: 28.7, sweep: 27, engR: 0.85, engL: 3.6, engZ: 0.33, tip: "blended", finH: 0.18, nose: 1.4, windowPitch: 0.82, doors: [0.06, 0.94] };
const REAR = { L: 30.3, D: 2.65, span: 28.7, sweep: 30, cr: 0.15, taper: 0.3, eng: 2, engPos: "rear", engR: 0.8, engL: 4.0, wing: "low", tail: "T", tip: "sharklet", finH: 0.17, nose: 1.6, windowPitch: 0.78, doors: [0.06, 0.94] };
const BIZ = { ...REAR, L: 30, D: 2.5, span: 28.6, sweep: 33, engR: 0.75, engL: 3.8, finH: 0.2, nose: 1.9, windowPitch: 0.82 };
const SMALLBIZ = { ...BIZ, L: 16, D: 1.8, span: 17, engR: 0.45, engL: 2.4, finH: 0.22, nose: 1.7, tip: "none", windowPitch: 0.68, doors: [0.12, 0.88] };
const SINGLEPROP = { L: 12.7, D: 1.7, span: 15.9, sweep: 2, cr: 0.11, taper: 0.7, eng: 1, engPos: "nose", engR: 0.55, engL: 2.2, wing: "high", tail: "conv", tip: "none", finH: 0.22, nose: 1.0, prop: 1.3, propBlades: 3, windowPitch: 0.72 };
const TWINPROP = { ...SINGLEPROP, L: 14.2, D: 1.6, span: 17.65, eng: 2, engPos: "prop", engZ: 0.3, wing: "low", tail: "conv", prop: 1.2, propBlades: 4, windowPitch: 0.72 };
const MILJET = { ...WB, L: 53, D: 6.85, span: 51.75, sweep: 25, eng: 4, engR: 1.2, engL: 5.4, engZ: 0.3, engZ2: 0.55, wing: "high", tail: "T", tip: "winglet", finH: 0.2, nose: 1.0, windowPitch: 1.02 };
const MILPROP = { ...TPROP, L: 29.8, D: 4.3, span: 40.4, eng: 4, engZ: 0.25, engZ2: 0.5, tail: "conv", prop: 2.05 };

export const TYPE_SPECS = {
  A19N: { ...NB, L: 33.8, doors: [0.055, 0.31, 0.69, 0.945], exits: [0.46, 0.54] }, A319: { ...NB, L: 33.8, tip: "fence", doors: [0.055, 0.31, 0.69, 0.945], exits: [0.46, 0.54] }, BCS1: { ...NB, L: 35.0, D: 3.28, span: 35.1, sweep: 25, cr: 0.16, engR: 1.05, engL: 3.8, tip: "blended", nose: 1.25 }, BCS3: { ...NB, L: 38.7, D: 3.28, span: 35.1, sweep: 25, cr: 0.16, engR: 1.05, engL: 3.8, tip: "blended", nose: 1.25 },
  A20N: { ...NB, engR: 1.02, engL: 4.5, doors: [0.055, 0.31, 0.69, 0.945], exits: [0.46, 0.54] }, A320: { ...NB, tip: "fence", doors: [0.055, 0.31, 0.69, 0.945], exits: [0.46, 0.54] },
  A21N: { ...NB, L: 44.51, engR: 1.02, engL: 4.5, doors: [0.045, 0.29, 0.71, 0.955], exits: [0.47, 0.53] }, A321: { ...NB, L: 44.5, tip: "fence", doors: [0.045, 0.29, 0.71, 0.955], exits: [0.47, 0.53] },
  B737: { ...B737, L: 33.6 }, B738: { ...B737, doors: [0.05, 0.29, 0.71, 0.95], exits: [0.445, 0.555] }, B739: { ...B737, L: 42.1, doors: [0.045, 0.3, 0.7, 0.955], exits: [0.46, 0.54] },
  B37M: { ...B737, L: 35.6, tip: "scimitar", engR: 1.06, engL: 4.5, nacelleFlatten: 0.96 }, B38M: { ...B737, L: 39.52, tip: "scimitar", engR: 1.06, engL: 4.5, nacelleFlatten: 0.96 }, B39M: { ...B737, L: 42.2, tip: "scimitar", engR: 1.06, engL: 4.5, nacelleFlatten: 0.96 },
  B752: { ...NB, L: 47.3, D: 3.76, span: 38.05, sweep: 25, engR: 1.2, engL: 5.2, tip: "blended", nose: 1.4, gearAxles: 2 },
  B763: { ...WB, L: 54.9, D: 5.03, span: 47.6, engR: 1.5, tip: "blended", nose: 1.35, gearAxles: 2 },
  A306: { ...WB, gearAxles: 2, L: 54.1, D: 5.64, span: 44.84, sweep: 28, tip: "fence" },
  A332: { ...WB, gearAxles: 2 }, A333: { ...WB, L: 63.7, gearAxles: 2 }, A339: { ...WB, L: 63.7, span: 64, engR: 1.75, engL: 7, gearAxles: 2 }, A343: { ...WB, L: 63.6, eng: 4, engR: 1.2, engZ: 0.32, engZ2: 0.6, tip: "winglet", gearAxles: 2, centerGearAxles: 1 }, A346: { ...WB, L: 75.36, D: 5.64, span: 63.45, eng: 4, engR: 1.4, engL: 6, engZ: 0.32, engZ2: 0.6, tip: "winglet", finH: 0.18, gearAxles: 2, centerGearAxles: 2, doors: [0.035, 0.23, 0.48, 0.74, 0.965] },
  A359: { ...A35, gearAxles: 2, doors: [0.04, 0.31, 0.69, 0.96] }, A35K: { ...A35, L: 73.8, gearAxles: 3, doors: [0.04, 0.31, 0.69, 0.96] },
  B788: { ...B78, gearAxles: 2, doors: [0.04, 0.31, 0.69, 0.96] }, B789: { ...B78, L: 62.8, gearAxles: 2, doors: [0.04, 0.31, 0.69, 0.96] }, B78X: { ...B78, L: 68.3, gearAxles: 3 },
  B772: { ...B77, L: 63.7, span: 60.9, engR: 1.75, gearAxles: 3, doors: [0.035, 0.23, 0.48, 0.74, 0.965] }, B77L: { ...B77, L: 63.7, gearAxles: 3, doors: [0.035, 0.23, 0.48, 0.74, 0.965] }, B77W: { ...B77, gearAxles: 3, doors: [0.035, 0.23, 0.48, 0.74, 0.965] }, B779: { ...B77, L: 76.7, span: 71.8, tip: "raked", gearAxles: 3, doors: [0.035, 0.23, 0.48, 0.74, 0.965] },
  B744: { ...QUAD, gearUnits: [{ z: 0.045, x: -2.2, axles: 2 }, { z: 0.145, x: 0, axles: 2 }], doors: [0.035, 0.25, 0.5, 0.75, 0.965] }, B748: { ...QUAD, L: 76.3, span: 68.4, tip: "raked", engR: 1.4, gearUnits: [{ z: 0.045, x: -2.2, axles: 2 }, { z: 0.145, x: 0, axles: 2 }], doors: [0.035, 0.25, 0.5, 0.75, 0.965] }, A388: { ...A380, gearUnits: [{ z: 0.045, x: -2.6, axles: 3 }, { z: 0.145, x: 0, axles: 2 }], doors: [0.035, 0.23, 0.43, 0.68, 0.965] },
  AT72: TPROP, AT75: { ...TPROP, propBlades: 4 }, AT76: TPROP, AT43: { ...TPROP, L: 22.7, span: 24.6, propBlades: 4 }, AT45: { ...TPROP, L: 22.7, span: 24.6, propBlades: 4 }, AT46: { ...TPROP, L: 22.7, span: 24.6 },
  DH8D: { ...TPROP, L: 32.8, D: 2.7, span: 28.4, engL: 3.8, prop: 2.05, nose: 1.4, tail: "T", propBlades: 6, windowPitch: 0.72 },
  E190: RJ, E195: { ...RJ, L: 38.7 }, E75L: { ...RJ, L: 31.7, span: 26 }, E75S: { ...RJ, L: 31.7, span: 26 }, E290: { ...RJ, L: 36.2, span: 33.7, tip: "raked" }, E295: { ...RJ, L: 41.5, D: 3.0, span: 35.1, engR: 1.0, engL: 4.2, tip: "raked", finH: 0.18 },
  CRJ7: REAR, CRJ9: { ...REAR, L: 36.4 }, CRJ2: { ...REAR, L: 26.8, D: 2.7, span: 21.2 },
  GLEX: BIZ, GL5T: BIZ, GL7T: { ...BIZ, L: 33.8, span: 31.7 }, GLF5: { ...BIZ, L: 29.4 }, GLF6: { ...BIZ, L: 30.4, span: 30.4 }, GLF4: { ...BIZ, L: 26.9, span: 23.7 },
  CL60: { ...BIZ, L: 20.9, D: 2.7, span: 19.6, nose: 1.6 }, CL35: { ...SMALLBIZ, L: 20.9, span: 21 },
  F2TH: { ...BIZ, L: 20.2, span: 21.4 }, FA7X: { ...BIZ, L: 23.2, span: 26.2, eng: 3 }, FA8X: { ...BIZ, L: 24.5, span: 26.3, eng: 3 }, F900: { ...BIZ, L: 20.2, span: 19.3, eng: 3 },
  C56X: SMALLBIZ, C68A: { ...SMALLBIZ, L: 18.9, span: 22 }, LJ45: { ...SMALLBIZ, L: 17.7, span: 14.6 }, PC24: { ...SMALLBIZ, L: 16.9 }, H25B: { ...SMALLBIZ, L: 15.6 },
  E55P: { ...SMALLBIZ, L: 15.6, span: 16.2 }, E50P: { ...SMALLBIZ, L: 12.8, span: 12.3 },
  C208: SINGLEPROP, PC12: { ...SINGLEPROP, L: 14.4, span: 16.3, wing: "low", tail: "T", propBlades: 5 }, C172: { ...SINGLEPROP, L: 8.3, span: 11, D: 1.2, prop: 0.95, propBlades: 2 },
  B350: TWINPROP, B200: { ...TWINPROP, L: 13.3, span: 16.6 }, B190: { ...TWINPROP, L: 17.6, span: 17.7 }, DHC6: { ...TWINPROP, L: 15.8, span: 19.8, wing: "high", tail: "conv" }, D228: { ...TWINPROP, L: 16.6, span: 16.97, wing: "high", tail: "conv" },
  C17: { ...MILJET }, IL76: { ...MILJET, L: 46.6, span: 50.5 }, C130: { ...MILPROP, propBlades: 4 }, C30J: { ...MILPROP, L: 34.4, propBlades: 6 },
  P8: { ...B737, tip: "raked" }, B737P: { ...B737, tip: "raked" },
};


/*
 * Additional airframe-specific entries for freighters, regional jets and
 * less common widebodies. Dimensions are approximate metres and are used to
 * preserve visible differences in fuselage length, span and engine layout.
 */
Object.assign(TYPE_SPECS, {
  A310: { ...WB, L: 46.66, D: 5.64, span: 43.9, sweep: 28, engR: 1.42, engL: 5.8, tip: "none", gearAxles: 2 },
  A338: { ...WB, L: 58.8, D: 5.64, span: 64.0, engR: 1.58, engL: 6.5, tip: "curved", gearAxles: 2 },
  A342: { ...WB, L: 59.4, D: 5.64, span: 60.3, eng: 4, engR: 1.18, engL: 5.5, engZ: 0.3, engZ2: 0.61, tip: "winglet", gearAxles: 2, centerGearAxles: 1 },
  A345: { ...WB, L: 67.9, D: 5.64, span: 63.45, eng: 4, engR: 1.38, engL: 6.0, engZ: 0.31, engZ2: 0.62, tip: "winglet", gearAxles: 2, centerGearAxles: 2 },
  A21F: { ...NB, L: 44.5, engR: 1.02, engL: 4.5, doors: [0.045, 0.29, 0.71, 0.955], exits: [0.47, 0.53] },
  B77F: { ...B77, L: 63.7, span: 64.8, engR: 1.78, engL: 7.6, tip: "raked", gearAxles: 3 },
  B763F: { ...WB, L: 54.9, D: 5.03, span: 47.6, engR: 1.5, tip: "blended", nose: 1.35, gearAxles: 2 },
  B744F: { ...QUAD, gearUnits: [{ z: 0.045, x: -2.2, axles: 2 }, { z: 0.145, x: 0, axles: 2 }], doors: [0.035, 0.25, 0.5, 0.75, 0.965] },
  B748F: { ...QUAD, L: 76.3, span: 68.4, tip: "raked", engR: 1.4, gearUnits: [{ z: 0.045, x: -2.2, axles: 2 }, { z: 0.145, x: 0, axles: 2 }], doors: [0.035, 0.25, 0.5, 0.75, 0.965] },
  E170: { ...RJ, L: 29.9, span: 26.0, engR: 0.78, engL: 3.4, windowPitch: 0.78, doors: [0.07, 0.93] },
  E175: { ...RJ, L: 31.7, span: 26.0, engR: 0.8, engL: 3.5, windowPitch: 0.8, doors: [0.06, 0.94] },
  CRJ1: { ...REAR, L: 26.8, D: 2.7, span: 21.2, engR: 0.72, engL: 3.5, nose: 1.55 },
  CRJX: { ...REAR, L: 36.4, D: 2.65, span: 28.7, engR: 0.82, engL: 4.0, nose: 1.55 },
  DH8A: { ...TPROP, L: 22.25, D: 2.7, span: 25.9, prop: 1.85, propBlades: 4, tail: "T" },
  DH8B: { ...TPROP, L: 22.25, D: 2.7, span: 25.9, prop: 1.85, propBlades: 4, tail: "T" },
  DH8C: { ...TPROP, L: 25.7, D: 2.7, span: 27.4, prop: 1.95, propBlades: 6, tail: "T" },
});

const HELI_SPECS = {
  B412:{heli:true,L:17.1,span:14,bodyL:8.1,bodyW:2,bodyH:2,boomL:7,rotorD:14,rotorBlades:4,tailRotorD:1.9},
  B429:{heli:true,L:13.1,span:11.6,bodyL:6.2,bodyW:1.7,bodyH:1.75,boomL:5.4,rotorD:11.6,rotorBlades:4,tailRotorD:1.55},
  B407:{heli:true,L:12.7,span:10.7,bodyL:6.1,bodyW:1.55,bodyH:1.65,boomL:5,rotorD:10.7,rotorBlades:4,tailRotorD:1.4},
  B206:{heli:true,L:12.1,span:10.2,bodyL:5.3,bodyW:1.45,bodyH:1.55,boomL:5,rotorD:10.2,rotorBlades:2,tailRotorD:1.25},
  AS65:{heli:true,L:16.3,span:13,bodyL:7.4,bodyW:1.9,bodyH:1.9,boomL:6.9,rotorD:13,rotorBlades:4,tailRotorD:1.8},
  AS50:{heli:true,L:13.7,span:10.7,bodyL:6.3,bodyW:1.55,bodyH:1.7,boomL:5.6,rotorD:10.7,rotorBlades:3,tailRotorD:1.45},
  H160:{heli:true,L:14,span:12,bodyL:7,bodyW:1.85,bodyH:1.85,boomL:5.3,rotorD:12,rotorBlades:5,tailRotorD:1.6},
  A139:{heli:true,L:16.7,span:13.8,bodyL:8,bodyW:2,bodyH:2,boomL:6.5,rotorD:13.8,rotorBlades:5,tailRotorD:1.8},
  S76:{heli:true,L:16,span:13.4,bodyL:8,bodyW:1.8,bodyH:1.75,boomL:6.1,rotorD:13.4,rotorBlades:4,tailRotorD:1.7},
  S92:{heli:true,L:17.1,span:17.2,bodyL:8.8,bodyW:2.15,bodyH:2.2,boomL:6.8,rotorD:17.2,rotorBlades:4,tailRotorD:2},
  R44:{heli:true,L:11.7,span:10,bodyL:4.8,bodyW:1.3,bodyH:1.4,boomL:5,rotorD:10,rotorBlades:2,tailRotorD:1},
  R66:{heli:true,L:11.7,span:10,bodyL:5,bodyW:1.35,bodyH:1.45,boomL:4.9,rotorD:10,rotorBlades:2,tailRotorD:1},
  ALH:{heli:true,L:15.9,span:13.2,bodyL:7.6,bodyW:1.95,bodyH:1.95,boomL:6.6,rotorD:13.2,rotorBlades:4,tailRotorD:1.7},
  DHRU:{heli:true,L:15.9,span:13.2,bodyL:7.6,bodyW:1.95,bodyH:1.95,boomL:6.6,rotorD:13.2,rotorBlades:4,tailRotorD:1.7}
};
const HELI_TYPES = /^(B412|B429|B407|B206|AS65|AS50|AS55|AS35|EC35|EC45|EC30|EC55|EC75|H160|A109|A119|A139|A169|A189|AW09|S76|S92|MI8|MI17|MI26|R44|R66|ALH|DHRU)/;

// types without a model of their own are drawn as their nearest sibling
const SIBLING = { A318: "A319", A30B: "A306", B733: "B737", B734: "B738", B735: "B737", B736: "B737", B3XM: "B39M", B753: "B752", B762: "B763", B764: "B763", B773: "B77W", B778: "B779" };
const typeOf = (t) => { t = String(t || "").trim().toUpperCase(); return SIBLING[t] || t; };

export const knownType = (t) => !!TYPE_SPECS[typeOf(t)];
export function specFor(ac) {
  const t = typeOf(ac.t);
  if (HELI_SPECS[t]) return HELI_SPECS[t];
  if (HELI_TYPES.test(t) || ac.category === "A7") return {heli:true,L:13,span:13,bodyL:6.2,bodyW:1.65,bodyH:1.7,boomL:5.4,rotorD:11.5,rotorBlades:4,tailRotorD:1.5};
  if (TYPE_SPECS[t]) return TYPE_SPECS[t];
  switch (ac.category) {
    case "A1": return SINGLEPROP;
    case "A2": return SMALLBIZ;
    case "A5": return WB;
    case "A4": return TYPE_SPECS.B752;
    default: return NB;
  }
}

// --------------------------------------------------------------------------
// Airline-standard liveries: carrier-specific fuselage paint, tail artwork and wordmarks.
// --------------------------------------------------------------------------
const W = "#fdfdfb";
export const LIVERIES = {
  IGO: { top: W, belly: "#14268a", fin: { style: "indigo", c: ["#ffffff", "#1d2b80", "#22a7e0"] }, engine: "#1d2b80", winglet: "#1d2b80", name: "IndiGo", nameColor: "#1d2b80", font: "600", title: { fromNose: 0.055, len: 0.235, a0: 0.59, a1: 1.53, h: 300, size: 250 } },
  AIC: { top: W, belly: "#d70935", fin: { style: "solid", signature: "airindia-2023", c: ["#da0835", "#542451", "#c9a14a", "#ffffff"] }, engine: "#da0835", winglet: "#542451", name: "AIR INDIA", nameColor: "#da0835", font: "800", title: { fromNose: 0.035, len: 0.295, a0: 0.72, a1: 1.51, h: 260, size: 230 } },
  AXB: { top: W, belly: "#f26b21", bellyLine: -0.8, wedges: [{ c: "#14a3a5", t0: 0, t1: 0.16, y0: 0.1, y1: -0.6, width: 0.12 }, { c: "#e8303a", t0: 0, t1: 0.16, y0: 0.26, y1: -0.44, width: 0.08 }], fin: { style: "airindiaexpress", c: ["#f3f2ef", "#f26b21", "#14a3a5", "#c4c6c8"] }, engine: "#f26b21", winglet: "#f26b21", name: "express", nameColor: "#f26b21", font: "700", nameAbove: { t: "AIR INDIA", c: "#e3264e", size: 96, font: "800" }, title: { fromNose: 0.044, len: 0.305, a0: 0.48, a1: 1.7, h: 300, size: 172 }, fleetCode: "AXB" },
  AKJ: { top: W, belly: "#ff6816", bellyLine: -0.56, fin: { art: "AKJ", style: "akasa", c: ["#ff6a13", "#5b2a86", "#ff6a13"] }, engine: "#ff6816", winglet: "#ff6a13", name: "Akasa Air", nameColor: "#352565", font: "600", title: { fromNose: 0.042, len: 0.242, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AKJ" },
  SEJ: { top: W, belly: "#c81321", bellyLine: -0.56, fin: { style: "spicejet", c: ["#d71920", "#ffc20e", "#f7941d"] }, engine: W, winglet: "#d71920", name: "SpiceJet", nameColor: "#c81321", font: "italic 800", title: { fromNose: 0.039, len: 0.276, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "SEJ" },
  VTI: { top: W, belly: "#491c38", bellyLine: -0.56, fin: { art: "VTI", style: "bands", c: ["#5b2c6f", "#5b2c6f", "#b8975a", "#5b2c6f"] }, engine: "#491c38", winglet: "#5b2c6f", name: "VISTARA", nameColor: "#491c38", font: "500", title: { fromNose: 0.05, len: 0.226, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "VTI" },
  LLR: { top: W, belly: W, wedges: [{ c: "#e2231a", t0: 0.04, t1: 0.3, y0: 1.08, y1: 1.08, width: 0.3 }], fin: { style: "alliance", c: ["#ffffff", "#e2231a"] }, engine: "#e2231a", winglet: "#e2231a", name: "ALLIANCE AIR", nameColor: "#e2231a", font: "italic 800", title: { fromNose: 0.055, len: 0.225, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "LLR" },
  SDG: { top: W, belly: W, bellyLine: -0.56, fin: { art: "SDG", style: "bands", c: ["#2d4e9a", "#f2b632", "#2d4e9a"] }, engine: "#ffffff", name: "STAR air", nameColor: "#073a80", font: "700", title: { fromNose: 0.034, len: 0.291, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "SDG" },
  FLG: { top: W, belly: W, bellyLine: -0.56, fin: { art: "FLG", style: "diag", c: ["#21a0a0", "#f2c14e", "#ffffff"] }, engine: "#1367af", name: "FLY91", nameColor: "#1367af", font: "700", title: { fromNose: 0.051, len: 0.268, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "FLG" },
  BDA: { top: W, belly: W, cheat: [{ c: "#1d3f8f", y0: -0.24, y1: -0.18 }, { c: "#1e9a4b", y0: -0.31, y1: -0.25 }], fin: { style: "solid", signature: "bluedart", c: ["#ffffff", "#1f56b0", "#1e9a4b"] }, engine: W, name: "BLUE DART", nameParts: [{ t: "BLUE ", c: "#1f56b0" }, { t: "DART", c: "#1e9a4b" }], nameColor: "#1f56b0", font: "800", title: { fromNose: 0.087, len: 0.293, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "BDA" },
  UAE: { top: W, belly: W, wedges: [{ c: "#d4202a", t0: 0.18, t1: 0.33, y0: 0.95, y1: -0.85, width0: 0.36, width1: 0.2 }], fin: { style: "emirates", signature: "emirates", c: ["#f7f7f4", "#d4202a", "#00843d", "#111111"] }, engine: "#f4f4f2", winglet: "#d4202a", name: "Emirates", nameArabic: "الإمارات", nameColor: "#b08a3e", font: "700", fontFamily: "Georgia, 'Times New Roman', serif", title: { fromNose: 0.034, len: 0.316, a0: 0.48, a1: 1.7, h: 300, size: 151 }, fleetCode: "UAE" },
  ETD: { top: "#e4dccb", belly: "#e4dccb", bellyLine: -0.56, wedges: [{ c: "#e99a28", t0: 0.02, t1: 0.2, y0: 0.6, y1: -0.7, width: 0.3 }, { c: "#6e1f2a", t0: 0.02, t1: 0.12, y0: 0.1, y1: -0.6, width: 0.14 }], fin: { style: "solid", signature: "etihad", c: ["#e99a28", "#f4b63f", "#6e1f2a", "#f3efe6", "#e6ddca"] }, engine: "#e8e0cf", winglet: "#e99a28", name: "ETIHAD", nameArabic: "الاتحاد", nameColor: "#8c6a3e", font: "600", title: { fromNose: 0.043, len: 0.223, a0: 0.48, a1: 1.7, h: 300, size: 151 }, fleetCode: "ETD" },
  QTR: { top: "#e8e9e7", belly: "#dcdddc", fin: { art: "QTR", style: "qatar", signature: "qatar", c: ["#5c0632", "#e7e8e7"] }, engine: "#d6d8d8", winglet: "#5c0632", name: "QATAR", nameArabic: "القطرية", nameColor: "#5c0632", font: "700", fontFamily: "Georgia, 'Times New Roman', serif", title: { fromNose: 0.036, len: 0.317, a0: 0.48, a1: 1.7, h: 300, size: 151 }, fleetCode: "QTR" },
  FDB: { top: W, belly: W, wedges: [{ c: "#6cc5ea", t0: 0, t1: 0.46, y0: -18.7, y1: -21.05, width: 40 }, { c: "#ffffff", t0: 0, t1: 0.4, y0: 0.95, y1: -1.05, width: 0.06 }, { c: "#1f4f9e", t0: 0, t1: 0.36, y0: -19.45, y1: -21.05, width: 40 }, { c: "#f26a21", t0: 0, t1: 0.52, y0: 1.4, y1: -0.95, width: 0.045 }], fin: { style: "flydubai", c: ["#7cc6ec", "#2e78c2", "#f26a21"] }, engine: W, winglet: "#f26a21", name: "flydubai", nameColor: "#1f4f9e", font: "700", nameParts: [{ t: "fly", c: "#f26a21" }, { t: "dubai", c: "#1f4f9e" }], title: { fromNose: 0.062, len: 0.275, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "FDB" },
  ABY: { top: W, belly: W, wedges: [{ c: "#c9cbcd", t0: 0, t1: 0.11, y0: -0.2, y1: -0.2, width: 1.8 }, { c: "#d71920", t0: 0.06, t1: 0.2, y0: 0.95, y1: -1.05, width0: 0.34, width1: 0.22 }], fin: { style: "airarabia", c: ["#ffffff", "#d71920", "#c9cbcd"] }, engine: W, winglet: "#d71920", name: "AirArabia", nameColor: "#d71920", font: "700", nameAbove: { t: "العربية للطيران", c: "#d71920", size: 76, font: "600" }, title: { fromNose: 0.051, len: 0.308, a0: 0.51, a1: 1.23, h: 300, size: 147 }, fleetCode: "ABY" },
  OMA: { top: W, belly: W, wedges: [{ c: "#108ea3", t0: 0, t1: 0.15, y0: -18.9, y1: -19.4, width: 40 }, { c: "#108ea3", t0: 0.15, t1: 0.35, y0: -19.4, y1: -20.25, width: 40 }, { c: "#108ea3", t0: 0.35, t1: 0.55, y0: -20.25, y1: -20.55, width: 40 }, { c: "#108ea3", t0: 0.55, t1: 0.8, y0: -20.55, y1: -20.8, width: 40 }, { c: "#108ea3", t0: 0.8, t1: 1.0, y0: -20.8, y1: -20.95, width: 40 }, { c: "#c9cdd0", t0: 0, t1: 0.15, y0: 1.23, y1: 0.73, width: 0.1 }, { c: "#c9cdd0", t0: 0.15, t1: 0.35, y0: 0.73, y1: -0.12, width: 0.1 }, { c: "#c9cdd0", t0: 0.35, t1: 0.55, y0: -0.12, y1: -0.42, width: 0.1 }, { c: "#c9cdd0", t0: 0.55, t1: 0.8, y0: -0.42, y1: -0.67, width: 0.1 }, { c: "#c9a23a", t0: 0, t1: 0.15, y0: 1.38, y1: 0.88, width: 0.07 }, { c: "#c9a23a", t0: 0.15, t1: 0.35, y0: 0.88, y1: 0.03, width: 0.07 }, { c: "#c9a23a", t0: 0.35, t1: 0.55, y0: 0.03, y1: -0.27, width: 0.07 }, { c: "#c9a23a", t0: 0.55, t1: 0.8, y0: -0.27, y1: -0.52, width: 0.07 }, { c: "#108ea3", t0: 0, t1: 0.15, y0: 1.5, y1: 1.0, width: 0.05 }, { c: "#108ea3", t0: 0.15, t1: 0.35, y0: 1.0, y1: 0.15, width: 0.05 }, { c: "#108ea3", t0: 0.35, t1: 0.55, y0: 0.15, y1: -0.15, width: 0.05 }, { c: "#108ea3", t0: 0.55, t1: 0.8, y0: -0.15, y1: -0.4, width: 0.05 }], fin: { style: "omanair", c: ["#108ea3", "#ffffff", "#c9a23a"] }, engine: W, winglet: "#108ea3", name: "OMAN AIR", nameColor: "#a99c86", font: "italic 800", arabicAbove: true, nameArabic: "الطيران العماني", arabicColor: "#b8923a", title: { fromNose: 0.044, len: 0.267, a0: 0.51, a1: 1.23, h: 300, size: 151 }, fleetCode: "OMA" },
  GFA: { top: W, belly: W, wedges: [{ c: "#efe3c2", t0: 0, t1: 0.09, y0: 0.35, y1: 0.35, width: 1.3 }, { c: "#c8a25a", t0: 0.02, t1: 0.19, y0: 0.95, y1: -0.75, width: 0.07 }], fin: { style: "gulfair", c: ["#efe3c2", "#b8924a"] }, engine: "#c8a25a", winglet: "#efe3c2", name: "GULF AIR", nameColor: "#15213f", font: "800", nameAbove: { t: "طيران الخليج", c: "#b8924a", size: 84, font: "600" }, title: { fromNose: 0.054, len: 0.255, a0: 0.51, a1: 1.23, h: 300, size: 147 }, fleetCode: "GFA" },
  KAC: { top: W, belly: "#1b3f9e", bellyLine: -1.3, sweep: [0.5, 2.4], bellyEdge: { c: "#29a8ef", w: 0.08 }, fin: { art: "KAC", style: "kuwait", c: ["#1b3f9e", "#29a8ef"] }, engine: "#2350b0", winglet: "#1b3f9e", name: "KUWAIT", nameArabic: "الكويتية", nameColor: "#1f3f9a", font: "600", fontFamily: "Georgia, 'Times New Roman', serif", title: { fromNose: 0.041, len: 0.223, a0: 0.51, a1: 1.23, h: 300, size: 151 }, fleetCode: "KAC" },
  SVA: { top: "#f3efe1", belly: "#f3efe1", cheat: [{ c: "#b8963e", y0: -0.2, y1: -0.16, t0: 0.03, t1: 0.97 }], fin: { style: "saudia", c: ["#1f2462", "#c9a45c"] }, engine: "#f3efe1", winglet: "#1f2462", name: "SAUDIA", nameArabic: "السعودية", nameColor: "#1f2462", font: "500", fontFamily: "Georgia, 'Times New Roman', serif", title: { fromNose: 0.051, len: 0.207, a0: 0.51, a1: 1.23, h: 300, size: 151 }, fleetCode: "SVA" },
  KNE: { top: "#fbf8ef", belly: "#fbf8ef", wedges: [{ c: "#2fc3a6", t0: 0, t1: 0.12, y0: -19.55, y1: -19.9, width: 40 }, { c: "#2fc3a6", t0: 0.12, t1: 0.3, y0: -19.9, y1: -20.42, width: 40 }, { c: "#2fc3a6", t0: 0.3, t1: 0.55, y0: -20.42, y1: -20.5, width: 40 }, { c: "#2fc3a6", t0: 0.55, t1: 0.8, y0: -20.5, y1: -20.42, width: 40 }, { c: "#2fc3a6", t0: 0.8, t1: 1.0, y0: -20.42, y1: -20.5, width: 40 }, { c: "#d9eee6", t0: 0, t1: 0.12, y0: 0.53, y1: 0.18, width: 0.05 }, { c: "#d9eee6", t0: 0.12, t1: 0.3, y0: 0.18, y1: -0.34, width: 0.05 }, { c: "#d9eee6", t0: 0.3, t1: 0.55, y0: -0.34, y1: -0.42, width: 0.05 }, { c: "#d9eee6", t0: 0.55, t1: 0.8, y0: -0.42, y1: -0.34, width: 0.05 }, { c: "#d9eee6", t0: 0.8, t1: 1.0, y0: -0.34, y1: -0.42, width: 0.05 }], fin: { style: "flynas", c: ["#2fc3a6", "#ffffff", "#d9eee6"] }, engine: "#2fc3a6", winglet: "#2fc3a6", name: "flynas", nameColor: "#178f78", font: "700", titleBg: "#fbf8ef", arabicAbove: true, nameArabic: "طيران ناس", title: { fromNose: 0.049, len: 0.24, a0: 0.51, a1: 1.23, h: 300, size: 151 }, fleetCode: "KNE" },
  IAD: { top: "#dc001b", belly: "#dc001b", bellyLine: -0.56, fin: { art: "IAD", style: "stripes", c: ["#c8102e", "#ffffff", "#c8102e"] }, engine: W, winglet: "#c8102e", name: "airasia.com", nameColor: "#ffffff", font: "700", title: { fromNose: 0.105, len: 0.362, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "IAD" },
  SIA: { top: W, belly: W, cheat: [{ c: "#1b2a5e", y0: 0.13, y1: 0.42, t0: 0.06, t1: 0.9 }, { c: "#f08a1c", y0: 0.085, y1: 0.13, t0: 0.06, t1: 0.9 }, { c: "#cdb37a", y0: -0.16, y1: 0.085, t0: 0.06, t1: 0.9 }], wedges: [{ c: "#cdb37a", t0: 0.0, t1: 0.06, y0: 0.4, y1: -0.04, width: 0.3 }], fin: { art: "SIA", style: "singapore", signature: "singapore", c: ["#f8f8f5", "#1b2a5e", "#d6b46a"] }, engine: W, winglet: "#1b2a5e", name: "SINGAPORE AIRLINES", nameColor: "#1b2a5e", font: "500", title: { fromNose: 0.041, len: 0.282, a0: 0.5, a1: 1.09, h: 180, size: 143 }, fleetCode: "SIA" },
  THA: { top: W, belly: W, wedges: [{ c: "#5a2a82", t0: 0, t1: 0.54, y0: 0.65, y1: 7, width: 12 }, { c: "#ffffff", t0: 0.1, t1: 0.47, y0: -1.24, y1: 1.4, width: 0.12 }, { c: "#d4a017", t0: 0.1, t1: 0.47, y0: -1.37, y1: 1.27, width: 0.13 }, { c: "#c2185b", t0: 0.1, t1: 0.47, y0: -1.5, y1: 1.14, width: 0.12 }], fin: { style: "thai", c: ["#5a2a82", "#c2185b", "#d4a017"] }, engine: W, winglet: "#5a2a82", name: "THAI", nameColor: "#5a2a82", font: "600", fontFamily: "Georgia, 'Times New Roman', serif", title: { fromNose: 0.063, len: 0.156, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "THA" },
  MAS: { top: W, belly: W, wedges: [{ c: "#1d2f8c", t0: 0, t1: 0.34, y0: 0.05, y1: -0.3, width0: 1.9, width1: 0.25 }, { c: "#d4202f", t0: 0.04, t1: 0.58, y0: -0.8, y1: -0.45, width0: 0.16, width1: 0.05 }, { c: "#d4202f", t0: 0.04, t1: 0.5, y0: -0.6, y1: -0.3, width0: 0.08, width1: 0.02 }], fin: { style: "solid", signature: "malaysia", c: ["#ffffff", "#d4202f", "#1d2f8c"] }, engine: W, winglet: "#1d2f8c", name: "malaysia airlines", nameColor: "#1d2f8c", font: "700", title: { fromNose: 0.046, len: 0.248, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "MAS" },
  CPA: { top: W, belly: "#cfd6d8", bellyLine: -0.2, fin: { style: "solid", signature: "cathay", c: ["#00646b", "#ffffff"] }, engine: "#d9dfe1", winglet: "#00646b", name: "CATHAY PACIFIC", nameColor: "#00646b", font: "600", fontFamily: "Georgia, 'Times New Roman', serif", title: { fromNose: 0.051, len: 0.225, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "CPA" },
  BAW: { top: W, belly: "#1f2d6e", bellyLine: -0.6, fin: { style: "british", signature: "british", c: ["#1f2d6e", "#d01c2b", "#ffffff", "#3d63a2"] }, engine: "#173979", winglet: "#1f2d6e", name: "BRITISH AIRWAYS", nameColor: "#1f2d6e", font: "600", title: { fromNose: -.029, len: .255, a0: .63, a1: 1.84, h: 208 } },
  VIR: { top: W, belly: "#c9ccd1", bellyLine: -0.35, fin: { style: "virgin", c: ["#c8102e", "#ffffff"] }, engine: "#c8102e", winglet: "#c8102e", name: "virgin atlantic", nameColor: "#4b2a52", font: "500", title: { fromNose: 0.041, len: 0.414, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "VIR" },
  DLH: { top: W, belly: "#0a1d4d", bellyLine: -1.3, sweep: [0.27, 2.6], fin: { style: "lufthansa", signature: "lufthansa", c: ["#0a1d4d", "#ffffff"] }, engine: "#f7f8f9", winglet: "#0a1d4d", name: "Lufthansa", nameColor: "#0a1d4d", font: "700", title: { fromNose: .048, len: .15, a0: .55, a1: 1.23, h: 184, size: 180 } },
  AFR: { top: W, belly: W, fin: { style: "airfrance", signature: "airfrance", c: ["#ffffff", "#0b2f6b", "#d4202a"] }, engine: W, winglet: "#0b2f6b", name: "AIRFRANCE", nameColor: "#0b2f6b", font: "800", title: { fromNose: 0.037, len: 0.213, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AFR" },
  KLM: { top: "#00a1de", belly: "#f5f7f7", bellyLine: -0.08, sweep: [0.3, -1.15], fin: { style: "solid", signature: "klmwhite", c: ["#f8faf8", "#00a1de"], mark: "KLM", markColor: "#00a1de" }, engine: "#e5e8ec", winglet: "#00a1de", name: "KLM", tagline: "ROYAL DUTCH AIRLINES", nameColor: "#003b7a", font: "800", title: { fromNose: .043, len: .17, a0: .55, a1: 1.21, h: 174 } },
  SWR: { top: W, belly: W, fin: { style: "solid", signature: "swiss", c: ["#e2101b"] }, engine: W, name: "SWISS", nameColor: "#e2101b", font: "800", title: { fromNose: 0.04, len: 0.139, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "SWR" },
  UAL: { top: W, belly: "#c9ced3", bellyLine: -0.36, cheat: [{ c: "#0b2c5d", y0: -0.39, y1: -0.35, t0: 0.04, t1: 0.97 }], fin: { style: "united", signature: "united", c: ["#0b2f8c", "#5cb8f0", "#1f6fd0"] }, engine: "#1043b0", winglet: "#1043b0", name: "UNITED", nameColor: "#1f4fb0", font: "800", title: { fromNose: 0.046, len: 0.268, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "UAL" },
  AAL: { top: "#c9ced3", belly: "#c9ced3", fin: { art: "AAL", style: "stripes", c: ["#9fb3c8", "#c8102e", "#0b3d91"] }, engine: "#c9ced3", name: "American", nameColor: "#0b3d91", font: "700", title: { fromNose: 0.052, len: 0.245, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AAL" },
  DAL: { top: W, belly: W, wedges: [{ c: "#1b2a5e", t0: 0, t1: 0.95, y0: -0.6 - 20, y1: -0.6 - 20, width: 40 }], fin: { style: "deltawidget", c: ["#1b2a5e", "#e01933", "#a8152c", "#c4102a"] }, engine: "#1b2a5e", winglet: "#1b2a5e", nameParts: [{ t: "▲ ", c: "#e01933" }, { t: "DELTA", c: "#1b2a5e" }], name: "▲ DELTA", nameColor: "#1b2a5e", font: "700", title: { fromNose: 0.047, len: 0.156, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "DAL" },
  THY: { top: W, belly: W, fin: { style: "turkish", signature: "turkish", c: ["#c8102e", "#ffffff"] }, engine: W, winglet: "#c8102e", name: "TURKISH AIRLINES", nameColor: "#1f3a8a", font: "700", title: { fromNose: 0.05, len: 0.263, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "THY" },
  ALK: { top: W, belly: W, fin: { style: "solid", signature: "srilankan", c: ["#ffffff", "#e0242f", "#1aa34a", "#f08a1c"] }, engine: W, winglet: "#e0242f", name: "SriLankan", nameColor: "#2a6f8f", font: "500", fontFamily: "Georgia, 'Times New Roman', serif", title: { fromNose: 0.038, len: 0.207, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ALK" },
  ETH: { top: W, belly: W, fin: { style: "solid", signature: "ethiopian", c: ["#ffffff", "#3a9a35", "#f7d417", "#e5262a"] }, engine: W, winglet: "#3a9a35", name: "Ethiopian", nameColor: "#e5262a", font: "600", fontFamily: "Georgia, 'Times New Roman', serif", title: { fromNose: 0.052, len: 0.225, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ETH" },
  KQA: { top: W, belly: W, bellyLine: -0.56, fin: { style: "solid", signature: "kenya", c: ["#d8232a", "#0a8a4a", "#ffffff"] }, engine: "#c71135", winglet: "#d8232a", name: "Kenya Airways", tagline: "The Pride of Africa", nameColor: "#ca1633", font: "700", title: { fromNose: 0.041, len: 0.273, a0: 0.51, a1: 1.23, h: 300, size: 151 }, fleetCode: "KQA" },
  MSR: { top: W, belly: W, wedges: [{ c: "#12306b", t0: 0.81, t1: 0.91, y0: -0.7, y1: 0.6, width0: 0.153, width1: 0.34 }, { c: "#2aa6d6", t0: 0.79, t1: 0.89, y0: -0.7, y1: 0.6, width0: 0.099, width1: 0.22 }, { c: "#1f6fb5", t0: 0.77, t1: 0.87, y0: -0.7, y1: 0.6, width0: 0.117, width1: 0.26 }, { c: "#8fd3ef", t0: 0.75, t1: 0.85, y0: -0.7, y1: 0.6, width0: 0.072, width1: 0.16 }, { c: "#12306b", t0: 0.73, t1: 0.83, y0: -0.7, y1: 0.6, width0: 0.099, width1: 0.22 }], fin: { style: "egyptair", c: ["#12306b", "#2aa6d6", "#8fd3ef", "#ffffff"] }, engine: W, winglet: "#12306b", name: "EGYPTAIR", nameColor: "#12306b", font: "italic 800", title: { fromNose: 0.045, len: 0.242, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "MSR" },
  RJA: { top: "#2c3936", belly: "#ece4d2", bellyLine: -0.5, cheat: [{ c: "#c9a24a", y0: -0.53, y1: -0.47, t0: 0.02, t1: 0.97 }], wedges: [{ c: "#d4202f", t0: 0.72, t1: 0.92, y0: -0.62, y1: -0.85, width0: 0.04, width1: 0.18 }, { c: "#2f8a4a", t0: 0.7, t1: 0.88, y0: -0.72, y1: -0.95, width0: 0.02, width1: 0.05 }], fin: { style: "solid", signature: "jordanian", c: ["#2c3936", "#c9a24a", "#d4202f"] }, engine: "#2c3936", winglet: "#d4202f", name: "ROYAL JORDANIAN", nameArabic: "الملكية الأردنية", nameColor: "#c9a24a", font: "500", fontFamily: "Georgia, 'Times New Roman', serif", title: { fromNose: 0.036, len: 0.29, a0: 0.51, a1: 1.23, h: 300, size: 151 }, fleetCode: "RJA" },
  JZR: { top: W, belly: W, rear: { t: 0.24, slant: 0.05, c: ["#1aa7e0", "#47bfee", "#0d6fc4", "#1c4fa8", "#7fd3f5"] }, fin: { art: "JZR", style: "mosaic", c: ["#1aa7e0", "#47bfee", "#0d6fc4", "#1c4fa8", "#7fd3f5"] }, engine: "#1a8fd6", winglet: "#47bfee", name: "Jazeera", nameColor: "#1a8fd6", font: "700", title: { fromNose: 0.055, len: 0.229, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "JZR" },
  UBG: { top: W, belly: "#1f5aa6", bellyLine: -0.5, fin: { art: "UBG", style: "diag", c: ["#1f5aa6", "#e2231a", "#ffffff"] }, engine: W, name: "US-BANGLA", nameColor: "#1f5aa6", font: "700", title: { fromNose: 0.051, len: 0.235, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "UBG" },
  BBC: { top: W, belly: W, wedges: [{ c: "#d4202a", t0: 0.08, t1: 0.92, y0: -0.3, y1: -0.85, width: 0.1 }, { c: "#00704a", t0: 0.02, t1: 0.85, y0: -0.08, y1: -0.68, width: 0.12 }], fin: { style: "solid", signature: "biman", c: ["#ffffff", "#d4202a", "#00704a"] }, engine: W, winglet: "#d4202a", name: "BANGLADESH AIRLINES", nameColor: "#00704a", font: "700", title: { fromNose: 0.042, len: 0.254, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "BBC" },
  QFA: { top: W, belly: "#e2e3e2", bellyLine: -0.58, cheat: [{ c: "#e0001b", y0: -0.25, y1: -0.17, t0: 0.18, t1: 0.97 }], fin: { style: "qantas", signature: "qantas", c: ["#d71920", "#ffffff"], mark: "QFA", markColor: "#ffffff" }, engine: "#f4f3f0", winglet: "#d71920", name: "QANTAS", nameColor: "#d71920", font: "700", title: { fromNose: 0.039, len: 0.186, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "QFA" },
  ACA: { top: "#eef0f2", belly: "#eef0f2", wedges: [{ c: "#1a1a1a", t0: 0, t1: 0.95, y0: -0.62 - 20, y1: -0.62 - 20, width: 40 }], fin: { style: "aircanada", c: ["#111111", "#d52b1e", "#ffffff"] }, engine: "#1a1a1a", winglet: "#111111", name: "AIR CANADA", nameColor: "#111111", font: "800", title: { fromNose: 0.044, len: 0.219, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ACA" },
  AFL: { top: W, belly: W, wedges: [{ c: "#d9262e", t0: 0, t1: 0.33, y0: 0.62, y1: -0.62, width: 0.12 }, { c: "#1b2f7a", t0: 0, t1: 0.32, y0: 0.48 - 20, y1: -0.75 - 20, width: 40 }], fin: { style: "aeroflot", c: ["#1b2f7a", "#ffffff", "#2a62c9", "#d9262e"] }, engine: "#1b2f7a", winglet: "#1b2f7a", name: "AEROFLOT", nameColor: "#1b2f7a", font: "800", title: { fromNose: 0.05, len: 0.204, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AFL" },
  FDX: { top: W, belly: "#c2c4c6", bellyLine: -0.55, fin: { art: "FDX", style: "fedex", signature: "fedex", c: ["#4d148c", "#ffffff", "#ff6200"] }, engine: "#4d148c", winglet: "#4d148c", name: "FedEx", nameParts: [{ t: "Fed", c: "#4d148c" }, { t: "Ex", c: "#ff6200" }], nameColor: "#4d148c", font: "800", title: { fromNose: 0.043, len: 0.184, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "FDX" },
  UPS: { top: W, belly: "#3b2415", bellyLine: -1.25, sweep: [0.62, 4.4], bellyEdge: { c: "#f5b21b", w: 0.16 }, fin: { style: "solid", signature: "ups", c: ["#3b2415", "#f5b21b"] }, engine: W, winglet: "#3b2415", name: "Worldwide Services", nameColor: "#4a4a4c", font: "500", title: { fromNose: 0.058, len: 0.277, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "UPS" },
  DHK: { top: "#ffcc00", belly: "#ffcc00", cheat: [{ c: "#d40511", y0: -0.22, y1: -0.1 }], fin: { style: "dhl", signature: "dhl", c: ["#ffcc00", "#d40511"] }, engine: "#ffcc00", winglet: "#d40511", name: "DHL", nameColor: "#d40511", font: "italic 900", title: { fromNose: 0.11, len: 0.338, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "DHK" },
  BCS: { top: "#ffcc00", belly: "#ffcc00", cheat: [{ c: "#d40511", y0: -0.22, y1: -0.1 }], fin: { style: "dhl", signature: "dhl", c: ["#ffcc00", "#d40511"] }, engine: "#ffcc00", winglet: "#d40511", name: "DHL", nameColor: "#d40511", font: "italic 900", title: { fromNose: 0.11, len: 0.338, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "BCS" },
  BOX: { top: "#ffcc00", belly: "#ffcc00", cheat: [{ c: "#d40511", y0: -0.22, y1: -0.1 }], fin: { style: "dhl", signature: "dhl", c: ["#ffcc00", "#d40511"] }, engine: "#ffcc00", winglet: "#d40511", name: "DHL", nameColor: "#d40511", font: "italic 900", title: { fromNose: 0.11, len: 0.338, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "BOX" },
  DHX: { top: "#ffcc00", belly: "#ffcc00", cheat: [{ c: "#d40511", y0: -0.22, y1: -0.1 }], fin: { style: "dhl", signature: "dhl", c: ["#ffcc00", "#d40511"] }, engine: "#ffcc00", winglet: "#d40511", name: "DHL", nameColor: "#d40511", font: "italic 900", title: { fromNose: 0.11, len: 0.338, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "DHX" },
  CLX: { top: W, belly: "#e8e8e8", fin: { art: "CLX", style: "solid", c: ["#c8102e"] }, engine: W, name: "cargolux", nameColor: "#2b2b2b", font: "700", title: { fromNose: 0.052, len: 0.275, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "CLX" },
  ANA: { top: W, belly: "#d8dde1", bellyLine: -0.55, cheat: [{ c: "#173d78", y0: 0.02, y1: 0.15, t0: 0.05, t1: 0.94 }, { c: "#36a9d6", y0: -0.05, y1: 0.02, t0: 0.05, t1: 0.94 }], fin: { style: "ana", c: ["#173d78", "#2f5fc0", "#7fc7ef", "#ffffff"] }, engine: "#e5e8ec", winglet: "#173d78", name: "ANA", nameColor: "#173d78", font: "italic 800", title: { fromNose: 0.037, len: 0.112, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ANA" },
  JAL: { top: W, belly: W, bellyLine: -0.56, fin: { art: "JAL", style: "jal", signature: "jal", c: ["#ffffff", "#c8102e"], mark: "JAL", markColor: "#ffffff" }, engine: W, winglet: "#c8102e", name: "JAPAN AIRLINES", nameColor: "#151515", font: "700", title: { fromNose: 0.044, len: 0.273, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "JAL" },
  KAL: { top: "#82c7ed", belly: W, bellyLine: -0.56, fin: { art: "KAL", style: "korean", signature: "korean", c: ["#f8fafb", "#173b74", "#e04c55"], mark: "KAL", markColor: "#173b74" }, engine: W, winglet: "#173b74", name: "KOREAN", nameColor: "#082452", font: "700", title: { fromNose: 0.034, len: 0.258, a0: 0.48, a1: 1.7, h: 260, size: 185 }, fleetCode: "KAL" },
  CCA: { top: W, belly: W, cheat: [{ c: "#1f4e9e", y0: -0.3, y1: -0.22 }, { c: "#1f4e9e", y0: -0.19, y1: -0.165 }], fin: { style: "airchina", c: ["#ffffff", "#d7192b"] }, engine: W, winglet: W, name: "AIR CHINA", nameColor: "#111111", font: "800", title: { fromNose: 0.047, len: 0.214, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "CCA" },
  CSN: { top: W, belly: W, cheat: [{ c: "#0b5aa8", y0: -0.3, y1: -0.2 }], fin: { art: "CSN", style: "csn", c: ["#2a7fd0", "#e0262f"] }, engine: W, winglet: "#2a7fd0", nameParts: [{ t: "中國南方航空  ", c: "#0b5aa8" }, { t: "CHINA SOUTHERN", c: "#0b5aa8" }], name: "中國南方航空  CHINA SOUTHERN", nameColor: "#0b5aa8", font: "700", title: { fromNose: 0.038, len: 0.335, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "CSN" },
  CES: { top: W, belly: W, fin: { style: "chinaeastern", c: ["#ffffff", "#e0262f", "#1f3f87"] }, engine: W, winglet: W, nameParts: [{ t: "中國東方航空  ", c: "#e0262f" }, { t: "CHINA EASTERN", c: "#1f3f87" }], name: "中國東方航空  CHINA EASTERN", nameColor: "#1f3f87", font: "700", title: { fromNose: 0.041, len: 0.318, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "CES" },
  AAR: { top: W, belly: W, fin: { art: "AAR", style: "checker", c: ["#7a5f43", "#b49a75", "#f3eee5"] }, engine: W, winglet: "#7a5f43", name: "ASIANA AIRLINES", nameColor: "#7a5f43", font: "700", title: { fromNose: 0.042, len: 0.198, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AAR" },
  AUA: { top: W, belly: W, bellyLine: -0.56, fin: { art: "AUA", style: "solid", c: ["#d81e05"] }, engine: W, winglet: "#d81e05", name: "Austrian", nameColor: "#d81e05", font: "700", title: { fromNose: 0.037, len: 0.201, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AUA" },
  FIN: { top: W, belly: W, bellyLine: -0.56, fin: { art: "FIN", style: "solid", c: ["#0b1560"] }, engine: W, winglet: "#0b1560", name: "FINNAIR", nameColor: "#101956", font: "700", title: { fromNose: 0.039, len: 0.26, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "FIN" },
  AZG: { top: W, belly: "#e9eceb", bellyLine: -0.52, fin: { art: "AZG", style: "diag", c: ["#00804a", "#b9c9c0", "#ffffff"] }, engine: W, name: "SILK WAY WEST", nameColor: "#00804a", font: "700", title: { fromNose: 0.056, len: 0.297, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "AZG" },
  IAW: { top: W, belly: W, wedges: [{ c: "#1d7a3c", t0: 0, t1: 0.46, y0: 0.05, y1: 0.18, width0: 0.75, width1: 0.02 }, { c: "#62b843", t0: 0, t1: 0.42, y0: 0.5, y1: 0.28, width0: 0.18, width1: 0.01 }, { c: "#1d7a3c", t0: 0.55, t1: 0.8, y0: -0.82, y1: -0.4, width0: 0.38, width1: 0.03 }, { c: "#62b843", t0: 0.57, t1: 0.78, y0: -0.56, y1: -0.33, width0: 0.12, width1: 0.01 }], fin: { style: "iraqi", c: ["#1d7a3c", "#62b843", "#ffffff"] }, engine: W, winglet: "#1d7a3c", name: "Iraqi airways", nameColor: "#1d7a3c", font: "700", title: { fromNose: 0.05, len: 0.258, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "IAW" },
  IRA: { top: W, belly: W, fin: { art: "IRA", style: "bands", c: ["#0b4ea2", "#ffffff", "#0b6b3a"] }, engine: W, name: "IRAN AIR", nameColor: "#0b4ea2", font: "700", title: { fromNose: 0.044, len: 0.173, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "IRA" },
  PIA: { top: W, belly: "#0b6b3a", bellyLine: -0.5, fin: { art: "PIA", style: "solid", c: ["#0b6b3a"] }, engine: "#0b6b3a", name: "PIA", nameColor: "#0b6b3a", font: "800", title: { fromNose: 0.05, len: 0.108, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "PIA" },
  MDV: { top: W, belly: W, fin: { art: "MDV", style: "bands", c: ["#e85a1d", "#ffffff", "#008b83"] }, engine: W, winglet: "#e85a1d", name: "MALDIVIAN", nameColor: "#e85a1d", font: "700", title: { fromNose: 0.055, len: 0.235, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "MDV" },
  SXS: { top: W, belly: W, fin: { art: "SXS", style: "bands", c: ["#f7a800", "#e52b35", "#f7a800"] }, engine: "#f7a800", winglet: "#e52b35", name: "SunExpress", nameColor: "#e52b35", font: "700", title: { fromNose: 0.053, len: 0.281, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "SXS" },
  VOZ: { top: W, belly: "#c8102e", bellyLine: -0.55, fin: { art: "VOZ", style: "solid", c: ["#c8102e"] }, engine: W, name: "virgin australia", nameColor: "#c8102e", font: "700", title: { fromNose: 0.043, len: 0.325, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "VOZ" },
  RNA: { top: W, belly: W, fin: { art: "RNA", style: "tricolor", c: ["#ffffff", "#003893", "#dc143c"] }, engine: W, winglet: "#dc143c", name: "NEPAL AIRLINES", nameColor: "#003893", font: "700", title: { fromNose: 0.037, len: 0.268, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "RNA" },
  SAA: { top: W, belly: W, fin: { art: "SAA", style: "stripes", c: ["#007a4d", "#ffb81c", "#de3831", "#002395", "#ffffff"] }, engine: W, winglet: "#007a4d", name: "SOUTH AFRICAN", nameColor: "#007a4d", font: "700", title: { fromNose: 0.036, len: 0.288, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "SAA" },
  VJT: { top: "#d1d4d5", belly: "#d1d4d5", bellyLine: -0.56, fin: { art: "VJT", style: "solid", c: ["#9b1f35"] }, engine: "#d1d4d5", winglet: "#9b1f35", name: "VISTAJET", nameColor: "#771428", font: "700", title: { fromNose: 0.088, len: 0.183, a0: 0.5, a1: 1.09, h: 180, size: 143 }, fleetCode: "VJT" },
  ABW: { top: W, belly: "#065192", bellyLine: -0.56, fin: { art: "ABW", style: "diag", c: ["#1f5aa6", "#ffffff", "#d4202a"] }, engine: "#065192", name: "AIRBRIDGE CARGO", nameColor: "#07529c", font: "700", title: { fromNose: 0.079, len: 0.337, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "ABW" },
  // --- more international carriers seen at Mumbai ---
  RXI: { top: W, belly: "#2b1d6e", bellyLine: -1.3, sweep: [0.48, 3.6], bellyEdge: { c: "#a99be6", w: 0.13 }, fin: { style: "solid", signature: "riyadh", c: ["#a497e8", "#ffffff"] }, engine: "#2b1d6e", winglet: "#a497e8", name: "RIYADH AIR", nameColor: "#2b1d6e", font: "500", fontFamily: "Georgia, 'Times New Roman', serif", nameAbove: { t: "طيران الرياض", c: "#2b1d6e", size: 130, font: "600" }, title: { fromNose: 0.041, len: 0.271, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "RXI" },
  HVN: { top: "#1a8bd0", belly: "#efe7cf", bellyLine: -0.36, cheat: [{ c: "#c9a240", y0: -0.4, y1: -0.35, t0: 0.02, t1: 0.97 }], fin: { style: "solid", signature: "vietnam", c: ["#1a8bd0", "#e2b64a"] }, engine: "#1a8bd0", winglet: "#1a8bd0", name: "Vietnam Airlines", nameColor: "#ffffff", font: "600", title: { fromNose: 0.047, len: 0.251, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "HVN" },
  VJC: { top: "#e31b23", belly: W, bellyLine: -.62, bellyEdge: { c: "#ffd200", w: .13 }, fin: { style: "vietjet", c: ["#e31b23", "#ffd200", "#ffffff"] }, engine: "#e31b23", winglet: "#e31b23", name: "vietjetAir.com", nameColor: "#ffffff", titleBg: "#e31b23", font: "italic 800", title: { fromNose: 0.048, len: 0.355, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "VJC" },
  TVJ: { top: "#e31b23", belly: W, bellyLine: -.62, bellyEdge: { c: "#ffd200", w: .13 }, fin: { style: "vietjet", c: ["#e31b23", "#ffd200", "#ffffff"], country: "THAILAND" }, engine: "#e31b23", winglet: "#e31b23", name: "vietjetAir.com", nameColor: "#ffffff", titleBg: "#e31b23", font: "italic 800", title: { fromNose: 0.048, len: 0.355, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "TVJ" },
  MXD: { top: W, belly: W, wedges: [{ c: "#2e2a86", t0: 0, t1: 0.38, y0: -2.78, y1: -7.00, width: 12 }, { c: "#e0521b", t0: 0, t1: 0.38, y0: 3.17, y1: -1.05, width: 0.1 }, { c: "#b3122a", t0: 0, t1: 0.38, y0: 3.09, y1: -1.13, width: 0.05 }], fin: { style: "batik", c: ["#2e2a86", "#e0521b", "#b3122a", "#f2b632"] }, engine: W, winglet: "#2e2a86", name: "MALAYSIA", nameColor: "#b3122a", font: "800", nameAbove: { t: "Batik", c: "#b3122a", size: 120, font: "italic 700" }, title: { fromNose: 0.041, len: 0.243, a0: 0.51, a1: 1.23, h: 300, size: 147 }, fleetCode: "MXD" },
  BTK: { top: W, belly: W, cheat: [{ c: "#b0131e", y0: -0.3, y1: -0.2 }], fin: { art: "BTK", style: "checker", c: ["#b0131e", "#8e0f18", "#c8202b", "#e2b04a"] }, engine: "#b0131e", winglet: "#b0131e", name: "Batik Air", nameColor: "#b0131e", font: "700", title: { fromNose: 0.05, len: 0.221, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "BTK" },
  AHY: { top: "#14306e", belly: "#14306e", wedges: [{ c: W, t0: 0, t1: 0.2, y0: -19.65, y1: -19.95, width: 40 }, { c: W, t0: 0.2, t1: 0.4, y0: -19.95, y1: -20.15, width: 40 }, { c: W, t0: 0.4, t1: 0.55, y0: -20.15, y1: -20.25, width: 40 }, { c: W, t0: 0.55, t1: 0.75, y0: -20.25, y1: -20.12, width: 40 }, { c: W, t0: 0.75, t1: 1.0, y0: -20.12, y1: -20.05, width: 40 }, { c: "#2fa3e0", t0: 0, t1: 0.2, y0: 0.32, y1: 0.02, width: 0.07 }, { c: "#2fa3e0", t0: 0.2, t1: 0.4, y0: 0.02, y1: -0.18, width: 0.07 }, { c: "#2fa3e0", t0: 0.4, t1: 0.55, y0: -0.18, y1: -0.28, width: 0.07 }, { c: "#2fa3e0", t0: 0.55, t1: 0.75, y0: -0.28, y1: -0.15, width: 0.07 }, { c: "#2fa3e0", t0: 0.75, t1: 1.0, y0: -0.15, y1: -0.08, width: 0.07 }, { c: "#8fd0f2", t0: 0, t1: 0.2, y0: 0.22, y1: -0.08, width: 0.035 }, { c: "#8fd0f2", t0: 0.2, t1: 0.4, y0: -0.08, y1: -0.28, width: 0.035 }, { c: "#8fd0f2", t0: 0.4, t1: 0.55, y0: -0.28, y1: -0.38, width: 0.035 }, { c: "#8fd0f2", t0: 0.55, t1: 0.75, y0: -0.38, y1: -0.25, width: 0.035 }, { c: "#8fd0f2", t0: 0.75, t1: 1.0, y0: -0.25, y1: -0.18, width: 0.035 }], fin: { style: "azal", c: ["#14306e", "#2fa3e0", "#ffffff"] }, engine: "#14306e", winglet: "#14306e", name: "AZERBAIJAN", nameColor: "#7fc8ef", font: "500", fontFamily: "Georgia, 'Times New Roman', serif", titleBg: "#14306e", title: { fromNose: 0.044, len: 0.264, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AHY" },
  PAL: { top: W, belly: W, wedges: [{ c: "#2b3990", t0: 0, t1: 0.45, y0: -19.25, y1: -20.85, width: 40 }, { c: "#e2231a", t0: 0, t1: 0.36, y0: -19.7, y1: -21.0, width: 40 }], fin: { style: "philippines", c: ["#2b3990", "#fcd116", "#e2231a"] }, engine: "#2b3990", winglet: "#2b3990", name: "Philippines", nameColor: "#2b3990", font: "italic 700", title: { fromNose: 0.038, len: 0.283, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "PAL" },
  FAD: { top: W, belly: W, wedges: [{ c: "#5b2c8c", t0: 0, t1: 0.25, y0: 18.8, y1: 19.0, width: 40 }, { c: "#5b2c8c", t0: 0.25, t1: 0.55, y0: 19.0, y1: 21.05, width: 40 }], fin: { style: "flyadeal", c: ["#5b2c8c", "#c6d92d"] }, engine: "#5b2c8c", winglet: "#5b2c8c", name: "flyadeal", nameColor: "#5b2c8c", font: "800", arabicAbove: true, nameArabic: "طيران أديل", title: { fromNose: 0.043, len: 0.217, a0: 0.51, a1: 1.23, h: 300, size: 151 }, fleetCode: "FAD" },
  OMS: { top: W, belly: W, wedges: [{ c: "#c8d400", t0: 0, t1: 0.3, y0: -0.1, y1: -0.6, width0: 2.0, width1: 0.6 }, { c: "#3bb33a", t0: 0, t1: 0.22, y0: 0.55, y1: 0.25, width0: 0.7, width1: 0.1 }, { c: "#1497a8", t0: 0.02, t1: 0.32, y0: -0.25, y1: -0.95, width: 0.1 }], fin: { style: "solid", signature: "salamair", c: ["#ffffff", "#3bb33a", "#1a6f9c"] }, engine: W, winglet: "#c8d400", name: "SalamAir", nameArabic: "السلام", nameColor: "#3bb33a", font: "700", title: { fromNose: 0.041, len: 0.249, a0: 0.51, a1: 1.23, h: 300, size: 151 }, fleetCode: "OMS" },
  ADY: { top: W, belly: W, fin: { art: "ADY", style: "stripes", c: ["#e2001a", "#ffffff", "#00843d"] }, engine: W, winglet: "#e2001a", name: "AirArabia", nameColor: "#e2001a", font: "700", title: { fromNose: 0.054, len: 0.314, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ADY" },
  TGW: { top: W, belly: "#ffda00", bellyLine: -0.56, fin: { art: "TGW", style: "solid", c: ["#ffd400"] }, engine: "#ffda00", winglet: "#ffd400", name: "scoot", nameColor: "#222222", font: "800", title: { fromNose: 0.047, len: 0.228, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "TGW" },
  AXM: { top: "#dc001b", belly: "#dc001b", bellyLine: -0.56, fin: { art: "AXM", style: "airasia", c: ["#e3000f", "#ffffff"] }, engine: W, winglet: "#e3000f", name: "airasia.com", nameColor: "#ffffff", font: "800", title: { fromNose: 0.124, len: 0.368, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "AXM" },
  XAX: { top: "#dc001b", belly: "#dc001b", bellyLine: -0.56, fin: { art: "XAX", style: "solid", c: ["#e3000f"] }, engine: W, winglet: "#e3000f", name: "airasia X", nameColor: "#ffffff", font: "800 italic", title: { fromNose: 0.127, len: 0.345, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "XAX" },
  AIQ: { top: "#dc001b", belly: "#dc001b", bellyLine: -0.56, fin: { art: "AIQ", style: "airasia", c: ["#e3000f", "#ffffff"] }, engine: W, winglet: "#e3000f", name: "airasia.com", nameColor: "#ffffff", font: "800", title: { fromNose: 0.124, len: 0.368, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "AIQ" },
  TLM: { top: W, belly: W, cheat: [{ c: "#d5172a", y0: -0.3, y1: -0.22 }], fin: { art: "TLM", style: "diag", c: ["#d5172a", "#ffffff", "#d5172a"] }, engine: W, winglet: "#d5172a", name: "THAI LION AIR", nameColor: "#d5172a", font: "700", title: { fromNose: 0.04, len: 0.239, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "TLM" },
  MAU: { top: W, belly: W, wedges: [{ c: "#c8102e", t0: 0, t1: 0.25, y0: 0.1, y1: -0.8, width0: 2.0, width1: 0.3 }, { c: W, t0: 0.02, t1: 0.24, y0: -0.62, y1: -0.92, width: 0.07 }], fin: { style: "solid", signature: "mauritius", c: ["#c8102e", "#ffffff"] }, engine: W, winglet: "#c8102e", name: "AIR MAURITIUS", nameColor: "#c8102e", font: "800", title: { fromNose: 0.043, len: 0.291, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "MAU" },
  SEY: { top: W, belly: W, wedges: [{ c: "#1d4f9c", t0: 0, t1: 0.26, y0: -0.1, y1: -0.7, width0: 1.6, width1: 0.25 }, { c: "#14a3a5", t0: 0, t1: 0.2, y0: 0.45, y1: 0.0, width0: 0.6, width1: 0.1 }, { c: "#3bb33a", t0: 0, t1: 0.12, y0: 0.75, y1: 0.5, width0: 0.3, width1: 0.06 }], fin: { style: "solid", signature: "seychelles", c: ["#e2263b", "#8cc63f", "#f2d12e", "#1d4f9c", "#ffffff"] }, engine: W, winglet: "#e2263b", name: "airseychelles", nameColor: "#1d4f9c", font: "600", title: { fromNose: 0.044, len: 0.255, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "SEY" },
  ATC: { top: W, belly: W, wedges: [{ c: "#1a9a3a", t0: 0, t1: 0.32, y0: -15.94, y1: -21.29, width: 40 }, { c: "#ffffff", t0: 0, t1: 0.32, y0: -16.14, y1: -21.48, width: 40 }, { c: "#2a8fd6", t0: 0, t1: 0.32, y0: -16.49, y1: -21.84, width: 40 }], fin: { style: "tanzania", c: ["#4fb0ea", "#8fd0f5", "#ffffff", "#e8962e", "#7a4a14"] }, engine: "#2a7fd0", winglet: "#2a8fd6", name: "Air Tanzania", tagline: "The Wings of Kilimanjaro", taglineColor: "#2e9e46", taglineSize: 46, nameColor: "#2a8fd6", font: "800", title: { fromNose: 0.037, len: 0.272, a0: 0.51, a1: 1.23, h: 300, size: 151 }, fleetCode: "ATC" },
  UZB: { top: W, belly: W, wedges: [{ c: "#1f9ad6", t0: 0, t1: 0.84, y0: 20.93, y1: 20.93, width: 40 }, { c: "#1f9ad6", t0: 0.84, t1: 0.9, y0: 20.93, y1: 21.2, width: 40 }, { c: "#2e9e3f", t0: 0.03, t1: 0.82, y0: -0.7, y1: -0.62, width: 0.08 }], fin: { style: "uzbek", c: ["#1f9ad6", "#f2d22e", "#2e9e3f"] }, engine: "#1f9ad6", winglet: "#1f9ad6", name: "UZBEKISTAN", nameColor: "#1a4d9e", font: "700", title: { fromNose: 0.05, len: 0.227, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "UZB" },
  DRK: { top: W, belly: W, cheat: [{ c: "#f7a21b", y0: -0.28, y1: -0.2 }], fin: { art: "DRK", style: "diag", c: ["#f7c51b", "#e8641c", "#ffffff"] }, engine: W, winglet: "#e8641c", name: "DRUKAIR", nameColor: "#b0331a", font: "700", title: { fromNose: 0.051, len: 0.216, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "DRK" },
  BTN: { top: W, belly: W, fin: { art: "BTN", style: "diag", c: ["#e86f1c", "#f7c51b", "#ffffff"] }, engine: W, winglet: "#e86f1c", name: "BHUTAN AIRLINES", nameColor: "#e86f1c", font: "700", title: { fromNose: 0.046, len: 0.29, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "BTN" },
  ELY: { top: W, belly: W, cheat: [{ c: "#0a3a8c", y0: -0.24, y1: -0.18 }], fin: { art: "ELY", style: "solid", c: ["#0a3a8c"] }, engine: W, winglet: "#0a3a8c", name: "EL AL", nameColor: "#0a3a8c", font: "700", title: { fromNose: 0.041, len: 0.155, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ELY" },
  IYE: { top: W, belly: W, wedges: [{ c: "#e8291c", t0: 0.2, t1: 0.29, y0: -18.95, y1: -21.05, width: 40 }, { c: "#e8291c", t0: 0.13, t1: 0.2, y0: 0, y1: 0, width: 40 }, { c: W, t0: 0.134, t1: 0.176, y0: -18.95, y1: -21.05, width: 40 }, { c: W, t0: 0.12, t1: 0.134, y0: 0, y1: 0, width: 40 }, { c: "#1f3f9e", t0: 0.124, t1: 0.166, y0: -18.95, y1: -21.05, width: 40 }, { c: "#1f3f9e", t0: 0.06, t1: 0.124, y0: 0, y1: 0, width: 40 }, { c: W, t0: 0.06, t1: 0.11, y0: 18.95, y1: 21.05, width: 40 }, { c: W, t0: 0, t1: 0.06, y0: 0, y1: 0, width: 40 }], fin: { style: "yemenia", c: ["#e8291c", "#1f3f9e", "#ffffff"] }, engine: W, winglet: "#e8291c", name: "Yemenia", nameArabic: "اليمنية", arabicAbove: true, nameColor: "#1f3f9e", font: "900", title: { fromNose: 0.044, len: 0.219, a0: 0.51, a1: 1.23, h: 300, size: 151 }, fleetCode: "IYE" },
  GIA: { top: W, belly: W, fin: { art: "GIA", style: "diag", c: ["#00586b", "#00a5b5", "#ffffff"] }, engine: W, winglet: "#00586b", name: "Garuda Indonesia", nameColor: "#00586b", font: "600", title: { fromNose: 0.05, len: 0.276, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "GIA" },
  RBA: { top: W, belly: W, cheat: [{ c: "#f2b631", y0: -0.26, y1: -0.2 }], fin: { art: "RBA", style: "bands", c: ["#f2b631", "#111111", "#f2b631"] }, engine: W, winglet: "#f2b631", name: "ROYAL BRUNEI", nameColor: "#111111", font: "700", title: { fromNose: 0.045, len: 0.243, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "RBA" },
  LOT: { top: W, belly: W, fin: { art: "LOT", style: "solid", c: ["#0b2d6b"] }, engine: W, winglet: "#0b2d6b", name: "LOT", nameColor: "#0b2d6b", font: "700", title: { fromNose: 0.038, len: 0.148, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "LOT" },
  ITY: { top: "#1462b5", belly: "#12539c", bellyLine: -0.56, fin: { art: "ITY", style: "solid", c: ["#0a4fa3"] }, engine: "#1462b5", winglet: "#0a4fa3", name: "ITA AIRWAYS", nameColor: "#ffffff", font: "600", title: { fromNose: 0.043, len: 0.188, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ITY" },
  IBE: { top: W, belly: W, fin: { art: "IBE", style: "bands", c: ["#d7192d", "#f8b500", "#d7192d"] }, engine: W, winglet: "#d7192d", name: "IBERIA", nameColor: "#d7192d", font: "700", title: { fromNose: 0.039, len: 0.183, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "IBE" },
  SAS: { top: "#f5f6f6", belly: "#e8ebed", bellyLine: -0.56, fin: { art: "SAS", style: "sas80", c: ["#1f2fbf", "#ffffff"] }, engine: "#2149bc", winglet: "#1f2fbf", name: "SAS", nameColor: "#74777c", font: "italic 800", fontFamily: "Georgia, 'Times New Roman', serif", title: { fromNose: 0.033, len: 0.188, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "SAS" },
  KZR: { top: W, belly: W, fin: { style: "astana", c: ["#1b2a6b", "#e0b53a"] }, engine: W, winglet: "#1b2a6b", name: "air astana", nameColor: "#1b2a6b", font: "700", title: { fromNose: 0.044, len: 0.237, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "KZR" },
  MGL: { top: W, belly: W, fin: { art: "MGL", style: "bands", c: ["#c4272f", "#0066b3", "#c4272f"] }, engine: W, name: "MIAT", nameColor: "#0066b3", font: "700", title: { fromNose: 0.054, len: 0.152, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "MGL" },
  // cargo
  SQC: { top: W, belly: W, bellyLine: -0.56, cheat: [{ c: "#142c58", y0: .13, y1: .42 }, { c: "#cda756", y0: -.12, y1: .13 }], fin: { art: "SQC", style: "bands", c: ["#f0a800", "#1d3c78", "#1d3c78", "#1d3c78"] }, engine: W, winglet: "#1d3c78", name: "SINGAPORE AIRLINES CARGO", nameColor: "#192f5e", font: "500", title: { fromNose: 0.048, len: 0.369, a0: 0.5, a1: 1.09, h: 180, size: 143 }, fleetCode: "SQC" },
  GTI: { top: W, belly: W, cheat: [{ c: "#1b3e8a", y0: -0.24, y1: -0.18 }], fin: { art: "GTI", style: "solid", c: ["#1b3e8a"] }, engine: W, winglet: "#1b3e8a", name: "ATLAS AIR", nameColor: "#1b3e8a", font: "700", title: { fromNose: 0.072, len: 0.217, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "GTI" },
  CKS: { top: W, belly: W, cheat: [{ c: "#c8102e", y0: -0.26, y1: -0.18 }], fin: { art: "CKS", style: "solid", c: ["#c8102e"] }, engine: W, winglet: "#c8102e", name: "KALITTA AIR", nameColor: "#c8102e", font: "700", title: { fromNose: 0.061, len: 0.28, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "CKS" },
  CKK: { top: W, belly: W, cheat: [{ c: "#0b4ea2", y0: -0.3, y1: -0.22 }], fin: { art: "CKK", style: "stroke", c: ["#0b4ea2", "#c8102e"] }, engine: W, name: "CHINA CARGO", nameColor: "#0b4ea2", font: "700", title: { fromNose: 0.074, len: 0.261, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "CKK" },
  MPH: { top: W, belly: W, cheat: [{ c: "#0b4ea2", y0: -0.26, y1: -0.2 }], fin: { art: "MPH", style: "solid", c: ["#0b4ea2"] }, engine: W, name: "MARTINAIR CARGO", nameColor: "#0b4ea2", font: "700", title: { fromNose: 0.056, len: 0.327, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "MPH" },
  ICV: { top: W, belly: W, fin: { art: "ICV", style: "bands", c: ["#00a3e0", "#00a3e0", "#ed1c24"] }, engine: W, name: "CARGOLUX ITALIA", nameColor: "#00a3e0", font: "700", title: { fromNose: 0.063, len: 0.302, a0: 0.57, a1: 1.76, h: 254, size: 204 }, fleetCode: "ICV" },
  SWA: { top: "#294996", belly: "#d61e32", bellyLine: -0.56, fin: { art: "SWA", style: "southwest", signature: "southwest", c: ["#24477f", "#c8102e", "#f6c342"], mark: "SWA", markColor: "#ffffff" }, engine: "#294996", winglet: "#c8102e", name: "Southwest", nameColor: "#ffffff", font: "800", title: { fromNose: 0.036, len: 0.332, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "SWA" },
  RYR: { top: W, belly: "#10295a", bellyLine: -0.56, fin: { art: "RYR", style: "ryanair", signature: "ryanair", c: ["#062b66", "#f5c400"], mark: "RYR", markColor: "#f5c400" }, engine: "#10295a", winglet: "#062b66", name: "RYANAIR", nameColor: "#10295a", font: "800", title: { fromNose: 0.042, len: 0.353, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "RYR" },
  EZY: { top: W, belly: "#ff6500", bellyLine: -0.56, fin: { art: "EZY", style: "easyjet", signature: "easyjet", c: ["#f36b21", "#ffffff"], mark: "EZY", markColor: "#ffffff" }, engine: "#ff6500", winglet: "#f36b21", name: "easyJet", nameColor: "#f36500", font: "800", title: { fromNose: 0.036, len: 0.303, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "EZY" },
  JBU: { top: W, belly: "#0a2b50", bellyLine: -0.56, cheat: [{ c: "#1476b8", y0: -0.25, y1: -0.17, t0: 0.18, t1: 0.96 }], fin: { style: "jetblue", signature: "jetblue", c: ["#082d55", "#f0f0ec", "#8ac5e8", "#0a6ea8", "#c8a657"] }, engine: "#0a2b50", winglet: "#1476b8", name: "jetBlue", nameColor: "#0a2b50", font: "700", title: { fromNose: 0.046, len: 0.18, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "JBU" },
  EIN: { top: W, belly: W, bellyLine: -0.56, fin: { art: "EIN", style: "aerlingus", signature: "aerlingus", c: ["#006b4f", "#ffffff"], mark: "EIN", markColor: "#ffffff" }, engine: "#008370", winglet: "#006b4f", name: "Aer Lingus", nameColor: "#006655", font: "700", title: { fromNose: 0.044, len: 0.236, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "EIN" },
  TAP: { top: W, belly: "#dfe2df", bellyLine: -0.55, cheat: [{ c: "#d71920", y0: -0.22, y1: -0.16, t0: 0.18, t1: 0.96 }], fin: { art: "TAP", style: "tap", signature: "tap", c: ["#d71920", "#008b69"], mark: "TAP", markColor: "#ffffff" }, engine: W, winglet: "#008b69", name: "TAP AIR PORTUGAL", nameColor: "#008b69", font: "700", title: { fromNose: 0.047, len: 0.248, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "TAP" },
  WZZ: { top: W, belly: W, cheat: [{ c: "#b20e78", y0: -0.25, y1: -0.17, t0: 0.18, t1: 0.96 }], fin: { art: "WZZ", style: "wizz", signature: "wizz", c: ["#4c185f", "#e5007d", "#ffffff"], mark: "WZZ", markColor: "#ffffff" }, engine: "#4c185f", winglet: "#e5007d", name: "W!ZZ", nameColor: "#4c185f", font: "800", title: { fromNose: 0.048, len: 0.217, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "WZZ" },
  ICE: { top: W, belly: "#0b2751", bellyLine: -0.55, fin: { art: "ICE", style: "icelandair", signature: "icelandair", c: ["#09234f", "#f1c75b", "#50b6bd", "#ffffff"], mark: "ICE", markColor: "#ffffff" }, engine: "#0b2751", winglet: "#0b2751", name: "ICELANDAIR", nameColor: "#0b2751", font: "700", title: { fromNose: 0.042, len: 0.298, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ICE" },
  NAX: { top: W, belly: W, cheat: [{ c: "#c8102e", y0: -0.26, y1: -0.18, t0: 0.18, t1: 0.95 }], fin: { art: "NAX", style: "tricolor", c: ["#ffffff", "#0b2f6b", "#c8102e"], mark: "NAX", markColor: "#0b2f6b" }, engine: W, winglet: "#c8102e", name: "norwegian.com", nameColor: "#c8102e", font: "700", title: { fromNose: 0.045, len: 0.273, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "NAX" },
  AEE: { top: W, belly: W, cheat: [{ c: "#0b3d91", y0: -0.25, y1: -0.18, t0: 0.18, t1: 0.96 }], fin: { art: "AEE", style: "bands", c: ["#0b3d91", "#ffffff", "#0b3d91"], mark: "AEE", markColor: "#ffffff" }, engine: W, winglet: "#0b3d91", name: "AEGEAN", nameColor: "#0b3d91", font: "800", title: { fromNose: 0.053, len: 0.212, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AEE" },
  CFG: { top: W, belly: W, bellyLine: -0.56, fin: { art: "CFG", style: "bands", c: ["#ffcc00", "#111111", "#d71920", "#0b3d91"], mark: "CFG", markColor: "#111111" }, engine: "#ecbd14", winglet: "#ffcc00", name: "Condor", nameColor: "#171717", font: "800", title: { fromNose: 0.053, len: 0.22, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "CFG" },
  NKS: { top: "#ffdf00", belly: "#ffdf00", bellyLine: -0.56, fin: { art: "NKS", style: "bands", c: ["#f8d900", "#252525", "#f8d900", "#252525"], mark: "NKS", markColor: "#252525" }, engine: "#ffdf00", winglet: "#f8d900", name: "spirit", nameColor: "#171717", font: "800", title: { fromNose: 0.045, len: 0.333, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "NKS" },
  FFT: { top: W, belly: W, fin: { art: "FFT", style: "bands", c: ["#007a4b", "#ffffff", "#007a4b", "#ffffff"], mark: "FFT", markColor: "#ffffff" }, engine: "#007a4b", winglet: "#007a4b", name: "FRONTIER", nameColor: "#007a4b", font: "800", title: { fromNose: 0.048, len: 0.314, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "FFT" },
  ASA: { top: W, belly: "#e7e8e9", bellyLine: -0.56, cheat: [{ c: "#006ba6", y0: -0.26, y1: -0.17, t0: 0.18, t1: 0.96 }], fin: { art: "ASA", style: "solid", c: ["#05365e"], mark: "ASA", markColor: "#ffffff" }, engine: W, winglet: "#006ba6", name: "Alaska", nameColor: "#05365e", font: "700", title: { fromNose: 0.042, len: 0.268, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "ASA" },
  GLO: { top: W, belly: "#d7dadd", bellyLine: -0.56, fin: { art: "GLO", style: "diag", c: ["#f58220", "#ffffff", "#1b4f9c"], mark: "GLO", markColor: "#ffffff" }, engine: "#f87818", winglet: "#f58220", name: "GOL", nameColor: "#e05a00", font: "800", title: { fromNose: 0.051, len: 0.175, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "GLO" },
  AZU: { top: W, belly: W, fin: { art: "AZU", style: "jetblue", signature: "jetblue", c: ["#003b73", "#ffffff", "#44b6e8", "#f4cb55", "#df5e58"], mark: "AZU", markColor: "#ffffff" }, engine: "#003b73", winglet: "#44b6e8", name: "Azul", nameColor: "#003b73", font: "800", title: { fromNose: 0.041, len: 0.168, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AZU" },
  AVA: { top: W, belly: W, cheat: [{ c: "#c8102e", y0: -0.24, y1: -0.16, t0: 0.18, t1: 0.96 }], fin: { art: "AVA", style: "solid", c: ["#c8102e"], mark: "AVA", markColor: "#ffffff" }, engine: W, winglet: "#c8102e", name: "avianca", nameColor: "#c8102e", font: "700", title: { fromNose: 0.041, len: 0.283, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "AVA" },
  AMX: { top: W, belly: W, cheat: [{ c: "#0b2751", y0: -0.24, y1: -0.17, t0: 0.18, t1: 0.96 }], fin: { art: "AMX", style: "bands", c: ["#0b2751", "#ffffff", "#b9bdc2"], mark: "AMX", markColor: "#ffffff" }, engine: "#0b2751", winglet: "#0b2751", name: "AEROMEXICO", nameColor: "#0b2751", font: "700", title: { fromNose: 0.037, len: 0.28, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AMX" },
  EVA: { top: W, belly: W, cheat: [{ c: "#0b6b50", y0: -0.24, y1: -0.17, t0: 0.18, t1: 0.96 }], fin: { art: "EVA", style: "bands", c: ["#007b50", "#ffffff", "#007b50"], mark: "EVA", markColor: "#ffffff" }, engine: "#007b50", winglet: "#007b50", name: "EVA AIR", nameColor: "#007b50", font: "700", title: { fromNose: 0.045, len: 0.231, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "EVA" },
  CAL: { top: W, belly: W, cheat: [{ c: "#b21e23", y0: -0.25, y1: -0.17, t0: 0.18, t1: 0.96 }], fin: { art: "CAL", style: "bands", c: ["#b21e23", "#ffffff", "#0b4d8c"], mark: "CAL", markColor: "#ffffff" }, engine: W, winglet: "#b21e23", name: "CHINA AIRLINES", nameColor: "#b21e23", font: "700", title: { fromNose: 0.045, len: 0.279, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "CAL" },
  ANZ: { top: W, belly: W, bellyLine: -0.56, fin: { style: "solid", signature: "airnewzealand", c: ["#101214", "#e7e8e8"] }, engine: W, winglet: "#101214", name: "AIR NEW ZEALAND", nameColor: "#16181a", font: "700", title: { fromNose: 0.044, len: 0.302, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ANZ" },
  RAM: { top: W, belly: W, cheat: [{ c: "#1d8a4e", y0: -0.24, y1: -0.205 }, { c: "#d22630", y0: -0.3, y1: -0.265 }], fin: { style: "ram", c: ["#ffffff", "#d22630", "#1d8a4e"] }, engine: W, winglet: W, name: "royal air maroc", nameColor: "#d22630", font: "700", title: { fromNose: 0.052, len: 0.292, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "RAM" },
  RWD: { top: W, belly: "#0c3975", bellyLine: -0.5, cheat: [{ c: "#e6b52d", y0: -0.25, y1: -0.19 }, { c: "#178b58", y0: -0.32, y1: -0.27 }], fin: { art: "RWD", style: "bands", c: ["#0c3975", "#f1c232", "#178b58"] }, engine: "#0c3975", winglet: "#178b58", name: "RwandAir", nameColor: "#0c3975", font: "700", title: { fromNose: 0.052, len: 0.243, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "RWD" },
  SFR: { top: W, belly: "#0b2c4d", bellyLine: -0.54, cheat: [{ c: "#d7e1e7", y0: -0.25, y1: -0.18 }], fin: { art: "SFR", style: "diag", c: ["#0b2c4d", "#d7e1e7", "#0b2c4d"] }, engine: W, winglet: "#0b2c4d", name: "FlySafair", nameColor: "#0b2c4d", font: "700", title: { fromNose: 0.048, len: 0.282, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "SFR" },
  BEL: { top: W, belly: W, bellyLine: -0.56, fin: { art: "BEL", style: "solid", signature: "brussels", c: ["#142c57", "#e86d35"], mark: "BEL", markColor: "#ffffff" }, engine: W, winglet: "#e36c35", name: "brussels airlines", nameColor: "#162c55", font: "700", title: { fromNose: 0.045, len: 0.337, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "BEL" },
  EWG: { top: W, belly: "#4b1c45", bellyLine: -0.54, fin: { art: "EWG", style: "diag", c: ["#4b1c45", "#ba1e75", "#ffffff"] }, engine: "#4b1c45", winglet: "#ba1e75", name: "Eurowings", nameColor: "#4b1c45", font: "700", title: { fromNose: 0.046, len: 0.238, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "EWG" },
  VLG: { top: W, belly: "#96999b", bellyLine: -0.56, fin: { art: "VLG", style: "solid", signature: "vueling", c: ["#ffd400", "#df1936", "#151515", "#ffffff"], mark: "VLG", markColor: "#151515" }, engine: "#ffd500", winglet: "#df1936", name: "vueling", nameColor: "#53565a", font: "700", title: { fromNose: 0.054, len: 0.255, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "VLG" },
  TRA: { top: W, belly: W, bellyLine: -0.56, fin: { art: "TRA", style: "bands", c: ["#0795c5", "#ffffff", "#0795c5"] }, engine: "#00bf72", winglet: "#f6d21c", name: "transavia", nameColor: "#008e55", font: "700", title: { fromNose: 0.049, len: 0.298, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "TRA" },
  EXS: { top: W, belly: W, cheat: [{ c: "#c8102e", y0: -0.24, y1: -0.17 }], fin: { art: "EXS", style: "diag", c: ["#c8102e", "#f5c242", "#ffffff"] }, engine: "#c8102e", winglet: "#f5c242", name: "Jet2.com", nameColor: "#c8102e", font: "700", title: { fromNose: 0.043, len: 0.268, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "EXS" },
  PGT: { top: W, belly: W, bellyLine: -0.56, fin: { art: "PGT", style: "diag", c: ["#f28c28", "#f7cb36", "#ffffff"] }, engine: "#fecd27", winglet: "#f28c28", name: "PEGASUS", nameColor: "#c9162b", font: "700", title: { fromNose: 0.055, len: 0.245, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "PGT" },
  BTI: { top: W, belly: W, bellyLine: -0.56, fin: { art: "BTI", style: "solid", signature: "airbaltic", c: ["#7cbd42", "#f7f8f5"], mark: "BTI", markColor: "#ffffff" }, engine: "#c4df32", winglet: "#7cbd42", name: "airBaltic", nameColor: "#112f5a", font: "700", title: { fromNose: 0.041, len: 0.221, a0: 0.48, a1: 1.7, h: 260, size: 218 }, fleetCode: "BTI" },
  ASL: { top: W, belly: W, cheat: [{ c: "#c8102e", y0: -0.23, y1: -0.17 }, { c: "#0c3f84", y0: -0.31, y1: -0.25 }], fin: { art: "ASL", style: "tricolor", c: ["#ffffff", "#c8102e", "#0c3f84"] }, engine: W, winglet: "#0c3f84", name: "AIR SERBIA", nameColor: "#0c3f84", font: "700", title: { fromNose: 0.045, len: 0.194, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ASL" },
  AEA: { top: W, belly: "#0d2853", bellyLine: -0.55, cheat: [{ c: "#00a2c8", y0: -0.25, y1: -0.18 }], fin: { art: "AEA", style: "wave", c: ["#0d2853", "#00a2c8", "#ffffff"] }, engine: "#0d2853", winglet: "#00a2c8", name: "Air Europa", nameColor: "#0d2853", font: "700", title: { fromNose: 0.047, len: 0.224, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "AEA" },
  CMP: { top: W, belly: W, cheat: [{ c: "#0b3c82", y0: -0.25, y1: -0.17 }], fin: { art: "CMP", style: "checker", c: ["#0b3c82", "#ffffff", "#c8102e", "#7cc2e8"] }, engine: W, winglet: "#0b3c82", name: "COPA AIRLINES", nameColor: "#0b3c82", font: "700", title: { fromNose: 0.045, len: 0.247, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "CMP" },
  ARG: { top: W, belly: "#dce5ee", bellyLine: -0.55, cheat: [{ c: "#64a9d6", y0: -0.25, y1: -0.18 }, { c: "#64a9d6", y0: -0.34, y1: -0.29 }], fin: { art: "ARG", style: "bands", c: ["#64a9d6", "#ffffff", "#64a9d6"] }, engine: W, winglet: "#64a9d6", name: "AEROLINEAS ARGENTINAS", nameColor: "#397db2", font: "700", title: { fromNose: 0.046, len: 0.318, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "ARG" },
  LAN: { top: W, belly: "#e6e8eb", bellyLine: -0.54, cheat: [{ c: "#321f5d", y0: -0.24, y1: -0.17 }, { c: "#0082a8", y0: -0.32, y1: -0.26 }], fin: { art: "LAN", style: "diag", c: ["#321f5d", "#0082a8", "#ffffff"] }, engine: "#321f5d", winglet: "#0082a8", name: "LATAM", nameColor: "#321f5d", font: "700", title: { fromNose: 0.044, len: 0.215, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "LAN" },
  LAM: { top: W, belly: W, cheat: [{ c: "#d4202a", y0: -0.24, y1: -0.18 }, { c: "#0b7a45", y0: -0.31, y1: -0.25 }], fin: { art: "LAM", style: "bands", c: ["#d4202a", "#0b7a45", "#ffffff"] }, engine: W, winglet: "#0b7a45", name: "LAM MOZAMBIQUE", nameColor: "#0b7a45", font: "700", title: { fromNose: 0.041, len: 0.294, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "LAM" },
  TUI: { top: "#9bd8f2", belly: W, bellyLine: -0.56, fin: { art: "TUI", style: "solid", c: ["#c8102e"] }, engine: "#9bd8f2", winglet: "#c8102e", name: "TUI", nameColor: "#da0928", font: "800", title: { fromNose: 0.051, len: 0.118, a0: 0.51, a1: 1.23, h: 196, size: 158 }, fleetCode: "TUI" },
};

export const LIVERY_VARIANTS = {
  "QTR:cargo": { name: "QATAR CARGO", nameArabic: null, variantLabel: "Qatar Cargo", freighter: true },
  "AIC:heritage": {
    variantLabel: "Maharaja heritage",
    fin: { style: "airindia", signature: null, c: ["#b8173c", "#d5ad55", "#52213e"] },
    belly: "#8b1838", bellyLine: -0.66, sweep: null, wedges: null,
    cheat: [{ c: "#c9a14a", y0: -0.46, y1: -0.4 }],
    engine: "#bd1738", winglet: "#8b1838",
    name: "AIR INDIA", nameColor: "#b8173c",
  },
  "BAW:world-tail": {
    variantLabel: "World Tail inspired",
    fin: { style: "british", c: ["#0b1f53", "#c8102e", "#ffffff", "#3d63a2"] },
    belly: "#19254b", bellyLine: -0.32,
    cheat: [{ c: "#c8102e", y0: -0.31, y1: -0.25, t0: 0.18, t1: 0.82 }],
    winglet: "#1c2a5a", engine: "#d9dbdf",
  },
  "JAL:classic": {
    variantLabel: "Tsurumaru classic",
    fin: { style: "jal", c: ["#ffffff", "#c8102e"] },
    belly: "#ececea", bellyLine: -0.55,
    cheat: [{ c: "#c8102e", y0: -0.25, y1: -0.17, t0: 0.18, t1: 0.98 }],
    engine: "#ffffff", winglet: "#c8102e",
  },
  "KLM:classic": {
    variantLabel: "Classic KLM blue-and-white",
    top: "#009fe3", belly: "#f5f7f7", bellyLine: -0.08,
    sweep: [0.3, -1.05],
    cheat: [{ c: "#003b7a", y0: -0.2, y1: -0.145, t0: 0.22, t1: 0.96 }],
    fin: { style: "solid", signature: "klmwhite", c: ["#f8faf8", "#003b7a"] },
    engine: "#e5e8ec", winglet: "#009fe3",
  },
  "QFA:classic": {
    variantLabel: "Classic flying kangaroo",
    fin: { style: "qantas", c: ["#d71920", "#ffffff"] },
    belly: "#e2e3e2", bellyLine: -0.58,
    cheat: [{ c: "#d71920", y0: -0.25, y1: -0.17, t0: 0.18, t1: 0.97 }],
    engine: "#f4f3f0", winglet: "#d71920",
  },
  "UAL:tulip": {
    variantLabel: "Tulip heritage inspired",
    fin: { style: "united", c: ["#0b2f62", "#59a2d8", "#ffffff"] },
    belly: "#0b2c5d", bellyLine: -0.28,
    cheat: [{ c: "#0b2c5d", y0: -0.29, y1: -0.18, t0: 0.18, t1: 0.97 }],
    engine: "#0b2c5d", winglet: "#0b2c5d",
  },
  "DLH:retro": {
    variantLabel: "Classic yellow roundel",
    fin: { style: "solid", signature: "lufthansa-classic", c: ["#071b49", "#ffcc00"] },
    belly: "#dfe1e1", bellyLine: -0.56, sweep: null,
    cheat: [{ c: "#0a1d3d", y0: -0.25, y1: -0.18, t0: 0.18, t1: 0.96 }],
    engine: "#e5e7e8", winglet: "#0a1d3d",
  },
  "SIA:batik": {
    variantLabel: "Batik inspired special",
    fin: { style: "singapore", c: ["#f8f8f5", "#1d3c78", "#d6ad53"] },
    belly: "#d8d9d6", bellyLine: -0.57,
    cheat: [{ c: "#1d3c78", y0: -0.26, y1: -0.19, t0: 0.18, t1: 0.96 }],
    engine: "#ffffff", winglet: "#1d3c78",
  },
};

function defaultLivery(airline) {
  const c = airline?.color || "#7d8894";
  return { top: W, belly: W, cheat: [{ c, y0: -0.22, y1: -0.12 }], fin: { style: "solid", c: [c] }, engine: "#e4e6e8", winglet: c, name: airline?.name || "", nameColor: c, font: "700" };
}
// Business jets: plain white with a thin pinstripe, picked from a few quiet
// colours by registration so parked jets aren't all identical.
function privateLivery(reg) {
  const accents = ["#8a9096", "#2f3e57", "#a88a4e", "#6e2a35", "#4a5a4f"];
  const n = [...String(reg || "")].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const c = accents[n % accents.length];
  return { top: W, belly: "#f1f1ef", cheat: [{ c, y0: -0.2, y1: -0.175 }, { c: "#c9ccd0", y0: -0.235, y1: -0.215 }], fin: { style: "solid", c: [W] }, engine: "#eceded", name: reg || "", nameColor: "#5c6268", font: "600", reg: true };
}

// All-cargo airlines: their jets have no passenger windows.
const CARGO_AIRLINES = new Set(["FDX", "UPS", "DHK", "BCS", "BOX", "DHX", "BDA", "CLX", "ABW", "CKS", "GTI", "MPH", "SQC", "CKK", "ICV", "AZG"]);

export function liveryFor(airline, reg, variant = null) {
  if (airline && LIVERIES[airline.code]) {
    const base = CARGO_AIRLINES.has(airline.code) ? { ...LIVERIES[airline.code], freighter: true } : LIVERIES[airline.code];
    const special = variant ? LIVERY_VARIANTS[`${airline.code}:${variant}`] : null;
    if (special) return { ...base, ...special, fin: { ...base.fin, ...(special.fin || {}) }, specialScheme: `${airline.code}:${variant}` };
    // Air India Express applies a different Indian-art tail treatment to each
    // aircraft. Use the registration as a stable selector for an illustrative
    // motif family; this is not a claim about the real aircraft's assigned art.
    if (airline.code === "AXB" && reg) {
      const selector = [...String(reg).toUpperCase()].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 4;
      return { ...base, fin: { ...base.fin, variant: selector } };
    }
    return base;
  }
  if (airline) return defaultLivery(airline);
  return privateLivery(reg);
}

// --------------------------------------------------------------------------
// Geometry helpers
// --------------------------------------------------------------------------
const tmpC = new THREE.Color();
function colorize(geo, hex) {
  tmpC.set(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = tmpC.r; arr[i * 3 + 1] = tmpC.g; arr[i * 3 + 2] = tmpC.b; }
  geo.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  return geo;
}
function clean(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!["position", "normal", "color"].includes(k)) g.deleteAttribute(k);
  return g;
}

// A thin slab between four mid-surface corners A (root LE), B (tip LE), C (tip TE), D (root TE).
function slab(A, B, C, D, tRoot, tTip, uvFn) {
  const n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(D, A)).normalize();
  const off = (p, t, s) => p.clone().addScaledVector(n, (s * t) / 2);
  const T = [off(A, tRoot, 1), off(B, tTip, 1), off(C, tTip, 1), off(D, tRoot, 1)];
  const Bo = [off(A, tRoot, -1), off(B, tTip, -1), off(C, tTip, -1), off(D, tRoot, -1)];
  const pos = [], uv = [];
  const tri = (a, b, c) => { for (const p of [a, b, c]) { pos.push(p.x, p.y, p.z); if (uvFn) uv.push(...uvFn(p)); } };
  tri(T[0], T[1], T[2]); tri(T[0], T[2], T[3]);
  tri(Bo[0], Bo[2], Bo[1]); tri(Bo[0], Bo[3], Bo[2]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    tri(T[i], Bo[i], Bo[j]); tri(T[i], Bo[j], T[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  if (uvFn) g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// --------------------------------------------------------------------------
// Fuselage: a tube of rings with a rounded nose and an upswept tail cone,
// painted per-vertex with the livery.
// --------------------------------------------------------------------------
function fuselageFrame(s) {
  const L = s.L, R = s.D / 2;
  const noseLen = s.D * s.nose;
  const tailLen = L * (s.engPos === "rear" ? 0.3 : 0.27);
  const xNose = L / 2 - noseLen, xTail = -L / 2 + tailLen;
  // where the upper deck (747 hump / A380) is
  const humpTop = (x) => {
    if (!s.hump) return R;
    if (s.hump === 1) return R * 1.32;
    const end = L / 2 - L * s.hump;
    if (x >= end + L * 0.05) return R * 1.3;
    if (x <= end) return R;
    const k = (x - end) / (L * 0.05);
    return R * (1 + 0.3 * (k * k * (3 - 2 * k)));
  };
  const at = (x) => {
    let rTop = humpTop(x), rBot = R, rz = R, cy = 0;
    if (x > xNose) {
      const u = (x - xNose) / noseLen;
      const nose = noseSection(u, s);
      rTop *= nose.top; rBot *= nose.bottom; rz *= nose.width; cy = R * nose.center;
      if (s.hump && s.hump !== 1) rTop = R * nose.width * (1 + 0.15 * (1 - u)); // 747 cockpit bulge
    } else if (x < xTail) {
      const u = (xTail - x) / tailLen;
      const top = humpTop(x) * (1 - 0.22 * u);
      const bot = -R + R * 1.62 * Math.pow(u, 0.9);
      cy = (top + bot) / 2;
      rTop = rBot = Math.max(0.05, (top - bot) / 2);
      rz = R * Math.max(0.08, 1 - 0.9 * u);
    }
    return { cy, rTop, rBot, rz };
  };
  return { L, R, noseLen, tailLen, xNose, xTail, at };
}

function ramp(t, start, end) {
  const u = Math.max(0, Math.min(1, (t - start) / (end - start)));
  return u * u * (3 - 2 * u);
}

function paintFuselage(liv, t, yr, cosA, frame, x) {
  // t runs aft to forward. Compute both edges from the same curve so
  // the pinstripe follows the colour break on imported and generated hulls.
  if (!liv.specialScheme) switch (liv.fleetCode) {
    case "AKJ": {
      const curve = 1.44 - 2.53 * ramp(t, .02, .54);
      if (yr < curve) return liv.belly;
      return yr < curve + .135 ? "#452278" : liv.top;
    }
    case "SEJ": return t < .149 + .068 * yr || yr < -.98 + .66 * ramp(t, .53, .12) ? liv.belly : liv.top;
    case "VTI": return yr < -.59 ? liv.belly : yr < -.51 ? "#bd975a" : liv.top;
    case "SWA": return yr < -.66 ? liv.belly : yr < -.61 ? "#ffbc25" : liv.top;
    case "RYR": return yr < -.37 ? liv.belly : yr < -.3 ? "#efba23" : liv.top;
    case "KAL": return yr < -.18 - .44 * ramp(t, .68, 1) ? liv.belly : liv.top;
    case "ANZ": return t < .21 + .09 * yr ? "#141516" : liv.top;
    case "EZY": return yr < -.64 + 2.22 * ramp(t, .45, 0) ? liv.belly : liv.top;
    case "TGW": return yr < -.55 + 1.8 * ramp(t, .42, .05) ? liv.belly : liv.top;
    case "CFG": return t < .65 && (t * 19) % 1 < .49 ? "#edbe15" : liv.top;
    case "NAX": return t > .81 ? "#cf1330" : liv.top;
    case "VJT": return Math.abs(yr + .07) < .048 ? "#99152c" : liv.top;
  }
  if (liv.fin.signature === "klmwhite" && !liv.specialScheme) {
    const [length, drop] = liv.sweep;
    const edge = liv.bellyLine - .09 + .46 * drop * ramp(t, 1 - length, .985);
    return yr < edge ? liv.belly : yr < edge + .09 ? "#003b7a" : liv.top;
  }
  if (liv.fin.style === "indigo") {
    const nose = ramp(t, .61, .975);
    const edge = -.18 - 1.12 * nose + 1.35 * ramp(t, .32, 0);
    const ribbon = edge + .06 + .18 * nose;
    if (yr < edge) return liv.belly;
    if (yr >= ribbon && yr < ribbon + .025 + .14 * nose) return liv.fin.c[2];
    return liv.top;
  }
  if (liv.fin.signature === "lufthansa") {
    return t < .157 + .083 * yr ? liv.belly : liv.top;
  }
  if (liv.fin.signature === "airindia-2023") {
    const [red, violet, gold] = liv.fin.c;
    const aft = t - .072 * yr;
    if (aft < .124) return red;
    if (aft < .15) return gold;
    if (aft < .187) return violet;
    const arch = -.73 - .45 * (ramp(t, .76, .86) + ramp(t, .25, .15));
    return yr < arch - .055 ? red : yr < arch ? gold : liv.top;
  }
  let c = liv.top;
  let line = liv.bellyLine ?? -2;
  if (liv.sweep && t < liv.sweep[0]) line += ((liv.sweep[0] - t) / liv.sweep[0]) * liv.sweep[1];
  if (yr < line) c = liv.belly;
  else if (liv.bellyEdge && yr < line + liv.bellyEdge.w) c = liv.bellyEdge.c;
  if (liv.rear) {
    // Legacy patchwork rear-fuselage treatment for liveries that use it.
    const edge = liv.rear.t + (liv.rear.slant || 0) * yr;
    if (t < edge) {
      const i = Math.floor(t * 40), j = Math.floor((yr + 2) * 3);
      const h = Math.abs(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
      c = liv.rear.c[Math.floor(h * liv.rear.c.length)];
    }
  }
  if (liv.rearFacets && t < (liv.rearFacetEnd || 0.24)) {
    // Deterministic triangular facets continue Etihad's tail tessellation
    // onto the aft fuselage instead of using noisy random colour patches.
    const u = t / (liv.rearFacetEnd || 0.24);
    const gx = Math.floor(u * 7), gy = Math.floor((yr + 1) * 5);
    const fx = u * 7 - gx, fy = (yr + 1) * 5 - gy;
    const triangle = fx + fy > 1 ? 1 : 0;
    const palette = liv.rearFacets;
    c = palette[(gx * 3 + gy * 5 + triangle * 2) % palette.length];
  }
  for (const ch of liv.cheat || []) {
    if (yr >= ch.y0 && yr <= ch.y1 && t >= (ch.t0 ?? 0.08) && t <= (ch.t1 ?? 0.96)) c = ch.c;
  }
  // Swept rear-fuselage wedges let a carrier's tail artwork flow onto its body.
  for (const band of liv.wedges || []) {
    if (t < band.t0 || t > band.t1) continue;
    const u = (t - band.t0) / Math.max(1e-4, band.t1 - band.t0);
    const centre = band.y0 + (band.y1 - band.y0) * u;
    const w0 = band.width0 ?? band.width ?? 0.12;
    const w1 = band.width1 ?? w0;
    const width = w0 + (w1 - w0) * u;
    if (Math.abs(yr - centre) <= width / 2) c = band.c;
  }
  return c;
}

// --------------------------------------------------------------------------
// Cockpit glazing: a thin dark shell laid over the nose, cut into panes the
// way a real airliner's windscreen is (two front panes with a centre post,
// then two side windows that wrap round, with a sill that dips at the front).
// d = distance back from the nose tip in fuselage diameters, h = height above
// the body axis in radii.
// --------------------------------------------------------------------------
function glassField(d, h, zr, s, ang, model) {
  // ang = angle round the body from the top (degrees)
  const cl = (v) => Math.max(0, Math.min(1, v));
  if (s.flatEngine) d /= 1.12; // 737 family: longer nose
  if (s.noseShift) d -= s.noseShift; // longer, pointed radome (A350) puts the windscreen further back
  let sill = 0.25 + 0.1 * cl((d - 0.35) / 0.45);                 // bottom edge of the band
  let top = 0.55 + 0.07 * cl((d - 0.45) / 0.4);                  // top edge of the band
  if (model) {
    // Blender noses are rounder on top: keep the lower edge of the windscreen level
    // across the front, the band a little shallower, and the frames between panes bolder.
    sill += 0.1 - 0.3 * cl((36 - ang) / 14);
    top += 0.05;
    return Math.min(
      h - sill, top - h, 1.0 - 0.08 * cl((h - 0.4) / 0.2) - d, d - 0.14,
      Math.abs(zr) - 0.06,
      Math.abs(ang - 38) - 4.2,
      (66 - ang) / 40,                                         // side panes stop short of the cheek
      Math.abs(d - (0.8 + 0.06 * (h - 0.45))) - 0.035,
    );
  }
  const post2 = 0.8 + 0.06 * (h - 0.45);                       // side window | rear window
  const rear = 1.0 - 0.08 * cl((h - 0.4) / 0.2);
  return Math.min(
    h - sill, top - h, rear - d, d - 0.12,
    Math.abs(zr) - 0.035,                                      // centre post
    Math.abs(ang - 37) - 2.2,                                  // windscreen | side window
    Math.abs(d - post2) - 0.02,
  );
}

// keep the part of a triangle where the field is positive (linear clip)
function clipTri(P, F, out) {
  const poly = [];
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3, a = P[i], b = P[j], fa = F[i], fb = F[j];
    if (fa >= 0) poly.push(a);
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb);
      poly.push(a.map((v, k) => v + (b[k] - v) * t));
    }
  }
  for (let i = 1; i + 1 < poly.length; i++) out.push(...poly[0], ...poly[i], ...poly[i + 1]);
}

function cockpitGeometry(s, f, typeKey) {
  const D = f.R * 2, win = cockpitFor(typeKey);
  const NX = 88, NA = 144;
  // just the stretch of nose that has glass on it
  const xa = f.L / 2 - D * (win ? Math.max(...win.rear) + 0.08 : 1.15);
  const xb = f.L / 2 - (win ? D * Math.max(0.01, (win.brow || win.chin ? 0.02 : win.screen ? win.screen[0] - 0.05 : win.sill[0][0] - 0.07)) : 0);
  const reach = win && !win.chin ? Math.PI * 0.56 : win ? Math.PI * 0.96 : Math.PI; // how far round from the top the grid goes
  const xs = [];
  for (let i = 0; i <= NX; i++) xs.push(Math.min(f.L / 2 - 0.02, xa + ((xb - xa) * i) / NX));
  const P = [], F = [], M = [];
  for (const x of xs) {
    const r = f.at(x), row = [], frow = [], mrow = [];
    for (let j = 0; j <= NA; j++) {
      const a = win ? ((j / NA) * 2 - 1) * reach + (j < NA / 2 ? Math.PI * 2 : 0) : (j / NA) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const k = 1.012;
      const sk = f.skin ? f.skin(x, a) : 0;
      const y = sk ? r.cy + sk * ca : r.cy + (ca >= 0 ? r.rTop : r.rBot) * ca;
      const z = sk ? sk * sa : r.rz * sa;
      row.push([x, r.cy + (y - r.cy) * k + 0.003 * D, z * k]);
      const d = (f.L / 2 - x) / D;
      if (win?.mask) mrow.push(maskField(win, d, y / f.R));
      frow.push(win ? paneField(win, d, y / f.R, z / f.R, f.R) : glassField((f.L / 2 - x) / D, y / f.R, z / f.R, s, ((a <= Math.PI ? a : 2 * Math.PI - a) * 180) / Math.PI, f.model && !f.skin));
    }
    P.push(row); F.push(frow); M.push(mrow);
  }
  // each point also carries the direction the curved nose faces there, so the
  // glass reflects as one smooth pane instead of small flat tiles
  const U = new THREE.Vector3(), V = new THREE.Vector3();
  const Q = P.map((row, i) => row.map((q, j) => {
    const l = win ? P[i][Math.max(0, j - 2)] : P[i][(j + NA - 2) % NA], r = win ? P[i][Math.min(NA, j + 2)] : P[i][(j + 2) % NA], b = P[Math.max(0, i - 2)][j], e = P[Math.min(NX, i + 2)][j];
    U.set(r[0] - l[0], r[1] - l[1], r[2] - l[2]); V.set(e[0] - b[0], e[1] - b[1], e[2] - b[2]);
    U.cross(V).normalize();
    if (U.y * (q[1] - f.at(q[0]).cy) + U.z * q[2] < 0) U.negate();
    return [...q, U.x, U.y, U.z];
  }));
  const xyz = [], nor = [], col = [];
  const lay = (field, out, rgb) => {
    const pos = [];
    for (let i = 0; i < NX; i++) for (let j = 0; j < NA; j++) {
      const a = Q[i][j], b = Q[i][j + 1], c = Q[i + 1][j], e = Q[i + 1][j + 1];
      const fa = field[i][j], fb = field[i][j + 1], fc = field[i + 1][j], fe = field[i + 1][j + 1];
      if (Math.max(fa, fb, fc, fe) < 0) continue;
      if (j < NA / 2) { // mirror the split so both sides of the nose come out the same
        clipTri([a, b, e], [fa, fb, fe], pos);
        clipTri([a, e, c], [fa, fe, fc], pos);
      } else {
        clipTri([a, b, c], [fa, fb, fc], pos);
        clipTri([b, e, c], [fb, fe, fc], pos);
      }
    }
    for (let i = 0; i < pos.length; i += 6) {
      for (let k = 0; k < 3; k++) { xyz.push(pos[i + k] + pos[i + 3 + k] * out); nor.push(pos[i + 3 + k]); col.push(rgb[k]); }
    }
  };
  if (win?.mask) lay(M, 0, [0.0025, 0.003, 0.004]);
  lay(F, win?.mask ? 0.012 : 0, win?.mask ? [0.022, 0.034, 0.046] : [0.005, 0.0085, 0.0123]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

function buildFuselage(s, liv) {
  const f = fuselageFrame(s);
  const xs = [];
  const add = (a, b, n) => { for (let i = 0; i < n; i++) xs.push(a + ((b - a) * i) / n); };
  add(-f.L / 2, f.xTail, 22);
  add(f.xTail, f.xNose, 18);
  add(f.xNose, f.L / 2, 28);
  xs.push(f.L / 2 - 0.001);
  const SEG = 40;
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  xs.forEach((x, i) => {
    const r = f.at(x);
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const y = r.cy + (ca >= 0 ? r.rTop : r.rBot) * ca;
      const z = r.rz * sa;
      pos.push(x, y, z);
      const t = (x + f.L / 2) / f.L;
      c.set(paintFuselage(liv, t, y / f.R, ca, f, x));
      col.push(c.r, c.g, c.b);
    }
    if (i > 0) {
      const a0 = (i - 1) * (SEG + 1), a1 = i * (SEG + 1);
      for (let j = 0; j < SEG; j++) idx.push(a0 + j, a0 + j + 1, a1 + j, a0 + j + 1, a1 + j + 1, a1 + j);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geo: g.toNonIndexed(), frame: f };
}

// --------------------------------------------------------------------------
// Wings, tail, engines, gear
// --------------------------------------------------------------------------
// Loft a shallow cambered airfoil between two span stations. This replaces
// flat polygonal slabs with a rounded leading edge and a real upper/lower skin.
function airfoilPanelGeometry(rootLE, tipLE, tipTE, rootTE, rootThickness, tipThickness) {
  const spanSegments = 16, chordSegments = 20;
  const spanVector = tipLE.clone().sub(rootLE);
  const chordRoot = rootTE.clone().sub(rootLE);
  const normal = chordRoot.clone().cross(spanVector).normalize();
  if (normal.y < 0) normal.negate();
  const positions = [];
  const indices = [];
  const row = chordSegments + 1;
  const layerSize = (spanSegments + 1) * row;
  const nacaThickness = (u) => 5 * (0.2969 * Math.sqrt(Math.max(0, u)) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u);
  const camberLine = (u) => {
    const m = 0.02, p = 0.4;
    return u < p ? (m / (p * p)) * (2 * p * u - u * u) :
      (m / ((1 - p) * (1 - p))) * ((1 - 2 * p) + 2 * p * u - u * u);
  };
  for (let j = 0; j <= spanSegments; j++) {
    const v = j / spanSegments;
    const lead = rootLE.clone().lerp(tipLE, v);
    const trail = rootTE.clone().lerp(tipTE, v);
    const chordVector = trail.clone().sub(lead);
    const chord = chordVector.length();
    const thickness = rootThickness + (tipThickness - rootThickness) * v;
    const ratio = thickness / Math.max(0.001, chord);
    for (let i = 0; i <= chordSegments; i++) {
      const u = i / chordSegments;
      const t = nacaThickness(u) * ratio * chord;
      const camber = camberLine(u) * chord;
      const base = lead.clone().addScaledVector(chordVector, u).addScaledVector(normal, camber);
      const upper = base.clone().addScaledVector(normal, t);
      const lower = base.clone().addScaledVector(normal, -t * 0.72);
      positions.push(upper.x, upper.y, upper.z);
      positions.push(lower.x, lower.y, lower.z);
    }
  }
  const index = (j, i, lower) => j * row * 2 + i * 2 + (lower ? 1 : 0);
  const reverse = tipLE.z < rootLE.z;
  const tri = (x, y, z) => indices.push(x, y, z);
  for (let j = 0; j < spanSegments; j++) {
    for (let i = 0; i < chordSegments; i++) {
      const a = index(j, i, false), b = index(j + 1, i, false);
      const c = index(j, i + 1, false), d = index(j + 1, i + 1, false);
      const la = index(j, i, true), lb = index(j + 1, i, true);
      const lc = index(j, i + 1, true), ld = index(j + 1, i + 1, true);
      if (reverse) {
        tri(a, b, c); tri(b, d, c);
        tri(la, lc, lb); tri(lb, lc, ld);
      } else {
        tri(a, c, b); tri(b, c, d);
        tri(la, lb, lc); tri(lb, ld, lc);
      }
    }
  }
  // Close the root, tip, leading and trailing edges so the wing has a visible
  // airfoil section rather than a paper-thin open surface.
  const quad = (a, b, c, d) => { tri(a, b, c); tri(b, d, c); };
  for (let i = 0; i < chordSegments; i++) {
    quad(index(0, i, false), index(0, i, true), index(0, i + 1, false), index(0, i + 1, true));
    quad(index(spanSegments, i, false), index(spanSegments, i + 1, false), index(spanSegments, i, true), index(spanSegments, i + 1, true));
  }
  for (let j = 0; j < spanSegments; j++) {
    quad(index(j, 0, false), index(j + 1, 0, false), index(j, 0, true), index(j + 1, 0, true));
    quad(index(j, chordSegments, false), index(j, chordSegments, true), index(j + 1, chordSegments, false), index(j + 1, chordSegments, true));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function wingGeometry(s, f, liv) {
  const parts = [], tipParts = [], navTips = [];
  // A Bluebell model carries its measured wing; use it so lights, gear and
  // flight controls sit on the wing that is actually drawn.
  const mw = f.wing;
  const semi = mw ? mw.zmax : f.model ? s.span / 2 : s.span / 2 - tipReach(s.tip, s.span);
  const R = f.R;
  const z0 = R * 0.75;
  const b = semi - z0;
  const cr = mw ? Math.max(1, (mw.root_le - mw.root_te) / 0.85) : s.span * s.cr;
  const ct = mw ? Math.max(0.4, mw.tip_le - mw.tip_te) : cr * s.taper;
  const tanS = mw ? mw.tanS : Math.tan((s.sweep * Math.PI) / 180);
  const high = s.wing === "high";
  const dihedral = mw ? mw.dihedral : high ? -0.01 : 0.085;
  const y0 = mw ? mw.root_y - dihedral * (mw.zr - z0) : high ? R * 0.8 : -R * 0.5;
  const xLE = mw ? mw.root_le + tanS * (mw.zr - z0) : s.engPos === "rear" ? -f.L * 0.02 + cr * 0.5 : f.L * 0.08;
  const wingCol = "#d6d9dd";
  const tip = { x: xLE - tanS * b, y: y0 + b * dihedral };
  const kinkAt = s.kink ?? 0.58;
  const zKink = z0 + b * kinkAt;
  const xKink = xLE - tanS * (b * kinkAt);
  const cKink = cr + (ct - cr) * kinkAt;
  for (const side of [1, -1]) {
    const rootLE = new THREE.Vector3(xLE, y0, 0);
    const kinkLE = new THREE.Vector3(xKink, y0 + b * kinkAt * dihedral, side * zKink);
    const kinkTE = new THREE.Vector3(xKink - cKink, y0 + b * kinkAt * dihedral, side * zKink);
    const rootTE = new THREE.Vector3(xLE - cr * 1.15, y0, 0);
    const tipLE = new THREE.Vector3(tip.x, tip.y, side * semi);
    const tipTE = new THREE.Vector3(tip.x - ct, tip.y, side * semi);
    parts.push(colorize(clean(airfoilPanelGeometry(rootLE, kinkLE, kinkTE, rootTE, cr * 0.11, cKink * 0.11)), wingCol));
    parts.push(colorize(clean(airfoilPanelGeometry(kinkLE, tipLE, tipTE, kinkTE, cKink * 0.11, ct * 0.1)), wingCol));
    parts.at(-1).userData.airfoil = parts.at(-2).userData.airfoil = true;
    // Fine control-surface breaks on the upper wing: flap and aileron
    // boundaries are raised just above the wing skin so they remain legible
    // at airport-scene scale without looking like heavy painted stripes.
    const seamRadius = Math.max(0.012, Math.min(0.026, cr * 0.004));
    const addWingSeam = (from, to) => {
      const pointAt = (fraction) => {
        const chord = cr + (ct - cr) * fraction;
        const lead = xLE - tanS * b * fraction;
        return new THREE.Vector3(
          lead - chord * 0.72,
          y0 + b * fraction * dihedral + chord * 0.055 + 0.012,
          side * (z0 + b * fraction),
        );
      };
      const curve = new THREE.CatmullRomCurve3([pointAt(from), pointAt((from + to) / 2), pointAt(to)]);
      const seam = new THREE.TubeGeometry(curve, 12, seamRadius, 5, false);
      parts.push(colorize(clean(seam), "#aeb5bc"));
    };
    addWingSeam(0.12, 0.58); // trailing-edge flap boundary
    addWingSeam(0.72, 0.96); // aileron boundary
    const wcol = s.tip === "raked" ? wingCol : liv.winglet || liv.fin.c[0];
    const tipStart = parts.length;
    const measured = f.wingTips?.[side];
    const base = (f.hasWinglet ? measured : wingletAttachment(s, measured, mw)) || { x: tip.x, y: tip.y, z: semi, chord: ct };
    const branches = f.hasWinglet ? [] : wingtipStations(s, base, base.chord, dihedral, !!f.model);
    for (const stations of branches) {
      const { positions, indices } = wingtipMeshData(stations, side);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      parts.push(colorize(clean(geo), wcol));
    }
    // Raked tips carry lights at the extended leading edge; upright tips
    // retain their wing-root light. Use the measured tip on imported wings.
    const nav = s.tip === "raked" && branches.length ? branches[0].at(-1) : measured || base;
    navTips.push({ x: nav.x - 0.12, y: nav.y + 0.12, z: side * (nav.z + 0.08) });
    tipParts.push(...parts.slice(tipStart));
  }
  return { parts, tipParts, navTips, xLE, y0, cr, ct, semi, b, z0, tanS, dihedral, tip };
}

function buildPushbackTug(fuselageLength) {
  const tug = new THREE.Group();
  const yellow = new THREE.MeshStandardMaterial({ color: 0xe4b530, roughness: 0.78 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x263039, roughness: 0.62 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x38515e, roughness: 0.25, metalness: 0.08 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(4.1, 1.05, 2.15), yellow);
  body.position.set(fuselageLength / 2 + 3.8, 1.05, 0);
  tug.add(body);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.1, 1.9), glass);
  cab.position.set(fuselageLength / 2 + 2.65, 1.95, 0);
  tug.add(cab);
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.32, 2.25), dark);
  chassis.position.set(fuselageLength / 2 + 3.8, 0.57, 0);
  tug.add(chassis);
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.24, 10);
  wheelGeo.rotateX(Math.PI / 2);
  const tugWheels = [];
  for (const x of [fuselageLength / 2 + 2.5, fuselageLength / 2 + 5.0]) {
    for (const z of [-1.02, 1.02]) {
      const wheel = new THREE.Mesh(wheelGeo, dark);
      wheel.position.set(x, 0.42, z);
      tug.add(wheel);
      tugWheels.push(wheel);
    }
  }
  const towbar = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.12, 0.14), dark);
  towbar.position.set(fuselageLength / 2 + 0.9, 0.58, 0);
  tug.add(towbar);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa91e, toneMapped: false }));
  beacon.position.set(fuselageLength / 2 + 3.1, 2.55, 0);
  tug.add(beacon);
  tug.userData.wheels = tugWheels;
  tug.visible = false;
  return tug;
}

// Self-propelled passenger stairs, parked against the front left door at remote stands.
const stairMats = {};
function buildStairTruck(door) {
  const m = (k, c, r = 0.7) => stairMats[k] || (stairMats[k] = new THREE.MeshStandardMaterial({ color: c, roughness: r }));
  const white = m("w", 0xe9ecee), grey = m("g", 0x8b949b), dark = m("d", 0x263039, 0.6), yellow = m("y", 0xe4b530, 0.75), glass = m("gl", 0x38515e, 0.25);
  const g = new THREE.Group();
  const h = Math.max(1.0, door.y), run = h / Math.tan(((door.builtIn ? 45 : 36) * Math.PI) / 180), wdt = door.builtIn ? 0.8 : 1.7, z0 = door.z - (door.builtIn ? 0.05 : 0.35); // top of the stairs
  const steps = Math.max(5, Math.round(h / 0.2));
  const stepGeo = new THREE.BoxGeometry(wdt, 0.08, run / steps + 0.05);
  for (let i = 0; i < steps; i++) {
    const st = new THREE.Mesh(stepGeo, grey);
    st.position.set(door.x, (h * (i + 0.5)) / steps, z0 - run + (run * (i + 0.5)) / steps);
    g.add(st);
  }
  // side stringers and handrails
  const slope = Math.hypot(run, h), ang = Math.atan2(h, run);
  for (const sx of [-1, 1]) {
    const str = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, slope), white);
    str.position.set(door.x + sx * (wdt / 2 + 0.06), h / 2, z0 - run / 2);
    str.rotation.x = -ang;
    g.add(str);
    const rh = door.builtIn ? 0.75 : 0.95;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, slope * 0.85), yellow);
    rail.position.set(door.x + sx * (wdt / 2 + 0.06), h * 0.45 + rh, z0 - run * 0.55);
    rail.rotation.x = -ang;
    g.add(rail);
  }
  if (door.builtIn) { g.visible = false; return g; }
  // top platform with a canopy
  const plat = new THREE.Mesh(new THREE.BoxGeometry(wdt + 0.3, 0.12, 1.1), grey);
  plat.position.set(door.x, h, z0 + 0.45);
  g.add(plat);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(wdt + 0.4, 0.08, 1.3), white);
  canopy.position.set(door.x, h + 2.1, z0 + 0.35);
  g.add(canopy);
  // the truck underneath: chassis along the stairs, cab at the outer end
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(wdt + 0.5, 0.5, run + 1.0), white);
  chassis.position.set(door.x, 0.55, z0 - run / 2 - 0.2);
  g.add(chassis);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(wdt + 0.5, 1.2, 1.4), white);
  cab.position.set(door.x, 1.1, z0 - run - 1.2);
  g.add(cab);
  const win = new THREE.Mesh(new THREE.BoxGeometry(wdt + 0.52, 0.5, 1.0), glass);
  win.position.set(door.x, 1.35, z0 - run - 1.25);
  g.add(win);
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.25, 10);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const z of [z0 - run - 1.1, z0 - 0.3]) for (const sx of [-1, 1]) {
    const wh = new THREE.Mesh(wheelGeo, dark);
    wh.position.set(door.x + sx * (wdt / 2 + 0.2), 0.38, z);
    g.add(wh);
  }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffa91e, toneMapped: false }));
  beacon.position.set(door.x, 1.8, z0 - run - 1.2);
  g.add(beacon);
  g.visible = false;
  return g;
}

function buildFlightControls(s, w, lift, wingBody, body, ranges, type) {
  const semi = w.semi;
  const rise = semi * (/^(B78|A35)/.test(type) ? .052 : s.engPos === "wing" ? .034 : .016);
  addFlex(body, ranges, semi, rise);
  if (wingBody) addFlex(wingBody, [{role:"wing", count:wingBody.attributes.position.count}], semi, rise);
  // The first two parts on each side are the two airfoil panels.
  const skin = wingBody ? [wingBody] : w.parts.filter(g => g.userData.airfoil);
  const jets = s.engPos === "wing" || s.engPos === "rear";
  const panels = surfacePanels(skin, semi, rise, wingBody ? 0 : lift, jets);
  return { semi, rise, panels };
}

function finGeometry(s, f) {
  const L = f.L;
  const top = f.at(-L / 2 + f.tailLen * 0.55);
  const yRoot = top.cy + top.rTop * 0.85;
  const h = L * s.finH;
  const cfr = L * (s.tail === "T" ? 0.17 : 0.2);
  const xRootLE = -L / 2 + f.tailLen * 0.95;
  const sweep = s.tail === "T" ? 0.75 : 0.9;
  const A = new THREE.Vector3(xRootLE, yRoot, 0);
  const B = new THREE.Vector3(xRootLE - h * sweep, yRoot + h, 0);
  const ctf = cfr * (s.tail === "T" ? 0.62 : 0.38);
  const C = new THREE.Vector3(B.x - ctf, yRoot + h, 0);
  const D = new THREE.Vector3(xRootLE - cfr, yRoot, 0);
  const minX = Math.min(D.x, C.x), maxX = Math.max(A.x, B.x);
  const uvFn = (p) => [(p.x - minX) / (maxX - minX), (p.y - yRoot) / h];
  const geo = slab(A, B, C, D, cfr * 0.1, ctf * 0.1, uvFn);
  // slab() emits 6 front vertices, 6 back vertices and 24 exposed side vertices.
  // Give each outer face its own correctly oriented airline artwork.
  geo.clearGroups();
  geo.addGroup(0, 6, 0);
  geo.addGroup(6, 6, 1);
  geo.addGroup(12, 24, 2);
  return { geo, yRoot, h, A, B, C, D };
}

function stabGeometry(s, f, fin) {
  const L = f.L;
  const semi = s.span * (s.tail === "T" ? 0.2 : 0.18);
  const cr = L * 0.11;
  const tanS = Math.tan(((s.sweep + 5) * Math.PI) / 180);
  let x, y;
  if (s.tail === "T") { x = fin.B.x + 0.5; y = fin.yRoot + fin.h; }
  else { const r = f.at(-L / 2 + f.tailLen * 0.4); x = -L / 2 + f.tailLen * 0.62; y = r.cy; }
  const parts = [];
  for (const side of [1, -1]) {
    const A = new THREE.Vector3(x, y, 0);
    const B = new THREE.Vector3(x - semi * tanS, y + semi * 0.06, side * semi);
    const C = new THREE.Vector3(B.x - cr * 0.4, B.y, side * semi);
    const D = new THREE.Vector3(x - cr, y, 0);
    parts.push(colorize(slab(A, B, C, D, cr * 0.1, cr * 0.04), "#d6d9dd"));
  }
  return parts;
}

function exhaustPlug(x, y, z, radius) {
  const points = [[0.015,-0.54],[0.09,-0.44],[0.22,-0.17],[0.25,0.04]];
  const g = new THREE.LatheGeometry(points.map(([r,d]) => new THREE.Vector2(radius*r, radius*d)), 28);
  g.rotateZ(-Math.PI/2).translate(x,y,z);
  const plug = colorize(clean(g), "#777b80");
  plug.userData.role = "plug";
  return plug;
}

function nacelleGeo(R, Ln, vertical = 1) {
  // listed from the exhaust (low y) to the intake lip (high y) so faces point outward
  const pts = [
    new THREE.Vector2(R * 0.58, -Ln * 0.15),
    new THREE.Vector2(R * 0.64, -Ln * 0.02),
    new THREE.Vector2(R * 0.72, 0),
    new THREE.Vector2(R, Ln * 0.45),
    new THREE.Vector2(R, Ln * 0.88),
    new THREE.Vector2(R * 0.82, Ln),
  ];
  const g = new THREE.LatheGeometry(pts, 28);
  g.rotateZ(-Math.PI / 2); // lathe axis (y) -> +x, intake forward
  if (vertical !== 1) g.scale(1, vertical, 1);
  return g;
}

function engines(s, f, w, liv) {
  const parts = [];
  const fanRotors = [];
  const reverserPoints = [];
  const dark = "#2a2f35";
  const engCol = liv.engine || "#e4e6e8";
  const addNacelle = (x, y, z, R, Ln, vertical = 1) => {
    const g = colorize(clean(nacelleGeo(R, Ln, vertical)), engCol);
    g.translate(x - Ln, y, z);
    parts.push(g);
    const intakeX = x - Ln * 0.03;
    const intake = colorize(clean(new THREE.CircleGeometry(R * 0.8, 24)), dark);
    intake.rotateY(Math.PI / 2);
    intake.scale(1, vertical, 1);
    // Place the dark backing behind the spinning fan, not over its blades.
    intake.translate(intakeX - R * 0.65, y, z);
    parts.push(intake);
    // A visible intake lip and spinner make high-bypass turbofan nacelles read
    // more clearly at the small scales used by the live airport scene.
    const lip = clean(new THREE.TorusGeometry(R * 0.9, Math.max(0.045, R * 0.075), 8, 24));
    lip.rotateY(Math.PI / 2);
    lip.scale(1, vertical, 1);
    lip.translate(intakeX + 0.015, y, z);
    parts.push(colorize(lip, "#c5cbd0"));
    // Keep the swept fan separate from the nacelle so its rotational speed
    // can respond to the aircraft's flight phase.
    const fanX = intakeX - R * 0.4;
    const bladeCount = R > 1.4 ? 16 : 12;
    fanRotors.push({ x: fanX, y, z, radius: R * vertical * 0.90, blades: bladeCount });
    reverserPoints.push({ x: x - Ln * 0.58, y, z, radius: R, length: Ln });
    // Dark exhaust throat and a separate nozzle ring make the rear of the
    // nacelle read as an opening rather than a capped cylinder.
    const exhaustX = x - Ln - Ln * 0.15;
    const exhaust = clean(new THREE.CircleGeometry(R * 0.58, 24));
    exhaust.rotateY(-Math.PI / 2);
    exhaust.scale(1, vertical, 1);
    exhaust.translate(exhaustX, y, z);
    parts.push(colorize(exhaust, "#20252a"));
    const exhaustLip = clean(new THREE.TorusGeometry(R * 0.58, Math.max(0.035, R * 0.045), 8, 24));
    exhaustLip.rotateY(Math.PI / 2);
    exhaustLip.scale(1, vertical, 1);
    exhaustLip.translate(exhaustX - 0.012, y, z);
    parts.push(colorize(exhaustLip, "#626b73"));
    parts.push(exhaustPlug(exhaustX, y, z, R * vertical));
  };
  const props = [];
  const wingAt = (z) => {
    const b = Math.abs(z) - w.z0;
    return { xLE: w.xLE - w.tanS * Math.max(0, b), y: w.y0 + Math.max(0, b) * w.dihedral };
  };
  if (f.engines && (s.engPos === "wing" || s.engPos === "rear")) {
    // Bluebell model: fans and reversers go where its engines are drawn.
    for (const e of f.engines) addNacelle(e.x, e.y, e.z, e.R * 0.92, e.L);
  } else if (f.engines && s.engPos === "prop") {
    for (const e of f.engines) props.push({ x: e.x + 0.08, y: e.y, z: e.z, r: s.prop || 1.9, blades: s.propBlades || 4 });
  } else if (s.engPos === "wing") {
    const zs = s.eng === 4 ? [s.engZ, s.engZ2] : [s.engZ];
    for (const fr of zs) for (const side of [1, -1]) {
      const z = side * fr * (s.span / 2);
      const wa = wingAt(z);
      const x = wa.xLE + s.engL * 0.55;
      const y = wa.y - s.engR * 1.15;
      addNacelle(x, y, z, s.engR, s.engL, nacelleVerticalScale(s));
      const pyl = colorize(clean(new THREE.BoxGeometry(s.engL * 0.8, s.engR * 0.8, 0.35)), engCol === W ? "#e4e6e8" : "#d6d9dd");
      pyl.translate(x - s.engL * 0.55, y + s.engR * 0.75, z);
      parts.push(pyl);
    }
  } else if (s.engPos === "rear") {
    const x = -f.L / 2 + f.tailLen * 1.25;
    const r = f.at(x - s.engL / 2);
    for (const side of [1, -1]) {
      const z = side * (r.rz + s.engR * 1.15);
      addNacelle(x, r.cy + f.R * 0.25, z, s.engR, s.engL);
      const pyl = colorize(clean(new THREE.BoxGeometry(s.engL * 0.5, 0.25, s.engR * 1.2)), "#d6d9dd");
      pyl.translate(x - s.engL * 0.5, r.cy + f.R * 0.25, side * (r.rz + s.engR * 0.4));
      parts.push(pyl);
    }
    if (s.eng === 3) addNacelle(x + 0.5, f.at(x).cy + f.at(x).rTop + s.engR * 0.6, 0, s.engR * 0.9, s.engL * 0.9);
  } else if (s.engPos === "prop" || s.engPos === "nose") {
    const pR = s.prop || 1.9;
    const list = s.engPos === "nose" ? [[f.L / 2 + 0.05, -f.R * 0.1, 0]] : [];
    if (s.engPos === "prop") {
      const zs = s.eng === 4 ? [s.engZ, s.engZ2] : [s.engZ];
      for (const fr of zs) for (const side of [1, -1]) {
        const z = side * fr * (s.span / 2);
        const wa = wingAt(z);
        const yy = s.wing === "high" ? wa.y - s.engR * 0.3 : wa.y + s.engR * 0.2;
        const x = wa.xLE + s.engL * 0.45;
        // long turboprop nacelle
        const g = colorize(clean(new THREE.CylinderGeometry(s.engR * 0.75, s.engR, s.engL, 12)), engCol);
        g.rotateZ(Math.PI / 2);
        g.translate(x - s.engL / 2, yy, z);
        parts.push(g);
        list.push([x, yy, z]);
      }
    }
    for (const [x, y, z] of list) {
      const sp = colorize(clean(new THREE.ConeGeometry(s.engR * 0.55, s.engR * 1.3, 12)), liv.engine && liv.engine !== W ? liv.engine : "#cfd3d7");
      sp.rotateZ(-Math.PI / 2);
      sp.translate(x + s.engR * 0.6, y, z);
      parts.push(sp);
      props.push({ x: x + s.engR * 0.25, y, z, r: pR, blades: s.propBlades || 4 });
    }
  }
  return { parts, props, fanRotors, reverserPoints };
}

// Every piece is tagged with the axle (or the nose leg) it belongs to, so close up
// the wheels can roll and the nose leg can steer.
// Visual tyre radii in metres, with a fuselage-based fallback for other types.
function tyreRadii(type, R) {
  if (/^A(19N|20N|21N|21F|319|320|321)$/.test(type)) return [0.58, 0.38];
  if (/^B(73|3[789]M)/.test(type)) return [0.56, 0.34];
  if (/^B77/.test(type)) return [0.67, 0.53];
  if (/^B78/.test(type)) return [0.63, 0.46];
  if (/^A35/.test(type)) return [type === "A35K" ? 0.67 : 0.70, 0.53];
  if (/^(A3[0348]|B7[46])/.test(type)) return [0.63, 0.48];
  const main = Math.max(0.3, R * 0.28);
  return [main, main * 0.75];
}

export function buildLandingGear(s, f, w, bottom, type) {
  return gearSet(gearGeometry(s, f, w, bottom, type));
}

function gearGeometry(s, f, w, bottom, type) {
  const parts = [];
  let axle = null, onNose = false;
  const add = (g, color, detail = false) => {
    const q = colorize(clean(g), color);
    q.userData = { axle, nose: onNose, detail };
    parts.push(q);
  };
  const rod = (a, b, radius, color, radial = 8) => {
    const from = new THREE.Vector3(a[0], a[1], a[2]);
    const to = new THREE.Vector3(b[0], b[1], b[2]);
    const delta = to.clone().sub(from);
    const length = delta.length();
    if (length < 0.02) return;
    const g = new THREE.CylinderGeometry(radius * 0.82, radius, length, radial);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()));
    g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    add(g, color);
  };
  const wheel = (x, z, r, wdt) => {
    axle = { key: `${x.toFixed(2)}`, x, z, r };
    const tire = new THREE.CylinderGeometry(r, r, wdt, 20, 1);
    tire.rotateX(Math.PI / 2);
    tire.translate(x, r, z);
    add(tire, "#202328");
    // Raised sidewall and bead details make the tyre read as rubber, not a
    // featureless black cylinder.
    for (const side of [-1, 1]) {
      const bead = new THREE.TorusGeometry(r * 0.78, Math.max(0.018, r * 0.045), 6, 18);
      bead.translate(x, r, z + side * (wdt * 0.505));
      add(bead, "#596168");
      const hub = new THREE.CylinderGeometry(r * 0.35, r * 0.35, Math.max(0.035, wdt * 0.18), 14);
      hub.rotateX(Math.PI / 2);
      hub.translate(x, r, z + side * (wdt * 0.48));
      add(hub, "#9aa2aa");
      const cap = new THREE.CylinderGeometry(r * 0.13, r * 0.13, Math.max(0.04, wdt * 0.2), 12);
      cap.rotateX(Math.PI / 2);
      cap.translate(x, r, z + side * (wdt * 0.59));
      add(cap, "#c2c8cd");
      // openings in the wheel rim: what makes a turning wheel look like it turns
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2, hole = new THREE.CylinderGeometry(r * 0.09, r * 0.09, Math.max(0.03, wdt * 0.1), 6);
        hole.rotateX(Math.PI / 2);
        hole.translate(x + Math.cos(a) * r * 0.52, r + Math.sin(a) * r * 0.52, z + side * (wdt * 0.505));
        add(hole, i ? "#4a5259" : "#dfe4e7", true);
      }
    }
    axle = null;
  };
  const leg = (x, z, h) => {
    const foot = onNose ? noseR : r;
    const strutR = Math.max(0.055, f.R * 0.06);
    const g = new THREE.CylinderGeometry(strutR * 0.86, strutR, h - foot, 8);
    g.translate(x, (h + foot) / 2, z);
    add(g, "#a5adb5");
    const sleeve = new THREE.CylinderGeometry(strutR * 1.24, strutR * 1.24, h * 0.32, 8);
    sleeve.translate(x, h * 0.72, z);
    add(sleeve, "#d2d7da");
    return h;
  };

  const [r, noseR] = tyreRadii(type, f.R);
  const noseX = f.L / 2 - f.noseLen * 1.6;
  const noseHeight = bottom + f.R * 0.58;
  onNose = true;
  leg(noseX, 0, noseHeight);
  rod([noseX + r * 0.62, noseHeight * 0.9, 0], [noseX, r, 0], r * 0.17, "#7e878e");
  rod([noseX - r * 0.95, noseHeight * 0.72, 0], [noseX - r * 0.25, r * 1.35, 0], r * 0.075, "#b9c0c5");
  rod([noseX, noseR, -noseR * 0.72], [noseX, noseR, noseR * 0.72], noseR * 0.15, "#626b73");
  for (const side of [-1, 1]) wheel(noseX, side * noseR * 0.72, noseR, noseR * 0.72);
  onNose = false;

  const mainX = s.engPos === "rear" ? w.xLE - w.cr * 0.8 : w.xLE - w.cr * 0.75;
  const baseZ = s.wing === "high" ? f.R * 0.9 : Math.max(f.R * 1.1, s.span * 0.1);
  const units = s.gearUnits || [{ z: null, x: 0, axles: s.gearAxles || 1 }];
  if (s.centerGearAxles) {
    const x = mainX + (s.centerGearX || 0);
    const h = bottom + f.R * 0.72;
    leg(x, 0, h);
    rod([x + r * 0.5, h * 0.9, 0], [x, r, 0], r * 0.17, "#7e878e");
    const axleXs = [];
    for (let axle = 0; axle < s.centerGearAxles; axle++) {
      const xWheel = x + (axle - (s.centerGearAxles - 1) / 2) * r * 2.32;
      axleXs.push(xWheel);
      rod([xWheel, r, -r * 0.72], [xWheel, r, r * 0.72], r * 0.10, "#626b73");
      wheel(xWheel, -r * 0.72, r, r * 0.72);
      wheel(xWheel, r * 0.72, r, r * 0.72);
    }
    if (axleXs.length > 1) rod([axleXs[0], r * 1.05, 0], [axleXs[axleXs.length - 1], r * 1.05, 0], r * 0.075, "#737d85");
  }
  for (const side of [1, -1]) {
    for (const unit of units) {
      const x = mainX + (unit.x || 0);
      const z = unit.z == null ? baseZ : s.span * unit.z;
      const track = side * z;
      const h = bottom + f.R * 0.72;
      leg(x, track, h);
      // Main oleo and side brace articulate between the wing/fuselage mount
      // and the axle, instead of presenting as a single vertical post.
      rod([x + r * 0.72, h * 0.92, track * 0.82], [x, r, track], r * 0.19, "#7c858d");
      rod([x - r * 1.05, h * 0.78, track * 0.78], [x - r * 0.28, r * 1.35, track], r * 0.08, "#b7bec4");
      const axleXs = [];
      for (let axle = 0; axle < (unit.axles || 1); axle++) {
        const xWheel = x + (axle - ((unit.axles || 1) - 1) / 2) * r * 2.32;
        axleXs.push(xWheel);
        wheel(xWheel, track - side * r * 0.72, r, r * 0.72);
        wheel(xWheel, track + side * r * 0.72, r, r * 0.72);
        rod([xWheel, r * 0.95, track - r * 0.75], [xWheel, r * 0.95, track + r * 0.75], r * 0.055, "#626b73");
      }
      if (axleXs.length > 1) rod([axleXs[0], r * 1.05, track], [axleXs[axleXs.length - 1], r * 1.05, track], r * 0.08, "#737d85");
    }
  }
  return parts;
}

// The same undercarriage twice: one simple piece for a distance, and a set of
// moving parts (legs, nose leg, one piece per axle) for close up.
function gearSet(parts) {
  const far = mergeGeometries(parts.filter((q) => !q.userData.detail));
  const still = mergeGeometries(parts.filter((q) => !q.userData.axle && !q.userData.nose));
  const tyres = [...new Set(parts.map(q => q.userData.axle).filter(Boolean))];
  const axles = new Map();
  let noseX = 0;
  for (const q of parts) {
    const a = q.userData.axle;
    if (!a) continue;
    if (q.userData.nose) noseX = a.x;
    if (!axles.has(a.key)) axles.set(a.key, { x: a.x, r: a.r, nose: q.userData.nose, geos: [] });
    axles.get(a.key).geos.push(q.clone().translate(-a.x, -a.r, 0));
  }
  const nose = mergeGeometries(parts.filter((q) => q.userData.nose && !q.userData.axle).map((q) => q.clone().translate(-noseX, 0, 0)));
  const list = [...axles.values()].map(({ x, r, nose: n, geos }) => ({ x, r, nose: n, geo: mergeGeometries(geos) }));
  const mains = list.filter((a) => !a.nose);
  const mainX = mains.reduce((m, a) => m + a.x, 0) / Math.max(1, mains.length);
  return { far, still, nose, noseX, noseRadius: list.find(a => a.nose).r, tyres, aftX: Math.min(...mains.map(a => a.x)), mainRadius: mains[0].r, axles: list, wheelbase: Math.max(4, noseX - mainX) };
}

// --------------------------------------------------------------------------
// Canvas textures: tail designs and fuselage titles
// --------------------------------------------------------------------------
function rand(seed) {
  let x = seed;
  return () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
}

const FIN_RES = 2;
// A brush stroke that swells and thins along a cubic curve: w(t) gives the
// half-width at each point (0 = start, 1 = end).
function brush(g, p0, p1, p2, p3, w) {
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
    const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
    g.beginPath(); g.arc(x, y, Math.max(0.3, w(t)), 0, Math.PI * 2); g.fill();
  }
}
// The maple leaf of the Canadian flag (public-domain outline), about 4300 units across.
const MAPLE = "m-90 2030 45-863a95 95 0 0 0-111-98l-859 151 116-320a65 65 0 0 0-20-73l-941-762 212-99a65 65 0 0 0 34-79l-186-572 542 115a65 65 0 0 0 73-38l105-247 423 454a65 65 0 0 0 111-57l-204-1052 327 189a65 65 0 0 0 91-27l332-652 332 652a65 65 0 0 0 91 27l327-189-204 1052a65 65 0 0 0 111 57l423-454 105 247a65 65 0 0 0 73 38l542-115-186 572a65 65 0 0 0 34 79l212 99-941 762a65 65 0 0 0-20 73l116 320-859-151a95 95 0 0 0-111 98l45 863z";
// KLM uses four roundels beneath a cross, with a single bar below them.
function drawKlm(g, x, y, width, height, ink) {
  g.save(); g.translate(x, y); g.scale(width / 100, height / 74);
  g.fillStyle = ink;
  g.fillRect(-2, -36, 4, 14); g.fillRect(-7, -31, 14, 4);
  for (const dx of [-21, -7, 7, 21]) {
    g.beginPath(); g.arc(dx, -14, 6, 0, Math.PI * 2); g.fill();
  }
  g.fillRect(-27, -6, 54, 6);
  g.font = "900 42px Arial, sans-serif"; g.textAlign = "center";
  g.textBaseline = "alphabetic"; g.fillText("KLM", 0, 35, 100);
  g.restore();
}

function drawFin(liv, mirror = false) {
  const S = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S * FIN_RES; // drawn in 256 units, stored at double size so logos stay crisp
  const g = cv.getContext("2d");
  g.scale(FIN_RES, FIN_RES);
  // The other side of the fin: the artwork keeps facing the nose, and only the
  // lettering is turned round so that it still reads normally.
  if (mirror) for (const kind of ["fillText", "strokeText"]) {
    const draw = g[kind].bind(g);
    g[kind] = (text, x, y, maxW) => {
      const w = Math.min(g.measureText(text).width, maxW ?? Infinity);
      const mid = g.textAlign === "center" ? x : g.textAlign === "right" || g.textAlign === "end" ? x - w / 2 : x + w / 2;
      g.save(); g.translate(2 * mid, 0); g.scale(-1, 1);
      maxW == null ? draw(text, x, y) : draw(text, x, y, maxW);
      g.restore();
    };
  }
  const c = liv.fin.c;
  // canvas x: 0 = rear (trailing edge side), S = leading edge; canvas y: 0 = fin tip, S = root
  g.fillStyle = c[0];
  g.fillRect(0, 0, S, S);
  const r = rand(7);
  // Custom fins return their base paint for the exposed edge.
  const painted = liv.fin.paint?.(g) || !liv.specialScheme && liv.fin.art && drawFleetFin(g, liv.fin.art);
  if (!painted) switch (liv.fin.style) {
    case "solid": { break; }
    case "indigo": {
      // The two rising ribbons leave a white gap under the title.
      for (const [offset, ink] of [[0, c[2]], [45, c[0]], [76, c[1]]]) {
        g.fillStyle = ink;
        g.beginPath(); g.moveTo(0, 32 + offset);
        g.bezierCurveTo(65, 77 + offset, 119, 179 + offset, 175, 286 + offset);
        g.lineTo(0, 340); g.fill();
      }
      g.save(); g.translate(69, 69); g.rotate(.89);
      if (mirror) g.scale(-1, 1);
      drawIndigo(g, 0, 0, 110, 31, c[1]); g.restore();
      break;
    }
    case "flydubai": {
      // Light-blue fin with white and darker blue ribbons, orange at the root.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      for (let k = 0; k < 6; k++) {
        g.strokeStyle = k % 2 ? c[1] : "#ffffff"; g.lineWidth = 6 - k * 0.5;
        g.beginPath(); g.moveTo(S * (0.05 + k * 0.08), S * 1.02); g.quadraticCurveTo(S * (0.2 + k * 0.1), S * 0.45, S * (0.05 + k * 0.12), 0); g.stroke();
      }
      g.fillStyle = c[2]; g.beginPath(); g.moveTo(S * 0.35, S); g.quadraticCurveTo(S * 0.72, S * 0.86, S * 0.98, S * 0.52); g.lineTo(S, S); g.closePath(); g.fill();
      break;
    }
    case "airarabia": {
      // White fin, grey rear corner, and Air Arabia's big red swoop: a thick band
      // down from the tip that hooks back toward the trailing edge.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[2]; g.beginPath(); g.moveTo(0, S * 0.3); g.lineTo(S * 0.3, S * 0.62); g.lineTo(S * 0.5, S); g.lineTo(0, S); g.closePath(); g.fill();
      g.fillStyle = c[1]; g.beginPath();
      g.moveTo(S * 0.12, 0); g.lineTo(S * 0.34, 0);
      g.quadraticCurveTo(S * 0.5, S * 0.42, S * 0.92, S * 0.8);
      g.lineTo(S * 0.98, S); g.lineTo(S * 0.62, S);
      g.quadraticCurveTo(S * 0.5, S * 0.8, S * 0.3, S * 0.66);
      g.quadraticCurveTo(S * 0.2, S * 0.6, S * 0.08, S * 0.62);
      g.quadraticCurveTo(S * 0.2, S * 0.5, S * 0.3, S * 0.5);
      g.quadraticCurveTo(S * 0.18, S * 0.24, S * 0.12, 0);
      g.closePath(); g.fill();
      break;
    }
    case "omanair": {
      // Teal fin with Oman Air's emblem: a white curved blade and gold wings.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.save(); g.translate(S * 0.12, S * 0.3);
      g.fillStyle = c[1]; g.beginPath();
      g.moveTo(S * 0.66, S * 0.3); g.quadraticCurveTo(S * 0.3, S * 0.45, S * 0.48, S * 0.86);
      g.quadraticCurveTo(S * 0.6, S * 0.6, S * 0.82, S * 0.5); g.quadraticCurveTo(S * 0.58, S * 0.46, S * 0.66, S * 0.3); g.closePath(); g.fill();
      g.fillStyle = c[2];
      for (let k = 0; k < 4; k++) {
        g.beginPath(); g.moveTo(S * 0.66, S * (0.34 + k * 0.03));
        g.quadraticCurveTo(S * 0.4, S * (0.22 + k * 0.05), S * (0.14 + k * 0.06), S * (0.2 + k * 0.07));
        g.lineTo(S * (0.18 + k * 0.06), S * (0.25 + k * 0.07)); g.quadraticCurveTo(S * 0.42, S * (0.28 + k * 0.05), S * 0.66, S * (0.38 + k * 0.03)); g.closePath(); g.fill();
      }
      g.restore();
      break;
    }
    case "gulfair": {
      // Cream fin with Gulf Air's golden falcon: swept wing feathers over a head.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.strokeStyle = c[1]; g.lineCap = "round";
      for (let k = 0; k < 7; k++) {
        g.lineWidth = 16 - k * 1.2;
        g.beginPath(); g.moveTo(S * 0.6, S * 0.66);
        g.quadraticCurveTo(S * (0.3 + k * 0.06), S * (0.22 + k * 0.08), S * (0.04 + k * 0.03), S * (0.08 + k * 0.1)); g.stroke();
      }
      g.fillStyle = c[1];
      g.beginPath(); g.ellipse(S * 0.66, S * 0.7, S * 0.09, S * 0.065, -0.4, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(S * 0.73, S * 0.66); g.lineTo(S * 0.84, S * 0.72); g.lineTo(S * 0.72, S * 0.76); g.fill();
      g.fillStyle = c[0]; g.beginPath(); g.arc(S * 0.68, S * 0.68, 3, 0, Math.PI * 2); g.fill();
      break;
    }
    case "thai": {
      // Purple fin with Thai's orchid: three gold petals round a magenta centre.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      const cx = S * 0.47, cy = S * 0.64, r = S * 0.07;
      g.strokeStyle = c[2]; g.lineWidth = S * 0.026; g.lineJoin = "round";
      for (const [dx, dy] of [[-1.05, 0.15], [0, -0.85], [1.05, 0.15]]) { g.beginPath(); g.arc(cx + dx * r, cy + dy * r, r * 0.95, 0, Math.PI * 2); g.stroke(); }
      g.beginPath(); g.moveTo(cx - r * 1.6, cy + r * 0.9); g.quadraticCurveTo(cx - r * 0.6, cy + r * 1.3, cx, cy + r * 2.3); g.quadraticCurveTo(cx + r * 0.6, cy + r * 1.3, cx + r * 1.6, cy + r * 0.9); g.stroke();
      g.fillStyle = c[1]; g.beginPath(); g.moveTo(cx, cy - r * 0.4); g.quadraticCurveTo(cx + r * 0.75, cy + r * 0.5, cx, cy + r * 1.35); g.quadraticCurveTo(cx - r * 0.75, cy + r * 0.5, cx, cy - r * 0.4); g.fill();
      break;
    }
    case "virgin": {
      // Red fin with a white script wordmark running up the fin.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.save(); g.translate(S * 0.52, S * 0.5); g.rotate(Math.atan2(1, 0.7));
      g.fillStyle = c[1]; g.font = "italic 700 52px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("Virgin", 0, 0, S * 0.7); g.restore();
      break;
    }
    case "saudia": {
      // Navy fin with Saudia's gold emblem: a palm above two crossed swords,
      // cradled by an open crescent.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      const cx = S * 0.47, cy = S * 0.6, gold = c[1];
      g.strokeStyle = gold; g.fillStyle = gold; g.lineCap = "round";
      g.lineWidth = 7; g.beginPath(); g.arc(cx, cy, S * 0.23, Math.PI * 0.1, Math.PI * 1.1); g.stroke();
      g.lineWidth = 6; g.beginPath(); g.moveTo(cx, cy + S * 0.08); g.lineTo(cx, cy - S * 0.18); g.stroke();
      for (let k = -3; k <= 3; k++) {
        if (k === 0) continue;
        g.lineWidth = 7; g.beginPath(); g.moveTo(cx, cy - S * 0.19);
        g.quadraticCurveTo(cx + k * S * 0.035, cy - S * (0.27 - Math.abs(k) * 0.01), cx + k * S * 0.05, cy - S * (0.12 + (3 - Math.abs(k)) * 0.025)); g.stroke();
      }
      g.beginPath(); g.arc(cx, cy - S * 0.2, 6, 0, Math.PI * 2); g.fill();
      g.lineWidth = 5;
      for (const d of [1, -1]) {
        g.beginPath(); g.moveTo(cx - d * S * 0.18, cy + S * 0.06);
        g.quadraticCurveTo(cx, cy + S * 0.24, cx + d * S * 0.16, cy + S * 0.15); g.stroke();
      }
      break;
    }
    case "kuwait": {
      // White leading edge, a light-blue stripe, then a blue field that
      // darkens toward the root, with halftone dots and a white bird.
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, S, S);
      const edgeX = (y, off) => S * (0.04 + off) + (S * 0.56) * (y / S);
      const poly = (off, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(0, 0); g.lineTo(edgeX(0, off), 0); g.lineTo(edgeX(S, off), S); g.lineTo(0, S); g.closePath(); g.fill(); };
      poly(0.12, c[1]);
      poly(0.07, "#ffffff");
      const gr = g.createLinearGradient(S * 0.3, 0, 0, S); gr.addColorStop(0, c[1]); gr.addColorStop(1, c[0]);
      poly(0.05, gr);
      g.fillStyle = "rgba(10,30,90,0.35)";
      for (let y = S * 0.45; y < S; y += 9) for (let x = 0; x < edgeX(y, 0.05); x += 9) {
        const r = 1 + 2.6 * ((y - S * 0.45) / (S * 0.55));
        g.beginPath(); g.arc(x + ((y / 9) % 2 ? 4.5 : 0), y, r, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = "#ffffff"; g.beginPath();
      // The bird faces forward (toward the leading edge).
      g.moveTo(S * 0.46, S * 0.5); g.quadraticCurveTo(S * 0.28, S * 0.4, S * 0.12, S * 0.43);
      g.quadraticCurveTo(S * 0.28, S * 0.45, S * 0.34, S * 0.5); g.quadraticCurveTo(S * 0.28, S * 0.52, S * 0.2, S * 0.56);
      g.quadraticCurveTo(S * 0.34, S * 0.56, S * 0.46, S * 0.5); g.closePath(); g.fill();
      break;
    }
    case "spicejet": {
      // Red fin with SpiceJet's sunburst: rows of yellow-to-orange dots that
      // grow toward the leading edge.
      const cx = S * 0.28, cy = S * 1.02;
      for (let ring = 1; ring <= 5; ring++) {
        const rad = ring * S * 0.15;
        const n = 2 + ring;
        for (let k = 0; k < n; k++) {
          const a = -Math.PI * (0.12 + 0.36 * (k + 0.5) / n);
          const x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
          g.fillStyle = ring <= 2 ? c[1] : c[2];
          g.beginPath(); g.arc(x, y, 4 + ring * 3.2, 0, Math.PI * 2); g.fill();
        }
      }
      break;
    }
    case "dots": {
      g.fillStyle = c[1];
      for (let y = 18; y < S; y += 17) for (let x = 12; x < S; x += 17) {
        const k = (x / S) * 0.6 + (1 - y / S) * 0.4;
        const rad = 1.2 + 4.2 * Math.max(0, Math.sin(k * Math.PI)) * (0.6 + r() * 0.4);
        g.beginPath(); g.arc(x + (y % 34 ? 8 : 0), y, rad, 0, Math.PI * 2); g.fill();
      }
      break;
    }
    case "diag": {
      g.fillStyle = c[1];
      g.beginPath(); g.moveTo(0, S * 0.95); g.lineTo(S, S * 0.25); g.lineTo(S, S * 0.55); g.lineTo(0, S * 1.25); g.fill();
      if (c[2]) { g.fillStyle = c[2]; g.beginPath(); g.moveTo(0, S * 1.1); g.lineTo(S, S * 0.6); g.lineTo(S, S * 0.68); g.lineTo(0, S * 1.18); g.fill(); }
      break;
    }
    case "bands": {
      const n = c.length;
      c.forEach((col, i) => { g.fillStyle = col; g.fillRect(0, (S * i) / n, S, S / n + 1); });
      break;
    }
    case "stripes": {
      c.forEach((col, i) => { g.fillStyle = col; g.beginPath(); const o = i * 40; g.moveTo(0, S - 30 - o); g.lineTo(S, S - 150 - o); g.lineTo(S, S - 125 - o); g.lineTo(0, S - 5 - o); g.fill(); });
      break;
    }
    case "flag": {
      // horizontal green / white / black with a red band at the leading edge
      g.fillStyle = c[1]; g.fillRect(0, 0, S, S / 3);
      g.fillStyle = c[2]; g.fillRect(0, S / 3, S, S / 3);
      g.fillStyle = c[3]; g.fillRect(0, (2 * S) / 3, S, S / 3 + 1);
      g.fillStyle = c[0]; g.beginPath(); g.moveTo(S * 0.62, S); g.lineTo(S, S); g.lineTo(S * 0.45, 0); g.lineTo(S * 0.18, 0); g.fill();
      break;
    }
    case "alliance": {
      // Alliance Air: white fin, red trailing-edge band and root, and the red flying swan.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[1];
      g.beginPath(); g.moveTo(0, 0); g.lineTo(S * 0.16, 0); g.lineTo(S * 0.34, S); g.lineTo(0, S); g.closePath(); g.fill();
      g.fillRect(0, S * 0.9, S, S * 0.1);
      g.strokeStyle = c[1]; g.lineWidth = S * 0.022; g.lineCap = "round";
      const cx = S * 0.5, cy = S * 0.62, r = S * 0.13;
      g.beginPath(); g.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.1); g.stroke();
      g.beginPath(); g.moveTo(cx - r * 1.2, cy + r * 0.2); g.quadraticCurveTo(cx, cy - r * 0.3, cx + r * 1.6, cy + r * 0.9); g.stroke();
      g.beginPath(); g.moveTo(cx - r * 0.2, cy + r * 1.1); g.quadraticCurveTo(cx + r * 0.2, cy, cx + r * 0.9, cy - r * 1.3); g.stroke();
      break;
    }
    case "batik": {
      // Batik Air: a woven diamond pattern in navy with orange, red and gold.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      const step = S / 7;
      for (let y = 0; y <= S + step; y += step) for (let x = 0; x <= S + step; x += step) {
        const odd = Math.round((x + y) / step) % 2;
        g.fillStyle = odd ? c[2] : c[1];
        g.beginPath(); g.moveTo(x, y - step * 0.45); g.lineTo(x + step * 0.45, y); g.lineTo(x, y + step * 0.45); g.lineTo(x - step * 0.45, y); g.closePath(); g.fill();
        g.fillStyle = odd ? c[3] : c[0];
        g.beginPath(); g.moveTo(x, y - step * 0.2); g.lineTo(x + step * 0.2, y); g.lineTo(x, y + step * 0.2); g.lineTo(x - step * 0.2, y); g.closePath(); g.fill();
      }
      g.strokeStyle = c[1]; g.lineWidth = S * 0.03;
      g.beginPath(); g.moveTo(S * 0.05, 0); g.lineTo(S * 0.75, S); g.stroke();
      break;
    }
    case "vietjet": {
      // Red fin, yellow stripe along the trailing edge, white wordmark up the fin.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[1]; g.beginPath(); g.moveTo(0, S * 0.2); g.lineTo(S * 0.16, S * 0.2); g.lineTo(S * 0.42, S); g.lineTo(0, S); g.fill();
      g.save(); g.translate(S * 0.56, S * 0.55); g.rotate(Math.atan2(1, 0.62));
      g.fillStyle = c[2]; g.textAlign = "center"; g.textBaseline = "middle";
      g.font = "italic 800 44px Arial, sans-serif"; g.fillText("vietjetAir.com", 0, 0, S * 0.95);
      if (liv.fin.country) { g.font = "600 30px Arial, sans-serif"; g.fillText(liv.fin.country, -S * 0.05, S * 0.15, S * 0.6); }
      g.restore();
      break;
    }
    case "philippines": {
      // Blue fin with yellow sun rays fanning from the root at the trailing
      // edge, and a red corner where the rays meet.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      const ox = S * 0.05, oy = S * 1.02;
      g.fillStyle = c[1];
      for (let k = 0; k < 9; k++) {
        const a0 = -Math.PI / 2 + 0.06 + k * 0.155, a1 = a0 + 0.07;
        g.beginPath(); g.moveTo(ox, oy);
        g.lineTo(ox + Math.cos(a0) * S * 1.2, oy + Math.sin(a0) * S * 1.2);
        g.lineTo(ox + Math.cos(a1) * S * 1.2, oy + Math.sin(a1) * S * 1.2); g.closePath(); g.fill();
      }
      g.fillStyle = c[1]; g.beginPath(); g.arc(ox, oy, S * 0.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = c[2]; g.beginPath(); g.moveTo(0, S * 0.78); g.lineTo(S * 0.55, S); g.lineTo(0, S); g.closePath(); g.fill();
      break;
    }
    case "iraqi": {
      // Green fin, lighter at the root, with white arcs and the white bird.
      const gr = g.createLinearGradient(0, 0, 0, S); gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]);
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
      g.strokeStyle = c[2]; g.lineWidth = 4;
      g.beginPath(); g.arc(S * 1.25, S * 0.55, S * 0.9, Math.PI * 0.78, Math.PI * 1.3); g.stroke();
      g.beginPath(); g.arc(S * 1.4, S * 0.65, S * 0.85, Math.PI * 0.8, Math.PI * 1.25); g.stroke();
      g.fillStyle = c[2]; g.beginPath();
      g.moveTo(S * 0.72, S * 0.55); g.quadraticCurveTo(S * 0.5, S * 0.42, S * 0.22, S * 0.5);
      g.quadraticCurveTo(S * 0.42, S * 0.52, S * 0.5, S * 0.58); g.quadraticCurveTo(S * 0.38, S * 0.6, S * 0.3, S * 0.68);
      g.quadraticCurveTo(S * 0.55, S * 0.64, S * 0.72, S * 0.55); g.closePath(); g.fill();
      break;
    }
    case "astana": {
      // Navy fin with a gold diamond and a navy curl inside it.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      const cx = S * 0.52, cy = S * 0.5, r = S * 0.17;
      g.fillStyle = c[1]; g.beginPath();
      g.moveTo(cx, cy - r); g.lineTo(cx + r, cy); g.lineTo(cx, cy + r); g.lineTo(cx - r, cy); g.closePath(); g.fill();
      g.strokeStyle = c[0]; g.lineWidth = S * 0.03; g.lineCap = "round";
      g.beginPath(); g.arc(cx - r * 0.18, cy - r * 0.2, r * 0.28, Math.PI * 0.2, Math.PI * 1.7); g.stroke();
      g.beginPath(); g.arc(cx + r * 0.18, cy + r * 0.2, r * 0.28, Math.PI * 1.2, Math.PI * 0.7); g.stroke();
      break;
    }
    case "aeroflot": {
      // Navy fin crossed by white, blue and red diagonal stripes.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      const stripe = (col, o, w) => {
        g.fillStyle = col; g.beginPath();
        g.moveTo(-S * 0.2 + o, 0); g.lineTo(-S * 0.2 + o + w, 0);
        g.lineTo(S * 0.9 + o + w, S); g.lineTo(S * 0.9 + o, S); g.closePath(); g.fill();
      };
      stripe(c[1], -S * 0.2, S * 0.13); stripe(c[2], -S * 0.07, S * 0.11); stripe(c[3], S * 0.04, S * 0.13);
      break;
    }
    case "airchina": {
      // White fin with the red phoenix: head and crest at the top, a curling
      // wing, and long tail feathers sweeping down towards the leading edge.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[1];
      g.save(); g.translate(S * 0.45, S * 0.55); g.scale(S / 256 * 0.95, S / 256 * 0.95);
      const taper = (a, b) => (t) => a + (b - a) * t;
      // head and beak (facing the trailing edge, as on the real fin)
      g.beginPath(); g.arc(-8, -62, 9, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(-15, -66); g.lineTo(-30, -60); g.lineTo(-15, -57); g.closePath(); g.fill();
      // crest plumes over the head
      brush(g, [-4, -70], [6, -92], [24, -94], [30, -80], taper(5, 1.2));
      brush(g, [0, -66], [14, -80], [32, -78], [38, -64], taper(4, 1));
      // neck curving down into the body
      brush(g, [-6, -54], [10, -36], [-14, -16], [-6, 4], taper(8, 13));
      // the wing: a big curl opening towards the leading edge
      brush(g, [-2, -10], [30, -36], [58, -10], [40, 14], taper(11, 5));
      brush(g, [40, 14], [28, 30], [14, 14], [24, 4], taper(5, 1.5));
      // tail feathers
      brush(g, [-6, 4], [-22, 40], [6, 70], [40, 66], taper(12, 1.5));
      brush(g, [-4, 10], [2, 30], [26, 40], [44, 30], taper(8, 1.2));
      g.restore();
      break;
    }
    case "chinaeastern": {
      // White fin with a red swallow wing and a blue tail stroke.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[1]; g.beginPath();
      g.moveTo(S * 0.85, S * 0.3); g.lineTo(S * 0.4, S * 0.33);
      g.quadraticCurveTo(S * 0.18, S * 0.5, S * 0.42, S * 0.72);
      g.quadraticCurveTo(S * 0.32, S * 0.5, S * 0.5, S * 0.4); g.closePath(); g.fill();
      g.fillStyle = c[2]; g.beginPath();
      g.moveTo(S * 0.9, S * 0.5); g.quadraticCurveTo(S * 0.55, S * 0.44, S * 0.42, S * 0.62);
      g.quadraticCurveTo(S * 0.6, S * 0.54, S * 0.88, S * 0.56); g.closePath(); g.fill();
      break;
    }
    case "csn": {
      // Sky-blue fin with the red kapok flower: five rounded petals.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[1];
      for (let k = 0; k < 5; k++) {
        const an = -Math.PI / 2 + k * Math.PI * 2 / 5;
        g.beginPath(); g.ellipse(S * 0.55 + Math.cos(an) * S * 0.08, S * 0.5 + Math.sin(an) * S * 0.08, S * 0.07, S * 0.045, an, 0, Math.PI * 2); g.fill();
      }
      g.beginPath(); g.arc(S * 0.55, S * 0.5, S * 0.04, 0, Math.PI * 2); g.fill();
      break;
    }
    case "aircanada": {
      // Black fin with a red disc, a white ring and the white maple leaf.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[2]; g.beginPath(); g.arc(S * 0.5, S * 0.5, S * 0.165, 0, Math.PI * 2); g.fill();
      g.fillStyle = c[1]; g.beginPath(); g.arc(S * 0.5, S * 0.5, S * 0.145, 0, Math.PI * 2); g.fill();
      g.save(); g.translate(S * 0.5, S * 0.505); g.scale(S * 0.215 / 4300, S * 0.215 / 4300);
      g.fillStyle = c[2]; g.fill(new Path2D(MAPLE));
      g.restore();
      break;
    }
    case "deltawidget": {
      // Navy fin with the red widget: a big triangle in three red facets.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      const A = [S * 0.15, S * 0.1], B = [S * 0.75, S * 0.1], C = [S * 0.3, S * 0.9], M = [S * 0.42, S * 0.4];
      const tri = (col, p, q, r) => { g.fillStyle = col; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.lineTo(...r); g.closePath(); g.fill(); };
      tri(c[1], A, B, M); tri(c[2], A, M, C); tri(c[3], B, M, C);
      break;
    }
    case "ram": {
      // White fin: a red crescent sweep, thick in the middle and pointed at both
      // ends, around the green outlined star of Morocco.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[1];
      const cx = S * 0.53, cy = S * 0.5, R = S * 0.21;
      g.beginPath();
      g.arc(cx, cy, R, Math.PI * 0.55, Math.PI * 1.75);
      g.arc(cx + S * 0.035, cy - S * 0.01, R * 0.86, Math.PI * 1.75, Math.PI * 0.55, true);
      g.closePath(); g.fill();
      g.strokeStyle = c[2]; g.lineWidth = S * 0.028; g.lineJoin = "miter"; g.miterLimit = 10; g.beginPath();
      for (let k = 0; k <= 5; k++) {
        const an = -Math.PI / 2 + k * Math.PI * 4 / 5;
        (k ? g.lineTo : g.moveTo).call(g, S * 0.56 + Math.cos(an) * S * 0.11, S * 0.52 + Math.sin(an) * S * 0.11);
      }
      g.closePath(); g.stroke();
      break;
    }
    case "airasia": {
      // Red fin with "AirAsia" in white script running up the fin.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.save(); g.translate(S * 0.4, S * 0.55); g.rotate(-1.15);
      g.fillStyle = c[1]; g.font = "italic 800 " + Math.round(S * 0.2) + "px 'Brush Script MT', 'Segoe Script', cursive, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("AirAsia", 0, 0);
      g.restore();
      break;
    }
    case "uzbek": {
      // Sky-blue fin with a yellow disc and a green bird in flight.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[1]; g.beginPath(); g.arc(S * 0.55, S * 0.5, S * 0.17, 0, Math.PI * 2); g.fill();
      g.fillStyle = c[2]; g.beginPath();
      g.moveTo(S * 0.66, S * 0.44); g.quadraticCurveTo(S * 0.52, S * 0.36, S * 0.44, S * 0.5);
      g.quadraticCurveTo(S * 0.56, S * 0.48, S * 0.58, S * 0.58); g.quadraticCurveTo(S * 0.64, S * 0.5, S * 0.66, S * 0.44); g.closePath(); g.fill();
      break;
    }
    case "egyptair": {
      // Navy fin with Horus: blue and turquoise feather stripes sweeping back
      // from the leading edge, and a white falcon head with its eye.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      const cols = [c[1], c[2], c[1], c[2], c[1]];
      cols.forEach((col, k) => {
        g.strokeStyle = col; g.lineWidth = 9 - k;
        g.beginPath(); g.moveTo(S * 1.02, S * (0.3 + k * 0.1)); g.quadraticCurveTo(S * 0.5, S * (0.36 + k * 0.1), S * 0.02, S * (0.18 + k * 0.13)); g.stroke();
      });
      g.fillStyle = c[3]; g.beginPath();
      g.moveTo(S * 0.9, S * 0.5); g.quadraticCurveTo(S * 0.55, S * 0.3, S * 0.3, S * 0.48);
      g.quadraticCurveTo(S * 0.55, S * 0.6, S * 0.85, S * 0.62); g.closePath(); g.fill();
      g.fillStyle = c[0]; g.beginPath(); g.arc(S * 0.6, S * 0.5, S * 0.045, 0, Math.PI * 2); g.fill();
      break;
    }
    case "flyadeal": {
      // Purple fin with two lime bars across it.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[1];
      g.fillRect(S * 0.12, S * 0.3, S * 0.62, S * 0.1);
      g.fillRect(S * 0.18, S * 0.47, S * 0.62, S * 0.1);
      break;
    }
    case "flynas": {
      // Teal fin, a cream stripe near the leading edge and a big white "f".
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[2]; g.beginPath(); g.moveTo(S * 0.62, 0); g.lineTo(S * 0.72, 0); g.lineTo(S, S * 0.7); g.lineTo(S, S * 0.95); g.closePath(); g.fill();
      g.save(); g.translate(S * 0.36, S * 0.5);
      g.fillStyle = c[1]; g.font = "700 120px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("f", 0, 0); g.restore();
      break;
    }
    case "yemenia": {
      // Red in front, blue behind, a white stripe between them, and a white
      // oval holding the blue bird's wing and red crescent.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[1]; g.beginPath(); g.moveTo(0, 0); g.lineTo(S * 0.17, 0); g.lineTo(S * 0.55, S); g.lineTo(0, S); g.closePath(); g.fill();
      g.strokeStyle = c[2]; g.lineWidth = S * 0.04; g.beginPath(); g.moveTo(S * 0.17, -4); g.lineTo(S * 0.55, S + 4); g.stroke();
      const cx = S * 0.4, cy = S * 0.56; // the nose is to the right on this canvas
      g.fillStyle = c[2]; g.beginPath(); g.ellipse(cx, cy, S * 0.225, S * 0.135, 0, 0, 7); g.fill();
      g.fillStyle = c[1]; g.beginPath(); g.moveTo(cx + S * 0.18, cy); g.quadraticCurveTo(cx + S * 0.09, cy - S * 0.07, cx - S * 0.03, cy - S * 0.02);
      g.lineTo(cx - S * 0.17, cy - S * 0.035); g.lineTo(cx - S * 0.12, cy); g.lineTo(cx - S * 0.17, cy + S * 0.04); g.lineTo(cx - S * 0.03, cy + S * 0.025);
      g.quadraticCurveTo(cx + S * 0.09, cy + S * 0.065, cx + S * 0.18, cy); g.fill();
      g.strokeStyle = c[0]; g.lineWidth = S * 0.028; g.beginPath(); g.ellipse(cx - S * 0.03, cy, S * 0.07, S * 0.09, 0, -Math.PI * 0.6, Math.PI * 0.6); g.stroke();
      break;
    }
    case "azal": {
      // Navy fin with a fan of light-blue and white rays sweeping up to the tip.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.save(); g.lineCap = "butt";
      const rays = [[0.04, 10, c[1]], [0.11, 6, c[1]], [0.17, 4, c[2]], [0.23, 9, c[1]], [0.31, 5, c[1]], [0.37, 3, c[2]], [0.44, 7, c[1]]];
      for (const [y, lw, col] of rays) {
        g.strokeStyle = col; g.lineWidth = lw;
        g.beginPath(); g.moveTo(0, S * y); g.quadraticCurveTo(S * 0.45, S * (y + 0.12), S * 1.05, S * (0.55 + y * 0.4)); g.stroke();
      }
      g.restore();
      break;
    }
    case "sas80": {
      // SAS 80th-anniversary fin: blue, white "80" rings and "Celebrating 80 years".
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.save();
      const eight = mirror ? 0.61 : 0.3, nought = mirror ? 0.38 : 0.53; // always reads 80, never 08
      g.strokeStyle = c[1]; g.lineWidth = 9;
      g.beginPath(); g.arc(S * eight, S * 0.66, S * 0.065, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(S * eight, S * 0.83, S * 0.085, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(S * nought, S * 0.76, S * 0.15, 0, Math.PI * 2); g.stroke();
      g.fillStyle = c[1]; g.font = "600 21px Arial, sans-serif"; g.textAlign = "left";
      g.fillText("Celebrating", S * 0.2, S * 0.46); g.fillText("80 years", S * 0.28, S * 0.54);
      g.restore();
      break;
    }
    case "ana": {
      // Deep blue fin lightening toward the leading edge, a pale-blue leading
      // stripe and "ANA" in white running up the fin.
      const gr = g.createLinearGradient(0, 0, S, 0); gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]);
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
      g.fillStyle = c[2]; g.fillRect(S * 0.9, 0, S * 0.1, S);
      g.save(); g.translate(S * 0.5, S * 0.55); g.rotate(Math.atan2(1, 0.62));
      g.fillStyle = c[3]; g.font = "italic 800 80px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("ANA", 0, 0, S * 0.8); g.restore();
      break;
    }
    case "tanzania": {
      // Light-blue fin with sun rays, a white snow-cap zigzag (Kilimanjaro)
      // along the tip and a giraffe walking across the lower half.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      const ox = S * 0.45, oy = S * 0.62;
      g.strokeStyle = c[1]; g.lineWidth = 3;
      for (let k = 0; k < 22; k++) { const a = (k / 22) * Math.PI * 2; g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox + Math.cos(a) * S, oy + Math.sin(a) * S); g.stroke(); }
      g.fillStyle = c[2]; g.beginPath(); g.moveTo(0, 0); g.lineTo(S, 0);
      for (let k = 10; k >= 0; k--) g.lineTo(S * k / 10, k % 2 ? S * 0.09 : S * 0.03);
      g.lineTo(0, S * 0.05); g.fill();
      // giraffe (faces the nose, i.e. toward x = S)
      g.fillStyle = c[3]; g.strokeStyle = c[3]; g.lineCap = "round";
      g.beginPath(); g.ellipse(S * 0.42, S * 0.72, S * 0.11, S * 0.055, -0.25, 0, Math.PI * 2); g.fill();
      g.lineWidth = S * 0.045; g.beginPath(); g.moveTo(S * 0.5, S * 0.68); g.lineTo(S * 0.62, S * 0.42); g.stroke();
      g.beginPath(); g.ellipse(S * 0.65, S * 0.41, S * 0.05, S * 0.025, 0.3, 0, Math.PI * 2); g.fill();
      g.lineWidth = S * 0.022;
      for (const [x0, x1] of [[0.33, 0.3], [0.37, 0.38], [0.47, 0.46], [0.5, 0.53]]) { g.beginPath(); g.moveTo(S * x0, S * 0.74); g.lineTo(S * x1, S * 0.92); g.stroke(); }
      g.fillStyle = c[4];
      for (const [x, y] of [[0.38, 0.71], [0.44, 0.69], [0.42, 0.75], [0.48, 0.73], [0.53, 0.62], [0.57, 0.54], [0.36, 0.74]]) { g.beginPath(); g.arc(S * x, S * y, S * 0.012, 0, Math.PI * 2); g.fill(); }
      break;
    }
    case "checker": {
      for (let y = 0; y < S; y += 16) for (let x = 0; x < S; x += 16) {
        g.fillStyle = c[Math.floor(r() * c.length)];
        g.fillRect(x, y, 16, 16);
      }
      break;
    }
    case "sun": {
      for (let i = 5; i > 0; i--) {
        g.fillStyle = i % 2 ? c[1] : c[0];
        g.beginPath(); g.arc(S * 0.75, S * 1.0, i * 34, Math.PI, 0); g.fill();
      }
      break;
    }
    case "akasa": {
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      // A simplified Rising A: a forward-leaning wing/sun form in passionate
      // purple over Akasa's sunrise-orange tail.
      g.fillStyle = c[1];
      g.beginPath();
      g.moveTo(S * 0.18, S * 0.82);
      g.quadraticCurveTo(S * 0.38, S * 0.38, S * 0.7, S * 0.12);
      g.quadraticCurveTo(S * 0.66, S * 0.48, S * 0.91, S * 0.83);
      g.lineTo(S * 0.68, S * 0.72);
      g.lineTo(S * 0.55, S * 0.48);
      g.lineTo(S * 0.39, S * 0.86);
      g.closePath(); g.fill();
      g.beginPath(); g.arc(S * 0.69, S * 0.18, S * 0.075, 0, Math.PI * 2); g.fill();
      g.strokeStyle = c[2]; g.lineWidth = 5;
      g.beginPath(); g.moveTo(S * 0.12, S * 0.9); g.quadraticCurveTo(S * 0.48, S * 0.78, S * 0.88, S * 0.94); g.stroke();
      break;
    }
    case "airindiaexpress": {
      // Each aircraft receives one of four illustrative Indian folk-art
      // pattern families, reflecting the carrier's Tales of India concept.
      const variant = liv.fin.variant || 0;
      const bg = c[0], accent = c[3], dark = c[3], gold = c[3];
      g.fillStyle = bg; g.fillRect(0, 0, S, S);
      g.globalAlpha = 0.75;
      if (variant === 0) { // Bandhani-inspired dotted medallions
        for (let y = 18; y < S; y += 28) for (let x = 18; x < S; x += 28) {
          g.strokeStyle = gold; g.lineWidth = 2;
          g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.stroke();
          for (let k = 0; k < 8; k++) {
            const a = k * Math.PI / 4;
            g.fillStyle = accent; g.beginPath();
            g.arc(x + Math.cos(a) * 12, y + Math.sin(a) * 12, 2.2, 0, Math.PI * 2); g.fill();
          }
        }
      } else if (variant === 1) { // Warli-inspired figures and circles
        g.strokeStyle = gold; g.lineWidth = 3;
        for (let y = 28; y < S; y += 54) for (let x = 24; x < S; x += 58) {
          g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.stroke();
          g.beginPath(); g.moveTo(x, y + 8); g.lineTo(x, y + 28); g.moveTo(x - 12, y + 15); g.lineTo(x + 12, y + 15);
          g.moveTo(x, y + 28); g.lineTo(x - 10, y + 42); g.moveTo(x, y + 28); g.lineTo(x + 10, y + 42); g.stroke();
        }
      } else if (variant === 2) { // Patola-inspired diamonds
        for (let y = -S; y < S * 2; y += 32) for (let x = -S; x < S * 2; x += 32) {
          g.save(); g.translate(x, y); g.rotate(Math.PI / 4);
          g.fillStyle = accent; g.fillRect(-8, -8, 16, 16);
          g.strokeStyle = gold; g.lineWidth = 2; g.strokeRect(-13, -13, 26, 26);
          g.restore();
        }
      } else { // Kalamkari-inspired scrolling vine
        g.strokeStyle = gold; g.lineWidth = 4;
        for (let y = 18; y < S; y += 38) {
          g.beginPath(); g.moveTo(0, y);
          g.bezierCurveTo(S * 0.3, y - 24, S * 0.6, y + 24, S, y);
          g.stroke();
          for (let x = 35; x < S; x += 58) {
            g.fillStyle = dark; g.beginPath(); g.ellipse(x, y, 7, 13, Math.PI / 4, 0, Math.PI * 2); g.fill();
          }
        }
      }
      // Orange, red and turquoise bands sweep across the root of the fin.
      g.globalAlpha = 1;
      // From the front: turquoise, red, orange, grey, orange, rising towards the trailing edge.
      const band = (x0, w, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x0, S * 1.02); g.lineTo(x0 + w, S * 1.02); g.lineTo(x0 + w - S * 0.62, S * 0.4); g.lineTo(x0 - S * 0.62, S * 0.4); g.closePath(); g.fill(); };
      band(S * -0.4, S * 0.72, c[1]); band(S * 0.32, S * 0.06, "#9aa0a6"); band(S * 0.38, S * 0.17, c[1]); band(S * 0.55, S * 0.07, "#e8303a"); band(S * 0.62, S * 0.1, c[2]);
      break;
    }
    case "airindia": {
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      // Repeating gold architectural/fan arcs over the aubergine-red base.
      g.strokeStyle = c[1]; g.lineWidth = 6;
      for (let row = 0; row < 4; row++) {
        const y = S * (0.22 + row * 0.2);
        for (let col = 0; col < 4; col++) {
          const x = S * (0.1 + col * 0.27) + (row % 2) * 10;
          g.beginPath(); g.arc(x, y, S * 0.14, Math.PI, Math.PI * 2); g.stroke();
          g.beginPath(); g.arc(x, y, S * 0.09, Math.PI, Math.PI * 2); g.stroke();
        }
      }
      g.fillStyle = c[2];
      g.beginPath(); g.moveTo(S * 0.02, S); g.lineTo(S * 0.38, S * 0.64); g.lineTo(S * 0.5, S); g.fill();
      break;
    }
    case "window": {
      g.fillStyle = c[1];
      g.beginPath(); g.moveTo(S * 0.15, S); g.lineTo(S * 0.15, S * 0.45); g.quadraticCurveTo(S * 0.15, S * 0.12, S * 0.55, S * 0.12); g.quadraticCurveTo(S * 0.95, S * 0.12, S * 0.95, S * 0.45); g.lineTo(S * 0.95, S); g.fill();
      g.fillStyle = c[2];
      g.beginPath(); g.moveTo(S * 0.25, S); g.lineTo(S * 0.25, S * 0.5); g.quadraticCurveTo(S * 0.25, S * 0.22, S * 0.55, S * 0.22); g.quadraticCurveTo(S * 0.85, S * 0.22, S * 0.85, S * 0.5); g.lineTo(S * 0.85, S); g.fill();
      g.fillStyle = c[0];
      g.beginPath(); g.moveTo(S * 0.38, S); g.lineTo(S * 0.38, S * 0.58); g.quadraticCurveTo(S * 0.38, S * 0.36, S * 0.55, S * 0.36); g.quadraticCurveTo(S * 0.72, S * 0.36, S * 0.72, S * 0.58); g.lineTo(S * 0.72, S); g.fill();
      break;
    }
    case "wave": {
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[2]; g.beginPath(); g.moveTo(0, S * 0.55); g.bezierCurveTo(S * 0.3, S * 0.35, S * 0.6, S * 0.75, S, S * 0.45); g.lineTo(S, S); g.lineTo(0, S); g.fill();
      g.fillStyle = c[1]; g.beginPath(); g.moveTo(0, S * 0.3); g.bezierCurveTo(S * 0.3, S * 0.1, S * 0.6, S * 0.5, S, S * 0.2); g.lineTo(S, S * 0.38); g.bezierCurveTo(S * 0.6, S * 0.66, S * 0.3, S * 0.27, 0, S * 0.47); g.fill();
      break;
    }
    case "stroke": {
      g.strokeStyle = c[1]; g.lineWidth = 16; g.lineCap = "round";
      g.beginPath(); g.moveTo(S * 0.2, S * 0.75); g.quadraticCurveTo(S * 0.55, S * 0.2, S * 0.9, S * 0.35); g.stroke();
      break;
    }
    case "mosaic": {
      // overlapping triangles in several shades (Jazeera's tail)
      for (let k = 0; k < 26; k++) {
        g.fillStyle = c[Math.floor(r() * c.length)];
        const x = r() * S, y = r() * S, w = 40 + r() * 90;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y + (r() - 0.5) * w); g.lineTo(x + (r() - 0.5) * w, y + w); g.fill();
      }
      break;
    }
    case "tricolor": {
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.fillStyle = c[1]; g.beginPath(); g.moveTo(S * 0.15, S); g.lineTo(S * 0.45, 0); g.lineTo(S * 0.55, 0); g.lineTo(S * 0.25, S); g.fill();
      g.fillStyle = c[2]; g.beginPath(); g.moveTo(S * 0.3, S); g.lineTo(S * 0.6, 0); g.lineTo(S * 0.7, 0); g.lineTo(S * 0.4, S); g.fill();
      break;
    }
  }
  if (!painted && liv.fin.signature) drawSignatureFin(g, liv.fin.signature, liv.fin.c, S);
  if (!painted && liv.fin.mark) drawFinBrandMark(g, liv.fin.mark, liv.fin.markColor || "#ffffff", S);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.userData.edgeColor = painted || c[0];
  return tex;
}

function drawSignatureFin(g, style, c, S) {
  const col = c || [];
  const color = (i, fallback) => col[i] || fallback;
  const line = (x1, y1, x2, y2, stroke, width) => { g.strokeStyle = stroke; g.lineWidth = width; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  g.clearRect(0, 0, S, S);
  switch (style) {
    case 'ana': {
      g.fillStyle = color(0, '#102f69'); g.fillRect(0, 0, S, S);
      g.fillStyle = color(1, '#173d78'); g.beginPath(); g.moveTo(0,S*.72); g.bezierCurveTo(S*.28,S*.62,S*.58,S*.36,S,S*.06); g.lineTo(S,S*.31); g.bezierCurveTo(S*.63,S*.63,S*.29,S*.87,0,S*.94); g.closePath(); g.fill();
      g.fillStyle = color(2, '#36a9d6'); g.beginPath(); g.moveTo(0,S*.84); g.bezierCurveTo(S*.28,S*.75,S*.62,S*.49,S,S*.2); g.lineTo(S,S*.29); g.bezierCurveTo(S*.62,S*.61,S*.28,S*.88,0,S); g.closePath(); g.fill();
      break;
    }
    case 'jal': {
      g.fillStyle = '#f8f8f6'; g.fillRect(0,0,S,S); g.fillStyle = color(1,'#c8102e'); g.beginPath(); g.arc(S*.55,S*.46,S*.29,0,Math.PI*2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(S*.16,S*.66); g.quadraticCurveTo(S*.42,S*.43,S*.78,S*.25); g.quadraticCurveTo(S*.61,S*.49,S*.38,S*.72); g.closePath(); g.fill(); break;
    }
    case 'lufthansa-classic': {
      // Pre-2018 Lufthansa tail: navy fin with a gold roundel and navy crane.
      const navy = color(0, '#071b49'), gold = color(1, '#ffcc00');
      const cx = S * 0.52, cy = S * 0.48, r = S * 0.33;
      g.fillStyle = navy; g.fillRect(0, 0, S, S);
      g.fillStyle = gold; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.fillStyle = navy;
      g.beginPath();
      g.moveTo(S*.22,S*.53);
      g.quadraticCurveTo(S*.34,S*.43,S*.45,S*.45);
      g.lineTo(S*.55,S*.34);
      g.quadraticCurveTo(S*.6,S*.29,S*.61,S*.2);
      g.lineTo(S*.7,S*.14);
      g.lineTo(S*.66,S*.26);
      g.lineTo(S*.78,S*.25);
      g.lineTo(S*.66,S*.32);
      g.quadraticCurveTo(S*.65,S*.44,S*.58,S*.51);
      g.lineTo(S*.72,S*.56);
      g.lineTo(S*.6,S*.61);
      g.lineTo(S*.47,S*.56);
      g.quadraticCurveTo(S*.35,S*.64,S*.22,S*.53);
      g.closePath(); g.fill();
      // Swept wing and separate tail feathers create the crane silhouette.
      g.beginPath();
      g.moveTo(S*.39,S*.46); g.lineTo(S*.27,S*.35);
      g.lineTo(S*.48,S*.41); g.lineTo(S*.6,S*.43);
      g.lineTo(S*.48,S*.49); g.closePath(); g.fill();
      break;
    }
    case 'lufthansa': {
      // Compensate for the wider UV bounds of the swept fin.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      g.save(); g.translate(91, 124); g.scale(.74, 1);
      g.strokeStyle = g.fillStyle = c[1]; g.lineWidth = 3;
      g.beginPath(); g.arc(0, 0, 64, 0, Math.PI * 2); g.stroke();
      // Crane faces the leading edge on both sides.
      g.beginPath(); g.moveTo(55, -11); g.lineTo(39, -13); g.lineTo(36, -15);
      g.lineTo(5, -9); g.lineTo(28, -10);
      g.quadraticCurveTo(-9, 2, -12, -24);
      g.lineTo(-23, -23); g.quadraticCurveTo(-21, -7, -10, 7);
      g.lineTo(-48, 22); g.lineTo(-41, 24); g.lineTo(-3, 10);
      g.lineTo(34, -8); g.closePath(); g.fill();
      for (let i = 0; i < 4; i++) {
        g.beginPath(); g.moveTo(-18 + i * 2, -22 + i * 5);
        g.quadraticCurveTo(-32, -21 + i * 5, -45 - i * 2, -18 + i * 5); g.stroke();
      }
      g.restore();
      break;
    }
    case 'cathay': {
      // Cathay Pacific: teal fin with the white brushwing, a "<" opening towards the rear.
      g.fillStyle = color(0, '#00646b'); g.fillRect(0, 0, S, S);
      g.fillStyle = color(1, '#fff');
      g.beginPath();
      g.moveTo(S * 0.72, S * 0.72);
      g.quadraticCurveTo(S * 0.42, S * 0.42, S * 0.2, S * 0.1);
      g.quadraticCurveTo(S * 0.4, S * 0.5, S * 0.58, S * 0.68);
      g.quadraticCurveTo(S * 0.35, S * 0.74, S * 0.12, S * 0.76);
      g.quadraticCurveTo(S * 0.45, S * 0.82, S * 0.72, S * 0.72);
      g.closePath(); g.fill();
      g.strokeStyle = color(0, '#00646b'); g.lineWidth = 1.5;          // brush streaks
      for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(S * (0.66 - k * 0.02), S * (0.68 - k * 0.02)); g.quadraticCurveTo(S * (0.42 + k * 0.02), S * 0.42, S * (0.22 + k * 0.03), S * 0.12); g.stroke(); }
      break;
    }
    case 'malaysia': {
      // Malaysia Airlines: white fin with the wau kite, red over blue.
      g.fillStyle = color(0, '#fff'); g.fillRect(0, 0, S, S);
      g.fillStyle = color(1, '#d4202f');
      g.beginPath(); g.moveTo(S * 0.82, S * 0.5); g.quadraticCurveTo(S * 0.6, S * 0.3, S * 0.3, S * 0.38);
      g.lineTo(S * 0.42, S * 0.5); g.lineTo(S * 0.56, S * 0.46); g.lineTo(S * 0.62, S * 0.56); g.closePath(); g.fill();
      g.fillStyle = color(2, '#1d2f8c');
      g.beginPath(); g.moveTo(S * 0.66, S * 0.6); g.lineTo(S * 0.5, S * 0.56); g.lineTo(S * 0.4, S * 0.66);
      g.lineTo(S * 0.48, S * 0.8); g.lineTo(S * 0.3, S * 0.84); g.quadraticCurveTo(S * 0.6, S * 0.9, S * 0.66, S * 0.6); g.closePath(); g.fill();
      break;
    }
    case 'srilankan': {
      // SriLankan: white fin with the peacock, green and orange plumes beside a red body.
      g.fillStyle = color(0, '#fff'); g.fillRect(0, 0, S, S);
      const plume = (col, x0, y0, cx1, cy1, x1, y1, w) => {
        g.fillStyle = col; g.beginPath(); g.moveTo(S * x0, S * y0);
        g.quadraticCurveTo(S * cx1, S * cy1, S * x1, S * y1);
        g.quadraticCurveTo(S * (cx1 - w), S * (cy1 + w * 0.6), S * (x0 - w * 1.2), S * y0); g.closePath(); g.fill();
      };
      plume(color(2, '#1aa34a'), 1.0, 0.98, 0.7, 0.75, 0.5, 0.45, 0.12);
      plume(color(1, '#e0242f'), 0.92, 1.02, 0.45, 0.75, 0.22, 0.12, 0.15);
      plume(color(3, '#f08a1c'), 0.48, 1.0, 0.4, 0.75, 0.36, 0.5, 0.1);
      g.fillStyle = color(1, '#e0242f');                               // head and crest
      g.beginPath(); g.arc(S * 0.2, S * 0.13, S * 0.035, 0, Math.PI * 2); g.fill();
      break;
    }
    case 'ethiopian': {
      // Ethiopian: white fin with green, yellow and red crescents sweeping up from the root.
      g.fillStyle = color(0, '#fff'); g.fillRect(0, 0, S, S);
      const band = (col, a, c1, e, c2, f) => {
        g.fillStyle = col; g.beginPath(); g.moveTo(S * a[0], S * a[1]);
        g.quadraticCurveTo(S * c1[0], S * c1[1], S * e[0], S * e[1]);
        g.quadraticCurveTo(S * c2[0], S * c2[1], S * f[0], S * f[1]); g.closePath(); g.fill();
      };
      band(color(1, '#3a9a35'), [0.98, 0.8], [0.5, 0.6], [0.05, 0.08], [0.2, 0.28], [0.98, 0.62]);
      band(color(2, '#f7d417'), [0.98, 0.9], [0.5, 0.8], [0.08, 0.36], [0.3, 0.45], [0.98, 0.8]);
      band(color(3, '#e5262a'), [0.98, 1.0], [0.5, 0.98], [0.12, 0.6], [0.35, 0.7], [0.98, 0.91]);
      break;
    }
    case 'riyadh': {
      // Riyadh Air: lavender fin with the white "R" inside an open crescent ring.
      g.fillStyle = color(0, '#a497e8'); g.fillRect(0, 0, S, S);
      const cx = S * 0.46, cy = S * 0.66, r = S * 0.15;
      g.strokeStyle = color(1, '#fff'); g.lineWidth = S * 0.022; g.lineCap = 'round';
      g.beginPath(); g.arc(cx, cy, r, Math.PI * 0.62, Math.PI * 2.15); g.stroke();
      g.beginPath(); g.moveTo(cx - r * 0.75, cy + r * 0.62); g.quadraticCurveTo(cx, cy + r * 1.25, cx + r * 1.05, cy + r * 0.25); g.stroke();
      g.fillStyle = color(1, '#fff'); g.font = `400 ${Math.round(r * 1.25)}px Georgia, 'Times New Roman', serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('R', cx, cy - r * 0.02);
      break;
    }
    case 'kenya': {
      // Kenya Airways: red fin, a green sweep at the root edged in white, and the white K roundel.
      g.fillStyle = color(0, '#d8232a'); g.fillRect(0, 0, S, S);
      const sweep = () => { g.beginPath(); g.moveTo(S * 1.05, S * 0.6); g.quadraticCurveTo(S * 0.55, S * 0.88, S * 0.1, S * 1.02); g.lineTo(S * 1.05, S * 1.05); g.closePath(); };
      g.fillStyle = color(2, '#fff'); sweep(); g.fill();
      g.save(); g.translate(0, S * 0.05); g.fillStyle = color(1, '#0a8a4a'); sweep(); g.fill(); g.restore();
      const cx = S * 0.45, cy = S * 0.5, r = S * 0.15;
      g.fillStyle = color(2, '#fff'); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = color(0, '#d8232a'); g.lineWidth = S * 0.018; g.beginPath(); g.arc(cx, cy, r * 0.82, 0, Math.PI * 2); g.stroke();
      g.save(); g.translate(cx, cy);
      g.fillStyle = color(0, '#d8232a'); g.font = `700 ${Math.round(r * 1.3)}px Georgia, serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('K', 0, r * 0.05); g.restore();
      break;
    }
    case 'biman': {
      // Biman: white fin, red tip, a green band down the trailing edge and the red roundel with the white stork.
      g.fillStyle = color(0, '#fff'); g.fillRect(0, 0, S, S);
      g.fillStyle = color(1, '#d4202a'); g.fillRect(0, 0, S, S * 0.16);
      g.fillStyle = color(2, '#00704a'); g.beginPath(); g.moveTo(0, S * 0.16); g.lineTo(S * 0.16, S * 0.16);
      g.quadraticCurveTo(S * 0.2, S * 0.6, S * 0.36, S); g.lineTo(S * 0.22, S); g.lineTo(0, S * 0.16); g.closePath(); g.fill();
      const cx = S * 0.45, cy = S * 0.52, r = S * 0.14;
      g.fillStyle = color(1, '#d4202a'); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = S * 0.022; g.lineCap = 'round';
      g.beginPath(); g.moveTo(cx - r * 0.6, cy - r * 0.1); g.quadraticCurveTo(cx, cy - r * 0.55, cx + r * 0.6, cy - r * 0.25); g.stroke();
      g.beginPath(); g.moveTo(cx - r * 0.4, cy + r * 0.25); g.quadraticCurveTo(cx + r * 0.1, cy - r * 0.05, cx + r * 0.55, cy + r * 0.15); g.stroke();
      break;
    }
    case 'salamair': {
      // SalamAir: white fin with the green and blue chevron and a small diamond.
      g.fillStyle = color(0, '#fff'); g.fillRect(0, 0, S, S);
      const cx = S * 0.36, cy = S * 0.52;
      g.fillStyle = color(1, '#3bb33a'); g.beginPath(); g.moveTo(cx + S * 0.18, cy - S * 0.25); g.lineTo(cx + S * 0.26, cy - S * 0.2); g.lineTo(cx, cy); g.lineTo(cx - S * 0.06, cy - S * 0.04); g.closePath(); g.fill();
      g.fillStyle = color(2, '#1a6f9c'); g.beginPath(); g.moveTo(cx - S * 0.06, cy - S * 0.04); g.lineTo(cx, cy); g.lineTo(cx + S * 0.2, cy + S * 0.26); g.lineTo(cx + S * 0.12, cy + S * 0.28); g.closePath(); g.fill();
      g.fillStyle = color(1, '#3bb33a'); g.beginPath(); const dx = cx - S * 0.12, dy = cy - S * 0.02, d = S * 0.04;
      g.moveTo(dx, dy - d); g.lineTo(dx + d, dy); g.lineTo(dx, dy + d); g.lineTo(dx - d, dy); g.closePath(); g.fill();
      break;
    }
    case 'seychelles': {
      // Air Seychelles: red tip, green and yellow middle, blue root, with a white bird across it.
      g.fillStyle = color(0, '#e2263b'); g.fillRect(0, 0, S, S);
      const fill = (col, y0, y1) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, S * y0); g.quadraticCurveTo(S * 0.5, S * (y0 + 0.12), S, S * (y0 - 0.06)); g.lineTo(S, S * 1.1); g.lineTo(0, S * 1.1); g.closePath(); g.fill(); };
      fill(color(1, '#8cc63f'), 0.38); fill(color(2, '#f2d12e'), 0.56); fill(color(1, '#8cc63f'), 0.66); fill(color(3, '#1d4f9c'), 0.8);
      g.fillStyle = color(4, '#fff'); g.beginPath();
      g.moveTo(S * 0.15, S * 0.5); g.quadraticCurveTo(S * 0.45, S * 0.36, S * 0.72, S * 0.48);
      g.quadraticCurveTo(S * 0.45, S * 0.46, S * 0.3, S * 0.6); g.quadraticCurveTo(S * 0.25, S * 0.52, S * 0.15, S * 0.5); g.fill();
      break;
    }
    case 'bluedart': {
      // Blue Dart: white fin with an arrowhead pointing forward, blue outside,
      // a white chevron, and a green point inside.
      g.fillStyle = color(0, '#ffffff'); g.fillRect(0, 0, S, S);
      const cx = S * 0.44, cy = S * 0.64, w = S * 0.3, h = S * 0.2;
      const tri = (x0, x1, hh, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x0, cy - hh); g.lineTo(x1, cy); g.lineTo(x0, cy + hh); g.lineTo(x0 + (x1 - x0) * 0.32, cy); g.closePath(); g.fill(); };
      tri(cx - w / 2, cx + w / 2, h, color(1, '#1f56b0'));
      tri(cx - w / 2, cx + w * 0.18, h * 0.68, '#ffffff');
      tri(cx - w / 2, cx + w * 0.02, h * 0.5, color(2, '#1e9a4b'));
      break;
    }
    case 'ups': {
      // UPS: brown fin with the gold shield and "ups" in brown.
      g.fillStyle = color(0, '#3b2415'); g.fillRect(0, 0, S, S);
      const cx = S * 0.47, top = S * 0.45, w = S * 0.3, h = S * 0.34;
      g.fillStyle = color(1, '#f5b21b');
      g.beginPath(); g.moveTo(cx - w / 2, top + h * 0.12); g.quadraticCurveTo(cx, top - h * 0.12, cx + w / 2, top + h * 0.12);
      g.lineTo(cx + w / 2, top + h * 0.55); g.quadraticCurveTo(cx + w / 2, top + h * 0.85, cx, top + h); g.quadraticCurveTo(cx - w / 2, top + h * 0.85, cx - w / 2, top + h * 0.55); g.closePath(); g.fill();
      g.fillStyle = color(0, '#3b2415'); g.font = '800 34px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('ups', cx, top + h * 0.48);
      break;
    }
    case 'fedex': {
      // FedEx: purple fin with the white "Fed" and orange "Ex" logo across it.
      g.fillStyle = color(0, '#4d148c'); g.fillRect(0, 0, S, S);
      g.textBaseline = 'middle'; g.font = '900 46px Arial, sans-serif';
      const fw = g.measureText('Fed').width, ew = g.measureText('Ex').width, x0 = S * 0.47 - (fw + ew) / 2;
      g.textAlign = 'left';
      g.fillStyle = color(1, '#ffffff'); g.fillText('Fed', x0, S * 0.7);
      g.fillStyle = color(2, '#ff6200'); g.fillText('Ex', x0 + fw, S * 0.7);
      break;
    }
    case 'dhl': {
      // DHL: yellow fin, red speed lines and the red italic DHL logo.
      g.fillStyle = color(0, '#ffcc00'); g.fillRect(0, 0, S, S);
      g.fillStyle = color(1, '#d40511');
      for (let i = 0; i < 3; i++) g.fillRect(S * 0.12, S * (0.64 + i * 0.05), S * 0.16, S * 0.022);
      g.font = 'italic 900 52px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('DHL', S * 0.5, S * 0.7);
      break;
    }
    case 'jordanian': {
      // Royal Jordanian: dark charcoal-green fin, red tip, gold crown and two thin gold lines at the root.
      g.fillStyle = color(0, '#2c3936'); g.fillRect(0, 0, S, S);
      g.fillStyle = color(2, '#d4202f'); g.fillRect(0, 0, S, S * 0.05);
      g.strokeStyle = color(1, '#c9a24a'); g.lineWidth = 2;
      for (const y of [0.84, 0.9]) { g.beginPath(); g.moveTo(0, S * (y + 0.05)); g.quadraticCurveTo(S * 0.5, S * y, S, S * (y - 0.06)); g.stroke(); }
      const cx = S * 0.48, cy = S * 0.42, w = S * 0.3;
      g.fillStyle = color(1, '#c9a24a');
      g.fillRect(cx - w / 2, cy + w * 0.18, w, w * 0.14);              // crown band
      g.beginPath(); g.moveTo(cx - w / 2, cy + w * 0.18);
      g.quadraticCurveTo(cx - w * 0.55, cy - w * 0.2, cx - w * 0.25, cy - w * 0.12);
      g.quadraticCurveTo(cx, cy - w * 0.45, cx + w * 0.25, cy - w * 0.12);
      g.quadraticCurveTo(cx + w * 0.55, cy - w * 0.2, cx + w / 2, cy + w * 0.18); g.closePath(); g.fill();
      g.fillStyle = color(0, '#2c3936');
      for (const dx of [-0.25, 0, 0.25]) { g.beginPath(); g.arc(cx + w * dx, cy + w * 0.02, w * 0.07, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = color(1, '#c9a24a'); g.beginPath(); g.arc(cx, cy - w * 0.48, w * 0.06, 0, Math.PI * 2); g.fill();
      break;
    }
    case 'qantas': {
      g.fillStyle = color(0,'#d71920'); g.fillRect(0,0,S,S); g.fillStyle = color(1,'#fff'); g.beginPath(); g.moveTo(S*.18,S*.65); g.lineTo(S*.37,S*.51); g.lineTo(S*.43,S*.28); g.lineTo(S*.51,S*.4); g.lineTo(S*.62,S*.24); g.lineTo(S*.63,S*.49); g.lineTo(S*.83,S*.61); g.lineTo(S*.72,S*.73); g.lineTo(S*.57,S*.64); g.lineTo(S*.47,S*.82); g.lineTo(S*.39,S*.67); g.closePath(); g.fill(); break;
    }
    case 'qatar': {
      // Qatar Airways: pale grey fin with grey streaks toward the tip and the
      // maroon oryx head, horns swept back.
      g.fillStyle = color(1, '#e7e8e7'); g.fillRect(0, 0, S, S);
      g.strokeStyle = '#c6c8ca'; g.lineWidth = 3;
      for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(-S * 0.05, S * (0.05 + k * 0.07)); g.lineTo(S * (0.25 + k * 0.03), S * (0.32 + k * 0.07)); g.stroke(); }
      const m = color(0, '#5c0632');
      g.fillStyle = m;
      const horn = (dx, dy) => { g.beginPath(); g.moveTo(S * (0.4 + dx), S * (0.62 + dy)); g.quadraticCurveTo(S * (0.28 + dx), S * (0.22 + dy), S * (0.04 + dx), S * (0.1 + dy)); g.quadraticCurveTo(S * (0.4 + dx), S * (0.26 + dy), S * (0.56 + dx), S * (0.52 + dy)); g.closePath(); g.fill(); };
      horn(0, 0); horn(0.06, 0.1);
      g.beginPath(); g.moveTo(S * 0.4, S * 0.6); g.lineTo(S * 0.6, S * 0.52); g.lineTo(S * 0.74, S * 0.64); g.lineTo(S * 0.84, S * 0.96);
      g.lineTo(S * 0.66, S * 1.0); g.quadraticCurveTo(S * 0.5, S * 0.86, S * 0.4, S * 0.6); g.closePath(); g.fill();
      g.fillStyle = color(1, '#e7e8e7'); g.beginPath(); g.ellipse(S * 0.66, S * 0.68, 5, 3, -0.4, 0, Math.PI * 2); g.fill();
      break;
    }
    case 'emirates': {
      // Emirates 2023 tail: the UAE flag as diagonal bands (green, white,
      // black) on a white fin, with a red band that carries on down the body.
      // Bands are measured across the fin, along n = (0.55, -0.6).
      g.fillStyle = '#f7f7f4'; g.fillRect(0, 0, S, S);
      const band = (v0, v1, fill) => {
        // points where n.p/S = v: x*0.55 - y*0.6 = v*S
        const at = (v, y) => (v * S + 0.6 * y) / 0.55;
        g.fillStyle = fill; g.beginPath();
        g.moveTo(at(v1, -S * 0.1), -S * 0.1); g.lineTo(at(v1, S * 1.1), S * 1.1);
        g.lineTo(at(v0, S * 1.1), S * 1.1); g.lineTo(at(v0, -S * 0.1), -S * 0.1); g.closePath(); g.fill();
        // fine ribbon lines give the bands their woven look
        g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1;
        for (let v = v0 + 0.012; v < v1; v += 0.016) { g.beginPath(); g.moveTo(at(v, -S * 0.1), -S * 0.1); g.lineTo(at(v, S * 1.1), S * 1.1); g.stroke(); }
      };
      band(0.06, 0.2, color(2, '#00843d'));
      band(-0.12, -0.02, color(3, '#111111'));
      band(-0.21, -0.12, color(1, '#d4202a'));
      break;
    }
    case 'british': {
      // British Airways Chatham flag: waving red, white and blue bands.
      // Draw in logical coordinates so the entire high-DPI canvas is painted.
      g.fillStyle = c[2]; g.fillRect(0, 0, S, S);
      const ribbon = (ink, start, upper, end, lower) => {
        g.fillStyle = ink; g.beginPath(); g.moveTo(0, start);
        g.bezierCurveTo(...upper); g.lineTo(...end);
        g.bezierCurveTo(...lower); g.closePath(); g.fill();
      };
      ribbon(c[1], 43, [55, 9, 78, 47, 158, 20], [158, 43], [94, 79, 72, 46, 0, 107]);
      ribbon(c[0], 148, [53, 88, 122, 124, 193, 63], [193, 72], [118, 153, 84, 120, 0, 237]);
      ribbon(c[1], 290, [85, 157, 164, 205, 256, 85], [256, 171], [188, 251, 152, 209, 62, 290]);
      break;
    }
    case 'airindia-2023': {
      // Air India's 2023 identity: a white leading edge, then purple, red and
      // gold bands that follow the fin's sweep, with a faint rosette pattern
      // in the red field.
      g.fillStyle = color(3, '#ffffff'); g.fillRect(0, 0, S, S);
      const le = (y) => S * 0.3 + 0.7 * y;
      const behind = (off, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(0, S * 0.08); g.lineTo(le(S * 0.08) - S * off, S * 0.08); g.lineTo(le(S) - S * off, S); g.lineTo(0, S); g.closePath(); g.fill(); };
      // from the front: white, purple, gold, then the big red field
      behind(0.12, color(1, '#5b2a86'));
      behind(0.21, color(2, '#c9a14a'));
      behind(0.27, color(0, '#d4202f'));
      // the gold frame turns across the top of the red field, with a red bar above
      g.fillStyle = color(2, '#c9a14a'); g.fillRect(0, S * 0.2, le(S * 0.2) - S * 0.21, S * 0.035);
      g.save(); g.strokeStyle = 'rgba(150,10,25,0.55)'; g.lineWidth = 2;
      for (const [x, y] of [[0.22, 0.62], [0.36, 0.86], [0.1, 0.4], [0.41, 0.7]]) {
        for (let k = 0; k < 8; k++) { g.beginPath(); g.ellipse(S * x, S * y, S * 0.06, S * 0.022, k * Math.PI / 8, 0, Math.PI * 2); g.stroke(); }
      }
      g.restore();
      // Rounded top of the coloured field, like a window arch.
      g.fillStyle = color(3, '#ffffff'); g.beginPath(); g.moveTo(0, 0); g.lineTo(S * 0.3, 0); g.quadraticCurveTo(0, 0, 0, S * 0.3); g.closePath(); g.fill();
      break;
    }
    case 'airindia-current': {
      // Current Air India identity: deep aubergine/red field, gold window-frame
      // geometry and a restrained gold Vista-inspired mark.
      g.fillStyle = color(0, '#52213e'); g.fillRect(0, 0, S, S);
      const gold = color(2, '#d5ad55');
      g.strokeStyle = gold; g.lineWidth = S*.035;
      g.beginPath(); g.moveTo(S*.17,S*.88); g.lineTo(S*.17,S*.46);
      g.quadraticCurveTo(S*.17,S*.15,S*.5,S*.15);
      g.quadraticCurveTo(S*.83,S*.15,S*.83,S*.46);
      g.lineTo(S*.83,S*.88); g.stroke();
      g.lineWidth = S*.022;
      g.beginPath(); g.moveTo(S*.29,S*.88); g.lineTo(S*.29,S*.48);
      g.quadraticCurveTo(S*.29,S*.27,S*.5,S*.27);
      g.quadraticCurveTo(S*.71,S*.27,S*.71,S*.48);
      g.lineTo(S*.71,S*.88); g.stroke();
      g.fillStyle = color(1, '#b8173c');
      g.beginPath(); g.moveTo(S*.5,S*.36); g.lineTo(S*.66,S*.57);
      g.lineTo(S*.5,S*.79); g.lineTo(S*.34,S*.57); g.closePath(); g.fill();
      break;
    }
    case 'etihad': {
      // Etihad "Facets of Abu Dhabi": large triangles in white, sand, orange
      // and maroon. Orange dominates toward the tip and trailing edge; the
      // lower front is mostly white and sand. Points are (u, v): u = 0 at the
      // leading edge to 1 at the trailing edge, v = 0 at the tip to 1 at the root.
      g.fillStyle = '#efe8da'; g.fillRect(0, 0, S, S);
      const pt = (u, v) => { const le = S * (0.3 + 0.7 * v), te = S * 0.22 * v; return [le - u * (le - te), v * S]; };
      const tri = (fill, ...ps) => { g.fillStyle = fill; g.beginPath(); ps.forEach(([u, v], i) => { const [x, y] = pt(u, v); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); };
      const O = '#e99a28', O2 = '#f4b63f', M = '#6e1f2a', W = '#faf8f3', C = '#e6ddca';
      tri(O, [0.2, -0.05], [1.1, -0.05], [1.1, 0.48]);
      tri(O2, [0.2, -0.05], [1.1, 0.48], [0.55, 0.3]);
      tri(M, [0.05, 0.2], [0.5, 0.15], [0.42, 0.32]);
      tri(W, [0.05, 0.2], [0.42, 0.32], [0.1, 0.42]);
      tri(M, [0.55, 0.3], [1.05, 0.44], [0.74, 0.6]);
      tri(C, [0.42, 0.32], [0.55, 0.3], [0.48, 0.47]);
      tri(M, [0.3, 0.46], [0.6, 0.5], [0.45, 0.62]);
      tri(O, [0.4, 0.62], [0.74, 0.6], [0.66, 0.86]);
      tri(O2, [0.74, 0.6], [1.05, 0.55], [0.92, 0.88]);
      tri(C, [0.1, 0.42], [0.3, 0.46], [0.2, 0.62]);
      tri(M, [-0.05, 0.72], [0.3, 0.64], [0.28, 0.82]);
      tri(C, [0.2, 0.82], [0.52, 0.86], [0.36, 1.05]);
      tri(W, [0.52, 0.86], [0.8, 0.95], [0.6, 1.05]);
      break;
    }
    case 'singapore': {
      // Singapore Airlines: navy fin, orange trailing-edge stripe and the gold
      // "silver kris" bird drawn as parallel swept strokes.
      g.fillStyle = color(1, '#1b2a5e'); g.fillRect(0, 0, S, S);
      g.strokeStyle = '#f08a1c'; g.lineWidth = S * 0.035;
      g.beginPath(); g.moveTo(S * 0.035, -S * 0.05); g.lineTo(S * 0.255, S * 1.05); g.stroke();
      g.strokeStyle = color(2, '#d6b46a'); g.lineCap = 'butt'; g.lineWidth = S * 0.04;
      for (let k = 0; k < 4; k++) {
        const o = k * 0.065;
        g.beginPath(); g.moveTo(S * (0.66 + o * 0.3), S * (0.86 - o * 0.2));
        g.quadraticCurveTo(S * (0.42 + o), S * (0.78 - o), S * (0.5 + o * 0.6), S * (0.52 - o * 0.5));
        g.quadraticCurveTo(S * (0.56 + o * 0.4), S * (0.3 - o * 0.3), S * (0.3 + o * 0.6), S * (0.2 - o * 0.2));
        g.stroke();
      }
      break;
    }
    case 'airfrance': {
      // Follow the fin's taper in logical coordinates, including on hi-DPI displays.
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      for (const [x, width, ink] of [[.21,.08,c[1]], [.18,.015,c[1]], [.15,.015,c[1]], [.065,.07,c[2]]]) {
        g.fillStyle = ink; g.beginPath(); g.moveTo(S*x, 0); g.lineTo(S*(x+width), 0);
        g.lineTo(S*(.15+2.6*(x+width)), S); g.lineTo(S*(.15+2.6*x), S); g.fill();
      }
      break;
    }
    case 'klmwhite': {
      g.fillStyle = c[0]; g.fillRect(0, 0, S, S);
      drawKlm(g, 89, 123, 104, 101, c[1]);
      break;
    }
    case 'swiss': {
      // SWISS: red band across the fin (white tip and root) with the white cross.
      g.fillStyle = '#f8f8f6'; g.fillRect(0, 0, S, S);
      g.fillStyle = color(0, '#e2101b'); g.fillRect(0, S * 0.06, S, S * 0.72);
      g.fillStyle = '#ffffff';
      const cx = S * 0.355, cy = S * 0.51, a = S * 0.061, l = S * 0.18;
      g.fillRect(cx - a, cy - l, a * 2, l * 2); g.fillRect(cx - l, cy - a, l * 2, a * 2);
      break;
    }
    case 'turkish': {
      // Turkish Airlines: red fin with a white ring holding the white wild goose.
      g.fillStyle = color(0, '#c8102e'); g.fillRect(0, 0, S, S);
      const cx = S * 0.37, cy = S * 0.53, r = S * 0.212;
      g.strokeStyle = color(1, '#fff'); g.lineWidth = S * 0.04;
      g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
      g.fillStyle = color(1, '#fff');
      g.beginPath();                                   // swept wing
      g.moveTo(cx - r * 0.8, cy + r * 0.05);
      g.quadraticCurveTo(cx - r * 0.1, cy - r * 0.15, cx + r * 0.75, cy - r * 0.55);
      g.quadraticCurveTo(cx + r * 0.2, cy + r * 0.05, cx - r * 0.8, cy + r * 0.05); g.fill();
      g.beginPath();                                   // body curving below
      g.moveTo(cx - r * 0.75, cy + r * 0.12);
      g.quadraticCurveTo(cx, cy + r * 0.75, cx + r * 0.55, cy + r * 0.1);
      g.quadraticCurveTo(cx + r * 0.05, cy + r * 0.45, cx - r * 0.75, cy + r * 0.12); g.fill();
      break;
    }
    case 'korean': {
      g.fillStyle='#fafaf8'; g.fillRect(0,0,S,S); g.fillStyle=color(1,'#173b74'); g.beginPath(); g.arc(S*.5,S*.45,S*.25,Math.PI*.5,Math.PI*1.5); g.fill(); g.fillStyle=color(2,'#e04c55'); g.beginPath(); g.arc(S*.5,S*.45,S*.25,-Math.PI*.5,Math.PI*.5); g.fill(); g.fillStyle=color(2,'#e04c55'); g.beginPath(); g.arc(S*.5,S*.325,S*.125,0,Math.PI*2); g.fill(); g.fillStyle=color(1,'#173b74'); g.beginPath(); g.arc(S*.5,S*.575,S*.125,0,Math.PI*2); g.fill(); break;
    }
    case 'airnewzealand': {
      g.fillStyle = '#111315'; g.fillRect(0,0,S,S);
      g.strokeStyle = color(1,'#e7e8e8'); g.lineCap='round'; g.lineWidth=S*.055;
      g.beginPath(); g.arc(S*.48,S*.55,S*.32,Math.PI*.1,Math.PI*1.82); g.stroke();
      g.lineWidth=S*.035; g.beginPath(); g.moveTo(S*.22,S*.78); g.bezierCurveTo(S*.35,S*.42,S*.72,S*.5,S*.72,S*.2); g.stroke();
      g.beginPath(); g.moveTo(S*.3,S*.85); g.bezierCurveTo(S*.46,S*.58,S*.66,S*.61,S*.82,S*.38); g.stroke();
      break;
    }
    case 'royalmaroc': {
      g.fillStyle = color(0,'#c8102e'); g.fillRect(0,0,S,S);
      g.strokeStyle = color(1,'#0b6b3a'); g.lineWidth=S*.055;
      const cx=S*.5,cy=S*.47,r=S*.29;
      g.beginPath();
      for(let k=0;k<10;k++){const ang=-Math.PI/2+k*Math.PI/5;const rr=k%2?r*.42:r;const x=cx+Math.cos(ang)*rr;const y=cy+Math.sin(ang)*rr;if(k===0)g.moveTo(x,y);else g.lineTo(x,y);}
      g.closePath();g.stroke();break;
    }
    case 'brussels': {
      g.fillStyle = color(0,'#142c57'); g.fillRect(0,0,S,S);
      const dots=[[.28,.22],[.48,.18],[.68,.25],[.22,.42],[.43,.4],[.65,.44],[.3,.63],[.53,.65],[.76,.62]];
      dots.forEach((p,k)=>{g.fillStyle=k%2?color(1,'#e86d35'):'#ffffff';g.beginPath();g.arc(S*p[0],S*p[1],S*(.025+(k%3)*.008),0,Math.PI*2);g.fill();});
      break;
    }
    case 'vueling': {
      g.fillStyle = color(0,'#ffd400'); g.fillRect(0,0,S,S);
      const cols=[color(1,'#df1936'),color(2,'#151515'),color(3,'#ffffff')];
      for(let y=-20;y<S+20;y+=30)for(let x=-20;x<S+20;x+=30){g.fillStyle=cols[Math.floor((x/30+y/30+90)%cols.length)];g.save();g.translate(x,y);g.rotate(Math.PI/4);g.fillRect(-5,-5,10,10);g.restore();}
      break;
    }
    case 'airbaltic': {
      g.fillStyle = color(0,'#7cbd42'); g.fillRect(0,0,S,S);
      g.strokeStyle=color(1,'#f7f8f5');g.lineWidth=S*.055;g.lineCap='round';
      for(let k=0;k<5;k++){g.beginPath();g.moveTo(S*(.28+k*.08),S*.9);g.quadraticCurveTo(S*(.2+k*.11),S*.5,S*(.58+k*.045),S*.1);g.stroke();}
      break;
    }
    case 'united': {
      // United: blue fin brightening to the tip, with the light-blue globe rising from the root.
      const grd = g.createLinearGradient(0, 0, 0, S); grd.addColorStop(0, color(2, '#1f6fd0')); grd.addColorStop(0.55, color(0, '#0b2f8c'));
      g.fillStyle = grd; g.fillRect(0, 0, S, S);
      const cx = S * 0.3, cy = S * 0.92, r = S * 0.56;
      g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
      g.fillStyle = color(1, '#5cb8f0'); g.fillRect(0, 0, S, S);
      g.strokeStyle = color(0, '#0b2f8c'); g.lineWidth = S * 0.022;
      for (let k = 1; k < 6; k++) { const y = cy - r + (2 * r * k) / 6; g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
      for (let k = 1; k < 4; k++) { g.beginPath(); g.ellipse(cx, cy, r * k / 4, r, 0, 0, Math.PI * 2); g.stroke(); }
      g.restore(); break;
    }
    case 'mauritius': {
      // Air Mauritius: red fin with two white stripes running parallel to the leading edge.
      g.fillStyle = color(0, '#c8102e'); g.fillRect(0, 0, S, S);
      const pt = (u, v) => { const le = S * (0.3 + 0.7 * v), te = S * 0.22 * v; return [le - u * (le - te), S * v]; };
      g.fillStyle = color(1, '#fff');
      for (const [u0, u1] of [[0.2, 0.28], [0.52, 0.59]]) {
        g.beginPath(); let p = pt(u0, 0); g.moveTo(p[0], p[1]); p = pt(u1, 0); g.lineTo(p[0], p[1]);
        p = pt(u1, 1); g.lineTo(p[0], p[1]); p = pt(u0, 1); g.lineTo(p[0], p[1]); g.closePath(); g.fill();
      }
      break;
    }
    case 'vietnam': {
      // Vietnam Airlines: blue fin with the golden lotus.
      g.fillStyle = color(0, '#1a8bd0'); g.fillRect(0, 0, S, S);
      g.fillStyle = color(1, '#e2b64a');
      const bx = S * 0.5, by = S * 0.86;
      for (const [ang, len, wid] of [[-1.25, 0.3, 0.07], [-0.65, 0.4, 0.09], [0, 0.48, 0.1], [0.65, 0.4, 0.09], [1.25, 0.3, 0.07]]) {
        g.save(); g.translate(bx, by); g.rotate(ang);
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(S * wid, -S * len * 0.55, 0, -S * len); g.quadraticCurveTo(-S * wid, -S * len * 0.55, 0, 0); g.fill(); g.restore();
      }
      g.beginPath(); g.ellipse(bx, by + S * 0.02, S * 0.2, S * 0.04, 0, 0, Math.PI); g.fill();
      break;
    }
    case 'delta': {
      g.fillStyle=color(0,'#003366'); g.fillRect(0,0,S,S); g.fillStyle=color(1,'#c8102e'); g.beginPath(); g.moveTo(S*.5,S*.12); g.lineTo(S*.91,S*.78); g.lineTo(S*.09,S*.78); g.closePath(); g.fill(); g.fillStyle=color(2,'#fff'); g.beginPath(); g.moveTo(S*.5,S*.4); g.lineTo(S*.69,S*.72); g.lineTo(S*.31,S*.72); g.closePath(); g.fill(); break;
    }
    case 'ryanair': {
      g.fillStyle=color(0,'#062b66'); g.fillRect(0,0,S,S); g.strokeStyle=color(1,'#f5c400'); g.lineWidth=S*.055; g.lineCap='round'; g.beginPath(); g.moveTo(S*.24,S*.78); g.bezierCurveTo(S*.2,S*.22,S*.72,S*.18,S*.72,S*.55); g.bezierCurveTo(S*.72,S*.81,S*.43,S*.85,S*.35,S*.62); g.stroke(); break;
    }
    case 'southwest': {
      g.fillStyle=color(0,'#24477f'); g.fillRect(0,0,S,S); g.fillStyle=color(1,'#c8102e'); g.beginPath(); g.moveTo(S*.5,S*.8); g.bezierCurveTo(S*.1,S*.54,S*.2,S*.2,S*.43,S*.35); g.bezierCurveTo(S*.54,S*.08,S*.9,S*.32,S*.5,S*.8); g.fill(); g.strokeStyle=color(2,'#f6c342'); g.lineWidth=S*.05; line(S*.14,S*.88,S*.86,S*.88,color(2,'#f6c342'),S*.05); break;
    }
    case 'easyjet': { g.fillStyle=color(0,'#f36b21');g.fillRect(0,0,S,S);g.fillStyle=color(1,'#fff');g.font='italic 700 '+(S*.22)+'px Arial';g.textAlign='center';g.fillText('easyJet',S*.5,S*.56,S*.9);break; }
    case 'jetblue': { g.fillStyle=color(0,'#082d55');g.fillRect(0,0,S,S);const cc=col.slice(1);for(let y=0;y<S;y+=S*.13)for(let x=0;x<S;x+=S*.13){g.fillStyle=cc[Math.floor((x/S*5+y/S*7)%cc.length)];g.fillRect(x+2,y+2,S*.11,S*.11);}break; }
    case 'aerlingus': { g.fillStyle=color(0,'#006b4f');g.fillRect(0,0,S,S);g.strokeStyle=color(1,'#fff');g.lineWidth=S*.045;for(let k=0;k<3;k++){g.beginPath();g.arc(S*.5,S*.46,S*(.11+k*.1),Math.PI*.2,Math.PI*1.8);g.stroke();}break; }
    case 'tap': { g.fillStyle='#f9f9f5';g.fillRect(0,0,S,S);g.fillStyle=color(0,'#d71920');g.beginPath();g.moveTo(0,S*.76);g.lineTo(S*.82,S*.24);g.lineTo(S,S*.33);g.lineTo(S*.16,S*.88);g.closePath();g.fill();g.fillStyle=color(1,'#008b69');g.beginPath();g.moveTo(0,S*.9);g.lineTo(S*.79,S*.38);g.lineTo(S,S*.47);g.lineTo(S*.14,S);g.closePath();g.fill();break; }
    case 'wizz': { g.fillStyle=color(0,'#4c185f');g.fillRect(0,0,S,S);g.fillStyle=color(1,'#e5007d');g.beginPath();g.moveTo(S*.1,S*.86);g.lineTo(S*.38,S*.12);g.lineTo(S*.57,S*.12);g.lineTo(S*.3,S*.86);g.closePath();g.fill();g.fillStyle=color(2,'#fff');g.beginPath();g.moveTo(S*.45,S*.86);g.lineTo(S*.72,S*.12);g.lineTo(S*.91,S*.12);g.lineTo(S*.64,S*.86);g.closePath();g.fill();break; }
    case 'icelandair': { g.fillStyle=color(0,'#09234f');g.fillRect(0,0,S,S);const grd=g.createLinearGradient(0,S*.25,S,S*.72);grd.addColorStop(0,color(1,'#f1c75b'));grd.addColorStop(.5,color(2,'#50b6bd'));grd.addColorStop(1,color(3,'#fff'));g.strokeStyle=grd;g.lineWidth=S*.13;g.lineCap='round';g.beginPath();g.moveTo(S*.1,S*.65);g.bezierCurveTo(S*.37,S*.22,S*.61,S*.89,S*.93,S*.31);g.stroke();break; }
    case 'aegean': { g.fillStyle='#fff';g.fillRect(0,0,S,S);g.fillStyle=color(0,'#0b3d91');for(let k=0;k<4;k++)g.fillRect(0,S*(.16+k*.2),S,S*.1);break; }
    case 'condor': { g.fillStyle='#fff';g.fillRect(0,0,S,S);const cc=['#f3cb00','#111','#d71920','#0871a8'];cc.forEach((v,i)=>{g.fillStyle=v;g.beginPath();g.moveTo(S*(.12+i*.12),S);g.lineTo(S*(.54+i*.1),0);g.lineTo(S*(.62+i*.1),0);g.lineTo(S*(.2+i*.12),S);g.closePath();g.fill();});break; }
  }
}
function drawFinBrandMark(g, mark, color, S) {
  if (!mark) return; g.save(); g.fillStyle=color; g.strokeStyle=color; g.textAlign='center'; g.textBaseline='middle';
  const label=(value,y,size)=>{g.font='800 '+size+'px Arial';g.fillText(value,S*.5,y,S*.88);};
  switch(mark){
    case 'IGO': label('IndiGo',S*.84,44); break;
    case 'AIC': label('AIR INDIA',S*.84,34); break;
    case 'ETD': label('ETIHAD',S*.84,38); break;
    case 'ANZ': label('AIR NEW ZEALAND',S*.84,28); break;
    case 'RAM': label('ROYAL AIR MAROC',S*.84,28); break;
    case 'BEL': label('brussels airlines',S*.84,34); break;
    case 'VLG': label('vueling',S*.84,50); break;
    case 'BTI': label('airBaltic',S*.84,48); break;
    case 'ANA': label('ANA',S*.76,105); break;
    case 'JAL': label('JAL',S*.84,48); break;
    case 'DLH': break;
    case 'CPA': break; case 'QFA': break; case 'QTR': label('QATAR',S*.84,40); break;
    case 'UAE': label('Emirates',S*.8,58); break; case 'BAW': break;
    case 'SIA': break; case 'AFR': label('AIR FRANCE',S*.82,38); break; case 'KLM': break; // integrated into the crown artwork
    case 'THY': label('TURKISH',S*.84,36); break; case 'KAL': break; case 'UAL': label('UNITED',S*.85,40); break;
    case 'DAL': label('DELTA',S*.84,45); break; case 'RYR': label('Ryanair',S*.84,48); break;
    case 'SWA': label('southwest',S*.84,38); break; case 'EZY': label('easyJet',S*.82,62); break;
    case 'JBU': label('jetBlue',S*.82,58); break; case 'EIN': label('Aer Lingus',S*.84,38); break;
    case 'TAP': label('TAP',S*.82,72); break; case 'WZZ': label('WIZZ',S*.84,68); break;
    case 'ICE': label('ICELANDAIR',S*.84,32); break; case 'AEE': label('AEGEAN',S*.84,42); break;
    case 'CFG': label('CONDOR',S*.84,42); break; case 'NKS': label('spirit',S*.84,60); break;
    case 'FFT': label('frontier',S*.84,46); break; case 'ASA': label('Alaska',S*.84,52); break;
    case 'GLO': label('GOL',S*.84,68); break; case 'AZU': label('AZUL',S*.84,68); break;
    case 'AVA': label('avianca',S*.84,54); break; case 'AMX': label('AEROMEXICO',S*.84,34); break;
    case 'EVA': label('EVA AIR',S*.84,54); break; case 'CAL': label('CHINA AIRLINES',S*.84,32); break;
  } g.restore();
}

// Coordinates in the 1024-wide title atlas. Lettering reads left to right
// on both sides. Directional artwork stays at the nose end of the strip.
function drawCarrierTitle(g, liv, mirror) {
  if (liv.fin.signature === "klmwhite") {
    drawKlm(g, 173, 86, 326, 163, "#fff");
    g.fillStyle = "#fff"; g.font = "600 68px Arial, sans-serif";
    g.fillText("Royal Dutch Airlines", 682, 119, 654);
    return true;
  }
  if (liv.fin.signature === "british") {
    g.font = "500 96px Georgia, 'Times New Roman', serif";
    g.fillText("BRITISH AIRWAYS", mirror ? 640 : 384, 162, 744);
    g.save();
    if (!mirror) { g.translate(1024, 0); g.scale(-1, 1); }
    g.fillStyle = "#153873"; g.beginPath(); g.moveTo(42, 39);
    g.quadraticCurveTo(105, 86, 246, 124);
    g.bezierCurveTo(72, 144, -26, 115, 42, 39); g.fill();
    g.fillStyle = "#d71431"; g.beginPath(); g.moveTo(17, 82);
    g.bezierCurveTo(48, -12, 226, -3, 554, 36);
    g.bezierCurveTo(323, 49, 61, 32, 17, 82); g.fill();
    g.restore();
    return true;
  }
  if (liv.fin.style === "indigo") {
    drawIndigo(g, 512, 151, 968, 270, liv.nameColor);
    return true;
  }
  if (liv.fin.signature === "airindia-2023") {
    // Rounded arch and peaked crossbar repeat at each end of the title.
    g.save(); g.translate(9, 20); g.scale(1.05, 2.2);
    g.strokeStyle = liv.nameColor; g.lineWidth = 23;
    for (const x of [14, 810]) {
      g.beginPath(); g.moveTo(x, 96); g.quadraticCurveTo(x + 69, -68, x + 138, 96);
      g.moveTo(x + 19, 71); g.quadraticCurveTo(x + 69, 51, x + 119, 71); g.stroke();
    }
    for (const x of [183, 239, 428, 759]) g.fillRect(x, 9, 25, 86);
    g.beginPath(); g.moveTo(250, 20); g.lineTo(328, 20);
    g.bezierCurveTo(365, 20, 363, 58, 328, 58);
    g.lineTo(261, 58); g.moveTo(311, 58); g.lineTo(354, 90); g.stroke();
    g.beginPath(); g.moveTo(493, 95); g.lineTo(493, 20);
    g.bezierCurveTo(542, 20, 549, 82, 594, 82); g.lineTo(594, 9); g.stroke();
    g.beginPath(); g.moveTo(638, 84); g.lineTo(638, 20); g.lineTo(688, 20);
    g.bezierCurveTo(742, 20, 742, 84, 688, 84); g.closePath(); g.stroke();
    g.restore();
    return true;
  }
  return false;
}

function drawIndigo(g, x, y, width, height, ink) {
  g.save(); g.translate(x, y); g.scale(width / 400, height / 110);
  g.translate(-200, -55); g.strokeStyle = g.fillStyle = ink; g.lineWidth = 10;
  g.beginPath(); g.moveTo(7, 6); g.lineTo(7, 102);
  g.moveTo(28, 102); g.lineTo(28, 65); g.arc(56, 65, 28, Math.PI, 2 * Math.PI);
  g.lineTo(84, 102); g.moveTo(160, 6); g.lineTo(160, 70);
  g.arc(130, 70, 30, 0, Math.PI * 1.58);
  g.moveTo(184, 38); g.lineTo(184, 102); g.stroke();
  g.beginPath(); g.arc(184, 19, 6, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(253, 54, 46, -.7, -Math.PI * 2, true);
  g.lineTo(258, 54); g.stroke();
  g.beginPath(); g.arc(343, 70, 30, 0, Math.PI * 2); g.stroke();
  g.restore();
}

function titleTexture(liv, mirror = false) {
  const W2 = 1024, H = liv.title?.h || 176;
  const cv = document.createElement("canvas");
  cv.width = W2; cv.height = H;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, W2, H);
  g.fillStyle = liv.nameColor || "#222";
  const fontSize = liv.reg ? 70 : (liv.title?.size || 112);
  g.font = (liv.font || "700") + " " + fontSize + "px " + (liv.fontFamily || '"Inter", "Helvetica Neue", Arial, sans-serif');
  g.textBaseline = "middle";
  g.textAlign = "center";
  // Opposite fuselage sides are viewed along opposite axes. Only mirror
  // the -Z side so the word reads normally from outside on both sides.
  if (mirror) { g.translate(W2, 0); g.scale(-1, 1); }
  if (!liv.specialScheme && (drawCarrierTitle(g, liv, mirror) || fleetTitle(g, liv, mirror, H))) return titleMap(cv);
  const hasArabic = !!liv.nameArabic;
  const primarySize = liv.name === "Emirates" ? 148 : (hasArabic ? 116 : fontSize);
  g.font = (liv.font || "700") + " " + primarySize + "px " + (liv.fontFamily || '"Inter", "Helvetica Neue", Arial, sans-serif');
  let titleY = liv.arabicAbove ? H * 0.64 : (liv.tagline || hasArabic) ? H * 0.37 : H / 2 + 4;
  if (liv.nameAbove) {
    // a smaller first line, e.g. "AIR INDIA" over "express"
    const a = liv.nameAbove;
    const mainW = Math.min(W2 * 0.96, g.measureText(liv.name || "").width);
    g.save(); g.fillStyle = a.c; g.font = `${a.font || "800"} ${a.size || 40}px ${liv.fontFamily || '"Inter", "Helvetica Neue", Arial, sans-serif'}`;
    g.textAlign = "left"; g.fillText(a.t, W2 / 2 - mainW / 2 + 4, H * 0.18, W2 * .94); // lines up with the start of the main word
    g.restore();
    titleY = H * 0.62;
  }
  if (liv.nameParts) {
    // a name in more than one colour (FedEx: purple "Fed", orange "Ex")
    const widths = liv.nameParts.map((p) => g.measureText(p.t).width);
    const total = widths.reduce((a, b) => a + b, 0), k = Math.min(1, (W2 * 0.96) / total);
    g.save(); g.translate(W2 / 2, titleY); g.scale(k, 1); g.textAlign = "left";
    let x = -total / 2;
    liv.nameParts.forEach((p, i) => { g.fillStyle = p.c; g.fillText(p.t, x, 0); x += widths[i]; });
    g.restore();
  } else if (liv.fleetCode && !liv.specialScheme && !liv.nameAbove) {
    // Keep short titles such as LOT and ANA close to their intended width
    // regardless of the installed font. Limit stretching on narrow glyphs.
    const width = Math.max(1, g.measureText(liv.name).width);
    g.save(); g.translate(W2 / 2, titleY);
    g.scale(Math.min(2, W2 * .94 / width), 1);
    g.fillText(liv.name, 0, 0);
    g.restore();
  } else g.fillText(liv.name || "", W2 / 2, titleY, W2 * 0.96);
  if (hasArabic) {
    g.globalAlpha = 0.96; g.direction = "rtl"; g.font = '600 48px Arial, sans-serif';
    if (liv.arabicColor) g.fillStyle = liv.arabicColor;
    if (liv.title?.h >= 260) g.font = '600 64px Arial, sans-serif';
    g.fillText(liv.nameArabic, W2 / 2, liv.arabicAbove ? H * 0.2 : H * 0.79, W2 * 0.94);
    g.direction = "inherit";
  }
  if (liv.tagline) {
    g.globalAlpha = 0.9;
    if (liv.taglineColor) g.fillStyle = liv.taglineColor;
    g.font = (liv.taglineSize ? "500 " + liv.taglineSize + "px " : "600 30px ") + '"Inter", "Helvetica Neue", Arial, sans-serif';
    g.fillText(liv.tagline, W2 / 2, H * 0.82, W2 * 0.96);
  }
  return titleMap(cv);
}

function titleMap(cv) {
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function registrationTexture(reg, mirror = false) {
  const W = 512, H = 96;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, W, H);
  g.fillStyle = "#343a40";
  g.font = '600 48px "Inter", "Helvetica Neue", Arial, sans-serif';
  g.textBaseline = "middle";
  g.textAlign = "center";
  if (mirror) { g.translate(W, 0); g.scale(-1, 1); }
  g.fillText(String(reg || "").trim().toUpperCase(), W / 2, H / 2 + 2, W * 0.94);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function windowTexture(family = "standard") {
  // Eight high-contrast rounded cabin windows per repeat tile. The larger
  // source texture stays crisp when the model is close to the camera.
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 32;
  const g = cv.getContext("2d");
  const shape = family === "widebody" ? { w: 15.5, h: 21, r: 4.5 } :
    family === "regional" ? { w: 16, h: 19, r: 5.5 } :
    { w: 14, h: 22, r: 5 };
  g.clearRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < 8; i++) {
    const x = i * 32 + (32 - shape.w) / 2;
    const y = (32 - shape.h) / 2;
    g.fillStyle = "#101b25";
    g.beginPath(); g.roundRect(x, y, shape.w, shape.h, shape.r); g.fill();
    g.strokeStyle = "rgba(7,20,30,0.95)";
    g.lineWidth = 1.5;
    g.stroke();
    const glass = g.createLinearGradient(x + 2, 6, x + 12, 26);
    glass.addColorStop(0, "rgba(174,207,225,0.72)");
    glass.addColorStop(0.38, "rgba(71,111,139,0.5)");
    glass.addColorStop(1, "rgba(13,34,50,0.88)");
    g.fillStyle = glass;
    g.beginPath(); g.roundRect(x + 1.8, y + 1.5, shape.w - 3.6, shape.h - 3.5, Math.max(2, shape.r - 1.6)); g.fill();
    g.fillStyle = "rgba(226,241,248,0.52)";
    g.fillRect(x + 3, 8, 1.7, 8);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function doorTexture(spec) {
  // Door markings are unfilled outlines only. Keep the transparent canvas clean
  // and use a light, low-contrast stroke so no dark panel or black blot appears.
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 128;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, cv.width, cv.height);
  const drawDoor = (u, emergency = false) => {
    const x = u * cv.width, w = emergency ? 8 : 12, h = emergency ? 48 : 82, y = cv.height - h - 10;
    g.strokeStyle = "rgba(112,124,132,0.72)";
    g.lineWidth = emergency ? 1.05 : 1.3;
    g.lineJoin = "round";
    g.lineCap = "round";
    g.beginPath();
    g.roundRect(x - w / 2, y, w, h, [w / 2, w / 2, 1.5, 1.5]);
    g.stroke();
  };
  for (const u of (spec.doors || [0.06, 0.94])) drawDoor(u);
  for (const u of (spec.exits || [])) drawDoor(u, true);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
// A curved strip that sits just outside the fuselage, between two angles (0 = top),
// running from x0 to x1 along the body. Texture u runs along the body (tail -> nose).
function bodyStrip(f, x0, x1, a0, a1, side, lift) {
  const nx = 48, na = 8;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nx; i++) {
    const x = x0 + ((x1 - x0) * i) / nx;
    const r = f.at(x);
    for (let j = 0; j <= na; j++) {
      const a = a0 + ((a1 - a0) * j) / na;
      const ca = Math.cos(a), sa = Math.sin(a);
      // Bluebell bodies are faceted: follow the real skin, not an ellipse.
      const sk = f.hull ? f.hull(x, a) : 0;
      const y = r.cy + (sk || (ca >= 0 ? r.rTop : r.rBot)) * ca * (1 + lift);
      const z = side * (sk || r.rz) * sa * (1 + lift);
      pos.push(x, y, z);
      uv.push(i / nx, 1 - j / na);
    }
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < na; j++) {
    const a = i * (na + 1) + j, b = a + na + 1;
    if (side > 0) idx.push(a, a + 1, b, b, a + 1, b + 1);
    else idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// --------------------------------------------------------------------------
// Helicopter
// --------------------------------------------------------------------------
function buildHeli(liv, spec) {
  const L = spec.L, bodyL = spec.bodyL, bodyW = spec.bodyW, bodyH = spec.bodyH;
  const rotorD = spec.rotorD, rotorBlades = spec.rotorBlades;
  const body = new THREE.SphereGeometry(1, 20, 14);
  body.scale(bodyL / 2, bodyH / 2, bodyW / 2);
  body.translate(spec.bodyX || 0, bodyH * 0.58, 0);
  const boomStart = -bodyL * 0.42;
  const tailX = -L / 2 + 0.55;
  const boomL = Math.max(spec.boomL || 0, boomStart - tailX);
  const boom = new THREE.CylinderGeometry(spec.boomTip || 0.12, spec.boomRoot || 0.28, boomL, 12);
  boom.rotateZ(Math.PI / 2);
  boom.translate((boomStart + tailX) / 2, bodyH * 0.66, 0);
  const fin = slab(new THREE.Vector3(tailX - 0.25, bodyH * 0.66, 0), new THREE.Vector3(tailX - 0.1, bodyH * 1.35, 0), new THREE.Vector3(tailX + 0.75, bodyH * 1.35, 0), new THREE.Vector3(tailX + 0.7, bodyH * 0.66, 0), 0.16, 0.12);
  const mastY = bodyH * 1.38;
  const mast = new THREE.CylinderGeometry(0.16, 0.22, 0.75, 10);
  mast.translate(spec.bodyX || 0, mastY - 0.25, 0);
  const skidZ = bodyW * 0.72, skidL = bodyL * 0.88;
  const skid = (z) => { const g = new THREE.CylinderGeometry(0.075, 0.075, skidL, 8); g.rotateZ(Math.PI / 2); g.translate(0, 0.08, z); return g; };
  const strut = (x, z) => { const g = new THREE.BoxGeometry(0.11, bodyH * 0.55, 0.11); g.translate(x, bodyH * 0.25, z); return g; };
  const top = liv.belly !== W ? liv.belly : liv.fin.c[0] || "#c8102e";
  const geo = mergeGeometries([colorize(clean(body), top), colorize(clean(boom), top), colorize(clean(fin), top), colorize(clean(mast), "#555"),
    ...[-1, 1].map((s) => colorize(clean(skid(s * skidZ)), "#444")),
    ...[-1, 1].flatMap((s) => [-bodyL * 0.25, bodyL * 0.25].map((x) => colorize(clean(strut(x, s * skidZ)), "#444")))]);
  const glass = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2.1);
  glass.scale(bodyL * 0.27, bodyH * 0.48, bodyW * 0.42);
  glass.translate(bodyL * 0.28, bodyH * 0.82, 0);
  const g2 = mergeGeometries([geo, colorize(clean(glass), "#1f252b")]);
  const rotorParts = [];
  for (let i = 0; i < rotorBlades; i++) {
    const blade = new THREE.BoxGeometry(rotorD * 0.49, 0.085, spec.bladeWidth || 0.28);
    blade.translate(rotorD * 0.245, 0, 0);
    blade.rotateY((Math.PI * 2 * i) / rotorBlades);
    rotorParts.push(blade);
  }
  const rotor = mergeGeometries(rotorParts);
  rotor.translate(spec.bodyX || 0, mastY + 0.22, 0);
  const tailRotor = new THREE.CylinderGeometry(spec.tailRotorR || 0.07, spec.tailRotorR || 0.07, spec.tailRotorD || 1.45, 10);
  tailRotor.rotateZ(Math.PI / 2);
  tailRotor.translate(tailX - 0.12, bodyH * 0.8, spec.tailRotorOffset || 0.32);
  return { geo: g2, rotor, tailRotor, L, span: rotorD, top: mastY + 0.5 };
}

// --------------------------------------------------------------------------
// Public: build (and cache) a model for an aircraft
// --------------------------------------------------------------------------
// --------------------------------------------------------------------------
// Blender-built models (tools/blender/build_*.py -> public/models/<TYPE>.json/.bin)
// When a type has one, its fuselage, wings, sharklets, flap-track fairings,
// nacelles and pylons come from Blender; the fin, stabiliser, gear, flight
// controls, lights, windows, doors and titles are still built here, laid on the
// Blender body through its exported cross-section table.
// --------------------------------------------------------------------------
const MODELS = new Map();          // type -> decoded model
const MODEL_LOADS = new Map();     // type -> Promise
let MODEL_INDEX = null;            // Set of types that have a model
const modelListeners = new Set();
export function onAircraftModel(fn) { modelListeners.add(fn); return () => modelListeners.delete(fn); }
export function hasAircraftModel(type) { return MODELS.has(String(type || "").trim().toUpperCase()); }

function decodeModel(meta, buf) {
  const parts = meta.parts.map((p) => {
    const g = new THREE.BufferGeometry();
    const pos = meta.version >= 2
      ? Float32Array.from(new Int16Array(buf, p.position, p.count * 3), (v) => v * meta.scale)
      : new Float32Array(buf, p.position, p.count * 3).slice();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(Float32Array.from(new Int8Array(buf, p.normal, p.count * 3), (v) => v / 127), 3));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, p.index, p.indices).slice(), 1));
    return { role: p.role, geo: g.toNonIndexed() };
  });
  return { meta, parts, roles: new Set(parts.map((p) => p.role)) };
}

// Start loading one type's model (no-op if there is none or it is loading).
export function requestAircraftModel(type) {
  type = String(type || "").trim().toUpperCase();
  if (!MODEL_INDEX || !MODEL_INDEX.has(type) || MODELS.has(type)) return Promise.resolve(MODELS.has(type));
  if (MODEL_LOADS.has(type)) return MODEL_LOADS.get(type);
  const job = Promise.all([
    fetch(`/models/${type}.json`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch(`/models/${type}.bin`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }),
  ]).then(([meta, buf]) => {
    MODELS.set(type, decodeModel(meta, buf));
    for (const k of [...cache.keys()]) if (k.startsWith(type + "|")) cache.delete(k);
    for (const fn of modelListeners) { try { fn(type); } catch (e) { console.warn(e); } }
    return true;
  }).catch((e) => { console.warn(`No Blender model for ${type}; using the built-in shape.`, e); MODEL_INDEX.delete(type); return false; });
  MODEL_LOADS.set(type, job);
  return job;
}

// Read the list of Blender-built types, and load the most common ones up front.
export async function loadAircraftModels(preload = ["A20N", "A21N", "A320", "A321", "B738", "B38M", "AT76"]) {
  try {
    const idx = await fetch("/models/index.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    MODEL_INDEX = new Set(idx.types);
  } catch (e) {
    console.warn("Aircraft models unavailable; using built-in shapes.", e);
    MODEL_INDEX = new Set();
    return;
  }
  await Promise.all(preload.map(requestAircraftModel));
}

// The site's fuselage frame, reading the cross-section from a model's profile table.
function profileFrame(meta) {
  const rows = meta.profile;
  const x0 = rows[0][0], x1 = rows[rows.length - 1][0];
  const at = (x) => {
    const t = Math.max(0, Math.min(rows.length - 1.0001, ((x - x0) / (x1 - x0)) * (rows.length - 1)));
    const i = Math.floor(t), k = t - i, a = rows[i], b = rows[i + 1];
    const m = (j) => a[j] + (b[j] - a[j]) * k;
    return { cy: m(1), rTop: m(2), rBot: m(3), rz: m(4) };
  };
  return { L: meta.L, R: meta.R, noseLen: meta.noseLen, tailLen: meta.tailLen, xNose: meta.xNose, xTail: meta.xTail, at, model: true, wing: meta.wing || null, engines: meta.engines || null, skin: meta.sect ? skinAt(meta.sect) : null, hull: meta.hull ? skinAt(meta.hull) : null };
}

// Distance from the axis to the real (faceted) skin of a Bluebell nose, by station and angle.
function skinAt(sect) {
  const rows = sect.rows, n = rows.length - 1, m = rows[0].length;
  return (x, a) => {
    const t = Math.max(0, Math.min(n - 0.0001, ((x - sect.x0) / (sect.x1 - sect.x0)) * n));
    const i = Math.floor(t), k = t - i;
    const u = (((a / (Math.PI * 2)) % 1 + 1) % 1) * m;
    const j = Math.floor(u) % m, j2 = (j + 1) % m, q = u - Math.floor(u);
    const r = (row) => row[j] + (row[j2] - row[j]) * q;
    return r(rows[i]) + (r(rows[i + 1]) - r(rows[i])) * k;
  };
}

function modelParts(model, role) {
  return model.parts.filter((p) => p.role === role).map((p) => p.geo.clone());
}

const cache = new Map();
const matCache = new Map();
const bodyMat = softenHighlights(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 }));
let aircraftEnv = null;
let envLevel = 0.36;
// A soft sky/ground reflection for aircraft paint, so bodies get a gentle sheen
// instead of looking flat. Built once from a tiny gradient scene.
export function setAircraftEnvironment(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const sc = new THREE.Scene();
  const g = new THREE.SphereGeometry(10, 32, 16);
  const col = [], p = g.attributes.position, c = new THREE.Color();
  const sky = new THREE.Color(0xeef3f8), hor = new THREE.Color(0xf4ece0), gnd = new THREE.Color(0x8d8a82);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 10;
    if (y > 0) c.copy(hor).lerp(sky, Math.min(1, y * 1.6)); else c.copy(hor).lerp(gnd, Math.min(1, -y * 4));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  sc.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  aircraftEnv = pm.fromScene(sc, 0.04).texture;
  pm.dispose();
  bodyMat.envMap = aircraftEnv; bodyMat.envMapIntensity = envLevel; bodyMat.needsUpdate = true;
  for (const [k, m] of matCache) if (k.startsWith("paint")) { m.envMap = aircraftEnv; m.envMapIntensity = envLevel; m.needsUpdate = true; }
}
export function setAircraftNight(night) {
  setNightLighting(night);
  for (const m of matCache.values()) if (m.userData.cabin) m.emissiveIntensity = night ? 1.15 : 0;
  envLevel = night ? 0.17 : 0.36; // floodlit at night
  bodyMat.envMapIntensity = envLevel;
  for (const [k, m] of matCache) if (k.startsWith("paint")) m.envMapIntensity = envLevel;
}
const rotorMat = new THREE.MeshLambertMaterial({ color: 0x33373c });
const lightGeometry = new THREE.SphereGeometry(1, 10, 8);
let winTex = null;

function liveryKey(liv) { return JSON.stringify(liv); }

// Cut every triangle of a non-indexed geometry along planes, so paint edges
// can fall exactly on them (positions and normals are interpolated). A plane
// is [a, b, v]: the line a*x + b*y = v seen from the side.
function slicePlanes(geo, planes) {
  let P = Array.from(geo.attributes.position.array), N = Array.from(geo.attributes.normal.array);
  for (const [pa, pb, v] of planes) {
    const oP = [], oN = [];
    for (let t = 0; t < P.length; t += 9) {
      const vs = [0, 1, 2].map((k) => ({ p: P.slice(t + k * 3, t + k * 3 + 3), n: N.slice(t + k * 3, t + k * 3 + 3) }));
      const d = vs.map((q) => pa * q.p[0] + pb * q.p[1] - v);
      if (d.every((x) => x >= 0) || d.every((x) => x <= 0)) { for (const q of vs) { oP.push(...q.p); oN.push(...q.n); } continue; }
      // the lone vertex is the one on the other side from the two others
      const s0 = Math.sign(d[0]), s1 = Math.sign(d[1]), s2 = Math.sign(d[2]);
      const lone = s0 !== s1 && s0 !== s2 ? 0 : s1 !== s0 && s1 !== s2 ? 1 : 2;
      const a = vs[lone], b = vs[(lone + 1) % 3], c = vs[(lone + 2) % 3];
      const da = d[lone], db = d[(lone + 1) % 3], dc = d[(lone + 2) % 3];
      const mix = (u, w, k) => ({ p: u.p.map((x, i) => x + (w.p[i] - x) * k), n: u.n.map((x, i) => x + (w.n[i] - x) * k) });
      const ab = mix(a, b, da / (da - db)), ac = mix(a, c, da / (da - dc));
      for (const tri of [[a, ab, ac], [ab, b, c], [ab, c, ac]]) for (const q of tri) { oP.push(...q.p); oN.push(...q.n); }
    }
    P = oP; N = oN;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  return g;
}

// Paint a Blender fuselage with the livery. The body is first cut along the
// livery's own edges (belly line, cheatlines and where they start and stop),
// then each triangle takes the colour at its middle, so the edges are crisp
// whatever the model's mesh looks like.
// The source models leave the top of the tail cone open where their own (wider)
// fin used to sit. Our fin is slimmer, so that slot shows from above. This strip
// lines the crown of the tail cone just inside the skin, closing the gap without
// touching the rest of the body.
function crownCap(meta, f) {
  const xa = meta.profile[0][0] + 0.05, xb = (meta.xTail ?? xa + meta.L * 0.27) + 3.5;
  const nx = Math.max(8, Math.round((xb - xa) / 0.25)), na = 10, A = 0.75, k = 0.985;
  const pos = [], idx = [];
  for (let i = 0; i <= nx; i++) {
    const x = xa + (xb - xa) * i / nx, r = f.at(x);
    for (let j = 0; j <= na; j++) {
      const a = -A + 2 * A * j / na;
      pos.push(x, r.cy + r.rTop * Math.cos(a) * k, r.rz * Math.sin(a) * k);
    }
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < na; j++) {
    const q = i * (na + 1) + j, w = q + na + 1;
    idx.push(q, q + 1, w, q + 1, w + 1, w);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

// Frame, rounded body and engine positions for a loaded model, worked out once per type.
const frameCache = new Map();
function modelFrame(model) {
  const key = model.meta.type;
  if (frameCache.has(key)) return frameCache.get(key);
  const f = profileFrame(model.meta);
  const wingPositions = model.parts.filter((p) => p.role === "wing").map((p) => p.geo.attributes.position.array);
  f.wingTips = { [-1]: measuredWingTip(wingPositions, -1), [1]: measuredWingTip(wingPositions, 1) };
  f.hasWinglet = model.roles.has("winglet");
  const body = modelParts(model, "body");
  f.bodyGeo = f.hull ? refineSkin(refineSkin(mergeGeometries(body)), 30, 0.004) : mergeGeometries(body);
  if (f.hull) {
    fairNose(f.bodyGeo, f, measureSkin(f.bodyGeo, f));
    const skin = measureSkin(f.bodyGeo, f), old = f.skin;
    f.hull = skin;
    if (old) f.skin = (x, a) => skin(x, a) || old(x, a);
  }
  f.intakes = model.roles.has("propspinner") || !model.roles.has("nacelle") ? [] : findIntakes(modelParts(model, "nacelle"));
  frameCache.set(key, f);
  return f;
}

const bodyPaintCache = new Map();
function modelFuselage(model, liv) {
  // The livery is painted into an image (length x height, seen from the side) and
  // wrapped onto the body, so paint edges stay smooth whatever the model's facets.
  const f = modelFrame(model);
  const key = `${model.meta.type}`;
  let geo = bodyPaintCache.get(key);
  let y0 = -1.7, y1 = 1.2;
  for (const r of model.meta.profile) y1 = Math.max(y1, (r[1] + r[2]) / f.R + 0.1), y0 = Math.min(y0, (r[1] - r[3]) / f.R - 0.1);
  if (!geo) {
    const geos = [f.bodyGeo, crownCap(model.meta, f)];
    geo = mergeGeometries(geos);
    const p = geo.attributes.position.array, n = p.length / 3, uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      uv[i * 2] = (p[i * 3] + f.L / 2) / f.L;
      uv[i * 2 + 1] = (p[i * 3 + 1] / f.R - y0) / (y1 - y0);
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    bodyPaintCache.set(key, geo);
  }
  return { geo, frame: f, paint: { y0, y1 } };
}

const paintRgb = new Map();
const SMALL_SCREEN = typeof matchMedia === "function" && matchMedia("(max-width: 760px)").matches;
function liveryImage(liv, f, y0, y1, decals) {
  const W2 = Math.max(512, Math.min(2048, Math.round(f.L * 48))), H2 = SMALL_SCREEN ? 384 : 512;
  const cv = document.createElement("canvas");
  cv.width = W2; cv.height = H2;
  const ctx = cv.getContext("2d");
  const img = ctx.createImageData(W2, H2);
  const c = new THREE.Color();
  const rgb = (hex) => {
    let v = paintRgb.get(hex);
    if (!v) { c.set(hex); c.convertLinearToSRGB(); v = [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)]; paintRgb.set(hex, v); }
    return v;
  };
  const paintAt = (i, j) => paintFuselage(liv, i / W2, y1 - (j / H2) * (y1 - y0), 0, f, (i / W2) * f.L - f.L / 2);   // row 0 = top of the plane
  // look at every second pixel first; only cells on a paint edge need the fine work
  const CW = Math.ceil(W2 / 2), CH = H2 / 2, grid = new Array(CW * CH);
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) grid[j * CW + i] = paintAt(i * 2 + 1, j * 2 + 1);
  const dot = (x, y, r, g2, b) => { if (x < W2) { const o = (y * W2 + x) * 4; img.data[o] = r; img.data[o + 1] = g2; img.data[o + 2] = b; img.data[o + 3] = 255; } };
  for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) {
    const k = j * CW + i, me = grid[k];
    const edge = (i && grid[k - 1] !== me) || (i < CW - 1 && grid[k + 1] !== me) || (j && grid[k - CW] !== me) || (j < CH - 1 && grid[k + CW] !== me);
    for (let q = 0; q < 4; q++) {
      const x = i * 2 + (q & 1), y = j * 2 + (q >> 1);
      if (!edge) { const v = rgb(me); dot(x, y, v[0], v[1], v[2]); continue; }
      // average a few samples so slanted stripes stay smooth
      let r = 0, g2 = 0, b = 0;
      for (let n = 0; n < 9; n++) { const v = rgb(paintAt(x + ((n % 3) + 0.5) / 3, y + (Math.floor(n / 3) + 0.5) / 3)); r += v[0]; g2 += v[1]; b += v[2]; }
      dot(x, y, Math.round(r / 9), Math.round(g2 / 9), Math.round(b / 9));
    }
  }
  ctx.putImageData(img, 0, 0);
  const panes = [];
  if (decals) {
    // body position (x along the plane, a = angle round from the top) -> image pixel
    const px = (x) => ((x + f.L / 2) / f.L) * W2;
    const py = (x, a) => {
      const r = f.at(x), sk = f.hull ? f.hull(x, a) : 0;
      const y = r.cy + (sk || (Math.cos(a) >= 0 ? r.rTop : r.rBot)) * Math.cos(a);
      return ((y1 - y / f.R) / (y1 - y0)) * H2;
    };
    const ppm = W2 / f.L, small = Math.min(1, f.R / 1.9);
    const yAt = (x, a) => y1 * f.R - (py(x, a) / H2) * (y1 - y0) * f.R, toPy = (y) => ((y1 - y / f.R) / (y1 - y0)) * H2;
    // faint joins between the fuselage sections
    ctx.strokeStyle = "rgba(70,82,94,0.13)"; ctx.lineWidth = Math.max(1, ppm * 0.03);
    for (let x = f.xTail + f.L * 0.04; x < f.xNose; x += f.L / 9) { ctx.beginPath(); ctx.moveTo(px(x), 0); ctx.lineTo(px(x), H2); ctx.stroke(); }
    const d = decals.doors, len = d.x1 - d.x0, wide = (f.R > 2.3 ? 0.53 : 0.43) * small;
    const cut = [...d.at.map((u) => ({ x: d.x0 + u * len, hw: wide })), ...d.exits.map((u) => ({ x: d.x0 + u * len, hw: 0.27 * small, exit: true }))];
    const pane = (x, hw, yc, hh) => {
      const l = px(x - hw), w = Math.max(1, hw * 2 * ppm), t = toPy(yc + hh), h = Math.max(1, toPy(yc - hh) - t), r = Math.min(w, h) * 0.45;
      ctx.fillStyle = "rgba(120,130,140,0.45)"; ctx.beginPath(); ctx.roundRect(l - 1, t - 1.5, w + 2, h + 3, r + 1); ctx.fill();
      panes.push([l,t,w,h,r]);
      ctx.fillStyle = "#1f2a34"; ctx.beginPath(); ctx.roundRect(l, t, w, h, r); ctx.fill();
    };
    decals.rows.forEach((row, ri) => {
      const n = Math.floor((row.x1 - row.x0) / row.pitch), mid = (row.a0 + row.a1) / 2, half = (row.a1 - row.a0) * 0.62;
      for (let k = 0; k < n; k++) {
        const x = row.x0 + (k + 0.5) * row.pitch, hw = row.pitch * 0.14;
        if (x + hw > (decals.clearFrom ?? Infinity)) continue;
        if (ri === 0 && cut.some((c) => Math.abs(x - c.x) < c.hw + hw + (c.exit ? -0.1 : 0.08))) continue;
        const t = yAt(x, mid - half), b = yAt(x, mid + half);
        pane(x, hw, (t + b) / 2, (t - b) / 2);
      }
    });
    // doors: a rounded outline from the cabin floor to head height, with its own small window
    const row0 = decals.rows[0], mid = row0 ? (row0.a0 + row0.a1) / 2 : 1.29;
    for (const c of cut) {
      const yc = yAt(c.x, mid), up = (c.exit ? 0.48 : 0.72) * small, dn = (c.exit ? 0.5 : 1.08) * small;
      const l = px(c.x - c.hw), w = c.hw * 2 * ppm, t = toPy(yc + up), h = toPy(yc - dn) - t;
      ctx.strokeStyle = "rgba(96,108,118,0.6)"; ctx.lineWidth = Math.max(1.1, ppm * 0.035);
      ctx.beginPath(); ctx.roundRect(l, t, w, h, w * 0.24); ctx.stroke();
      if (row0) pane(c.x, row0.pitch * (c.exit ? 0.14 : 0.11), yc, (c.exit ? 0.17 : 0.14) * small);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.userData.panes = panes;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Everything else from the model, in the colours the built-in parts use.
function modelSkin(model, liv, f, intakes) {
  const engCol = liv.engine || "#e4e6e8";
  const colours = {
    wing: "#d6d9dd", canoe: "#c9ced3", winglet: liv.winglet || liv.fin.c[0],
    nacelle: engCol, pylon: engCol === W ? "#e4e6e8" : "#d6d9dd", lip: "#c5cbd0", intake: "#1c2024",
    core: "#9aa1a8", exhaust: "#20252a", plug: "#626b73", spinner: "#89939b",
    propspinner: liv.engine && liv.engine !== W ? liv.engine : "#cfd3d7",
  };
  const out = [];
  for (const [role, col] of Object.entries(colours)) {
    if (role === "wing") continue;                       // drawn separately with its own panel lines
    for (let g of modelParts(model, role)) {
      if (intakes.length) g = clearIntakes(g, intakes);
      if (!g.attributes.position.count) continue;
      if (f.hull && role === "nacelle") g = refineSkin(g);
      g = colorize(g, role === "intake" && intakes.length ? colours.lip : col);
      g.userData.role = role;
      out.push(g);
    }
  }
  for (const e of intakes) for (const [g, col] of intakeParts(e)) { const q = colorize(clean(g), col); q.userData.role = "intake"; out.push(q); }
  // Preserve authored tail cones. Locate missing ones at the rear of each
  // nacelle, including models with both engines in a single mesh.
  if (!model.roles.has("plug")) for (const e of intakes) {
    let rear = Infinity;
    for (const {role,geo} of model.parts) {
      if (role !== "nacelle" && role !== "exhaust") continue;
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (Math.hypot(p.getY(i)-e.y, p.getZ(i)-e.z) < 1.5*e.R)
          rear = Math.min(rear,p.getX(i));
      }
    }
    if (Number.isFinite(rear)) out.push(exhaustPlug(rear,e.y,e.z,e.R));
  }
  return out;
}

const wingShapes = new Map();
function wingShape(model, f) {
  const key = model.meta.type;
  if (!wingShapes.has(key)) { const g = mergeGeometries(modelParts(model, "wing").map((q) => clean(q))); wingShapes.set(key, f.hull ? refineSkin(g, 62) : g); }
  return wingShapes.get(key).clone();
}
const wingPictures = new Map();
function wingPicture(type, geo, R) {
  const hit = wingPictures.get(type);
  if (hit) { geo.setAttribute("uv", hit.uv); return hit.tex; }
  const tex = wingSkin(geo, R);
  wingPictures.set(type, { tex, uv: geo.attributes.uv });
  return tex;
}

function template(spec, liv, typeKey) {
  const model = spec.heli ? null : MODELS.get(typeKey);
  if (!model && !spec.heli) requestAircraftModel(typeKey);
  const key = `${typeKey}|${model ? "m" : "p"}|${liveryKey(liv)}`;
  if (cache.has(key)) return cache.get(key);
  let t;
  if (spec.heli) {
    const h = buildHeli(liv, spec);
    t = { heli: true, body: h.geo, rotor: h.rotor, tailRotor: h.tailRotor, L: h.L, span: h.span, top: h.top };
  } else {
    const { geo: fus, frame: f, paint } = model ? modelFuselage(model, liv) : buildFuselage(spec, liv);
    const w = wingGeometry(spec, f, liv);
    const fin = finGeometry(spec, f);
    const stab = stabGeometry(spec, f, fin);
    const intakes = f.model && (spec.engPos === "wing" || spec.engPos === "rear") ? f.intakes : [];
    const eng = engines(spec, f, w, liv);
    if (intakes.length) {
      eng.fanRotors = intakes.map((e) => ({ x: e.x - e.R * 0.5, y: e.y, z: e.z, radius: e.R, blades: e.R > 1.2 ? 20 : 18, deep: true }));
      eng.reverserPoints = intakes.map((e) => ({ x: e.x - e.L * 0.58, y: e.y, z: e.z, radius: e.R, length: e.L }));
    }
    const tag = (list, role) => list.map((g) => { g.userData.role ||= role; return g; });
    const bits = model
      ? [...modelSkin(model, liv, f, intakes), ...(model.roles.has("winglet") ? [] : tag(w.tipParts, "winglet")), ...(model.roles.has("nacelle") ? [] : tag(eng.parts, "nacelle")), ...tag(stab, "tail")]
      : [...tag([fus], "hull"), ...tag(w.parts, "wing"), ...tag(stab, "tail"), ...tag(eng.parts, "nacelle")];
    const body = mergeGeometries(bits);
    // which stretch of the merged shape is which part, for the cut-open view
    const ranges = bits.map((g) => ({ role: g.userData.role, count: g.attributes.position.count }));
    // lift the whole aircraft so the wheels touch y = 0
    const lowest = f.engines && spec.engPos === "wing" ? Math.min(-f.R, ...f.engines.map((e) => e.y - e.R))
      : spec.engPos === "wing" ? Math.min(-f.R, w.y0 - spec.engR * 2.2) : -f.R;
    const lift = -lowest + Math.max(0.4, f.R * 0.35);
    body.translate(0, lift, 0);
    fin.geo.translate(0, lift, 0);
    const wingBody = model ? wingShape(model, f) : null;
    const wingTex = wingBody ? wingPicture(typeKey, wingBody, f.R) : null;
    wingBody?.translate(0, lift, 0);
    const paintBody = paint ? fus.clone().translate(0, lift, 0) : null;
    const gear = buildLandingGear(spec, f, w, lift - f.R, typeKey);
    const flightControls = buildFlightControls(spec, w, lift, wingBody, body, ranges, typeKey);
    // titles & windows along the body
    const x0 = f.xTail + f.L * 0.02, x1 = f.xNose - f.L * 0.02;
    // liv.title { fromNose, len, a0, a1 } places a large title (fractions of length; a0/a1 run round the body)
    const T = ["KLM:classic", "BAW:world-tail", "DLH:retro"].includes(liv.specialScheme) ? {} : liv.title || {};
    const nameLen = T.len ? f.L * T.len : Math.min((x1 - x0) * 0.66, f.R * 2 * (liv.name || "").length * 0.45 + 2.6);
    let nx1 = f.xNose - f.L * (T.fromNose ?? 0.06);
    if (spec.hump && spec.hump !== 1) nx1 = Math.min(nx1, f.L / 2 - f.L * spec.hump - f.L * 0.015); // keep titles off the 747 upper deck
    const nx0 = nx1 - nameLen;
    const strips = [];
    if (liv.name) for (const side of [1, -1]) {
      const g = bodyStrip(f, nx0, nx1, T.a0 ?? 0.42, T.a1 ?? 1.12, side, 0.012);
      g.translate(0, lift, 0);
      strips.push({ geo: g, side });
    }
    const winStrips = [];
    const doorStrips = [];
    const regStrips = [];
    const cabinStart = x0 + f.L * 0.02;
    const cabinEnd = f.xNose - f.noseLen * 0.15;
    for (const side of [1, -1]) {
      // Registration marks sit on the aft fuselage, behind the cabin title.
      // Geometry is shared by all aircraft; the live registration is a small
      // per-model texture so it does not multiply the cached aircraft templates.
      if (!liv.reg) {
        const regStart = f.xTail + f.L * 0.02;
        const regEnd = Math.min(f.xTail + f.L * 0.18, f.xNose - f.L * 0.04);
        if (regEnd > regStart) {
          const reg = bodyStrip(f, regStart, regEnd, 0.42, 1.12, side, 0.013);
          reg.translate(0, lift, 0);
          regStrips.push({ geo: reg, side });
        }
      }
      const doors = bodyStrip(f, cabinStart, cabinEnd, 0.72, 1.5, side, 0.014);
      doors.translate(0, lift, 0); doorStrips.push({ geo: doors, side });
      // Freighters have no continuous passenger window rows. Keep cockpit glazing,
      // registration and service doors without inventing passenger cabins.
      if (!(liv.freighter || /^(A21F|B77F|B763F|B744F|B748F)$/.test(typeKey))) {
      const lower = bodyStrip(f, cabinStart, cabinEnd, 1.2, 1.38, side, 0.01);
      lower.translate(0, lift, 0);
      winStrips.push({ geo: lower, len: cabinEnd - cabinStart, pitch: spec.windowPitch || 0.86 });
      if (spec.upperDeck) {
        const upperStart = Math.max(cabinStart, f.L / 2 - f.L * spec.upperDeck);
        const upper = bodyStrip(f, upperStart, cabinEnd, 0.5, 0.72, side, 0.01);
        upper.translate(0, lift, 0);
        winStrips.push({ geo: upper, len: cabinEnd - upperStart, pitch: spec.windowPitch || 0.9 });
      }
      }
    }
    // Model-based planes get their windows and door outlines painted into the livery
    // image, so they sit flush with the skin instead of floating on separate strips.
    let paintTex = null;
    if (paint) {
      const freighter = liv.freighter || /^(A21F|B77F|B763F|B744F|B748F)$/.test(typeKey);
      const rows = freighter ? [] : [{ x0: cabinStart, x1: cabinEnd, a0: 1.2, a1: 1.38, pitch: spec.windowPitch || 0.86 }];
      if (spec.upperDeck && !freighter) rows.push({ x0: Math.max(cabinStart, f.L / 2 - f.L * spec.upperDeck), x1: cabinEnd, a0: 0.5, a1: 0.72, pitch: spec.windowPitch || 0.9 });
      paintTex = liveryImage(liv, f, paint.y0, paint.y1, { rows, doors: { x0: cabinStart, x1: cabinEnd, a0: 0.72, a1: 1.5, at: spec.doors || [0.06, 0.94], exits: spec.exits || [] }, clearFrom: cockpitFor(typeKey) ? f.L / 2 - (Math.max(...cockpitFor(typeKey).rear) + 0.1) * f.R * 2 : Infinity });
      winStrips.length = 0;
      doorStrips.length = 0;
    }
    const cockpit = cockpitGeometry(spec, f, typeKey);
    cockpit.translate(0, lift, 0);
    // turboprops have their own fold-down airstair (the ATR's is in the rear door)
    const builtIn = spec.engPos === "prop";
    const fwdDoor = builtIn && /^AT[47]/.test(typeKey || "") ? Math.min(...(spec.doors || [0.06, 0.94])) : Math.max(...(spec.doors || [0.06, 0.94]));
    const dx = cabinStart + fwdDoor * (cabinEnd - cabinStart), dAt = f.at(dx);
    const stairDoor = { x: dx, y: lift + dAt.cy + Math.cos(1.5) * dAt.rz, z: -(dAt.rz + 0.15), builtIn };
    // the doors a jet bridge can use, front to back
    const doors = (spec.doors || [0.06, 0.94]).map((k) => cabinStart + k * (cabinEnd - cabinStart)).sort((a, b) => b - a)
      .map((x) => { const at = f.at(x); return { x, y: lift + at.cy + Math.cos(1.5) * at.rz, r: at.rz }; });
    t = { ranges, frame: f, lift, stairDoor, doors, body, wingBody, wingTex, paintBody, paintTex, fin: fin.geo, gear, flightControls, fanRotors: eng.fanRotors.map((q) => ({ ...q, y: q.y + lift })), reverserPoints: eng.reverserPoints.map((q) => ({ ...q, y: q.y + lift })), strips, winStrips, doorStrips, regStrips, cockpit, props: eng.props.map((p) => ({ ...p, y: p.y + lift })), wingTipLights: w.navTips.sort((a, b) => a.z - b.z).map((p) => ({ ...p, y: p.y + lift })), beaconPoints: [{ x: -f.L * 0.12, y: lift + f.R * 0.94, z: 0 }, { x: -f.L * 0.12, y: lift - f.R * 0.94, z: 0 }], landingLightPoints: [{ x: w.xLE - 0.35, y: w.y0 + lift + 0.14, z: -(w.z0 + f.R * 0.6) }, { x: w.xLE - 0.35, y: w.y0 + lift + 0.14, z: (w.z0 + f.R * 0.6) }], L: f.L, span: spec.span, top: fin.yRoot + fin.h + lift, R: f.R };
  }
  cache.set(key, t);
  return t;
}

// Aircraft paint uses a thin glossy clear coat over a less reflective base. Shared
// cached materials keep apron draw calls and GPU memory bounded.
function aircraftPaint(map, surface = "fuselage") {
  const wing = surface === "wing", fin = surface === "fin";
  return softenHighlights(new THREE.MeshPhysicalMaterial({
    map, roughness: wing ? 0.49 : fin ? 0.39 : 0.32,
    metalness: wing ? 0.18 : 0.035,
    clearcoat: wing ? 0.22 : 0.58,
    clearcoatRoughness: wing ? 0.34 : 0.21,
    envMap: aircraftEnv, envMapIntensity: envLevel,
  }));
}

function material(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}

export function buildAircraft(ac, airline, displayPaint = null) {
  const typeCode = typeOf(ac.t);
  let aircraft = typeCode === ac.t ? ac : { ...ac, t: typeCode };
  const spec = specFor(aircraft);
  // Qatar's freighters fly as QR 8xxx and carry "Qatar Cargo" titles
  const cargoQatar = airline?.code === "QTR" && /^QTR8\d{3}/.test(String(aircraft.flight || "").trim());
  if (cargoQatar && !aircraft.liveryVariant) aircraft = { ...aircraft, liveryVariant: "cargo" };
  const liv = displayPaint || liveryFor(airline, aircraft.r, aircraft.liveryVariant || null);
  const typeKey = spec.heli ? `HELI:${typeCode || aircraft.category || "unknown"}` : (TYPE_SPECS[typeCode] ? typeCode : "cat" + (aircraft.category || "A3"));
  const t = template(spec, liv, typeKey);
  const group = new THREE.Group();
  const closeDetailMeshes = [];
  const lk = liveryKey(liv);
  if (t.heli) {
    group.add(new THREE.Mesh(t.body, bodyMat));
    const rotor = new THREE.Mesh(t.rotor, rotorMat);
    group.add(rotor);
    const tr = new THREE.Mesh(t.tailRotor, rotorMat);
    group.add(tr);
    group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return { group, rotor, tailRotor: tr, gear: null, props: [], L: t.L, span: t.span, top: t.top, heli: true };
  }
  const wingRig = { wings: [], lamps: [], flex:0, flap:0, slat:0, spoiler:0, reverse:0 };
  const addSkin = (geo, mat) => {
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    if (mesh.morphTargetInfluences?.length) wingRig.wings.push(mesh);
  };
  addSkin(t.body, bodyMat);
  if (t.wingBody) addSkin(t.wingBody, material("paintWing" + typeKey, () => aircraftPaint(t.wingTex, "wing")));
  if (t.paintBody) group.add(new THREE.Mesh(t.paintBody, material("paint" + typeKey + lk, () => {
    const paint = aircraftPaint(t.paintTex);
    const mask = windowMask(t.paintTex);
    return mask ? cabinLight(paint, mask) : paint;
  })));
  const finFront = material("paintFinFront" + lk, () => aircraftPaint(drawFin(liv, false), "fin"));
  const finBack = material("paintFinBack" + lk, () => aircraftPaint(drawFin(liv, true), "fin"));
  const finEdge = material("finEdge" + lk, () => softenHighlights(new THREE.MeshStandardMaterial({ color: finFront.map.userData.edgeColor, roughness: 0.6, metalness: 0.02 })));
  group.add(new THREE.Mesh(t.fin, [finFront, finBack, finEdge]));
  group.children.at(-1).userData.part = "tail";
  for (const strip of t.strips) {
    const m = material(`title${strip.side}${lk}`, () => new THREE.MeshBasicMaterial({ map: titleTexture(liv, strip.side < 0), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false }));
    group.add(new THREE.Mesh(strip.geo, m));
  }
  const registration = !liv.reg ? String(ac.r || "").trim().toUpperCase() : "";
  if (registration && t.regStrips?.length) for (const s of t.regStrips) {
    const key = `registration:${registration}:${s.side}`;
    const m = new THREE.MeshLambertMaterial({ map: registrationTexture(registration, s.side < 0), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    group.add(new THREE.Mesh(s.geo, m));
    (group.userData.ownedResources ||= []).push(m);
  }
  if (t.cockpit) {
    const glass = material("paintGlass", () => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.12, clearcoat: 0.8, clearcoatRoughness: 0.12, envMap: aircraftEnv, envMapIntensity: envLevel, polygonOffset: true, polygonOffsetFactor: -3 }));
    const cockpitMesh = new THREE.Mesh(t.cockpit, glass);
    group.add(cockpitMesh);
    closeDetailMeshes.push(cockpitMesh);
  }
  if (t.doorStrips?.length) {
    const doorMat = material(`doors${lk}`, () => new THREE.MeshBasicMaterial({ map: doorTexture(spec), transparent: true, alphaTest: 0.08, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3 }));
    for (const d of t.doorStrips) {
      const mesh = new THREE.Mesh(d.geo, doorMat);
      group.add(mesh);
      closeDetailMeshes.push(mesh);
    }
  }
  // Share one source canvas per window family, rather than stretching identical
  // window proportions across widebodies, narrowbodies and regional aircraft.
  const windowFamily = spec.D >= 5 ? "widebody" : spec.D < 3.3 ? "regional" : "standard";
  if (!winTex) winTex = new Map();
  if (!winTex.has(windowFamily)) winTex.set(windowFamily, windowTexture(windowFamily));
  for (const s of t.winStrips) {
    const m = material(`win${windowFamily}-${Math.round(s.len)}-${Math.round((s.pitch || 0.96) * 100)}`, () => {
      const tex = winTex.get(windowFamily).clone();
      tex.needsUpdate = true;
      tex.repeat.set(s.len / (8 * (s.pitch || 0.96)), 1);
      return cabinLight(new THREE.MeshPhysicalMaterial({ map: tex, transparent: true, alphaTest: 0.06, depthWrite: false, roughness: 0.16, metalness: 0.1, clearcoat: 0.65, clearcoatRoughness: 0.12, envMap: aircraftEnv, envMapIntensity: envLevel, polygonOffset: true, polygonOffsetFactor: -2 }));
    });
    const mesh = new THREE.Mesh(s.geo, m);
    group.add(mesh);
    closeDetailMeshes.push(mesh);
  }
  const gear = new THREE.Group();
  const gearFar = new THREE.Mesh(t.gear.far, bodyMat), gearNear = new THREE.Group(), noseLeg = new THREE.Group();
  gearNear.add(new THREE.Mesh(t.gear.still, bodyMat), noseLeg);
  noseLeg.position.x = t.gear.noseX;
  noseLeg.add(new THREE.Mesh(t.gear.nose, bodyMat));
  const axles = t.gear.axles.map((a) => {
    const mesh = new THREE.Mesh(a.geo, bodyMat);
    mesh.position.set(a.nose ? 0 : a.x, a.r, 0);
    (a.nose ? noseLeg : gearNear).add(mesh);
    return { mesh, r: a.r };
  });
  gearNear.visible = false;
  gear.add(gearFar, gearNear);
  const wheels = { noseRadius: t.gear.noseRadius, aftX: t.gear.aftX, mainRadius: t.gear.mainRadius, far: gearFar, near: gearNear, noseLeg, axles, wheelbase: t.gear.wheelbase };
  group.add(gear);
  const pushbackTug = buildPushbackTug(t.L);
  group.add(pushbackTug);
  const stairTruck = t.stairDoor ? buildStairTruck(t.stairDoor) : null;
  if (stairTruck) group.add(stairTruck);
  wingRig.panels = createSurfaces(t.flightControls.panels, group);
  const fanRotors = [];
  const fanMat = material("paintFanBlades", () => new THREE.MeshStandardMaterial({ color: 0x9aa4ac, vertexColors: true, roughness: 0.4, metalness: 0.45, side: THREE.DoubleSide, envMap: aircraftEnv, envMapIntensity: envLevel }));
  for (const fan of t.fanRotors || []) {
    const rotor = new THREE.Mesh(fanGeometry(fan.radius, fan.blades), fanMat);
    rotor.position.set(fan.x, fan.y, fan.z);
    group.add(rotor);
    fanRotors.push(rotor);
  }
  const reverserPanels = [];
  const reverserMat = material("reverserPanel", () => new THREE.MeshStandardMaterial({ color: 0x424951, roughness: 0.75, metalness: 0.12, side: THREE.DoubleSide }));
  for (const point of t.reverserPoints || []) {
    const sleeve = new THREE.Group();
    sleeve.position.set(point.x, point.y, point.z);
    sleeve.userData.stowedX = point.x;
    sleeve.userData.travel = point.length * 0.06;
    const cascade = new THREE.CylinderGeometry(point.radius * 1.025, point.radius * 1.025, point.length * .12, 32, 1, true);
    cascade.rotateZ(Math.PI / 2);
    sleeve.add(new THREE.Mesh(cascade, reverserMat));
    (group.userData.ownedResources ||= []).push(cascade);
    sleeve.visible = false;
    group.add(sleeve);
    reverserPanels.push(sleeve);
  }
  const strobeLights = [];
  const beaconLights = [];
  const landingLights = [];
  if (t.beaconPoints?.length) {
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff2638, toneMapped: false });
    const beaconGlowMat = new THREE.MeshBasicMaterial({ color: 0xff2638, transparent: true, opacity: 0.13, depthWrite: false, toneMapped: false });
    for (const pt of t.beaconPoints) {
      const lamp = new THREE.Mesh(lightGeometry, beaconMat);
      lamp.position.set(pt.x, pt.y, pt.z);
      lamp.scale.setScalar(0.16);
      const glow = new THREE.Mesh(lightGeometry, beaconGlowMat);
      glow.position.copy(lamp.position);
      glow.scale.setScalar(0.32);
      group.add(glow, lamp);
      beaconLights.push(lamp, glow);
    }
    (group.userData.ownedResources ||= []).push(beaconMat, beaconGlowMat);
  }
  if (t.landingLightPoints?.length) {
    const landingMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const landingGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false });
    for (const pt of t.landingLightPoints) {
      const lamp = new THREE.Mesh(lightGeometry, landingMat);
      lamp.position.set(pt.x, pt.y, pt.z);
      lamp.scale.setScalar(0.17);
      const glow = new THREE.Mesh(lightGeometry, landingGlowMat);
      glow.position.copy(lamp.position);
      glow.scale.setScalar(0.32);
      group.add(glow, lamp);
      landingLights.push(lamp, glow);
    }
    (group.userData.ownedResources ||= []).push(landingMat, landingGlowMat);
  }
  if (t.wingTipLights?.length) {
    const navMats = [
      new THREE.MeshBasicMaterial({ color: 0xff2638, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: 0x20ff78, toneMapped: false }),
    ];
    const strobeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    const glowMats = [
      new THREE.MeshBasicMaterial({ color: 0xff2638, transparent: true, opacity: 0.14, depthWrite: false, toneMapped: false }),
      new THREE.MeshBasicMaterial({ color: 0x20ff78, transparent: true, opacity: 0.14, depthWrite: false, toneMapped: false }),
    ];
    t.wingTipLights.forEach((pt, i) => {
      const lamp = new THREE.Mesh(lightGeometry, navMats[i]);
      lamp.position.set(pt.x, pt.y, pt.z);
      lamp.scale.setScalar(0.15);
      lamp.castShadow = false;
      const glow = new THREE.Mesh(lightGeometry, glowMats[i]);
      glow.position.copy(lamp.position);
      glow.scale.setScalar(0.3);
      glow.castShadow = false;
      const strobe = new THREE.Mesh(lightGeometry, strobeMat);
      strobe.position.set(pt.x - 0.32, pt.y + 0.035, pt.z);
      strobe.scale.setScalar(0.13);
      strobe.castShadow = false;
      group.add(glow, lamp, strobe);
      const dy = bendAt(pt.z, t.flightControls.semi, t.flightControls.rise);
      for (const light of [glow, lamp, strobe]) wingRig.lamps.push({lamp:light, y:light.position.y, dy});
      strobeLights.push(strobe);
    });
    (group.userData.ownedResources ||= []).push(...navMats, strobeMat, ...glowMats);
  }
  const propMat = material("propellerBlades", () => new THREE.MeshLambertMaterial({ color: 0x30343a, side: THREE.DoubleSide }));
  const hubMat = material("propellerHub", () => new THREE.MeshLambertMaterial({ color: 0x9aa0a6 }));
  const props = t.props.map((p) => {
    const rotor = new THREE.Group();
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.045 * p.r, 0.06 * p.r);
    bladeShape.quadraticCurveTo(-0.01 * p.r, 0.34 * p.r, 0.09 * p.r, 0.88 * p.r);
    bladeShape.quadraticCurveTo(0.04 * p.r, 0.96 * p.r, -0.06 * p.r, 0.9 * p.r);
    bladeShape.quadraticCurveTo(-0.1 * p.r, 0.34 * p.r, -0.045 * p.r, 0.06 * p.r);
    const bladeGeo = new THREE.ShapeGeometry(bladeShape, 8);
    bladeGeo.rotateY(Math.PI / 2);
    for (let i = 0; i < p.blades; i++) {
      const blade = new THREE.Mesh(bladeGeo, propMat);
      blade.rotation.x = (Math.PI * 2 * i) / p.blades;
      rotor.add(blade);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * p.r, 0.13 * p.r, 0.42 * p.r, 12), hubMat);
    hub.rotation.z = Math.PI / 2;
    rotor.add(hub);
    rotor.position.set(p.x, p.y, p.z);
    rotor.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    group.add(rotor);
    return rotor;
  });
  group.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });
  return { group, template: t, spec, freighter: !!liv.freighter || /^(A21F|B77F|B763F|B744F|B748F)$/.test(typeKey), rotor: null, gear, wheels, doors: t.doors, wingTip: t.wingTipLights?.[0] || null, pushbackTug, stairTruck, props, fanRotors, reverserPanels, wingRig, strobeLights, beaconLights, landingLights, closeDetailMeshes, L: t.L, span: t.span, top: t.top, R: t.R, doorY: t.stairDoor ? t.stairDoor.y : null, heli: false };
}

// The soft sky reflection used by the aircraft, shared with the buildings.
export function environmentMap() { return aircraftEnv; }
