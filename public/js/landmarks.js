// A few Mumbai landmarks around the airport: the Bandra-Worli Sea Link, Powai Lake and
// the Bandra Kurla Complex towers. Outlines are from OpenStreetMap (ODbL); tower and
// bridge heights are approximate. x = east, y = north, metres from the airport.
import * as THREE from "three";

export const POWAI_LAKE = [2907,4014,2966,3998,3032,4050,3063,4038,3103,3941,3144,3928,3180,3888,3233,3820,3283,3717,3322,3693,3325,3674,3302,3629,3326,3570,3359,3530,3438,3499,3457,3508,3490,3482,3562,3686,3603,3646,3594,3582,3606,3569,3591,3559,3600,3528,3574,3466,3693,3424,3725,3431,3736,3446,3743,3429,3781,3419,3913,3459,4012,3498,4016,3524,4077,3535,4196,3614,4222,3682,4219,3763,4104,3770,4094,3791,4133,3813,4144,3804,4247,3811,4288,3889,4255,4032,4264,4120,4242,4126,4239,4144,4266,4179,4306,4201,4331,4202,4352,4186,4361,4062,4397,4033,4413,4035,4414,4011,4437,3987,4564,4022,4590,4014,4612,4043,4697,4045,4730,4059,4739,4104,4752,4110,4772,4096,4825,4128,4839,4298,4806,4320,4817,4425,4801,4428,4817,4431,4804,4486,4822,4534,4793,4597,4797,4660,4688,4653,4673,4627,4647,4639,4616,4636,4596,4579,4578,4598,4532,4598,4464,4554,4460,4588,4496,4630,4495,4649,4560,4682,4572,4709,4594,4698,4632,4735,4539,4744,4527,4790,4481,4864,4450,4828,4408,4846,4374,4809,4314,4826,4298,4870,4304,4916,4331,4955,4281,4970,4273,4952,4191,4969,4163,5023,4161,5061,4131,5064,4114,5010,4116,4968,4041,4978,4032,4951,4091,4920,4056,4800,4068,4773,4092,4767,4106,4729,4114,4564,4089,4516,4032,4549,4004,4526,3985,4533,3982,4593,3961,4611,3961,4636,3980,4654,3977,4718,3952,4720,3934,4771,3979,4765,3962,4810,3858,4763,3862,4710,3876,4702,3868,4688,3849,4689,3839,4709,3814,4702,3812,4687,3796,4679,3778,4683,3772,4770,3808,4784,3811,4824,3833,4842,3879,4841,3888,4896,3857,4869,3825,4908,3825,4927,3854,4970,3833,4982,3822,5040,3838,5101,3819,5094,3788,5031,3763,5030,3756,5040,3771,5113,3763,5154,3804,5215,3620,5158,3614,5036,3549,5035,3532,5025,3520,4993,3522,4933,3565,4887,3480,4816,3469,4755,3449,4778,3396,4791,3360,4779,3360,4756,3422,4713,3420,4682,3400,4678,3364,4597,3333,4576,3279,4567,3263,4535,3317,4495,3304,4381,3242,4299,3158,4232,3122,4234,3111,4250,2941,4206,2932,4097];

// [height, x, y, x, y, ...], same layout as the city buildings
const BKC_TOWERS = [
  [60, -551, -3067, -538, -3062, -517, -3063, -493, -3076, -493, -3082, -548, -3091], // Raheja Tower
  [50, -13, -2249, 9, -2283, -12, -2297, -35, -2262], // Trent House
  [50, -57, -2285, -21, -2344, -36, -2354, -72, -2294], // IDFC First Bank
  [62, 145, -2147, 218, -2097, 243, -2133, 170, -2183], // First International Financial Center
  [50, -543, -3185, -544, -3164, -535, -3163, -536, -3149, -506, -3146, -505, -3161, -491, -3160, -490, -3181], // Naman Chambers
  [44, -452, -3083, -412, -3097, -394, -3106, -396, -3124, -412, -3123, -452, -3106], // Baroda Sun Tower
  [52, -734, -2740, -709, -2722, -686, -2712, -677, -2695, -669, -2696, -670, -2700, -649, -2703, -642, -2717, -645, -2742, -704, -2790, -732, -2784, -739, -2778, -742, -2768], // ICICI Bank
  [74, -573, -2784, -652, -2872, -691, -2836, -597, -2767], // The Capital
  [46, -755, -3087, -732, -3080, -706, -3080, -680, -3087, -659, -3100, -696, -3107], // Bank of India
  [56, 14, -2243, 53, -2219, 80, -2253, 41, -2280], // Platina
  [76, 101, -2450, 161, -2392, 190, -2423, 128, -2482], // Signature Island
  [44, -742, -3230, -706, -3226, -691, -3229, -674, -3244, -645, -3248, -641, -3280, -706, -3286, -739, -3266], // Securities Exchange Board of India
  [82, -356, -3073, -251, -3065, -247, -3158, -301, -3162, -304, -3117, -353, -3118], // One BKC
  [46, -468, -2826, -427, -2780, -406, -2799, -413, -2805, -372, -2843, -368, -2838, -344, -2860, -357, -2874, -355, -2882, -361, -2889, -365, -2888, -368, -2891, -375, -2887, -378, -2891, -388, -2881, -394, -2886, -428, -2864, -432, -2857], // Laxmi Tower
  [46, -740, -3196, -746, -3192, -747, -3188, -753, -3188, -745, -3164, -742, -3141, -731, -3138, -731, -3145, -711, -3143, -711, -3135, -707, -3135, -700, -3141, -701, -3155, -694, -3161, -693, -3175, -699, -3179, -697, -3189, -700, -3193, -707, -3193, -707, -3187, -728, -3189, -727, -3195], // State Bank of India
  [50, -885, -3168, -893, -3140, -872, -3093, -796, -3122, -813, -3197], // National Stock Exchange
  [74, 57, -3039, 35, -3099, -4, -3085, 18, -3025], // Parinee Cresenzo
  [66, 180, -2378, 209, -2350, 214, -2354, 219, -2352, 238, -2376, 208, -2406], // Signia Isles
  [78, -66, -2921, -123, -2926, -142, -2712, -84, -2707], // Jio World Residences
  [66, -221, -2758, -177, -2774, -193, -2817, -138, -2867, -151, -2909, -250, -2835], // Jio World Offices
  [78, -161, -2628, -130, -2639, -174, -2755, -205, -2743], // Jio World Residences
];

function inside(x, y, p) {
  let ok = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i + 1] > y) !== (p[j + 1] > y) && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) ok = !ok;
  }
  return ok;
}
export const inPowaiLake = (x, y) => x > 2850 && y > 3350 && x < 4900 && y < 5270 && inside(x, y, POWAI_LAKE);

// The map has these towers as low blocks of guessed height: swap in the real ones.
export function withBkcTowers(buildings) {
  const plots = BKC_TOWERS.map((t) => t.slice(1));
  const kept = buildings.filter((b) => {
    let x = 0, y = 0; const n = (b.length - 1) / 2;
    for (let i = 1; i < b.length; i += 2) { x += b[i] / n; y += b[i + 1] / n; }
    return !(x > -950 && x < 350 && y > -3400 && y < -2000 && plots.some((p) => inside(x, y, p)));
  });
  return [...kept, ...BKC_TOWERS];
}

export function buildPowaiLake(material) {
  const pts = [];
  for (let i = 0; i < POWAI_LAKE.length; i += 2) pts.push(new THREE.Vector2(POWAI_LAKE[i], POWAI_LAKE[i + 1]));
  const geo = new THREE.ShapeGeometry(new THREE.Shape(pts)); geo.rotateX(-Math.PI / 2); geo.translate(0, 0.6, 0);
  const lake = new THREE.Mesh(geo, material); lake.name = "powai-lake";
  return lake;
}

// Centre line from the Bandra shore to Worli: [x, y, deck height]
const LINK = [[-4194, -4819, 1], [-4424, -4952, 3], [-4690, -5080, 9], [-4926, -5184, 13], [-5041, -5243, 14], [-5136, -5318, 15], [-5216, -5418, 16], [-5262, -5507, 17], [-5291, -5618, 18],
  [-5865, -7950, 18], [-5862, -8110, 16], [-5835, -8215, 14], [-5770, -8290, 11], [-5690, -8328, 8], [-5395, -8410, 2]];

// Keep the made-up city blocks off the lake and out of the bridge's way.
export function onLandmark(x, y) {
  if ([[0, 0], [35, 0], [-35, 0], [0, 35], [0, -35]].some(([a, b]) => inPowaiLake(x + a, y + b))) return true;
  if (x > -4100 || x < -6000 || y > -4700 || y < -8500) return false;
  for (let i = 0; i + 1 < LINK.length; i++) {
    const [ax, ay] = LINK[i], dx = LINK[i + 1][0] - ax, dy = LINK[i + 1][1] - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(x - ax - dx * t, y - ay - dy * t) < 70) return true;
  }
  return false;
}

export function buildSeaLink() {
  const pos = [], col = [], idx = [], cable = [], lamps = [], tint = new THREE.Color();
  // a straight bar between two points: w across, h deep
  const bar = (a, b, w, h, hex) => {
    const d = b.clone().sub(a).normalize(), side = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(side, d);
    tint.setHex(hex);
    // each face has its own corners, so the light falls flat on it
    const c = []; for (const e of [a, b]) for (const [s, u] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) c.push(e.clone().addScaledVector(side, (s * w) / 2).addScaledVector(up, (u * h) / 2));
    for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) {
      const k = pos.length / 3; for (const i of f) { pos.push(c[i].x, c[i].y, c[i].z); col.push(tint.r, tint.g, tint.b); }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
  };
  const V = (x, y, h) => new THREE.Vector3(x, h, -y);
  const DECK = 0x8d8b87, SIDE = 0xc9c5bb, STONE = 0xd8d2c4;
  let walked = 0;
  for (let i = 0; i + 1 < LINK.length; i++) {
    const a = V(...LINK[i]), b = V(...LINK[i + 1]), len = a.distanceTo(b), dir = b.clone().sub(a).normalize(), n = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    a.addScaledVector(dir, i ? -4 : 0);
    for (const s of [-11, 11]) { // one roadway each way
      const o = n.clone().multiplyScalar(s);
      bar(a.clone().add(o), b.clone().add(o), 17, 3, DECK);
      for (const e of [-8.6, 8.6]) { const q = n.clone().multiplyScalar(s + e).add(new THREE.Vector3(0, 1.6, 0)); bar(a.clone().add(q), b.clone().add(q), 0.8, 1.8, SIDE); }
    }
    for (let d = 50 - (walked % 50); d < len; d += 50) {
      const p = a.clone().addScaledVector(dir, d);
      lamps.push(p.x, p.y + 9, p.z);
      const mid = i === 8 && [TALL, SHORT[0], SHORT[1]].some(([at, reach]) => Math.abs(d - at) < reach - 10);
      if (p.y > 6 && !mid) for (const s of [-11, 11]) { const q = p.clone().addScaledVector(n, s); bar(new THREE.Vector3(q.x, -4, q.z), new THREE.Vector3(q.x, q.y - 1, q.z), 6, 4, SIDE); }
    }
    walked += len;
  }
  // The cable-stayed parts, on the long straight.
  const A = V(...LINK[8]), dir = V(...LINK[9]).sub(A).normalize(), n = new THREE.Vector3(-dir.z, 0, dir.x);
  const at = (along, across, h) => A.clone().addScaledVector(dir, along).addScaledVector(n, across).setY(h);
  const tower = (along, top, reach, fans) => {
    const knee = top * 0.7;
    for (const s of [-11, 11]) {
      // four legs per roadway, leaning in to one slim head
      for (const e of [-12, 12]) for (const f of [-7, 7]) {
        bar(at(along + f * 1.4, s + e * 1.1, -4), at(along + f, s + e, 18), 5, 5, STONE);
        bar(at(along + f, s + e, 18), at(along, s * 0.35 + e * 0.12, knee), 4.5, 4.5, STONE);
      }
      bar(at(along, s - 13, 14), at(along, s + 13, 14), 7, 4, STONE);
      for (const way of [-1, 1]) for (let k = 1; k <= fans; k++) for (const e of [-9, 9]) {
        const h = knee + (top - knee) * (0.1 + 0.85 * (k / fans)), a = at(along, s * 0.3, h), b = at(along + way * (18 + (reach - 22) * (k / fans)), s + e, 19);
        cable.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
    bar(at(along, 0, knee - 3), at(along, 0, top), 9, 7, STONE);
  };
  tower(TALL[0], 128, TALL[1], 18);
  for (const [along, reach] of SHORT) tower(along, 60, reach, 8);

  const group = new THREE.Group(); group.name = "sea-link";
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const stone = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0xffc27a, emissiveIntensity: 0 });
  group.add(new THREE.Mesh(geo, stone));
  const cg = new THREE.BufferGeometry(); cg.setAttribute("position", new THREE.Float32BufferAttribute(cable, 3));
  const wire = new THREE.LineBasicMaterial({ color: 0xe9e6dd, transparent: true, opacity: 0.55 });
  group.add(new THREE.LineSegments(cg, wire));
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(lamps, 3));
  const glow = new THREE.Points(lg, new THREE.PointsMaterial({ color: 0xffc27a, size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0.95, depthWrite: false }));
  glow.visible = false; group.add(glow);
  return { group, setNight(on) { stone.emissiveIntensity = on ? 0.22 : 0; wire.color.setHex(on ? 0xffd9a0 : 0xe9e6dd); wire.opacity = on ? 0.35 : 0.55; glow.visible = !!on; } };
}
// Distance along the straight and half-length: the tall tower near Bandra, the pair near Worli.
const TALL = [390, 250];
const SHORT = [[1500, 75], [1650, 75]];
