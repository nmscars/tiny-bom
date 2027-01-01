// The world around the airport: sky, sun, sea, hills, distant city and the
// textured look of the ground. Lighting follows the real sun over Mumbai.
import * as THREE from "three";
import { naturalCoast, shoreStrip } from "./coast.js";
import { onLandmark, inPowaiLake, POWAI_LAKE } from "./landmarks.js";
import { buildOuterCity } from "./outer-city.js";

const LAT = 19.0887, LON = 72.8679, R = Math.PI / 180;

// Where the sun is, in degrees: height above the horizon and compass bearing.
export function sunPosition(ms) {
  const d = ms / 86400000 + 2440587.5 - 2451545.0;
  const g = ((357.529 + 0.98560028 * d) % 360) * R, q = (280.459 + 0.98564736 * d) % 360;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const ha = (((18.697374558 + 24.06570982441908 * d) % 24) * 15 + LON) * R - ra, la = LAT * R;
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha) * Math.cos(dec), Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.cos(ha) * Math.sin(la));
  return { el: el / R, az: ((az / R) + 360) % 360 };
}

// Colours of the sky and light at different heights of the sun.
const KEYS = [
  { el: -13, zen: 0x050a18, mid: 0x0a1530, hor: 0x16233f, sun: 0x9db4e6, sunI: 0.34, sky: 0x6f8bd0, gnd: 0x1a2233, hemi: 0.62, amb: 0.2, glow: 0x24365c, stars: 1 },
  { el: -5, zen: 0x101a38, mid: 0x35365f, hor: 0x8a5f63, sun: 0xb6a6d2, sunI: 0.45, sky: 0x8590c8, gnd: 0x35303a, hemi: 0.85, amb: 0.25, glow: 0xd07a50, stars: 0.35 },
  { el: 0, zen: 0x2f3d66, mid: 0x8b7288, hor: 0xe0a07c, sun: 0xffb272, sunI: 2.5, sky: 0xc9b2ba, gnd: 0x8a6a52, hemi: 1.4, amb: 0.4, glow: 0xffa25e, stars: 0 },
  { el: 9, zen: 0x4a71a3, mid: 0x9bb0c2, hor: 0xe6cfae, sun: 0xffd09a, sunI: 3.4, sky: 0xd6dbe2, gnd: 0x9a8468, hemi: 1.75, amb: 0.45, glow: 0xffe0ac, stars: 0 },
  { el: 28, zen: 0x3a74b8, mid: 0x86b0d4, hor: 0xcfd9dc, sun: 0xfff0da, sunI: 3.6, sky: 0xdce8f6, gnd: 0xa89d84, hemi: 1.8, amb: 0.42, glow: 0xfff6e0, stars: 0 },
];
const COLOUR_KEYS = ["zen", "mid", "hor", "sun", "sky", "gnd", "glow"];
export function paletteAt(el) {
  let i = 0; while (i < KEYS.length - 2 && el > KEYS[i + 1].el) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = Math.max(0, Math.min(1, (el - a.el) / (b.el - a.el)));
  const out = {};
  for (const n of COLOUR_KEYS) out[n] = new THREE.Color(a[n]).lerp(new THREE.Color(b[n]), k);
  for (const n of ["sunI", "hemi", "amb", "stars"]) out[n] = a[n] + (b[n] - a[n]) * k;
  return out;
}

// ---- shared tiling noise -------------------------------------------------
let noiseTex = null;
function noise() {
  if (noiseTex) return noiseTex;
  const n = 256, v = new Float32Array(n * n);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let o = 4, amp = 0.5; o <= 128; o *= 2, amp *= 0.62) {
    const g = Float32Array.from({ length: o * o }, rnd);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = (x / n) * o, fy = (y / n) * o, x0 = fx | 0, y0 = fy | 0;
      let tx = fx - x0, ty = fy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const x1 = (x0 + 1) % o, y1 = (y0 + 1) % o;
      v[y * n + x] += amp * ((g[y0 * o + x0] * (1 - tx) + g[y0 * o + x1] * tx) * (1 - ty) + (g[y1 * o + x0] * (1 - tx) + g[y1 * o + x1] * tx) * ty);
    }
  }
  let lo = 9, hi = -9; for (const x of v) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  const px = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const a = (v[i] - lo) / (hi - lo);
    const b = (v[((((i / n) | 0) + 91) % n) * n + ((i % n) + 57) % n] - lo) / (hi - lo);
    px[i * 4] = a * 255; px[i * 4 + 1] = b * 255; px[i * 4 + 2] = rnd() * 255; px[i * 4 + 3] = 255;
  }
  noiseTex = new THREE.DataTexture(px, n, n);
  noiseTex.wrapS = noiseTex.wrapT = THREE.RepeatWrapping;
  noiseTex.magFilter = THREE.LinearFilter; noiseTex.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTex.generateMipmaps = true; noiseTex.anisotropy = 8; noiseTex.needsUpdate = true;
  return noiseTex;
}

// Give a flat-coloured ground material the texture of the real thing.
const SURFACE = {
  grass: `float a = texture2D(uNoise, wp / 420.0).r, b = texture2D(uNoise, turn * wp / 61.0).g, c = texture2D(uNoise, wp / 9.0).b;
    vec3 dry = vec3(0.30, 0.25, 0.12);
    diffuseColor.rgb = mix(diffuseColor.rgb, dry, smoothstep(0.3, 0.85, a * 0.65 + b * 0.35) * 0.7);
    diffuseColor.rgb *= 0.82 + 0.26 * b + 0.1 * (c - 0.5);`,
  land: `float a = texture2D(uNoise, wp / 640.0).r, b = texture2D(uNoise, turn * wp / 183.0).g, c = texture2D(uNoise, wp / 13.0).b;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.19, 0.08), smoothstep(0.42, 0.85, b * 0.6 + a * 0.4) * 0.75);
    diffuseColor.rgb *= 0.74 + 0.42 * a + 0.14 * (c - 0.5);`,
  concrete: `float a = texture2D(uNoise, wp / 210.0).r, b = texture2D(uNoise, wp / 27.0).g;
    vec2 cell = wp / 7.5, w = fwidth(cell), e = abs(fract(cell - 0.5) - 0.5);
    float joint = max(1.0 - smoothstep(0.012, 0.012 + w.x, e.x), 1.0 - smoothstep(0.012, 0.012 + w.y, e.y)) * (1.0 - smoothstep(0.12, 0.6, max(w.x, w.y)));
    float slab = fract(sin(dot(floor(cell), vec2(12.99, 78.23))) * 43758.5) * (1.0 - smoothstep(0.3, 1.0, max(w.x, w.y)));
    diffuseColor.rgb *= (0.74 + 0.3 * a + 0.16 * b) * (1.0 - 0.28 * joint) * (0.97 + 0.06 * slab);`,
  asphalt: `float a = texture2D(uNoise, wp / 160.0).r, b = texture2D(uNoise, wp / 17.0).g, c = texture2D(uNoise, wp / 5.0).b;
    diffuseColor.rgb *= 0.7 + 0.32 * a + 0.2 * b + 0.12 * (c - 0.5);`,
};
export function surface(mat, kind) {
  const paved = kind === "asphalt" || kind === "concrete";
  if (paved) mat.userData.wetness = {value:0};
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uNoise = { value: noise() };
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vGround;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vGround;\nuniform sampler2D uNoise;")
      .replace("#include <color_fragment>", `#include <color_fragment>\n{ vec2 wp = vGround; mat2 turn = mat2(0.8, 0.6, -0.6, 0.8); ${SURFACE[kind]} }`);
    if (paved) {
      sh.uniforms.uWet = mat.userData.wetness;
      sh.fragmentShader = "uniform float uWet;\n" + sh.fragmentShader.replace("#include <opaque_fragment>", `
        float film = uWet * (0.55 + 0.45 * smoothstep(0.3,0.7,texture2D(uNoise,vGround*0.018).r));
        float grazing = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)),0.0,1.0),3.0);
        outgoingLight *= 1.0 - 0.36 * film;
        // Pool water in shallow patches. Use the lit surface as a daylight
        // proxy so the reflected sky fades with dusk and runway lighting.
        float pools = smoothstep(0.57,0.88,uWet) * smoothstep(0.56,0.73,texture2D(uNoise,vGround*0.003).r);
        float daylight = clamp(dot(outgoingLight,vec3(0.7,1.4,0.5)),0.025,1.0);
        outgoingLight += vec3(0.13,0.17,0.21) * film * grazing * daylight;
        outgoingLight = mix(outgoingLight,vec3(0.48,0.64,0.78)*daylight,pools*(0.13+0.67*grazing));
        #include <opaque_fragment>`);
    }
  };
  mat.customProgramCacheKey = () => "surface-" + kind;
  return mat;
}

// ---- water ---------------------------------------------------------------
const waterUniforms = {
  uTime: { value: 0 }, uNoise: { value: null }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uLight: { value: 1 }, uFog: { value: new THREE.Vector2(5500, 40000) },
};
// sea: open water with a swell. shore: the strip along the coast, with an attribute
// "shore" (metres out to sea) that turns it from sand to surf to clear water.
export function waterMaterial(colour = 0x1d4a58, { sea = false, shore = false } = {}) {
  waterUniforms.uNoise.value = noise();
  const m = new THREE.MeshBasicMaterial({ fog: false, transparent: shore, depthWrite: !shore, side: shore ? THREE.DoubleSide : THREE.FrontSide }), deep = { value: new THREE.Color(colour) };
  m.userData.water = true;
  if (sea || shore) m.defines = { ...(sea || shore ? { SEA: 1 } : {}), ...(shore ? { SHORE: 1 } : {}) };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, waterUniforms, { uDeep: deep });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", `#include <common>
      varying vec3 vW;
      #ifdef SHORE
      attribute float shore; varying float vS;
      #endif`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
      vW = (modelMatrix * vec4(position, 1.0)).xyz;
      #ifdef SHORE
      vS = shore;
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vW; uniform float uTime, uLight; uniform vec2 uFog; uniform sampler2D uNoise; uniform vec3 uSun, uSunCol, uZen, uHor, uDeep;
      #ifdef SHORE
      varying float vS;
      #endif
      // each layer of ripples is turned and sized differently, so no pattern repeats
      const mat2 T1 = mat2(0.829, 0.559, -0.559, 0.829), T2 = mat2(0.309, 0.951, -0.951, 0.309), T3 = mat2(-0.616, 0.788, -0.788, -0.616);
      vec2 slope(vec2 p) { return texture2D(uNoise, p).rg - 0.5; }`)
      .replace("#include <opaque_fragment>", `{
        vec3 v = cameraPosition - vW; float d = length(v); v /= d;
        vec2 p = vW.xz; float t = uTime;
        float n1 = 1.0 - smoothstep(500.0, 3200.0, d), n2 = 1.0 - smoothstep(2500.0, 12000.0, d), n3 = 1.0 - smoothstep(9000.0, 30000.0, d);
        vec2 n = slope(T1 * p / 83.0 + vec2(t, t * 0.6) * 0.012) * 0.42 * n1 + slope(T2 * p / 311.0 - vec2(t * 0.7, t) * 0.006) * 0.3 * n2;
        vec3 body = uDeep; float glitter = 0.0;
        #ifdef SEA
        // darker and lighter reaches where the wind ruffles the surface
        vec2 reach = slope(T3 * p / 7300.0 + t * 0.0004) + slope(T1 * p / 2370.0 - t * 0.0007) * 0.6;
        n += slope(T3 * p / 1270.0 + vec2(t * 0.002)) * 0.16 * n3 + reach * 0.05;
        // a long, low swell rolling in from the south-west
        float bend = dot(reach, vec2(7.0, 5.0)) * 3.0, ph = dot(p, vec2(0.86, -0.51));
        n += vec2(0.86, -0.51) * (cos(ph * 0.071 + bend - t * 0.75) * 0.075 * n1 + cos(ph * 0.0263 + bend * 1.7 - t * 0.42) * 0.05 * n2);
        body = mix(uDeep, vec3(0.115, 0.2, 0.17), clamp(0.35 + reach.x * 1.5, 0.0, 0.75));
        float crest = texture2D(uNoise, T2 * p / 47.0 + t * 0.013).r * texture2D(uNoise, T1 * p / 139.0 - t * 0.008).g;
        body = mix(body, vec3(0.72, 0.76, 0.76), smoothstep(0.52, 0.66, crest) * 0.32 * (1.0 - smoothstep(300.0, 2200.0, d)));
        #endif
        vec3 nrm = normalize(vec3(n.x * 0.5, 1.0, n.y * 0.5));
        float f = 0.03 + 0.97 * pow(1.0 - max(dot(v, nrm), 0.0), 5.0);
        vec3 r = reflect(-v, nrm);
        vec3 sky = mix(uHor, uZen, smoothstep(0.0, 0.6, r.y));
        vec3 col = mix(body * uLight, sky, clamp(f, 0.0, 0.8));
        float hot = max(dot(r, uSun), 0.0);
        glitter = pow(hot, 180.0) * 0.9 + pow(hot, 1400.0) * 2.6 * n2 + pow(hot, 16.0) * 0.16;
        col += uSunCol * glitter;
        float alpha = 1.0;
        #ifdef SHORE
        vec2 fr = slope(T1 * p / 190.0) + slope(T2 * p / 57.0) * 0.5;
        float s = vS + fr.x * 34.0;
        // three lines of surf creeping in, broken up by noise; faint, as in Mumbai's calm bays
        float surf = 0.0;
        for (int i = 0; i < 3; i++) { float c = mod(110.0 - t * 2.6 + float(i) * 36.7, 110.0); surf += (1.0 - smoothstep(0.0, 5.0 + c * 0.05, abs(s - c))) * (1.0 - c / 110.0); }
        surf *= smoothstep(0.34, 0.6, texture2D(uNoise, T3 * p / 73.0 + t * 0.004).g);
        vec3 shallow = vec3(0.3, 0.33, 0.25) * uLight;
        col = mix(shallow + sky * 0.12, col, smoothstep(0.0, 260.0, s) * 0.75 + 0.1);
        col = mix(col, vec3(0.86, 0.87, 0.84) * max(uLight, 0.2), clamp(surf, 0.0, 1.0) * 0.75);
        vec3 sand = mix(vec3(0.36, 0.33, 0.27), vec3(0.52, 0.47, 0.37), texture2D(uNoise, p / 260.0).g) * (1.0 - 0.3 * smoothstep(-16.0, 0.0, s)) * uLight;
        float wet = smoothstep(-3.0, 4.0, s + sin(t * 0.35 + fr.y * 9.0) * 3.0);
        col = mix(sand, col, wet);
        alpha = smoothstep(-46.0, -22.0, s) * (1.0 - smoothstep(190.0, 400.0, vS));
        #endif
        gl_FragColor = vec4(mix(col, uHor, smoothstep(uFog.x, uFog.y, d)), alpha);
      }`);
  };
  m.customProgramCacheKey = () => "water" + (sea ? "-sea" : "") + (shore ? "-shore" : "");
  return m;
}

// ---- the land around the model ------------------------------------------
// Simplified coastline of Mumbai and hills nearby, as [latitude, longitude].
const at = ([la, lo]) => [(lo - LON) * 105250, (la - LAT) * 110650];
const SEA = [[19.6, 72.0], [19.6, 72.74], [19.47, 72.765], [19.33, 72.8], [19.31, 72.785], [19.24, 72.778], [19.18, 72.795], [19.145, 72.79], [19.135, 72.812], [19.1, 72.8255], [19.07, 72.822], [19.042, 72.818], [19.047, 72.834], [19.035, 72.8385], [19.026, 72.8375], [19.019, 72.8295], [19.0245, 72.8195], [19.0245, 72.8165], [19.019, 72.8172], [19.0127, 72.8164], [19.006, 72.814], [18.975, 72.808], [18.945, 72.796], [18.955, 72.812], [18.93, 72.823], [18.9, 72.805], [18.893, 72.815], [18.93, 72.838], [18.96, 72.855], [19.0, 72.863], [18.998, 72.9], [18.985, 72.93], [19.035, 72.945], [19.1, 72.965], [19.17, 72.985], [19.17, 72.993], [19.06, 73.0], [19.0, 73.03], [18.95, 73.0], [18.88, 72.94], [18.8, 72.88], [18.5, 72.9], [18.5, 72.0]].map(at);
// the outer sides of that shape are only the edge of the map, not a shore
const edgeOfMap = ([ax, ay], [bx, by]) => { const far = (x, y) => x < -60000 || y < -60000 || y > 52000; return far(ax, ay) || far(bx, by); };
const COAST = naturalCoast(SEA, edgeOfMap);
const HILLS = [[19.215, 72.905, 4200, 430], [19.17, 72.9, 2600, 250], [19.25, 72.93, 3500, 380], [19.036, 72.918, 1300, 290], [19.13, 73.035, 1700, 210], [19.09, 73.045, 1700, 230], [19.02, 73.06, 1600, 190], [19.05, 73.25, 6000, 720], [18.93, 73.2, 5000, 480], [19.2, 73.2, 6500, 760], [19.29, 73.02, 4200, 460], [18.77, 72.98, 4200, 330]].map(([a, b, r, h]) => [...at([a, b]), r, h]);
function inSea(x, y) {
  let ok = false;
  for (let i = 0, j = SEA.length - 1; i < SEA.length; j = i++) {
    const [xi, yi] = SEA[i], [xj, yj] = SEA[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}
const h1 = (i) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

function landTextures(size, span) {
  const mk = () => { const c = document.createElement("canvas"); c.width = c.height = size; return c; };
  const day = mk(), glow = mk(), g = day.getContext("2d"), n = glow.getContext("2d");
  const P = (x, y) => [((x + span / 2) / span) * size, ((span / 2 - y) / span) * size];
  const m = size / span;
  g.fillStyle = "#a09b8d"; g.fillRect(0, 0, size, size);
  n.fillStyle = "#000"; n.fillRect(0, 0, size, size);
  // fields and scrub, then built-up areas as a speckle of roofs with a glow of lamps
  for (let i = 0; i < 1500; i++) {
    const [x, y] = [h1(i) * size, h1(i + 5000) * size], r = (300 + h1(i + 9000) * 1500) * m;
    const gr = g.createRadialGradient(x, y, 0, x, y, r), c = h1(i + 700) > 0.5 ? "96,110,66" : "150,142,120";
    gr.addColorStop(0, `rgba(${c},0.32)`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  for (const [hx, hy, r] of HILLS) {
    const [x, y] = P(hx, hy), q = r * m * 1.15, gr = g.createRadialGradient(x, y, 0, x, y, q);
    gr.addColorStop(0, "rgba(58,74,42,1)"); gr.addColorStop(0.7, "rgba(62,78,46,0.9)"); gr.addColorStop(1, "rgba(62,78,46,0)");
    g.fillStyle = gr; g.fillRect(x - q, y - q, 2 * q, 2 * q);
  }
  const roofs = ["#a49c8e", "#8d877c", "#b6ad9d", "#79766f", "#9a7f6c", "#c3bcae"];
  for (let i = 0; i < 90000; i++) {
    const a = h1(i * 3 + 1) * 6.283, rr = Math.sqrt(h1(i * 5 + 2)) * 23000;
    const x = Math.cos(a) * rr + 1500, y = Math.sin(a) * rr;
    if (h1(i + 33) < rr / 34000 || inSea(x, y) || HILLS.some(([hx, hy, r]) => Math.hypot(x - hx, y - hy) < r * 0.85)) continue;
    const [px, py] = P(x, y), s = Math.max(1, (14 + h1(i + 77) * 40) * m);
    g.fillStyle = roofs[i % roofs.length]; g.fillRect(px, py, s, s * 0.8);
    if (i % 3 === 0) { n.fillStyle = h1(i + 12) > 0.25 ? "rgba(255,186,104,0.85)" : "rgba(214,228,255,0.8)"; n.fillRect(px, py, 1, 1); }
  }
  // main roads read as lines of light
  n.strokeStyle = "rgba(255,170,84,0.55)"; g.strokeStyle = "rgba(92,90,86,0.8)";
  const roads = [[[19.04, 72.84], [19.1, 72.855], [19.23, 72.857], [19.3, 72.87]], [[19.02, 72.86], [19.07, 72.89], [19.13, 72.935], [19.2, 72.97]], [[18.92, 72.83], [18.98, 72.83], [19.03, 72.85]], [[19.12, 72.86], [19.12, 72.94], [19.15, 73.0], [19.12, 73.1]], [[19.05, 72.9], [19.06, 72.98], [19.03, 73.1]]];
  for (const line of roads) for (const c of [g, n]) { c.lineWidth = Math.max(1, 34 * m); c.beginPath(); line.forEach((p, i) => { const q = P(...at(p)); i ? c.lineTo(...q) : c.moveTo(...q); }); c.stroke(); }
  return [day, glow].map((c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
}

// The horizon: land, sea, hills and a ring of plain blocks beyond the mapped city.
export function buildSurroundings(extent, { mobile = false, model = null } = {}) {
  const group = new THREE.Group(), span = 90000;
  const [day, glow] = landTextures(mobile ? 1024 : 2048, span);
  const landMat = surface(new THREE.MeshLambertMaterial({ map: day, emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: 0 }), "land");
  const n = mobile ? 110 : 180;
  const geo = new THREE.PlaneGeometry(span, span, n, n); geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = -p.getZ(i); let h = 0;
    for (const [hx, hy, r, top] of HILLS) { const d = Math.hypot(x - hx, y - hy) / r; if (d < 1) h = Math.max(h, top * (1 - d * d) ** 2 * (0.7 + 0.6 * h1(i))); }
    p.setY(i, -3 + h);
  }
  geo.computeVertexNormals();
  // The airport and city sit on their own ground: leave out the land hidden beneath it.
  const under = (i) => p.getX(i) > extent.minX && p.getX(i) < extent.maxX && -p.getZ(i) > extent.minY && -p.getZ(i) < extent.maxY;
  const ix = geo.index.array, keep = [];
  for (let i = 0; i < ix.length; i += 3) if (!(under(ix[i]) && under(ix[i + 1]) && under(ix[i + 2]))) keep.push(ix[i], ix[i + 1], ix[i + 2]);
  geo.setIndex(keep);
  const land = new THREE.Mesh(geo, landMat); land.receiveShadow = false; land.renderOrder = 62; group.add(land);
  const outline = COAST.map((q) => new THREE.Vector2(q.x, q.y));
  const sg = new THREE.ShapeGeometry(new THREE.Shape(outline)); sg.rotateX(-Math.PI / 2); sg.translate(0, -1.6, 0);
  group.add(new THREE.Mesh(sg, waterMaterial(0x1f4c5c, { sea: true })));
  const strip = new THREE.Mesh(shoreStrip(COAST, !THREE.ShapeUtils.isClockWise(outline)), waterMaterial(0x1f4c5c, { shore: true }));
  strip.position.y = -1.3; group.add(strip);

  // The city around the model comes later (see outer-city.js). Its ground is set up now, so
  // each layer gets its place in the stack; it stays hidden until there is something to show.
  const hidden = (mat) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.visible = false; group.add(m); return m; };
  const sheet = hidden(surface(new THREE.MeshLambertMaterial({ emissive: 0xffffff, emissiveIntensity: 0 }), "land"));
  const lakes = hidden(waterMaterial(0x3d5a58));
  const roads = hidden(new THREE.MeshLambertMaterial({ color: 0x6d6a66, emissive: 0xffa050, emissiveIntensity: 0 }));
  let city = null, night = false, loading = false;
  const setNight = (on) => { night = on; landMat.emissiveIntensity = on ? 1.5 : 0; roads.material.emissiveIntensity = on ? 0.16 : 0; city?.setNight(on); };
  async function loadCity() {
    if (loading) return;
    loading = true;
    const data = await fetch("/data/outer.json").then((r) => r.json());
    data.shore = POWAI_LAKE; data.wet = inPowaiLake;
    const hillAt = (x, y) => HILLS.some(([hx, hy, r]) => Math.hypot(x - hx, y - hy) < r * 0.88);
    const t0 = performance.now();
    city = await buildOuterCity(data, { mobile, extent, model, inSea: (x, y) => inSea(x, y), hillAt, skip: onLandmark, sheet, roads, lakes, base: { image: day.image, span }, glowBase: { image: glow.image, span } });
    group.add(city.group); city.setNight(night);
    return { ...city.counts, ms: Math.round(performance.now() - t0) };
  }
  return { group, setNight, loadCity };
}

// The time of day the sky shows. A replay sets it to the moment being replayed.
export const skyClock = { at: null };

// ---- sky and light -------------------------------------------------------
export function createAtmosphere(scene, { sun, hemi, ambient }) {
  const u = { uZen: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3() }, uStars: { value: 0 }, uCover: { value: 0.2 }, uDisc: { value: 1 }, uTime: { value: 0 }, uNoise: { value: noise() } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u,
    vertexShader: "varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = vec4(p.xy, p.w * 0.999999, p.w); }",
    fragmentShader: `varying vec3 vD; uniform vec3 uZen, uMid, uHor, uGlow, uSun; uniform float uStars, uCover, uDisc, uTime; uniform sampler2D uNoise;
      void main() {
        vec3 d = normalize(vD); float y = max(d.y, 0.0);
        vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.16, y)); c = mix(c, uZen, smoothstep(0.1, 0.7, y));
        float s = max(dot(d, uSun), 0.0);
        c = mix(c, uGlow, (pow(s, 6.0) * 0.3 * smoothstep(0.0, 0.09, d.y) + pow(s, 60.0) * 0.4 * smoothstep(-0.01, 0.05, d.y)) * uDisc);
        vec2 q = d.xz / (y + 0.13);
        float cl = texture2D(uNoise, q * 0.05 + uTime * 0.0004).r * 0.6 + texture2D(uNoise, q * 0.17 + uTime * 0.0007).g * 0.4;
        float k = smoothstep(0.72 - uCover * 0.45, 0.98 - uCover * 0.3, cl) * smoothstep(0.02, 0.16, y);
        c = mix(c, mix(uHor, uGlow, 0.45), k * 0.6);
        c += vec3(1.0, 0.93, 0.8) * smoothstep(0.99985, 0.99994, s) * uDisc * step(0.0, d.y);
        if (uStars > 0.01) { vec3 g = floor(d * 190.0); float h = fract(sin(dot(g, vec3(12.99, 78.23, 37.72))) * 43758.5); float r = length(fract(d * 190.0) - 0.5);
          c += vec3(0.8, 0.88, 1.0) * step(0.9965, h) * smoothstep(0.32, 0.0, r) * uStars * smoothstep(0.03, 0.3, y) * (1.0 - k); }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.frustumCulled = false; dome.renderOrder = 100; // last, so it is only painted where nothing covers it
  scene.add(dome);
  const HAZE = { smoke: [0xcfcac0, 0.25], haze: [0xd3d0c8, 0.2], mist: [0xccd2d6, 0.6], fog: [0xc9ced1, 0.85], rain: [0x9aa5ae, 0.8], storm: [0x7d8790, 0.9] };

  function apply({ night, chosen, wx, state, golden=false }) {
    let { el, az } = sunPosition(skyClock.at ?? Date.now());
    if (chosen && night && el > -5) { el = -14; az = 140; }
    if (chosen && !night && el < 3) { el = 32; az = 215; }
    const test = new URLSearchParams(location.search).get("sun"); // testing aid: ?sun=3 puts the sun 3 degrees up
    if (test) { el = +test; az = el < 20 ? 255 : 215; }
    if(golden){el=5;az=258;}
    const p = paletteAt(el), tint = HAZE[state?.kind], cover = (wx?.cover || 0) / 4;
    const lum = (c) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
    if (tint) { // thick air pulls the sky towards its own colour, as bright as the hour allows
      const t = new THREE.Color(tint[0]); t.multiplyScalar(lum(p.hor) / lum(t));
      p.hor.lerp(t, tint[1]); p.mid.lerp(t, tint[1] * 0.6); p.zen.lerp(t.clone().multiplyScalar(0.85), tint[1] * 0.4);
    }
    const dir = (e) => { const a = az * R, b = e * R; return new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)); };
    const real = dir(el), aim = el < -5 ? new THREE.Vector3(-0.45, 0.8, 0.4).normalize() : dir(Math.max(el, 24));
    u.uZen.value.copy(p.zen); u.uMid.value.copy(p.mid); u.uHor.value.copy(p.hor); u.uGlow.value.copy(p.glow); u.uSun.value.copy(real);
    u.uStars.value = p.stars * (1 - cover * 0.8) * (tint ? 0.5 : 1); u.uCover.value = cover;
    const clear = (state?.sunScale ?? 1);
    u.uDisc.value = clear > 0.6 ? 1 : 0.25;
    sun.color.copy(p.sun); sun.intensity = p.sunI * clear; light.copy(aim);
    hemi.color.copy(p.sky); hemi.groundColor.copy(p.gnd); hemi.intensity = p.hemi * (1.25 - 0.25 * clear);
    ambient.intensity = p.amb;
    scene.background = p.hor.clone(); scene.fog.color.copy(p.hor);
    scene.fog.near = state?.fogNear ?? 6800;
    scene.fog.far = state?.fogFar ?? 43000;
    waterUniforms.uFog.value.set(scene.fog.near, scene.fog.far);
    waterUniforms.uSun.value.copy(el < -5 ? aim : dir(Math.max(el, 6))); waterUniforms.uSunCol.value.copy(p.sun).multiplyScalar((el < -5 ? 0.12 : 0.8) * clear);
    waterUniforms.uZen.value.copy(p.zen); waterUniforms.uHor.value.copy(p.hor);
    waterUniforms.uLight.value = Math.max(0.12, Math.min(1, (el + 9) / 18));
    return { el, az };
  }
  const light = new THREE.Vector3(-0.45, 0.8, 0.4).normalize();
  return { apply, light, tick(now) { u.uTime.value = waterUniforms.uTime.value = (now / 1000) % 3600; } };
}
