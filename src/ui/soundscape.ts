// Earshot determines what is audible. Local beds fade down as their field recordings arrive.
import { recordings } from './recordings.ts';
import { QUIET } from '../sim/earshot.ts';
import type { Afar, Engine, Heard } from '../sim/earshot.ts';
import type { Kind } from '../sim/traffic.ts';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export interface Noises { white: AudioBuffer; pink: AudioBuffer; brown: AudioBuffer }
type Rand = () => number;

// ---- sounds worked out sample by sample, once each, the first time they are needed ----
// Each is made a small piece at a time, so that the picture never waits for one: `yield` marks where it may stop for now.
type Making = Generator<void, AudioBuffer>;

/**
 * Rain landing close by. Each drop is a tick of noise with no pitch of its own: a pitched one sounds like a dripping tap, and many of them like a
 * pot on the boil. There are so many, and so few stand out, that they run together. `low` for drops on a roof, which are duller and longer.
 */
export function* drops(c: BaseAudioContext, R: Rand, low: boolean): Making {
  const sr = c.sampleRate, secs = 3.7, b = c.createBuffer(2, Math.floor(sr * secs), sr), L = b.getChannelData(0), Q = b.getChannelData(1), n = L.length, many = Math.floor(secs * (low ? 420 : 900));
  for (let i = 0; i < many; i++) {
    const decay = low ? 0.003 + 0.006 * R() : 0.0006 + 0.0016 * R(), m = Math.floor(decay * 5 * sr), up = Math.max(1, Math.floor((low ? 0.0012 : 0.0002) * sr)), fall = Math.exp(-1 / (decay * sr)), dull = 1 - Math.exp((-2 * Math.PI * (low ? 350 + 900 * R() : 2200 + 5000 * R())) / sr);
    const amp = (0.25 + 0.75 * R() ** 3) * (low ? 0.6 : 0.3), pan = R() * 1.6 - 0.8, l = amp * (1 - Math.max(0, pan)), r = amp * (1 + Math.min(0, pan));
    let k = Math.floor(R() * n), e = 1, y = 0; for (let j = 0; j < m; j++) { y += dull * (R() * 2 - 1 - y); const v = y * e * Math.min(1, j / up); L[k] += v * l; Q[k] += v * r; e *= fall; if (++k === n) k = 0; }
    if (i % 40 === 39) yield;
  }
  return b;
}
interface Singer { /** Notes as start, length, first and last pitch. */ notes: [number, number, number, number][]; every: number; amp: number; pan: number; from: number }
/** Small animals calling over and over, a few of them at once, none quite in time with the others. */
function* chorus(c: BaseAudioContext, R: Rand, secs: number, singers: Singer[]): Making {
  const sr = c.sampleRate, b = c.createBuffer(2, Math.floor(sr * secs), sr), L = b.getChannelData(0), Q = b.getChannelData(1), n = L.length;
  for (const s of singers) for (let t = s.from; t < secs; t += s.every * (0.85 + 0.3 * R())) {
    const l = s.amp * (1 - Math.max(0, s.pan)), r = s.amp * (1 + Math.min(0, s.pan)); for (const [at, len, f0, f1] of s.notes) {
      const m = Math.floor(len * sr); let ph = 0, k = Math.floor((t + at) * sr) % n; for (let i = 0; i < m; i++) { const u = i / m; ph += (2 * Math.PI * (f0 + (f1 - f0) * u)) / sr; const v = Math.sin(ph) * 4 * u * (1 - u); L[k] += v * l; Q[k] += v * r; if (++k === n) k = 0; }
    } yield;
  }
  return b;
}
const crickets = (c: BaseAudioContext, R: Rand) => chorus(c, R, 5.3, Array.from({ length: 7 }, (_, i): Singer => { const f = 4050 + 180 * i + 90 * R(); return { notes: [0, 1, 2].map((k): [number, number, number, number] => [k * 0.034, 0.024, f, f * 0.985]), every: 0.42 + 0.3 * R(), amp: 0.05 + 0.1 * R(), pan: R() * 1.8 - 0.9, from: R() * 0.5 }; }));
/** Two notes, the second sliding up, from the trees of a warm coast at night. */
const treefrogs = (c: BaseAudioContext, R: Rand) => chorus(c, R, 7.1, Array.from({ length: 6 }, (): Singer => { const f = 1080 + 180 * R(); return { notes: [[0, 0.1, f, f], [0.16, 0.24, f * 1.55, f * 1.95]], every: 1.6 + 1.5 * R(), amp: 0.05 + 0.13 * R(), pan: R() * 1.8 - 0.9, from: R() * 1.6 }; }));
/** Single high peeps from a cool marsh. */
const peepers = (c: BaseAudioContext, R: Rand) => chorus(c, R, 6.3, Array.from({ length: 8 }, (): Singer => { const f = 2650 + 420 * R(); return { notes: [[0, 0.11, f, f * 1.09]], every: 0.9 + 0.9 * R(), amp: 0.04 + 0.1 * R(), pan: R() * 1.8 - 0.9, from: R() }; }));
/** Loops that take a moment to work out, by name. */
const LOOPS = { drops: (c, R) => drops(c, R, false), roof: (c, R) => drops(c, R, true), crickets, treefrogs, peepers } satisfies Record<string, (c: BaseAudioContext, R: Rand) => Making>;
type Loop = keyof typeof LOOPS;
/** The most time to spend on them at once, in milliseconds. */
const SLICE = 1.5;

// ---- building blocks ----

/** A steady sound. It costs nothing until it is first heard, and is taken down after some seconds of silence. */
class Bed {
  private live: { g: GainNode; all: AudioScheduledSourceNode[]; tune?: (h: Heard, t: number) => void } | null = null; private still = 0; private readonly to: AudioNode; private readonly c: BaseAudioContext; private readonly ready: () => boolean; private readonly make: (g: GainNode) => { all: AudioScheduledSourceNode[]; tune?: (h: Heard, t: number) => void };
  constructor(c: BaseAudioContext, to: AudioNode, make: Bed['make'], ready = () => true) { this.c = c; this.to = to; this.make = make; this.ready = ready; }
  get on() { return !!this.live; }
  set(level: number, h: Heard, t: number, tau = 0.6) {
    if (level > 0.0004) this.still = t; else level = 0;
    if (!this.live) { if (!level || !this.ready()) return; const g = this.c.createGain(); g.gain.value = 0; g.connect(this.to); this.live = { g, ...this.make(g) }; }
    this.live.g.gain.setTargetAtTime(level, t, tau); this.live.tune?.(h, t);
    if (!level && t - this.still > 8) { for (const s of this.live.all) s.stop(t); this.live.g.disconnect(); this.live = null; }
  }
}
interface Motor { f: number; cut: number; hum: number; wash: number }
const MOTORS: Partial<Record<Kind, Motor>> = {
  ship: { f: 34, cut: 210, hum: 0.13, wash: 0.05 }, ferry: { f: 47, cut: 280, hum: 0.085, wash: 0.09 }, tug: { f: 41, cut: 260, hum: 0.09, wash: 0.04 }, dredger: { f: 38, cut: 330, hum: 0.08, wash: 0.05 },
  powerboat: { f: 94, cut: 760, hum: 0.05, wash: 0.10 }, patrol: { f: 86, cut: 820, hum: 0.05, wash: 0.10 }, jetski: { f: 178, cut: 1700, hum: 0.04, wash: 0.07 },
};
/** One other boat's engine. It fades right out before it is given to a different boat. */
class Passing {
  id = 0; private v: { a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode; hum: GainNode; wash: GainNode; pan: StereoPannerNode | null; n: AudioBufferSourceNode; end: AudioNode } | null = null; private quietAt = 0; private c: BaseAudioContext; private to: AudioNode; private noise: AudioBuffer;
  constructor(c: BaseAudioContext, to: AudioNode, noise: AudioBuffer) { this.c = c; this.to = to; this.noise = noise; }
  set(e: Engine | undefined, t: number) {
    const c = this.c; if (this.id > 0 && e?.id !== this.id) { this.id = -1; this.quietAt = t; this.v?.hum.gain.setTargetAtTime(0, t, 0.25); this.v?.wash.gain.setTargetAtTime(0, t, 0.25); return; }
    if (!e) { if (this.v && t - this.quietAt > 8) this.stop(t); return; } if (this.id < 0 && t - this.quietAt < 1.4) return;
    const m = MOTORS[e.kind]; if (!m) return; this.id = e.id;
    if (!this.v) {
      const a = c.createOscillator(), b = c.createOscillator(), f = c.createBiquadFilter(), hum = c.createGain(), wash = c.createGain(), n = c.createBufferSource(), w = c.createBiquadFilter(), pan = typeof c.createStereoPanner === 'function' ? c.createStereoPanner() : null, end: AudioNode = pan ?? this.to;
      a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; hum.gain.value = wash.gain.value = 0; n.buffer = this.noise; n.loop = true; w.type = 'bandpass'; w.frequency.value = 620; w.Q.value = 0.5; a.connect(f); b.connect(f); f.connect(hum).connect(end); n.connect(w).connect(wash).connect(end); pan?.connect(this.to); a.start(); b.start(); n.start(0, 1); this.v = { a, b, f, hum, wash, pan, n, end };
    }
    const v = this.v, f = m.f * (0.7 + 0.3 * e.push), go = (p: AudioParam, x: number, s = 0.3) => p.setTargetAtTime(x, t, s);
    go(v.a.frequency, f); go(v.b.frequency, f * 0.502); go(v.f.frequency, m.cut * (0.55 + 0.75 * e.near)); go(v.hum.gain, m.hum * e.near * (0.5 + 0.5 * e.push)); go(v.wash.gain, m.wash * e.near * e.push); if (v.pan) go(v.pan.pan, clamp(e.pan * 0.85, -1, 1));
  }
  stop(t: number) { const v = this.v; if (!v) return; v.a.stop(t); v.b.stop(t); v.n.stop(t); (v.pan ?? v.hum).disconnect(); this.v = null; this.id = 0; }
}

/** How lively a town is: rush hours, evenings, and the dead of night. */
export const bustle = (hour: number) => { const at = [0.45, 0.3, 0.22, 0.2, 0.25, 0.42, 0.7, 0.95, 1, 0.88, 0.82, 0.85, 0.88, 0.86, 0.85, 0.9, 0.97, 1, 0.98, 0.9, 0.85, 0.78, 0.68, 0.56], h = ((hour % 24) + 24) % 24, i = h | 0; return at[i] + (at[(i + 1) % 24] - at[i]) * (h - i); };
/** Strikes of the town clock, which only sounds every third hour, because an hour can pass in a minute here. */
export const strikes = (before: number, now: number) => { const a = Math.floor(before), b = Math.floor(now); return a !== b && b % 3 === 0 && (now - before + 24) % 24 < 1 ? (b % 12 || 12) / 3 : 0; };

const BELL: readonly [number, number][] = [[0.5, 0.35], [1, 0.6], [1.19, 0.32], [1.5, 0.2], [2, 0.42], [2.74, 0.18], [3.76, 0.1]], CLANG: readonly [number, number][] = [[1, 0.5], [1.76, 0.42], [2.65, 0.34], [3.84, 0.26], [5.52, 0.18]];
/** The fairground wheel's tune: note, beats. Written for the game. */
const WALTZ: readonly [number, number][] = [[587, 1], [494, 1], [587, 1], [784, 2], [740, 1], [659, 1], [523, 1], [659, 1], [880, 3], [740, 1], [587, 1], [740, 1], [988, 1], [880, 1], [784, 1], [740, 1], [659, 1], [587, 1], [784, 3]];

export class Soundscape {
  private readonly c: BaseAudioContext; private readonly n: Noises; private readonly R: Rand; private readonly most: number;
  /** Weather and water go through one, everything alive or ashore through the other, so that each can be switched off. */
  private readonly sky: GainNode; private readonly life: GainNode; private readonly cabin: BiquadFilterNode;
  private readonly beds: Record<string, Bed> = {}; private readonly boats: Passing[]; private readonly due = new Map<string, number>(); private ends: number[] = [];
  private gust = 0.5; private gustTo = 0.5; private gustAt = 0; private last = -1; private hour = -1; private skyOn = true; private lifeOn = true; private readonly store = new Map<Loop, AudioBuffer>(); private readonly making = new Map<Loop, Making>();

  /** `plain` for weak machines: fewer things at once. */
  constructor(c: BaseAudioContext, to: AudioNode, n: Noises, o: { plain?: boolean; random?: Rand } = {}) {
    this.c = c; this.n = n; this.R = o.random ?? Math.random; this.most = o.plain ? 9 : 26;
    this.sky = c.createGain(); this.life = c.createGain(); this.sky.gain.value = this.life.gain.value = 1; this.cabin = c.createBiquadFilter(); this.cabin.type = 'lowpass'; this.cabin.frequency.value = 18_000; this.cabin.Q.value = 0.4; this.sky.connect(this.cabin); this.life.connect(this.cabin); this.cabin.connect(to);
    this.boats = Array.from({ length: o.plain ? 1 : 3 }, () => new Passing(c, this.life, n.brown)); this.build();
  }
  /** How many steady sounds and engines are running, for the tests. */
  get running() { return Object.values(this.beds).filter((b) => b.on).length + this.boats.filter((b) => b.id > 0).length; }
  private get full() { return this.ends.length >= this.most; }
  /** Whether a loop is there to play. Asking for one that isn't has it made. */
  private have(k: Loop) { if (!this.store.has(k) && !this.making.has(k)) this.making.set(k, LOOPS[k](this.c, this.R)); return this.store.has(k); }
  private work() { const end = performance.now() + SLICE; for (const [k, g] of this.making) do { const r = g.next(); if (r.done) { this.store.set(k, r.value); this.making.delete(k); break; } if (performance.now() > end) return; } while (true); }

  // ---- steady sounds ----
  private loop(buf: AudioBuffer, to: AudioNode, rate = 1) { const s = this.c.createBufferSource(); s.buffer = buf; s.loop = true; if (rate !== 1) s.playbackRate.value = rate; s.connect(to); s.start(0, this.R() * 2.5); return s; }
  private filter(type: BiquadFilterType, f: number, q: number, to: AudioNode) { const b = this.c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }
  private panner(pan: number, to: AudioNode): { in: AudioNode; pan: AudioParam | null } { if (typeof this.c.createStereoPanner !== 'function') return { in: to, pan: null }; const p = this.c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); p.connect(to); return { in: p, pan: p.pan }; }
  /** The same noise from two places in its loop, one to each side, which sounds like it is all around. */
  private wide(buf: AudioBuffer, type: BiquadFilterType, f: number, q: number, to: AudioNode) { return [-0.75, 0.75].map((x) => this.loop(buf, this.filter(type, f, q, this.panner(x, to).in))); }
  private build() {
    const { c, n } = this, bed = (k: string, to: AudioNode, make: ConstructorParameters<typeof Bed>[2], loop?: Loop) => { this.beds[k] = new Bed(c, to, make, loop && (() => this.have(loop))); };
    /** Noise through one filter, from the side `pan` says. */
    const from = (k: string, to: AudioNode, buf: AudioBuffer, type: BiquadFilterType, q: number, f: (h: Heard) => number, pan: (h: Heard) => number) => bed(k, to, (g) => { const p = this.panner(0, g), b = this.filter(type, f(QUIET), q, p.in); return { all: [this.loop(buf, b)], tune: (h, t) => { b.frequency.setTargetAtTime(f(h), t, 0.5); p.pan?.setTargetAtTime(clamp(pan(h), -1, 1), t, 0.6); } }; });
    for (const key of ['rain', 'wind', 'ocean', 'birds'] as const) {
      const to = key === 'birds' ? this.life : this.sky;
      this.beds['take_' + key] = new Bed(c, to, (g) => ({
        all: [this.loop(recordings.get(c, key)!, g)],
      }), () => !!recordings.get(c, key));
    }
    bed('hiss', this.sky, (g) => ({ all: this.wide(n.pink, 'highpass', 1500, 0.3, g) }));
    bed('patter', this.sky, (g) => { const b = this.store.get('drops')!; return { all: [this.loop(b, g), this.loop(b, g, 1.37)] }; }, 'drops');
    bed('drum', this.sky, (g) => { const b = this.store.get('roof')!, f = this.filter('lowpass', 1500, 0.5, g); return { all: [this.loop(b, f), this.loop(b, f, 1.31), this.loop(b, f, 0.83)] }; }, 'roof');
    bed('roar', this.sky, (g) => ({ all: this.wide(n.brown, 'lowpass', 700, 0.3, g) }));
    from('wind', this.sky, n.brown, 'bandpass', 0.7, () => 260 + 330 * this.gust, (h) => h.windPan * 0.6);
    from('howl', this.sky, n.pink, 'bandpass', 9, (h) => 330 + 260 * this.gust + 10 * h.blow, (h) => h.windPan);
    from('rigging', this.sky, n.pink, 'bandpass', 24, (h) => 1150 + 900 * this.gust + 14 * h.blow, (h) => h.windPan * 0.5);
    from('city', this.life, n.brown, 'lowpass', 0.4, (h) => 150 + 130 * h.town.near, (h) => h.town.pan * 0.6);
    from('streets', this.life, n.pink, 'bandpass', 0.6, (h) => 560 + 340 * h.road.near, (h) => h.road.pan * 0.7);
    from('deck', this.life, n.pink, 'bandpass', 1.8, (h) => 260 + 90 * h.over, () => 0);
    from('span', this.life, n.brown, 'bandpass', 2.5, () => 170, (h) => h.spots.find((s) => s.k === 'drawspan')?.pan ?? 0);
    for (const [k, loop] of [['night', 'crickets'], ['treefrogs', 'treefrogs'], ['peepers', 'peepers']] as const) bed(k, this.life, (g) => { const p = this.panner(0, g); return { all: [this.loop(this.store.get(loop)!, p.in)], tune: (h, t) => p.pan?.setTargetAtTime(h.green.pan * 0.6, t, 0.8) }; }, loop);
    // Cicadas: a dry buzz that swells and dies away in the heat of the day.
    bed('cicadas', this.life, (g) => { const a = c.createGain(), o = c.createOscillator(), k = c.createGain(), p = this.panner(0, g); a.gain.value = 0.5; o.frequency.value = 43; k.gain.value = 0.5; o.connect(k).connect(a.gain); a.connect(p.in); o.start(); return { all: [o, this.loop(n.white, this.filter('bandpass', 5100, 7, a))], tune: (h, t) => p.pan?.setTargetAtTime(h.green.pan * 0.6, t, 0.8) }; });
  }

  // ---- single sounds ----
  /** Where a single sound goes in: far ones are duller. */
  private spot(at: Afar, bus: AudioNode = this.life, wide = 0.85): AudioNode { return this.filter('lowpass', 700 + 9000 * at.near ** 0.7, 0.3, this.panner(at.pan * wide, bus).in); }
  private started(end: number) { this.ends.push(end); }
  /** Rises in `up` seconds to `peak` and dies away by `len`. */
  private shape(peak: number, t: number, up: number, len: number, to: AudioNode) { const g = this.c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t + up); g.gain.exponentialRampToValueAtTime(0.0001, t + len); g.connect(to); return g; }
  /** A tone sliding through `f`, given as time and pitch. */
  private note(type: OscillatorType, f: readonly (readonly [number, number])[], t: number, peak: number, up: number, len: number, to: AudioNode) { const o = this.c.createOscillator(); o.type = type; f.forEach(([s, v], i) => (i ? o.frequency.exponentialRampToValueAtTime(v, t + s) : o.frequency.setValueAtTime(v, t + s))); o.connect(this.shape(peak, t, up, len, to)); o.start(t); o.stop(t + len + 0.03); }
  /** A held note, as horns make: up, level, and gone. */
  private blast(f: readonly number[], t: number, len: number, peak: number, cut: number, to: AudioNode, fall = 1) { const g = this.c.createGain(), lp = this.filter('lowpass', cut, 0.8, g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + 0.12); g.gain.setValueAtTime(peak, t + len); g.gain.linearRampToValueAtTime(0, t + len + 0.35); g.connect(to); for (const q of f) { const o = this.c.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(q * 0.97, t); o.frequency.linearRampToValueAtTime(q, t + 0.15); if (fall !== 1) { o.frequency.setValueAtTime(q, t + len - 0.1); o.frequency.linearRampToValueAtTime(q * fall, t + len + 0.2); } o.connect(lp); o.start(t); o.stop(t + len + 0.4); } }
  /** A rush of noise whose pitch moves through `f`. */
  private rush(buf: AudioBuffer, type: BiquadFilterType, q: number, f: readonly (readonly [number, number])[], t: number, peak: number, up: number, len: number, to: AudioNode) { const s = this.c.createBufferSource(), b = this.filter(type, f[0][1], q, this.shape(peak, t, up, len, to)); s.buffer = buf; s.loop = true; f.forEach(([d, v], i) => (i ? b.frequency.exponentialRampToValueAtTime(v, t + d) : b.frequency.setValueAtTime(v, t + d))); s.connect(b); s.start(t, this.R() * 2); s.stop(t + len + 0.05); }
  private bell(parts: readonly [number, number][], f: number, t: number, peak: number, ringing: number, to: AudioNode) { for (const [k, a] of parts) this.note('sine', [[0, f * k]], t, peak * a, 0.004, ringing / k ** 0.6, to); }

  /** Whether something that comes along every `lo` to `hi` seconds is due now. */
  private now(k: string, t: number, lo: number, hi: number, fits = true): boolean {
    const gap = () => lo + (hi - lo) * this.R(), d = this.due.get(k); if (d === undefined) { this.due.set(k, t + gap() * this.R()); return false; }
    if (d > t + hi) this.due.set(k, t + gap()); if (d > t) return false; this.due.set(k, t + gap()); return fits && !this.full;
  }

  /** Brings everything into line with what is around, about ten times a second. `t` is the audio clock. */
  set(h: Heard, t: number, sky = true, life = true) {
    const { beds: B, R } = this, dt = this.last < 0 ? 0 : clamp(t - this.last, 0, 1); this.last = t; this.ends = this.ends.filter((e) => e > t); this.work();
    if (sky !== this.skyOn) { this.skyOn = sky; this.sky.gain.setTargetAtTime(sky ? 1 : 0, t, 0.12); } if (life !== this.lifeOn) { this.lifeOn = life; this.life.gain.setTargetAtTime(life ? 1 : 0, t, 0.12); }
    this.cabin.frequency.setTargetAtTime(h.inside ? 2600 : 18_000, t, 0.25);
    if (t > this.gustAt) { this.gustAt = t + 0.8 + 2.6 * R(); this.gustTo = R(); } this.gust += (this.gustTo - this.gust) * (1 - Math.exp(-dt / 0.9));

    // weather
    const k = sky ? 1 : 0, rain = clamp(h.rain, 0, 1), under = Math.max(h.roof, h.inside * 0.75), open = 1 - 0.55 * h.roof;
    B.take_rain.set(k * 0.19 * rain * open, h, t, 0.9);
    B.take_ocean.set(k * 0.26 * h.surf.near * open, h, t, 1.2);
    const drizzle = B.take_rain.on ? k * 0.18 : k;
    B.hiss.set(drizzle * 0.17 * rain ** 1.15 * open, h, t, 0.9); B.patter.set(drizzle * 0.3 * rain ** 0.7 * (1 - 0.8 * h.roof) * (rain > 0.02 ? 1 : 0), h, t, 0.9); B.drum.set(k * rain ** 0.7 * (0.05 + 0.5 * under) * (rain > 0.02 ? 1 : 0), h, t, 0.9); B.roar.set(k * 0.17 * rain * rain * (0.5 + 0.5 * h.squall), h, t, 1.2);
    const gust = 0.72 + 0.56 * this.gust, lee = 1 - 0.35 * h.roof; const breeze = k * Math.min(0.2, 0.15 * (h.wind / 20) ** 1.5) * gust * lee;
    B.take_wind.set(breeze, h, t, 0.5);
    B.wind.set(B.take_wind.on ? breeze * 0.18 : breeze, h, t, 0.5);
    B.howl.set(k * 0.42 * clamp((h.blow - 8.5) / 9, 0, 1) ** 1.4 * gust * gust * lee, h, t, 0.45); B.rigging.set(k * 0.3 * clamp((h.blow - 11) / 7, 0, 1) ** 1.5 * this.gust * lee, h, t, 0.4);
    if (sky) this.water(h, t);

    // ashore
    const q = life ? 1 : 0, busy = bustle(h.hour), dark = 1 - clamp(h.day, 0, 1), still = clamp(1 - rain * 1.6, 0, 1) * clamp(1.25 - h.blow / 14, 0, 1), dusk = h.hour > 4.5 && h.hour < 9 ? 1 : 0.35;
    B.take_birds.set(q * 0.28 * h.green.near * h.day * still * dusk, h, t, 1.5);
    B.city.set(q * 0.105 * h.town.near * (0.35 + 0.65 * busy), h, t, 1); B.streets.set(q * 0.24 * h.road.near ** 1.3 * (0.2 + 0.8 * busy) * (1 + 0.5 * rain), h, t, 1); B.deck.set(q * 0.4 * h.over * (0.3 + 0.7 * busy), h, t, 0.6); B.span.set(q * 0.32 * (h.spots.find((s) => s.k === 'drawspan')?.near ?? 0), h, t, 0.4);
    const calls = q * h.green.near * dark * still; B.night.set(0.3 * calls * (h.warm ? 0.5 : 1), h, t, 1.5); B.treefrogs.set(h.warm ? 0.3 * calls : 0, h, t, 1.5); B.peepers.set(h.lakes ? 0.24 * calls : 0, h, t, 1.5); B.cicadas.set(h.warm ? q * 0.17 * h.green.near * clamp(h.day * 1.4 - 0.4, 0, 1) * still * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.21))) : 0, h, t, 1.5);
    this.boats.forEach((p) => { if (p.id > 0 && !h.engines.some((e) => e.id === p.id)) p.set(undefined, t); }); for (const e of life ? h.engines : []) { const mine = this.boats.find((p) => p.id === e.id) ?? this.boats.find((p) => p.id <= 0); mine?.set(e, t); } for (const p of this.boats) if (p.id <= 0 || !life) p.set(undefined, t);
    if (life) { this.streets(h, t, busy); this.harbor(h, t, busy); this.animals(h, t, dark, still, dusk); } this.hour = h.hour;
  }

  private water(h: Heard, t: number) {
    const { n, R } = this, rough = clamp(h.sea, 0, 1.8);
    if (!this.beds.take_ocean.on && h.surf.near > 0.03 && this.now('surf', t, 3.2, 6.8)) { const big = 0.7 + 0.6 * R(), len = 3.6 + 1.6 * R(); this.rush(n.pink, 'lowpass', 0.4, [[0, 320], [1.2, 1100 + 1500 * h.surf.near], [len, 380]], t, 0.42 * h.surf.near * big, 1.2, len, this.panner(h.surf.pan * 0.8 + (R() - 0.5) * 0.3, this.sky).in); this.started(t + len); }
    if (rough > 0.3 && this.now('crest', t, 1.6, 5)) { const p = this.panner(clamp(h.windPan * 1.2, -0.9, 0.9), this.sky), len = 1.8 + 1.2 * R(); p.pan?.setTargetAtTime(clamp(-h.windPan * 1.2, -0.9, 0.9), t + 0.3, 0.8); this.rush(n.pink, 'bandpass', 0.6, [[0, 520], [0.7, 1500], [len, 600]], t, 0.16 * Math.min(1.2, rough) * (0.6 + 0.6 * R()), 0.6, len, p.in); this.started(t + len); }
    // Small water against a hull that is hardly moving: slow, soft washes, never a pitched blip, which sounds like bubbles
    if (h.speed < 2 && this.now('lap', t, 1.4, 4.6 - Math.min(1.6, rough))) {
      const to = this.panner((R() - 0.5) * 1.3, this.sky).in, len = 0.7 + 0.7 * R(), a = (0.05 + 0.06 * Math.min(1, rough)) * (0.5 + 0.6 * R()), top = 420 + 380 * R();
      this.rush(n.pink, 'lowpass', 0.3, [[0, 240], [len * 0.35, top], [len, 220]], t, a, len * 0.35, len, to); if (R() < 0.5) this.rush(n.pink, 'lowpass', 0.3, [[0, 220], [len * 0.4, top * 0.8], [len, 200]], t + len * 0.6, a * 0.6, len * 0.4, len, to); this.started(t + len * 1.7);
    }
  }

  private streets(h: Heard, t: number, busy: number) {
    const { n, R } = this;
    if (h.road.near > 0.2 && this.now('car', t, 1.2, 4 + 9 * (1 - h.road.near * busy))) { const p = this.panner(clamp(h.road.pan - 0.35, -1, 1), this.life), away = R() < 0.5 ? 1 : -1, len = 2.6 + 1.6 * R(), big = R() < 0.18 ? 1.5 : 0.8; if (p.pan) { p.pan.setValueAtTime(clamp(h.road.pan - 0.35 * away, -1, 1), t); p.pan.linearRampToValueAtTime(clamp(h.road.pan + 0.35 * away, -1, 1), t + len); } this.rush(n.pink, 'bandpass', 0.8, [[0, 420], [len * 0.45, big > 1 ? 560 : 900], [len, 380]], t, 0.15 * h.road.near * big, len * 0.45, len, p.in); this.started(t + len); }
    if (h.over > 0.12 && this.now('joint', t, 0.7, 1.4 + 2.5 * (1 - busy))) { const to = this.spot({ near: h.over, pan: (R() - 0.5) * 0.8 }), gap = 0.1 + 0.05 * R(); for (const [s, a] of [[0, 1], [gap, 0.8]]) { this.note('sine', [[0, 118], [0.09, 58]], t + s, 0.13 * h.over * a, 0.005, 0.13, to); this.rush(n.brown, 'bandpass', 1.2, [[0, 420]], t + s, 0.16 * h.over * a, 0.005, 0.09, to); } this.started(t + 0.4); }
    if (h.town.near > 0.3 && this.now('carhorn', t, 9, 16 + 60 * (1 - h.town.near * busy), R() < busy)) {
      const at = { near: 0.12 + 0.2 * h.town.near * R(), pan: clamp(h.town.pan + (R() - 0.5) * 1.2, -1, 1) }, f = 350 + 110 * R(), a = 0.022 + 0.03 * h.town.near * R(), toots = R() < 0.6 ? 1 : 2, len = toots > 1 ? 0.12 : 0.18 + 0.5 * R() * R(); for (let i = 0; i < toots; i++) { this.blast([f, f * 1.255], t + i * 0.42, len, a, 1300, this.spot(at)); this.blast([f, f * 1.255], t + i * 0.42 + 0.27, len, a * 0.3, 700, this.spot({ near: 0.05, pan: -at.pan * 0.7 })); /* off the buildings opposite */ } this.started(t + 2);
    }
    // Two notes, high and low, unlike the harbor patrol's rising wail, so that nobody takes it for a chase
    if (h.town.near > 0.55 && this.now('ambulance', t, 100, 260)) { const g = this.c.createGain(), side = this.panner(clamp(h.town.pan - 0.5, -1, 1), this.life); g.connect(side.in); side.pan?.setValueAtTime(clamp(h.town.pan - 0.5, -1, 1), t); side.pan?.linearRampToValueAtTime(clamp(h.town.pan + 0.5, -1, 1), t + 9); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 4); g.gain.linearRampToValueAtTime(0, t + 9); const lp = this.filter('lowpass', 900, 0.3, g), o = this.c.createOscillator(), a = this.c.createGain(); a.gain.value = 0.016 * h.town.near; o.type = 'triangle'; for (let i = 0; i < 16; i++) o.frequency.setValueAtTime(i % 2 ? 450 : 600, t + i * 0.58); o.connect(a).connect(lp); o.start(t); o.stop(t + 9.1); this.started(t + 9); }
    if (h.town.near > 0.04 && (h.hour > 20.5 || h.hour < 6) && this.now('train', t, 90, 300)) { const to = this.spot({ near: 0.03, pan: h.town.pan }); for (const [s, len] of [[0, 1.5], [2.3, 1.5], [4.6, 0.4], [5.6, 2.3]]) this.blast([311, 370, 415, 494], t + s, len, 0.011, 900, to); this.started(t + 9); }
  }

  private harbor(h: Heard, t: number, busy: number) {
    const { n, R } = this, clock = h.spots.find((s) => s.k === 'clock'), hits = this.hour < 0 ? 0 : strikes(this.hour, h.hour);
    if (clock && hits) { const to = this.spot(clock); for (let i = 0; i < hits; i++) this.bell(BELL, 208, t + i * 2.1, 0.13 * clock.near, 4.2, to); this.started(t + hits * 2.1 + 3); }
    const tick = 3.2 - 2.2 * clamp(h.blow / 12, 0, 1); if (h.masts.near > 0.05 && h.blow > 2 && this.now('halyard', t, tick * 0.4, tick * 2.2)) { const to = this.spot({ near: 0.6, pan: clamp(h.masts.pan + (R() - 0.5) * 0.9, -1, 1) }), f = 1750 + 1500 * R(), m = 2 + Math.floor(R() * 5); let s = t; for (let i = 0; i < m; i++) { const a = 0.02 * h.masts.near * (0.4 + 0.6 * R()); this.note('sine', [[0, f]], s, a, 0.002, 0.16, to); this.note('sine', [[0, f * 2.32]], s, a * 0.5, 0.002, 0.07, to); s += 0.11 + 0.26 * R(); } this.started(s + 0.2); }
    if (h.tied && this.now('creak', t, 5, 22 - 10 * clamp(h.blow / 14, 0, 1))) { const f = 150 + 130 * R(), len = 0.4 + 0.5 * R(), g = this.filter('bandpass', 560 + 200 * R(), 5, this.panner((R() - 0.5) * 1.2, this.life).in); this.note('sawtooth', [[0, f], [len * 0.6, f * 1.35], [len, f * 1.1]], t, 0.035 + 0.02 * clamp(h.blow / 14, 0, 1), len * 0.5, len, g); this.started(t + len); }
    const drew = h.spots.find((s) => s.k === 'drawbell'); if (drew && this.now('drawbell', t, 0.4, 0.44)) { this.bell(CLANG, 1040, t, 0.085 * drew.near, 0.5, this.spot(drew)); this.started(t + 0.5); }
    const flag = h.spots.find((s) => s.k === 'flags'); if (flag && h.blow > 3 && this.now('flag', t, 0.15, 1.1)) { this.rush(n.pink, 'bandpass', 1.3, [[0, 520], [0.07, 260]], t, 0.09 * flag.near * clamp(h.blow / 10, 0.2, 1), 0.012, 0.1, this.spot(flag)); this.started(t + 0.1); }
    const crane = h.spots.filter((s) => s.k === 'crane').slice(0, 2); if (crane.length) {
      if (this.now('clang', t, 3, 15)) { const s = crane[Math.floor(R() * crane.length)], to = this.spot({ near: s.near * 0.6, pan: s.pan }), f = 190 + 240 * R(); this.bell(CLANG, f, t, 0.11 * s.near, 0.9 + 0.6 * R(), to); this.rush(n.brown, 'lowpass', 0.5, [[0, 700], [0.3, 140]], t, 0.3 * s.near, 0.006, 0.45, to); if (R() < 0.4) this.bell(CLANG, f * 1.12, t + 0.28, 0.06 * s.near, 0.8, to); this.started(t + 1.5); }
      if (this.now('reversing', t, 25, 80, R() < 0.3 + 0.7 * busy)) { const s = crane[0], to = this.filter('lowpass', 1900, 0.3, this.spot({ near: s.near * 0.5, pan: s.pan })), m = 5 + Math.floor(R() * 5); for (let i = 0; i < m; i++) this.blast([1120], t + i * 0.98, 0.3, 0.02 * s.near, 1700, to); this.started(t + m); }
    }
    const wheel = h.spots.find((s) => s.k === 'wheel'); if (wheel && h.hour > 9.5 && h.hour < 23 && h.rain < 0.4 && this.now('waltz', t, 24, 60)) {
      const to = this.filter('lowpass', 2400, 0.4, this.spot(wheel)), beat = 0.31, a = 0.05 * wheel.near; let s = t; for (const [f, b] of WALTZ) { this.note('triangle', [[0, f]], s, a, 0.03, b * beat * 0.95, to); this.note('square', [[0, f * 2]], s, a * 0.14, 0.03, b * beat * 0.8, to); s += b * beat; }
      if (this.most > 10) [196, 262, 294, 196, 262, 294, 294, 196].forEach((f, i) => { for (const [b, q] of [[0, 0.5], [1, 1.5], [2, 1.5]]) this.note('triangle', [[0, f * q]], t + (i * 3 + b) * beat, a * 0.4, 0.02, beat * 0.7, to); }); this.started(s);
    }
    for (const s of h.spots.filter((q) => q.k === 'buoy').slice(0, 2)) if (this.now(`b${s.id}`, t, 1.4 / (0.45 + h.sea), 5.5 / (0.45 + h.sea))) { const f = 430 + (s.id % 7) * 34, to = this.spot(s); this.bell(BELL, f, t, 0.15 * s.near * (0.5 + 0.5 * R()), 2.4, to); if (R() < 0.35) this.bell(BELL, f, t + 0.45, 0.07 * s.near, 2, to); this.started(t + 1.6); }
    // Foghorns: each keeps its own time and note, a long low blast that drops at the end
    if (h.fog > 0.3) for (const s of h.spots.filter((q) => q.k === 'foghorn').slice(0, 3)) { const gap = 19 + (s.id * 7) % 13; if (this.now(`f${s.id}`, t, gap, gap + 0.5)) { const f = 118 + (s.id * 29) % 62; this.blast([f, f * 1.006, f * 1.5], t, 2.3, 0.1 * clamp(s.near * 1.6, 0.1, 1) * clamp(h.fog * 1.5, 0, 1), 360 + 420 * s.near, this.panner(s.pan * 0.7, this.life).in, 0.62); this.started(t + 3); } }
    if (h.ship && this.now('shiphorn', t, h.fog > 0.4 ? 38 : 110, h.fog > 0.4 ? 65 : 320)) { this.blast([87, 110, 131], t, h.fog > 0.4 ? 4 : 2.6, 0.12 * clamp(h.ship.near * 1.4, 0.06, 1), 380 + 500 * h.ship.near, this.panner(h.ship.pan * 0.8, this.life).in); this.started(t + 4); }
  }

  private animals(h: Heard, t: number, dark: number, still: number, dawn: number) {
    const { n, R } = this;
    if (h.shore.near > 0.05 && h.day > 0.25 && h.rain < 0.6 && this.now('gull', t, 5, 14 + 30 * (1 - h.shore.near))) {
      const at = { near: 0.25 + 0.5 * R() * h.shore.near, pan: clamp(h.shore.pan * 0.5 + (R() - 0.5) * 1.7, -1, 1) }, to = this.filter('bandpass', 2100, 0.7, this.spot(at)), f = 780 + 260 * R(), m = R() < 0.45 ? 1 + Math.floor(R() * 2) : 4 + Math.floor(R() * 5), a = 0.085 * at.near * (0.5 + 0.5 * h.shore.near); let s = t;
      for (let i = 0; i < m; i++) { const len = i ? 0.2 + 0.08 * R() : 0.42, up = f * (1 + 0.05 * R()); this.note('sawtooth', [[0, up], [len * 0.25, up * 1.62], [len * 0.6, up * 1.42], [len, up * 0.95]], s, a, len * 0.2, len, to); this.note('sine', [[0, up * 2], [len * 0.25, up * 3.24], [len, up * 1.9]], s, a * 0.5, len * 0.2, len, to); s += len + (m > 3 ? 0.07 : 0.35 + 0.5 * R()); } this.started(s);
    }
    const herd = h.spots.find((s) => s.k === 'lions'); if (herd && this.now('lions', t, 1.6, 7)) { const to = this.spot({ near: herd.near, pan: clamp(herd.pan + (R() - 0.5) * 0.5, -1, 1) }), f = 190 + 130 * R(), m = 3 + Math.floor(R() * 8), beat = 0.24 + 0.12 * R(); for (let i = 0; i < m; i++) { const v = this.filter('bandpass', 620 + 180 * R(), 1.8, to), s = t + i * beat; this.note('sawtooth', [[0, f], [0.05, f * 1.28], [0.16, f * 0.9]], s, 0.36 * herd.near * (0.7 + 0.3 * R()), 0.03, 0.19, v); } this.started(t + m * beat); }
    if (h.green.near > 0.08 && h.day > 0.12 && this.now('songbird', t, 2.2, 7 + 14 * (1 - dawn), still > 0.3)) { const to = this.spot({ near: 0.5, pan: clamp(h.green.pan * 0.6 + (R() - 0.5) * 1.2, -1, 1) }), f = 2300 + 2300 * R(), m = 3 + Math.floor(R() * 6), up = 0.75 + 0.6 * R(), beat = 0.09 + 0.13 * R(), same = R() < 0.5; for (let i = 0; i < m; i++) { const q = same ? f : f * (0.8 + 0.45 * R()); this.note('sine', [[0, q], [beat * 0.8, q * up]], t + i * beat, 0.022 * h.green.near * (0.4 + 0.6 * dawn) * still, 0.012, beat * 0.9, to); } this.started(t + m * beat); }
    if (h.lakes && dark > 0.6 && h.town.near < 0.45 && this.now('loon', t, 25, 80, still > 0.3)) { const pan = R() * 1.6 - 0.8, f = 560 + 90 * R(); for (const [s, a, near] of [[0, 1, 0.4], [0.62, 0.35, 0.1], [1.2, 0.16, 0.05]]) { const to = this.spot({ near, pan: s ? -pan * 0.6 : pan }); this.note('sine', [[0, f], [0.35, f * 1.03], [0.6, f * 1.52], [1.5, f * 1.5], [1.9, f * 1.02], [2.4, f]], t + s, 0.06 * a, 0.3, 2.5, to); } this.started(t + 3.5); }
    const whale = h.spots.find((s) => s.k === 'whale'); if (whale && this.now('whale', t, 9, 24)) { const to = this.spot(whale); this.rush(n.white, 'bandpass', 0.8, [[0, 900], [0.25, 620], [1.5, 300]], t, 0.34 * whale.near, 0.06, 1.5, to); this.rush(n.brown, 'lowpass', 0.4, [[0, 380], [1.1, 160]], t, 0.3 * whale.near, 0.1, 1.2, to); this.started(t + 1.5); }
  }
}
