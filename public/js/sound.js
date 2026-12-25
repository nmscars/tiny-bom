// Sounds made on the spot from noise and tones: nothing is downloaded and nothing is
// a recording. Off until the visitor asks for it.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function noiseBuffer(ctx, brown) {
  const n = ctx.sampleRate * 4, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let q = 0;
  for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { q = (q + 0.02 * w) / 1.02; d[i] = q * 3.5; } else d[i] = w; }
  // blend the join so the loop has no click
  const f = 4000; for (let i = 0; i < f; i++) d[i] = d[i] * (i / f) + d[n - f + i] * (1 - i / f);
  b._loopEnd = (n - f) / ctx.sampleRate;
  return b;
}

// Everything that makes noise, on any audio context (the tests use a silent one).
export function buildSound(ctx) {
  const white = noiseBuffer(ctx, false), brown = noiseBuffer(ctx, true);
  const out = ctx.createGain(), squeeze = ctx.createDynamicsCompressor();
  out.gain.value = 0; out.connect(squeeze); squeeze.connect(ctx.destination);
  const node = (type, f, q = 0.7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const gain = (v = 0) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = buf._loopEnd; s.start(0, Math.random() * 3); return s; };
  const chain = (...n) => { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; };

  // engine: a deep rumble, a rush of air and the fan's whine
  const place = ctx.createStereoPanner ? ctx.createStereoPanner() : gain(1), far = node("lowpass", 6000, 0.3);
  chain(far, place, out);
  const rumble = gain(), rumbleF = node("lowpass", 160), rush = gain(), rushF = node("bandpass", 700, 0.5), whine = gain();
  chain(loop(brown), rumbleF, rumble, far); chain(loop(white), rushF, rush, far);
  const tones = [1, 1.504].map((k) => { const o = ctx.createOscillator(); o.type = "triangle"; o.frequency.value = 900 * k; o._k = k; o.start(); o.connect(whine); return o; });
  whine.connect(far);
  // propellers: a beat instead of a whine
  const prop = gain(), saw = ctx.createOscillator(), propF = node("lowpass", 420); saw.type = "sawtooth"; saw.frequency.value = 92; saw.start(); chain(saw, propF, prop, far);
  // inside the cabin, and the open air
  const cabin = gain(), air = gain(); chain(loop(brown), node("lowpass", 300), cabin, out); chain(loop(white), node("lowpass", 850), air, cabin); air.gain.value = 0.1;
  const field = gain(), fieldF = node("bandpass", 380, 0.4); chain(loop(brown), fieldF, field, out);

  const to = (param, v, s = 0.25) => param.setTargetAtTime(v, ctx.currentTime, s);
  const burst = (buf, f, q, level, secs, at = 0, into = far) => {
    const s = ctx.createBufferSource(), g = gain(), t = ctx.currentTime + at; s.buffer = buf;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
    chain(s, node("bandpass", f, q), g, into); s.start(t, Math.random() * 2); s.stop(t + secs + 0.05);
  };
  return {
    out,
    volume(v, s = 0.3) { to(out.gain, v, s); },
    // power 0…1, near 0…1 (how close), side −1…1, seated in the cabin or outside
    set({ power = 0, near = 0, side = 0, seated = false, speed = 0, propeller = false, high = 0 }) {
      const loud = near * (seated ? 0.32 : 1), jet = propeller ? 0.25 : 1;
      to(rumble.gain, loud * (0.1 + power * 0.95));
      to(rush.gain, loud * power * power * 0.34 + loud * 0.012);
      to(whine.gain, loud * jet * (0.006 + 0.02 * power * (1 - power * 0.6)));
      to(prop.gain, propeller ? loud * (0.03 + power * 0.12) : 0);
      to(rumbleF.frequency, 110 + power * 230, 0.5); to(rushF.frequency, 420 + power * 700, 0.5);
      for (const o of tones) to(o.frequency, (650 + power * 1350) * o._k, 0.9);
      to(far.frequency, seated ? 620 : 500 + near * near * 9500);
      if (place.pan) to(place.pan, clamp(side, -0.85, 0.85));
      to(cabin.gain, seated ? 0.16 + clamp(speed / 160, 0, 1) * 0.4 : 0);
      to(field.gain, seated ? 0 : 0.05 * (1 - clamp(high / 2500, 0, 0.6)));
    },
    touchdown(near, seated) {
      const k = clamp(near, 0, 1);
      if (seated) { burst(brown, 90, 0.8, 1.6, 0.7, 0, out); return; }
      burst(white, 2300, 5, k * 0.5, 0.28); burst(white, 1850, 6, k * 0.4, 0.24, 0.16); burst(brown, 140, 0.7, k * 1.4, 0.8);
    },
    chime() { // the cabin's "you may unfasten your seat belts"
      const o = ctx.createOscillator(), g = gain(), t = ctx.currentTime; o.frequency.value = 587; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4); chain(o, g, out); o.start(t); o.stop(t + 1.5);
    },
  };
}

const POWER = { approach: 0.36, holding: 0.42, rollout: 0.2, taxi: 0.15, parked: 0, gate: 0.04, pushback: 0.08, lineup: 0.22, takeoff: 1, climb: 0.82 };
export function powerOf(p) {
  if (p.mover) {
    const ph = p.mover.phase, v = p.mover.speed;
    if (p.atGate || (p.mover.done && p.onGround)) return 0;
    if (ph === "rollout") return v > 38 ? 0.72 : 0.16; // reverse thrust, then idle
    if (ph === "takeoff") return v < 3 ? 0.3 : 1;
    return POWER[ph] ?? 0.2;
  }
  if (p.onGround) return (p.ac?.gs || 0) > 60 ? 0.9 : (p.ac?.gs || 0) > 2 ? 0.15 : 0;
  return (p.ac?.baro_rate ?? 0) > 500 ? 0.82 : 0.38;
}

export function createSound({ camera }) {
  let ctx = null, s = null, on = false, wasAir = new WeakMap(), chimed = new WeakSet(), wait = 0;
  document.addEventListener("visibilitychange", () => { if (on && ctx) document.hidden ? ctx.suspend() : ctx.resume(); });
  return {
    get on() { return on; },
    toggle(want = !on) {
      if (want && !ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        ctx = new AC(); s = buildSound(ctx);
      }
      on = want;
      if (ctx) { if (on) ctx.resume(); s.volume(on ? 0.75 : 0); if (!on) setTimeout(() => { if (!on) ctx.suspend(); }, 1200); }
      return true;
    },
    // planes: those being drawn. inside: the plane whose cabin we sit in. still: a paused replay.
    update(dt, planes, { inside = null, still = false } = {}) {
      if (!on || (wait -= dt) > 0) return;
      wait = 0.1;
      const eye = camera.position, e = camera.matrixWorld.elements;
      let best = null, top = 0, side = 0;
      for (const p of planes) {
        const d = p === inside ? 6 : p.pos.distanceTo(eye), near = clamp(75 / (d + 45), 0, 1) ** 0.9, power = powerOf(p);
        const air = !p.onGround;
        if (wasAir.get(p) && !air && (p.mover?.speed || (p.ac?.gs || 0) * 0.51) > 40 && !still) s.touchdown(near * 1.2, p === inside);
        wasAir.set(p, air);
        const loud = near * (0.12 + power) * (p === inside ? 9 : 1);
        if (loud > top) { top = loud; best = { p, near, power }; side = ((p.pos.x - eye.x) * e[0] + (p.pos.y - eye.y) * e[1] + (p.pos.z - eye.z) * e[2]) / Math.max(1, d); }
      }
      const seated = !!inside;
      if (seated && inside.onGround && inside.mover?.done && !chimed.has(inside.mover)) { chimed.add(inside.mover); s.chime(); }
      s.set({ power: still ? 0 : best?.power ?? 0, near: still ? 0.15 : best?.near ?? 0, side: seated ? 0 : side, seated, speed: inside?.mover?.speed ?? (inside?.ac?.gs || 0) * 0.51, propeller: !!best?.p.prop, high: eye.y });
    },
    _parts: () => ({ ctx, s }),
  };
}
