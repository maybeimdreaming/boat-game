// Chimes and a quiet bed of wind, water and motor, all synthesised.
let ctx: AudioContext | null = null, out: GainNode | null = null, vol = 0.7, on = true;
let bed: { wash: GainNode; washF: BiquadFilterNode; wind: GainNode; motor: GainNode; o1: OscillatorNode; o2: OscillatorNode } | null = null, bedOn = true;

function audio(): AudioContext | null {
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); if (!out) { out = ctx.createGain(); out.gain.value = on ? vol : 0; out.connect(ctx.destination); } return ctx; } catch { return null; }
}
const level = () => { if (ctx && out) out.gain.setTargetAtTime(on ? vol : 0, ctx.currentTime, 0.04); };
export const setSound = (v: boolean) => { on = v; level(); };
export const setVolume = (v: number) => { vol = v; level(); };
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
  const w = noise('lowpass', 500, 0.4), a = noise('bandpass', 420, 0.8), m = c.createGain(), mf = c.createBiquadFilter(); m.gain.value = 0; mf.type = 'lowpass'; mf.frequency.value = 520; const o1 = c.createOscillator(), o2 = c.createOscillator(); o1.type = 'triangle'; o2.type = 'sawtooth'; const h = c.createGain(); h.gain.value = 0.14; o1.connect(m); o2.connect(h).connect(m); m.connect(mf).connect(out!); o1.start(); o2.start();
  bed = { wash: w.g, washF: w.f, wind: a.g, motor: m, o1, o2 };
}
/** speed in m/s, throttle -1..1, wind in m/s. */
export function ambient(speed: number, throttle: number, wind: number, quiet: boolean) {
  if (!ctx || !bed) return; const t = ctx.currentTime, k = quiet || !bedOn ? 0 : 1, v = Math.min(1, speed / 13), p = Math.abs(throttle);
  bed.wash.gain.setTargetAtTime(k * (0.02 + 0.17 * v), t, 0.35); bed.washF.frequency.setTargetAtTime(320 + 1700 * v, t, 0.4); bed.wind.gain.setTargetAtTime(k * Math.min(0.06, 0.004 * wind + 0.02 * v), t, 0.8);
  bed.motor.gain.setTargetAtTime(k * (p < 0.02 ? 0 : 0.012 + 0.03 * p), t, 0.2); const f = 70 + 150 * v + 60 * p; bed.o1.frequency.setTargetAtTime(f, t, 0.25); bed.o2.frequency.setTargetAtTime(f * 2.01, t, 0.25);
}
