// Chimes and a quiet bed of wind, water and motor, all synthesised.
let ctx: AudioContext | null = null, out: GainNode | null = null, vol = 0.7, on = true;
let bed: { wash: GainNode; washF: BiquadFilterNode; wind: GainNode; rain: GainNode; drive: Drive } | null = null, bedOn = true;

/** What the electric drive is doing: motor power -1..1, boat speed in m/s, side thrusters 0..1, and whether she is plugged in. */
export interface DriveState { throttle: number; speed: number; thrust: number; charging: boolean }
export interface Drive { set(s: DriveState, t: number, on: boolean): void }
/** An electric drive. No engine note: a clean whine that climbs with the motor, its gear mesh a little above, the inverter
 *  singing faintly under load at low speed, water off the propeller, the buzz of side thrusters, and nothing at all at rest. */
export function electricDrive(c: BaseAudioContext, to: AudioNode, noise: AudioBuffer): Drive {
  const voice = (type: OscillatorType, detune = 0) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.detune.value = detune; g.gain.value = 0; o.connect(g).connect(to); o.start(); return { o, g }; };
  const hiss = (freq: number, q: number) => { const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = noise; n.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; n.connect(f).connect(g).connect(to); n.start(); return { f, g }; };
  const whine = voice('sine'), twin = voice('sine', 9), gear = voice('triangle'), sing = voice('sine'), side = voice('triangle'), hum = voice('sine'), prop = hiss(700, 0.7), jet = hiss(1500, 1.1); hum.o.frequency.value = 120; let spin = 0, last = -1;
  return { set({ throttle, speed, thrust, charging }, t, on) {
    const load = Math.abs(throttle), dt = last < 0 ? 1 : Math.min(1, t - last); last = t; const want = Math.min(1, 0.62 * Math.min(1, speed / 13) + 0.38 * load); spin += (want - spin) * (1 - Math.exp(-dt * 3.2)); // the propeller keeps the motor turning, so it winds down with the boat
    const k = on ? 1 : 0, f = 190 + 610 * spin, turning = Math.min(1, spin * 9), regen = load < 0.05 ? Math.min(1, speed / 6) * 0.45 : 0, push = Math.max(load, regen), go = (p: AudioParam, v: number, s = 0.12) => p.setTargetAtTime(v, t, s);
    go(whine.o.frequency, f); go(twin.o.frequency, f); go(gear.o.frequency, f * 2.98); go(sing.o.frequency, 1500 + 900 * spin);
    go(whine.g.gain, k * turning * (0.004 + 0.018 * push)); go(twin.g.gain, k * turning * (0.002 + 0.010 * push)); go(gear.g.gain, k * turning * 0.0045 * push); go(sing.g.gain, k * 0.0035 * load * Math.max(0, 1 - spin * 1.6));
    go(prop.f.frequency, 420 + 900 * spin); go(prop.g.gain, k * 0.30 * load * (0.35 + 0.65 * spin)); go(side.o.frequency, 260 + 90 * thrust, 0.08); go(side.g.gain, k * 0.014 * thrust, 0.08); go(jet.g.gain, k * 0.22 * thrust, 0.1); go(hum.g.gain, k * (charging ? 0.012 : 0), 0.5);
  } };
}

function audio(): AudioContext | null {
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); if (!out) { out = ctx.createGain(); out.gain.value = on ? vol : 0; out.connect(ctx.destination); } return ctx; } catch { return null; }
}
const level = () => { if (ctx && out) out.gain.setTargetAtTime(on ? vol : 0, ctx.currentTime, 0.04); };
export const setSound = (v: boolean) => { on = v; level(); };
export const setVolume = (v: number) => { vol = v; level(); };
/** Silence while the page is out of sight. */
export const hush = (v: boolean) => { if (ctx) void (v ? ctx.suspend() : ctx.resume()).catch(() => { /* the next touch wakes it */ }); };
export const setAmbient = (v: boolean) => { bedOn = v; };

function tone(freq: number, at: number, len: number, gain = 0.12, type: OscillatorType = 'sine') {
  const c = on ? audio() : null; if (!c) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
  o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(out!); o.start(t); o.stop(t + len + 0.05);
}
export const chime = {
  engage() { tone(523, 0, 0.25); tone(784, 0.13, 0.5); },
  disengage() { tone(659, 0, 0.22); tone(440, 0.13, 0.5); },
  arrive() { [523, 659, 784].forEach((f, i) => tone(f, i * 0.12, 0.6)); },
  notice() { tone(740, 0, 0.18, 0.1); tone(740, 0.2, 0.3, 0.1); },
  alert() { for (let i = 0; i < 4; i++) { tone(880, i * 0.26, 0.12, 0.1, 'square'); tone(698, i * 0.26 + 0.13, 0.12, 0.1, 'square'); } },
  /** A few bars to set off to, plucked. */
  shanty() { [[392, 0], [523, 0.18], [523, 0.36], [659, 0.54], [587, 0.72], [523, 0.90], [587, 1.08], [784, 1.44]].forEach(([f, t], i) => { tone(f, t, i === 7 ? 1.1 : 0.32, 0.10, 'triangle'); tone(f / 2, t, 0.3, 0.05); }); tone(131, 0, 0.5, 0.09); tone(196, 0.72, 0.5, 0.08); tone(131, 1.44, 1.1, 0.09); },
  /** One wail of a siren, quieter the further off, `k` 0..1. */
  siren(k: number) { const c = on ? audio() : null; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900 + 1500 * k; o.type = 'sawtooth'; o.frequency.setValueAtTime(560, t); o.frequency.exponentialRampToValueAtTime(1250, t + 0.75); o.frequency.exponentialRampToValueAtTime(560, t + 1.9); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.012 + 0.05 * k * k, t + 0.12); g.gain.setValueAtTime(0.012 + 0.05 * k * k, t + 1.7); g.gain.linearRampToValueAtTime(0, t + 1.95); o.connect(f).connect(g).connect(out!); o.start(t); o.stop(t + 2); },
  /** The controls going dead under your hands. */
  lockdown() { [880, 620, 880, 620].forEach((f, i) => tone(f, i * 0.19, 0.17, 0.09, 'triangle')); tone(120, 0.82, 0.12, 0.2, 'square'); tone(74, 0.9, 0.34, 0.24); },
  /** Something small and loose, knocking about in a box. */
  rattle() { [0, 0.07, 0.11, 0.24, 0.29, 0.43].forEach((t, i) => tone(i % 2 ? 310 : 235, t, 0.045, 0.09 - i * 0.008, 'square')); },
  /** Something heavy going into the water. */
  plop() { tone(170, 0.62, 0.16, 0.22); tone(88, 0.68, 0.34, 0.2); tone(420, 0.84, 0.07, 0.05); },
  /** A lock letting go. */
  latch() { tone(160, 0, 0.07, 0.16, 'square'); tone(90, 0.09, 0.22, 0.2); },
  /** Thunder, `k` 0..1 for how near: a crack when it is close, a long roll when it is not, and later the further off it was. */
  thunder(k: number) {
    const c = on ? audio() : null; if (!c) return; const t = c.currentTime + (1 - k) * 5, len = 2.6 + (1 - k) * 2, n = Math.floor(c.sampleRate * len), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); let b = 0, roll = 1, to = 1;
    for (let i = 0; i < n; i++) { if (i % 2400 === 0) to = 0.25 + Math.random(); roll += (to - roll) * 0.0004; b = b * 0.985 + (Math.random() * 2 - 1) * 0.12; d[i] = b * roll * Math.min(1, i / (c.sampleRate * (0.02 + (1 - k) * 0.5))) * Math.pow(1 - i / n, 1.6); }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; f.type = 'lowpass'; f.frequency.setValueAtTime(260 + 1500 * k * k, t); f.frequency.exponentialRampToValueAtTime(120, t + len); g.gain.value = 0.22 + 0.7 * k; s.connect(f).connect(g).connect(out!); s.start(t);
  },
  /** Something hidden has been found. */
  fanfare() { [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.3], [784, 0.46], [1047, 0.58], [1319, 0.72]].forEach(([f, t], i) => { tone(f, t, i === 6 ? 1.3 : 0.24, 0.13, 'triangle'); tone(f / 2, t, i === 6 ? 1.1 : 0.2, 0.07); }); },
  /** Another right step, a little higher each time. */
  step(n: number) { tone([523, 587, 659, 784][n] ?? 784, 0, 0.16, 0.09, 'triangle'); },
  /** Somebody has sent a text. */
  text() { tone(988, 0, 0.09, 0.05); tone(1319, 0.08, 0.18, 0.05); },
  tap() { tone(1200, 0, 0.05, 0.04); },
  /** A blow to the hull: a boom and a crunch, `k` 0..1. */
  crash(k: number) {
    const c = on ? audio() : null; if (!c) return; const t = c.currentTime, len = 0.18 + 0.75 * k, n = Math.floor(c.sampleRate * len), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0); let grit = 1; for (let i = 0; i < n; i++) { if (Math.random() < 0.004) grit = 0.3 + Math.random(); d[i] = (Math.random() * 2 - 1) * grit * Math.pow(1 - i / n, 2.4); }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; f.type = 'lowpass'; f.frequency.setValueAtTime(500 + 2600 * k, t); f.frequency.exponentialRampToValueAtTime(180, t + len); g.gain.value = 0.12 + 0.5 * k; s.connect(f).connect(g).connect(out!); s.start(t);
    const o = c.createOscillator(), q = c.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.3); q.gain.setValueAtTime(0.15 + 0.4 * k, t); q.gain.exponentialRampToValueAtTime(0.0001, t + 0.3 + 0.3 * k); o.connect(q).connect(out!); o.start(t); o.stop(t + 0.7);
  },
  horn() {
    const c = on ? audio() : null; if (!c) return; const t = c.currentTime, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 1.4; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32, t + 0.06); g.gain.setValueAtTime(0.32, t + 1.15); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.7); f.connect(g).connect(out!);
    for (const q of [147, 185, 148.5, 220]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(q * 0.97, t); o.frequency.linearRampToValueAtTime(q, t + 0.12); const k = c.createGain(); k.gain.value = 0.28; o.connect(k).connect(f); o.start(t); o.stop(t + 1.8); }
  },
};

/** Browsers only allow sound after a tap or key press, so this is called from one. */
export function wake() {
  const c = audio(); if (!c || bed) return;
  const len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0); let b = 0; for (let i = 0; i < len; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 6; } for (let i = 0; i < 4000; i++) { const k = i / 4000; d[len - 4000 + i] = d[len - 4000 + i] * (1 - k) + d[i] * k; }
  const noise = (type: BiquadFilterType, freq: number, q: number) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(out!); s.start(0, Math.random() * 3); return { f, g }; };
  const w = noise('lowpass', 500, 0.4), a = noise('bandpass', 420, 0.8), r = noise('highpass', 2200, 0.2);
  bed = { wash: w.g, washF: w.f, wind: a.g, rain: r.g, drive: electricDrive(c, out!, buf) };
}
/** Water, wind (m/s), rain (0..1) and the electric drive. */
export function ambient(d: DriveState, wind: number, quiet: boolean, rain = 0) {
  if (!ctx || !bed) return; const t = ctx.currentTime, k = quiet || !bedOn ? 0 : 1, v = Math.min(1, d.speed / 13);
  bed.wash.gain.setTargetAtTime(k * (0.02 + 0.17 * v), t, 0.35); bed.washF.frequency.setTargetAtTime(320 + 1700 * v, t, 0.4); bed.wind.gain.setTargetAtTime(k * Math.min(0.13, 0.004 * wind + 0.0003 * Math.max(0, wind - 9) ** 2 + 0.02 * v), t, 0.8);
  bed.rain.gain.setTargetAtTime(k * 0.9 * rain, t, 0.9); bed.drive.set(d, t, !!k);
}
