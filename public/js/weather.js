// Real Mumbai weather on the model: haze, cloud and rain from the airport's
// latest weather report (see api/weather.js). Pure description helpers are
// exported separately so they can be tested in Node.
import * as THREE from "three";

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

export function weatherKind(wx) {
  const s = (wx?.wx || "").toUpperCase();
  if (/TS/.test(s)) return "storm";
  if (/RA|DZ|SH/.test(s)) return "rain";
  if (/FG/.test(s)) return "fog";
  if (/BR/.test(s)) return "mist";
  if (/FU/.test(s)) return "smoke";
  if (/HZ|DU|SA/.test(s)) return "haze";
  return "clear";
}

const KIND_WORDS = { storm: "thunderstorm", rain: "rain", fog: "fog", mist: "mist", smoke: "smoky haze", haze: "haze" };
const COVER_WORDS = ["clear skies", "a few clouds", "scattered clouds", "mostly cloudy", "overcast"];

// "28° · smoky haze · light wind from the east-north-east"
export function describeWeather(wx, t = (s) => s) {
  if (!wx) return null;
  const parts = [];
  if (wx.temp != null) parts.push(`${Math.round(wx.temp)}°C`);
  const kind = weatherKind(wx);
  parts.push(t(kind !== "clear" ? KIND_WORDS[kind] : COVER_WORDS[wx.cover || 0]));
  if (!wx.wspd || wx.wspd < 3) parts.push(t("calm"));
  else {
    const strength = wx.wspd < 8 ? "light wind" : wx.wspd < 16 ? "breezy" : "windy";
    parts.push(wx.wdir == null ? t(`${strength}, shifting`) : t(`${strength} from the {c}`, { c: t(COMPASS[Math.round(wx.wdir / 45) % 8]) }).replace("{c}", COMPASS[Math.round(wx.wdir / 45) % 8]));
  }
  return parts.join(" · ");
}

function cloudTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  for (let i = 0; i < 7; i++) {
    const x = 34 + Math.random() * 60, y = 50 + Math.random() * 28, r = 22 + Math.random() * 18;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.9)"); grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Visual approximations from the same report used by the airport weather panel.
export function weatherEffects(wx) {
  const codes = String(wx?.wx || "").toUpperCase().split(/\s+/);
  let rain = 0;
  for (const code of codes) {
    if (!/RA|DZ/.test(code) || code.startsWith("VC")) continue;
    const intensity = code.startsWith("+") ? 1 : code.startsWith("-") ? .32 : .68;
    rain = Math.max(rain, intensity * (code.includes("DZ") ? .55 : 1));
  }
  const wind = Number.isFinite(wx?.wdir) ? Math.min(.85, (wx.wspd || 0) / 32) : 0;
  const angle = (wx?.wdir || 0) * Math.PI / 180;
  const vis = Math.max(0, wx?.visKm ?? (weatherKind(wx) === "fog" ? 1 : 10));
  const far = Math.min(43000, 2600 + 404 * vis * vis, 43000 - rain * 31000);
  const moist = Number.isFinite(wx?.dewpoint) && Number.isFinite(wx?.temp)
    ? Math.max(0, 1 - Math.max(0, wx.temp - wx.dewpoint) / 5) : 0;
  return {rain, moisture:Math.max(rain,moist), driftX:-Math.sin(angle)*wind,
    driftZ:Math.cos(angle)*wind, fogNear:far*.16, fogFar:far};
}

export function createWeather(scene, { mobile = false } = {}) {
  const group = new THREE.Group(); group.name = "weather"; scene.add(group);

  // clouds sit in a ring around the airport so they frame the view without hiding it
  const cloudMat = new THREE.SpriteMaterial({ map: cloudTexture(), transparent: true, opacity: 0.55, depthWrite: false, fog: true });
  const clouds = [];
  for (let i = 0; i < 40; i++) {
    const s = new THREE.Sprite(cloudMat);
    const a = Math.random() * Math.PI * 2, r = 7000 + Math.random() * 20000;
    const w = 2500 + Math.random() * 3500;
    s.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    s.scale.set(w, w * 0.45, 1);
    s.visible = false;
    group.add(s); clouds.push(s);
  }

  // rain: short streaks in a box that follows the camera's focus
  const N = mobile ? 1200 : 2600;
  const pos = new Float32Array(N * 6);
  const seeds = new Float32Array(N * 3).map(() => Math.random());
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0xc8d2dc, transparent: true, opacity: 0.45, depthWrite: false });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false; rain.visible = false; group.add(rain);
  let fall = 0, driftX = 0, driftZ = 0;

  let current = null;
  const state = { fogNear: 14000, fogFar: 60000, sunScale: 1, kind: "clear", wet:0, rain:0, moisture:0 };
  // lightning in a thunderstorm: a brief bluish-white flash now and then
  const flash = new THREE.AmbientLight(0xdfe8ff, 0); scene.add(flash);
  let nextFlash = 4, flashT = 0;

  function apply(wx, night) {
    current = wx || current;
    const w = current;
    const kind = weatherKind(w);
    state.kind = kind;
    Object.assign(state, weatherEffects(w));
    state.wet = Math.max(state.wet, Math.sqrt(state.rain));
    const dayTint = { smoke: 0xd9d1c1, haze: 0xdcd6c8, mist: 0xd5d9dc, fog: 0xd0d4d7, rain: 0xbcc3c8, storm: 0xa9b0b6 }[kind] ?? 0xe7e3da;
    const nightTint = { rain: 0x0e1622, storm: 0x0b111b, smoke: 0x161c28, haze: 0x161c28 }[kind] ?? 0x111b2b;
    const tint = night ? nightTint : dayTint;
    scene.background = new THREE.Color(tint);
    scene.fog.color.setHex(tint);
    scene.fog.near = state.fogNear; scene.fog.far = state.fogFar;
    const cover = w?.cover || 0;
    state.sunScale = (1 - 0.13 * cover) * (kind === "rain" ? 0.6 : kind === "storm" ? 0.45 : 1);
    const count = [0, 6, 14, 26, 40][cover] + (kind === "rain" || kind === "storm" ? 10 : 0);
    // a low monsoon cloud base really is low: approaching planes slip out of it
    const height = Math.min(2600, Math.max(cover >= 3 ? 300 : 900, (w?.base || 3000) * 0.3048));
    clouds.forEach((c, i) => { c.visible = i < Math.min(40, count); c.position.y = height + (i % 5) * 120; });
    cloudMat.color.setHex(night ? 0x2a3344 : kind === "rain" || kind === "storm" ? 0xaab2ba : 0xffffff);
    cloudMat.opacity = cover >= 3 ? 0.7 : 0.55;
    rain.visible = state.rain > 0;
    rainMat.opacity = .21 + .32 * state.rain;
    rainGeo.setDrawRange(0, 2 * Math.round(N * state.rain));
    rainMat.color.setHex(night ? 0x6f7f95 : 0xc8d2dc);
    return state;
  }

  function tick(dt, target, camDist) {
    if (state.kind === "storm") {
      nextFlash -= dt;
      if (nextFlash <= 0) { flashT = 0.35; nextFlash = 5 + Math.random() * 12; }
    }
    if (flashT > 0) {
      flashT = Math.max(0, flashT - dt);
      // a double flicker, as real lightning does
      flash.intensity = flashT > 0.22 ? 2.2 : flashT > 0.15 ? 0.3 : flashT > 0.05 ? 1.6 : 0;
    } else flash.intensity = 0;
    if (!rain.visible) {
      state.wet = Math.max(0, state.wet - dt/180);
      return;
    }
    const size = Math.min(6000, Math.max(260, camDist * 1.1));
    const h = size * 0.6, len = size * 0.025;
    fall = (fall + dt * size * 0.9) % h;
    driftX = (driftX + dt * .9 * state.driftX) % 1;
    driftZ = (driftZ + dt * .9 * state.driftZ) % 1;
    for (let i = 0; i < rainGeo.drawRange.count / 2; i++) {
      const x = target.x + ((seeds[i * 3] + driftX + 1) % 1 - 0.5) * size;
      const z = target.z + ((seeds[i * 3 + 2] + driftZ + 1) % 1 - 0.5) * size;
      const y = Math.max(0,target.y - h*.35) + ((seeds[i * 3 + 1] * h - fall + h) % h);
      const o = i * 6;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      pos[o + 3] = x + len * state.driftX; pos[o + 4] = y - len; pos[o + 5] = z + len * state.driftZ;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  return { apply, tick, get weather() { return current; }, state };
}

// Height of the sun over Mumbai airport in degrees (negative = below the horizon).
// A standard low-precision solar formula; good to well under a degree.
export function sunElevation(ms, lat = 19.0887, lon = 72.8679) {
  const d = ms / 86400000 + 2440587.5 - 2451545.0; // days since J2000
  const g = ((357.529 + 0.98560028 * d) % 360) * Math.PI / 180;
  const q = (280.459 + 0.98564736 * d) % 360;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * Math.PI / 180;
  const e = (23.439 - 0.00000036 * d) * Math.PI / 180;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = ((gmst * 15 + lon) * Math.PI / 180) - ra;
  const la = lat * Math.PI / 180;
  return Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha)) * 180 / Math.PI;
}
export const isDarkInMumbai = (ms = Date.now()) => sunElevation(ms) < -4;
