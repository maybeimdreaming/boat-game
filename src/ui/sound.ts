// Chimes, maritime foley, and a quiet bed of water and per-boat electric drive, synthesised, and recorded thunder. The weather, towns, harbors
// and animals around the boat are in soundscape.ts.
import type { BoatId } from '../sim/boats.ts';
import { QUIET } from '../sim/earshot.ts';
import type { Heard } from '../sim/earshot.ts';
import { recordings } from './recordings.ts';
import { Soundscape } from './soundscape.ts';

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Synthesis parameters giving each playable boat a distinct electric drive character. */
export interface BoatSoundProfile {
  /** Base motor whine frequency at idle spin (Hz). */
  baseFreq: number;
  /** Frequency rise across full spin range (Hz). */
  freqSpan: number;
  /** Primary and secondary oscillator waveforms. */
  whineType: OscillatorType;
  twinType: OscillatorType;
  /** Detune of secondary motor oscillator in cents (wider = twin-motor chorus). */
  twinDetune: number;
  /** Stereo spread (-spread / +spread) for primary & secondary motors (0..1). */
  stereoSpread: number;
  /** Base & load-scaled gain for primary motor voice. */
  whineBase: number;
  whineLoad: number;
  /** Base & load-scaled gain for secondary motor voice. */
  twinBase: number;
  twinLoad: number;
  /** Sub-harmonic pilothouse thrum ratio (e.g. 0.5 = one octave below) & load gain. */
  subRatio: number;
  subGain: number;
  /** Gear mesh harmonic ratio and load gain. */
  gearRatio: number;
  gearGain: number;
  /** Low-speed inverter sing base/span (Hz) and gain. */
  singBase: number;
  singSpan: number;
  singGain: number;
  /** Propeller wash bandpass base/span (Hz) and gain. */
  propBase: number;
  propSpan: number;
  propGain: number;
  /** Side thruster base/span frequency (Hz). */
  sideBase: number;
  sideSpan: number;
  /** Motor spool-up/down rate (higher = nimbler response). */
  spinRate: number;
  /** Reference top speed in m/s for normalizing spin. */
  topSpeed: number;
  /** Warmth lowpass cutoff (Hz) applied to the drive bus. */
  toneCutoff: number;
}

export const BOAT_SOUND_PROFILES: Readonly<Record<BoatId, BoatSoundProfile>> = {
  /** Solstice 41: smooth mid-range electric hum. */
  yacht: {
    baseFreq: 190, freqSpan: 610,
    whineType: 'sine', twinType: 'sine', twinDetune: 9, stereoSpread: 0.14,
    whineBase: 0.004, whineLoad: 0.018, twinBase: 0.002, twinLoad: 0.010,
    subRatio: 0.5, subGain: 0.002,
    gearRatio: 2.98, gearGain: 0.0045,
    singBase: 1500, singSpan: 900, singGain: 0.0035,
    propBase: 420, propSpan: 900, propGain: 0.30,
    sideBase: 260, sideSpan: 90,
    spinRate: 3.2, topSpeed: 13.5, toneCutoff: 4200,
  },
  /** Skipjack 30: sportier, higher-pitched agile motor whine. */
  runabout: {
    baseFreq: 295, freqSpan: 890,
    whineType: 'sine', twinType: 'triangle', twinDetune: 6, stereoSpread: 0.08,
    whineBase: 0.005, whineLoad: 0.020, twinBase: 0.0025, twinLoad: 0.010,
    subRatio: 0.5, subGain: 0,
    gearRatio: 3.45, gearGain: 0.0065,
    singBase: 2150, singSpan: 1200, singGain: 0.0055,
    propBase: 580, propSpan: 1200, propGain: 0.26,
    sideBase: 325, sideSpan: 115,
    spinRate: 5.0, topSpeed: 16.5, toneCutoff: 5600,
  },
  /** Twinfin 44: dual-motor slightly detuned stereo chorus hum. */
  catamaran: {
    baseFreq: 165, freqSpan: 515,
    whineType: 'sine', twinType: 'sine', twinDetune: 22, stereoSpread: 0.58,
    whineBase: 0.0045, whineLoad: 0.016, twinBase: 0.0045, twinLoad: 0.016,
    subRatio: 0.5, subGain: 0.005,
    gearRatio: 2.52, gearGain: 0.004,
    singBase: 1350, singSpan: 760, singGain: 0.003,
    propBase: 380, propSpan: 820, propGain: 0.34,
    sideBase: 230, sideSpan: 80,
    spinRate: 2.8, topSpeed: 12.0, toneCutoff: 3800,
  },
  /** Ironclad 38: deep, heavy-torque low-frequency pilothouse thrum. */
  launch: {
    baseFreq: 96, freqSpan: 265,
    whineType: 'triangle', twinType: 'sine', twinDetune: -12, stereoSpread: 0.05,
    whineBase: 0.007, whineLoad: 0.022, twinBase: 0.004, twinLoad: 0.014,
    subRatio: 0.5, subGain: 0.018,
    gearRatio: 2.0, gearGain: 0.005,
    singBase: 940, singSpan: 480, singGain: 0.002,
    propBase: 260, propSpan: 560, propGain: 0.38,
    sideBase: 185, sideSpan: 65,
    spinRate: 1.9, topSpeed: 9.8, toneCutoff: 1900,
  },
};

interface NoiseBank {
  white: AudioBuffer;
  pink: AudioBuffer;
  brown: AudioBuffer;
}

const noiseBanks = new WeakMap<BaseAudioContext, NoiseBank>();

function crossfadeLoop(d: Float32Array) {
  const len = d.length, fade = Math.min(4000, Math.floor(len / 4));
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    d[len - fade + i] = d[len - fade + i] * (1 - k) + d[i] * k;
  }
}

/** Pre-caches shared white, pink, and brown noise buffers once per AudioContext. */
function getNoiseBank(c: BaseAudioContext): NoiseBank {
  const cached = noiseBanks.get(c);
  if (cached) return cached;

  const sr = c.sampleRate || 44100;

  // White noise (2 s): crisp splashes, sprays, crash crunch.
  const wLen = Math.max(256, Math.floor(sr * 2));
  const white = c.createBuffer(1, wLen, sr);
  const wd = white.getChannelData(0);
  for (let i = 0; i < wLen; i++) wd[i] = Math.random() * 2 - 1;
  crossfadeLoop(wd);

  // Pink noise (3 s, Kellet filter): hull slap, rain texture, line creak, wave wash.
  const pLen = Math.max(256, Math.floor(sr * 3));
  const pink = c.createBuffer(1, pLen, sr);
  const pd = pink.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < pLen; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    pd[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11, -1, 1);
    b6 = w * 0.115926;
  }
  crossfadeLoop(pd);

  // Brown noise (4 s): ambient bed (wash, wind, rain), prop churn, deep thunder roll.
  const bLen = Math.max(256, Math.floor(sr * 4));
  const brown = c.createBuffer(1, bLen, sr);
  const bd = brown.getChannelData(0);
  let b = 0;
  for (let i = 0; i < bLen; i++) {
    b = b * 0.97 + (Math.random() * 2 - 1) * 0.03;
    bd[i] = clamp(b * 6, -1, 1);
  }
  crossfadeLoop(bd);

  const bank: NoiseBank = { white, pink, brown };
  noiseBanks.set(c, bank);
  return bank;
}

let ctx: AudioContext | null = null, out: GainNode | null = null, limiter: DynamicsCompressorNode | null = null;
/** The kinds of sound that can be turned up and down on their own. */
export const GROUPS = ['water', 'motor', 'town', 'animals', 'boat', 'chimes', 'voices'] as const;
export type Group = typeof GROUPS[number];
export type Mix = Record<Group, number>;
export const evenMix = (): Mix => ({ water: 1, motor: 1, town: 1, animals: 1, boat: 1, chimes: 1, voices: 1 });
/** Reads what was saved. `weather` and `nearby` are the two switches there were before, `'0'` for off. */
export function readMix(saved: string | null, weather: string | null = null, nearby: string | null = null): Mix {
  const m = evenMix();
  if (saved === null) {
    if (weather === '0') m.water = m.motor = 0;
    if (nearby === '0') m.town = m.animals = 0;
    return m;
  }
  try {
    const o = JSON.parse(saved) as Partial<Mix> | null;
    for (const g of GROUPS) { const v = o?.[g]; if (typeof v === 'number' && Number.isFinite(v)) m[g] = clamp(v, 0, 1); }
  } catch { /* not ours: everything stays at full */ }
  return m;
}
/** What was saved as the overall volume. */
export const readVolume = (saved: string | null) => { const v = saved === null || saved.trim() === '' ? NaN : Number(saved); return Number.isFinite(v) ? clamp(v, 0, 1) : 0.7; };

let mix = evenMix(), buses: Partial<Record<Group, GainNode>> = {};
/** A kind of sound played for a moment while its volume is being set, though the game may be paused. */
let trial: { g: Group; from: number } | null = null;
let vol = 0.7, on = true, hushed = false, plain = false, activeBoat: BoatId = 'yacht', lastSlam = -Infinity;
/** Everything but voices goes through here once somebody in a room has been heard, so that it can step back while they speak. */
let under: GainNode | null = null;
let bed: { wash: GainNode; washF: BiquadFilterNode; drive: Drive; around: Soundscape } | null = null;

/** What the electric drive is doing: motor power -1..1, boat speed in m/s, side thrusters 0..1, and whether she is plugged in. */
export interface DriveState {
  throttle: number;
  speed: number;
  thrust: number;
  charging: boolean;
  /** Optional boat profile override (also configurable via setBoatSound). */
  boat?: BoatId;
  /** Optional bow wave-slam intensity (0..2, e.g. sim.boat.slam). */
  slam?: number;
  /** Optional local sea state (0..2, e.g. sim.env().sea). */
  sea?: number;
}

/** Optional extra environmental inputs for ambient(). */
export interface AmbientOpts {
  boat?: BoatId;
  slam?: number;
  sea?: number;
  /** Rolling along on wheels, in m/s, and whether that is on tarmac. */
  roll?: number;
  paved?: boolean;
  /** Everything within hearing, from sim/earshot.ts. Without it there is only the wind and rain. */
  heard?: Heard;
}

export interface Drive {
  set(s: DriveState, t: number, on: boolean): void;
  setBoat(id: BoatId): void;
  readonly boat: BoatId;
}

/** An electric drive with per-boat acoustic synthesis: clean whine, twin-motor chorus, pilothouse sub-thrum,
 *  gear mesh, low-speed inverter sing, propeller wash, side thrusters, and quiet shore-power hum. */
export function electricDrive(c: BaseAudioContext, to: AudioNode, noise: AudioBuffer, initialBoat: BoatId = 'yacht'): Drive {
  const tone = c.createBiquadFilter();
  tone.type = 'lowpass';
  tone.Q.value = 0.6;
  tone.connect(to);

  const makePanner = (pan: number): StereoPannerNode | null => {
    if (typeof c.createStereoPanner !== 'function') return null;
    const p = c.createStereoPanner();
    p.pan.value = pan;
    p.connect(tone);
    return p;
  };

  const voice = (type: OscillatorType, detune = 0, dest: AudioNode = tone) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.detune.value = detune;
    g.gain.value = 0;
    o.connect(g).connect(dest);
    o.start();
    return { o, g };
  };

  const hiss = (freq: number, q: number) => {
    const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = noise;
    n.loop = true;
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.value = 0;
    n.connect(f).connect(g).connect(to);
    n.start();
    return { f, g };
  };

  let curBoat: BoatId = initialBoat in BOAT_SOUND_PROFILES ? initialBoat : 'yacht';
  let prof = BOAT_SOUND_PROFILES[curBoat];
  tone.frequency.value = prof.toneCutoff;

  const panL = makePanner(-prof.stereoSpread);
  const panR = makePanner(prof.stereoSpread);

  const whine = voice(prof.whineType, 0, panL ?? tone);
  const twin = voice(prof.twinType, prof.twinDetune, panR ?? tone);
  const sub = voice('sine', 0, tone);
  const gear = voice('triangle', 0, tone);
  const sing = voice('sine', 0, tone);
  const side = voice('triangle', 0, to);
  const hum = voice('sine', 0, to);
  const prop = hiss(700, 0.7);
  const jet = hiss(1500, 1.1);
  hum.o.frequency.value = 120;

  let spin = 0, last = -1;

  const applyBoat = (id: BoatId, t?: number) => {
    const next: BoatId = id in BOAT_SOUND_PROFILES ? id : 'yacht';
    if (next === curBoat) return;
    curBoat = next;
    prof = BOAT_SOUND_PROFILES[next];
    whine.o.type = prof.whineType;
    twin.o.type = prof.twinType;
    if (t !== undefined) {
      twin.o.detune.setTargetAtTime(prof.twinDetune, t, 0.08);
      tone.frequency.setTargetAtTime(prof.toneCutoff, t, 0.12);
      panL?.pan.setTargetAtTime(-prof.stereoSpread, t, 0.1);
      panR?.pan.setTargetAtTime(prof.stereoSpread, t, 0.1);
    } else {
      twin.o.detune.value = prof.twinDetune;
      tone.frequency.value = prof.toneCutoff;
      if (panL) panL.pan.value = -prof.stereoSpread;
      if (panR) panR.pan.value = prof.stereoSpread;
    }
  };

  return {
    get boat() { return curBoat; },
    setBoat(id: BoatId) { applyBoat(id, c.currentTime); },
    set({ throttle, speed, thrust, charging, boat }, t, on) {
      if (boat && boat !== curBoat) applyBoat(boat, t);
      const p = prof;
      const load = Math.abs(throttle), dt = last < 0 ? 1 : Math.min(1, Math.max(0, t - last));
      last = t;
      const want = Math.min(1, 0.62 * Math.min(1, speed / p.topSpeed) + 0.38 * load);
      spin += (want - spin) * (1 - Math.exp(-dt * p.spinRate));
      const k = on ? 1 : 0;
      const f = p.baseFreq + p.freqSpan * spin;
      const turning = Math.min(1, spin * 9);
      const regen = load < 0.05 ? Math.min(1, speed / 6) * 0.45 : 0;
      const push = Math.max(load, regen);
      const go = (param: AudioParam, v: number, s = 0.12) => param.setTargetAtTime(v, t, s);

      go(whine.o.frequency, f);
      go(twin.o.frequency, f);
      go(sub.o.frequency, Math.max(36, f * p.subRatio));
      go(gear.o.frequency, f * p.gearRatio);
      go(sing.o.frequency, p.singBase + p.singSpan * spin);
      go(tone.frequency, p.toneCutoff, 0.2);

      go(whine.g.gain, k * turning * (p.whineBase + p.whineLoad * push));
      go(twin.g.gain, k * turning * (p.twinBase + p.twinLoad * push));
      go(sub.g.gain, k * turning * p.subGain * (0.35 + 0.65 * push));
      go(gear.g.gain, k * turning * p.gearGain * push);
      go(sing.g.gain, k * p.singGain * load * Math.max(0, 1 - spin * 1.6));

      go(prop.f.frequency, p.propBase + p.propSpan * spin);
      go(prop.g.gain, k * p.propGain * load * (0.35 + 0.65 * spin));
      go(side.o.frequency, p.sideBase + p.sideSpan * thrust, 0.08);
      go(side.g.gain, k * 0.014 * thrust, 0.08);
      go(jet.g.gain, k * 0.22 * thrust, 0.1);
      go(hum.g.gain, k * (charging ? 0.012 : 0), 0.5);
    },
  };
}

function audio(): AudioContext | null {
  try {
    if (typeof AudioContext === 'undefined') return null;
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended' && !hushed) void ctx.resume();
    if (!out) {
      out = ctx.createGain();
      out.gain.value = on ? vol : 0;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 6;
        limiter.ratio.value = 12;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.15;
        out.connect(limiter).connect(ctx.destination);
      } else {
        out.connect(ctx.destination);
      }
    }
    return ctx;
  } catch {
    return null;
  }
}

/** The audio, if this kind of sound is to be heard at all. */
const open = (g: Group) => (on && mix[g] > 0 ? audio() : null);
/** Where a kind of sound goes in, at the volume chosen for it. Only once there is audio. */
function bus(g: Group): GainNode {
  let b = buses[g];
  if (!b) { b = buses[g] = ctx!.createGain(); b.gain.value = mix[g]; b.connect(g === 'voices' ? out! : under ?? out!); }
  return b;
}
/** Where voices go in, and the audio they need. Null where there is none. */
export function voiceWay(): { c: AudioContext; to: AudioNode } | null {
  const c = audio();
  if (!c) return null;
  if (!under) {
    under = c.createGain();
    under.connect(out!);
    for (const g of GROUPS) if (g !== 'voices' && buses[g]) { buses[g]!.disconnect(); buses[g]!.connect(under); }
    if (bed) { bed.wash.disconnect(); bed.wash.connect(under); }
  }
  return { c, to: bus('voices') };
}
/** Turns the rest of the game down a little while somebody near speaks. */
export const stepBack = (v: boolean) => { if (ctx) under?.gain.setTargetAtTime(v ? 0.55 : 1, ctx.currentTime, v ? 0.08 : 0.4); };

/** Optional stereo panning destination (-1 port .. +1 starboard), falling back cleanly to the middle. */
function route(g: Group, pan?: number): AudioNode {
  const c = ctx!, to = bus(g);
  if (pan !== undefined && Number.isFinite(pan) && typeof c.createStereoPanner === 'function') {
    const p = c.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    p.connect(to);
    return p;
  }
  return to;
}

/** Subtle mobile haptics helper; safely no-ops in Node, desktop, or hidden tabs. */
/** Feels the same bumps through a controller. */
let rumble: ((ms: number, pattern: number | number[]) => void) | null = null;
export const onRumble = (f: typeof rumble) => { rumble = f; };
export function vibrate(pattern: number | number[]): void {
  if (hushed) return; rumble?.(typeof pattern === 'number' ? pattern : pattern.reduce((a, b) => a + b, 0), pattern);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch { /* unsupported or blocked */ }
}

const level = () => { if (ctx && out) out.gain.setTargetAtTime(on ? vol : 0, ctx.currentTime, 0.04); };
export const setSound = (v: boolean) => { on = v; level(); };
export const setVolume = (v: number) => { vol = Number.isFinite(v) ? clamp(v, 0, 1) : vol; level(); };
/** Silence while the page is out of sight. */
export const hush = (v: boolean) => {
  hushed = v;
  if (ctx) void (v ? ctx.suspend() : ctx.resume()).catch(() => { /* the next touch wakes it */ });
};
/** How loud each kind of sound is, 0..1, under the overall volume. */
export const setMix = (m: Mix) => {
  mix = { ...m };
  if (ctx) for (const g of GROUPS) buses[g]?.gain.setTargetAtTime(mix[g], ctx.currentTime, 0.04);
};
/** Lets the player hear a kind of sound while setting its volume. The horn and chimes play once, the others for a few seconds. */
export function sample(g: Group) {
  if (g === 'chimes') { trial = null; chime.text(); }
  else if (g === 'boat') { trial = null; chime.horn(); }
  else if (g === 'voices') { trial = null; hail(); }
  else trial = open(g) && { g, from: trial?.g === g ? trial.from : ctx!.currentTime };
  if (trial) trialEnd = ctx!.currentTime + TRIAL;
}
/** Something like a far-off “ahoy”, to set the volume of voices by. */
function hail() {
  const c = open('voices');
  if (!c) return;
  const t = c.currentTime, o = c.createOscillator(), g = c.createGain();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(150, t);
  o.frequency.linearRampToValueAtTime(205, t + 0.3);
  o.frequency.linearRampToValueAtTime(135, t + 0.75);
  g.gain.setValueAtTime(0.0001, t);
  for (const [at, v] of [[0.05, 0.5], [0.16, 0.45], [0.24, 0.1], [0.32, 0.6], [0.55, 0.5], [0.78, 0.0001]]) g.gain.linearRampToValueAtTime(v, t + at);
  for (const [from, to, level] of [[720, 420, 1], [1150, 1900, 0.5]]) { // the two tones that make a vowel, from “ah” to “oy”
    const f = c.createBiquadFilter(), k = c.createGain();
    f.type = 'bandpass';
    f.Q.value = 7;
    f.frequency.setValueAtTime(from, t);
    f.frequency.linearRampToValueAtTime(to, t + 0.7);
    k.gain.value = level;
    o.connect(f).connect(k).connect(g);
  }
  g.connect(bus('voices'));
  o.start(t);
  o.stop(t + 0.8);
}
const TRIAL = 4;
let trialEnd = 0;
/** What is around during a trial, whatever is around her really. */
const SCENE: Partial<Record<Group, Partial<Heard>>> = {
  water: { rain: 0.5, wind: 9, blow: 9, sea: 0.6, surf: { near: 0.6, pan: 0 } },
  town: { town: { near: 0.9, pan: 0 }, road: { near: 0.8, pan: 0 }, hour: 17 },
  animals: { green: { near: 1, pan: 0 }, shore: { near: 1, pan: 0 }, day: 1, hour: 7 },
};
/** Fewer sounds at once, for weak machines. Takes effect when the sound first starts. */
export const setPlain = (v: boolean) => { plain = v; };
/** Selects the active boat's electric drive synthesis profile. */
export const setBoatSound = (id: BoatId) => {
  activeBoat = id in BOAT_SOUND_PROFILES ? id : 'yacht';
  bed?.drive.setBoat(activeBoat);
};
export const getBoatSound = (): BoatId => activeBoat;

/** Resets module audio state (primarily for tests or clean teardown). */
export function resetAudio(): void {
  try {
    if (ctx && typeof ctx.close === 'function') void ctx.close();
  } catch { /* ignore */ }
  ctx = null;
  out = null;
  limiter = null;
  under = null;
  bed = null;
  vol = 0.7;
  on = true;
  hushed = false;
  mix = evenMix();
  buses = {};
  trial = null;
  plain = false;
  activeBoat = 'yacht';
  lastSlam = -Infinity;
}

function tone(freq: number, at: number, len: number, gain = 0.12, type: OscillatorType = 'sine', dest?: AudioNode) {
  const c = dest ? ctx : open('chimes');
  if (!c) return;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(dest ?? bus('chimes'));
  o.start(t);
  o.stop(t + len + 0.05);
}

let shotTake: AudioBuffer | null = null;
export const chime = {
  engage() { tone(523, 0, 0.25); tone(784, 0.13, 0.5); },
  disengage() { tone(659, 0, 0.22); tone(440, 0.13, 0.5); },
  arrive() { [523, 659, 784].forEach((f, i) => tone(f, i * 0.12, 0.6)); },
  notice() { tone(740, 0, 0.18, 0.1); tone(740, 0.2, 0.3, 0.1); },
  /** Crisp nautical two-tone alert: triangle wave softened through a lowpass filter. */
  alert() {
    const c = open('chimes');
    if (!c) return;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1850;
    lp.Q.value = 0.85;
    lp.connect(bus('chimes'));
    for (let i = 0; i < 4; i++) {
      tone(880, i * 0.26, 0.12, 0.11, 'triangle', lp);
      tone(698, i * 0.26 + 0.13, 0.12, 0.11, 'triangle', lp);
    }
  },
  /** One key of the floor piano, white keys only, from C. */
  key(k: number) { if (!open('town')) return; const to = bus('town'), f = 261.63 * 2 ** ((Math.floor(k / 7) * 12 + [0, 2, 4, 5, 7, 9, 11][k % 7]) / 12); tone(f, 0, 1.1, 0.13, 'triangle', to); tone(f * 2, 0, 0.5, 0.04, 'sine', to); },
  /** A few bars to set off to, plucked. */
  shanty() {
    [[392, 0], [523, 0.18], [523, 0.36], [659, 0.54], [587, 0.72], [523, 0.90], [587, 1.08], [784, 1.44]].forEach(([f, t], i) => {
      tone(f, t, i === 7 ? 1.1 : 0.32, 0.10, 'triangle');
      tone(f / 2, t, 0.3, 0.05);
    });
    tone(131, 0, 0.5, 0.09); tone(196, 0.72, 0.5, 0.08); tone(131, 1.44, 1.1, 0.09);
  },
  /** One wail of a siren, quieter the further off, `k` 0..1, optional stereo `pan` -1..1. */
  siren(k: number, pan?: number) {
    const c = open('town');
    if (!c) return;
    const t = c.currentTime, o = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900 + 1500 * k;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(560, t);
    o.frequency.exponentialRampToValueAtTime(1250, t + 0.75);
    o.frequency.exponentialRampToValueAtTime(560, t + 1.9);
    const peak = 0.012 + 0.05 * k * k;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.12);
    g.gain.setValueAtTime(peak, t + 1.7);
    g.gain.linearRampToValueAtTime(0, t + 1.95);
    o.connect(f).connect(g).connect(route('town', pan));
    o.start(t);
    o.stop(t + 2);
  },
  /** The controls going dead under your hands. */
  lockdown() {
    [880, 620, 880, 620].forEach((f, i) => tone(f, i * 0.19, 0.17, 0.09, 'triangle'));
    tone(120, 0.82, 0.12, 0.2, 'square');
    tone(74, 0.9, 0.34, 0.24);
  },
  /** Something small and loose, knocking about in a box. */
  rattle() { [0, 0.07, 0.11, 0.24, 0.29, 0.43].forEach((t, i) => tone(i % 2 ? 310 : 235, t, 0.045, 0.09 - i * 0.008, 'square')); },
  /** Something heavy going into the water. */
  plop() { if (!open('boat')) return; const to = bus('boat'); tone(170, 0.62, 0.16, 0.22, 'sine', to); tone(88, 0.68, 0.34, 0.2, 'sine', to); tone(420, 0.84, 0.07, 0.05, 'sine', to); },
  /** A lock letting go. */
  latch() { tone(160, 0, 0.07, 0.16, 'square'); tone(90, 0.09, 0.22, 0.2); },
  /** Thunder, `k` 0..1 for how near, optional stereo `pan`. Always a real recording: a crack when it is close, a long roll from far away. Silent if none has arrived. */
  thunder(k: number, pan?: number) {
    const c = open('water');
    if (!c) return;
    const kk = clamp(k, 0, 1), take = recordings.get(c, kk > 0.66 ? 'thunder-near' : kk > 0.3 ? 'thunder-mid' : 'thunder-far');
    if (!take) return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = take;
    s.playbackRate.value = 0.94 + 0.1 * Math.random();
    // Air takes the top off a sound that comes from far away
    f.type = 'lowpass';
    f.frequency.value = 900 + 17_000 * kk * kk;
    f.Q.value = 0.3;
    g.gain.value = 0.85 + 0.15 * kk; // the takes themselves get softer with distance
    s.connect(f).connect(g).connect(route('water', (pan ?? 0) * 0.6));
    s.start(c.currentTime + (1 - kk) * 5);
  },
  /** Something hidden has been found. */
  fanfare() {
    [[523, 0], [659, 0.1], [784, 0.2], [1047, 0.3], [784, 0.46], [1047, 0.58], [1319, 0.72]].forEach(([f, t], i) => {
      tone(f, t, i === 6 ? 1.3 : 0.24, 0.13, 'triangle');
      tone(f / 2, t, i === 6 ? 1.1 : 0.2, 0.07);
    });
  },
  /** Another right step, a little higher each time. */
  step(n: number) { tone([523, 587, 659, 784][n] ?? 784, 0, 0.16, 0.09, 'triangle'); },
  /** Somebody has sent a text. */
  text() { tone(988, 0, 0.09, 0.05); tone(1319, 0.08, 0.18, 0.05); },
  tap() { tone(1200, 0, 0.05, 0.04); },
  /** A blow to the hull: a boom and a crunch, `k` 0..1, optional stereo `pan` -1..1. */
  crash(k: number, pan?: number) {
    const kk = clamp(k, 0, 1);
    vibrate(kk > 0.45 ? [40, 30, Math.round(60 + 80 * kk)] : Math.round(25 + 45 * kk));
    const c = open('boat');
    if (!c) return;
    const bank = getNoiseBank(c);
    const dest = route('boat', pan);
    const t = c.currentTime, len = 0.18 + 0.75 * kk;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = bank.white;
    s.loop = true;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(500 + 2600 * kk, t);
    f.frequency.exponentialRampToValueAtTime(180, t + len);
    g.gain.setValueAtTime(0.12 + 0.5 * kk, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 1.2);
    s.stop(t + len + 0.05);

    const o = c.createOscillator(), q = c.createGain();
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.3);
    q.gain.setValueAtTime(0.15 + 0.4 * kk, t);
    q.gain.exponentialRampToValueAtTime(0.0001, t + 0.3 + 0.3 * kk);
    o.connect(q).connect(dest);
    o.start(t);
    o.stop(t + 0.7);
  },
  /** Rounds from a deck gun, `n` of them, `k` how near (0..1) and `pan` which side. One recipe is worked out once and played again. */
  shots(n: number, k = 1, pan = 0) {
    const c = k > 0.02 ? open('boat') : null;
    if (!c) return;
    if (!shotTake || shotTake.sampleRate !== c.sampleRate) {
      const len = Math.round(c.sampleRate * 0.22), d = (shotTake = c.createBuffer(1, len, c.sampleRate)).getChannelData(0);
      for (let i = 0, low = 0; i < len; i++) { const t = i / c.sampleRate; low += ((Math.random() * 2 - 1) - low) * (0.55 * Math.exp(-t * 26) + 0.06); d[i] = clamp(low * 1.5 * Math.exp(-t * 24) + 0.7 * Math.sin(2 * Math.PI * (52 * t + 1.7 * (1 - Math.exp(-t * 40)))) * Math.exp(-t * 30), -1, 1); }
    }
    const f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass';
    f.frequency.value = 500 + 9000 * k * k;
    g.gain.value = 0.42 * k;
    f.connect(g).connect(route('boat', pan));
    for (let i = 0; i < n; i++) { const s = c.createBufferSource(); s.buffer = shotTake; s.playbackRate.value = 0.94 + 0.12 * Math.random(); s.connect(f); s.start(c.currentTime + i / 9); }
  },
  /** A round on a hull, hers or somebody else's. */
  ping(k: number, pan = 0) { if (k < 0.05 || !open('boat')) return; const to = route('boat', pan), f = 900 + 700 * Math.random(); tone(f, 0, 0.07, 0.16 * k, 'square', to); tone(f * 2.7, 0, 0.16, 0.05 * k, 'triangle', to); tone(130, 0, 0.1, 0.2 * k, 'triangle', to); },
  /** Deep marine air horn, optional stereo `pan` -1..1. */
  horn(pan?: number) {
    const c = open('boat');
    if (!c) return;
    const t = c.currentTime, g = c.createGain(), f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 900;
    f.Q.value = 1.4;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.06);
    g.gain.setValueAtTime(0.32, t + 1.15);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 1.7);
    f.connect(g).connect(route('boat', pan));
    for (const q of [147, 185, 148.5, 220]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(q * 0.97, t);
      o.frequency.linearRampToValueAtTime(q, t + 0.12);
      const k = c.createGain();
      k.gain.value = 0.28;
      o.connect(k).connect(f);
      o.start(t);
      o.stop(t + 1.8);
    }
  },
  /** What is left of the horn for somebody the sea has it in for: a rubber toy, twice. */
  squeak() { if (!open('boat')) return; const to = route('boat'); for (const [f, d] of [[1150, 0], [1480, 0.09], [1050, 0.3], [1560, 0.4]]) { tone(f, d, 0.13, 0.13, 'triangle', to); tone(f * 2.02, d, 0.08, 0.04, 'sine', to); } },
  /** Sea-state hull-slap / wave slam thump, `strength` 0..1, optional stereo `pan`. */
  slam(strength = 0.6, pan?: number) {
    const c = open('water');
    if (!c) return;
    const s = clamp(strength, 0.05, 1);
    const bank = getNoiseBank(c);
    const dest = route('water', pan);
    const t = c.currentTime;

    // Hollow hull thump
    const o = c.createOscillator(), og = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(98 + 42 * s, t);
    o.frequency.exponentialRampToValueAtTime(36, t + 0.16 + 0.1 * s);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.08 + 0.22 * s, t + 0.01);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.18 + 0.14 * s);
    o.connect(og).connect(dest);
    o.start(t);
    o.stop(t + 0.36);

    // Spray & hull slap burst
    const src = c.createBufferSource(), f = c.createBiquadFilter(), ng = c.createGain();
    src.buffer = bank.pink;
    src.loop = true;
    f.type = 'bandpass';
    f.frequency.setValueAtTime(480 + 720 * s, t);
    f.frequency.exponentialRampToValueAtTime(240, t + 0.2 + 0.18 * s);
    f.Q.value = 0.85;
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.linearRampToValueAtTime(0.07 + 0.22 * s, t + 0.012);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.2 + 0.2 * s);
    src.connect(f).connect(ng).connect(dest);
    src.start(t, Math.random() * 2);
    src.stop(t + 0.45);
  },
  /** Anchor chain rattling out through the hawsepipe followed by a heavy water splash. */
  anchorDrop() {
    vibrate([15, 25, 15, 25, 45]);
    const c = open('boat');
    if (!c) return;
    const bank = getNoiseBank(c);
    const t = c.currentTime;

    // Metallic chain links running out
    const clanks = [0, 0.055, 0.105, 0.15, 0.195, 0.24, 0.285];
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1150;
    bp.Q.value = 2.2;
    bp.connect(bus('boat'));
    clanks.forEach((dt, i) => {
      const f = 820 - i * 38 + (i % 2 ? 165 : -45);
      tone(f, dt, 0.045, 0.07 - i * 0.004, 'triangle', bp);
      tone(f * 1.62, dt + 0.005, 0.03, 0.04, 'square', bp);
    });

    // Heavy plunge + water splash
    const splashAt = t + 0.30;
    const o = c.createOscillator(), og = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(155, splashAt);
    o.frequency.exponentialRampToValueAtTime(58, splashAt + 0.24);
    og.gain.setValueAtTime(0.0001, splashAt);
    og.gain.linearRampToValueAtTime(0.18, splashAt + 0.015);
    og.gain.exponentialRampToValueAtTime(0.0001, splashAt + 0.28);
    o.connect(og).connect(bus('boat'));
    o.start(splashAt);
    o.stop(splashAt + 0.32);

    const src = c.createBufferSource(), sf = c.createBiquadFilter(), sg = c.createGain();
    src.buffer = bank.white;
    src.loop = true;
    sf.type = 'bandpass';
    sf.frequency.setValueAtTime(1750, splashAt);
    sf.frequency.exponentialRampToValueAtTime(380, splashAt + 0.52);
    sf.Q.value = 0.7;
    sg.gain.setValueAtTime(0.0001, splashAt);
    sg.gain.linearRampToValueAtTime(0.22, splashAt + 0.025);
    sg.gain.exponentialRampToValueAtTime(0.0001, splashAt + 0.56);
    src.connect(sf).connect(sg).connect(bus('boat'));
    src.start(splashAt, Math.random() * 1.2);
    src.stop(splashAt + 0.62);
  },
  /** Electric windlass hauling the anchor chain back aboard and locking home. */
  anchorWeigh() {
    const c = open('boat');
    if (!c) return;
    const bank = getNoiseBank(c);
    const t = c.currentTime;

    // Electric windlass motor hum
    const w = c.createOscillator(), wg = c.createGain();
    w.type = 'triangle';
    w.frequency.setValueAtTime(148, t);
    w.frequency.linearRampToValueAtTime(208, t + 0.42);
    wg.gain.setValueAtTime(0.0001, t);
    wg.gain.linearRampToValueAtTime(0.045, t + 0.05);
    wg.gain.setValueAtTime(0.045, t + 0.36);
    wg.gain.exponentialRampToValueAtTime(0.0001, t + 0.48);
    w.connect(wg).connect(bus('boat'));
    w.start(t);
    w.stop(t + 0.52);

    // Rhythmic chain-link ratchet clicks rising in pitch
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1350;
    bp.Q.value = 2.4;
    bp.connect(bus('boat'));
    [0.03, 0.14, 0.25, 0.35].forEach((dt, i) => {
      tone(640 + i * 75, dt, 0.045, 0.06, 'triangle', bp);
    });

    // Water breaking off the flukes
    const src = c.createBufferSource(), sf = c.createBiquadFilter(), sg = c.createGain();
    src.buffer = bank.pink;
    src.loop = true;
    sf.type = 'bandpass';
    sf.frequency.value = 950;
    sf.Q.value = 0.9;
    sg.gain.setValueAtTime(0.0001, t + 0.16);
    sg.gain.linearRampToValueAtTime(0.09, t + 0.22);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    src.connect(sf).connect(sg).connect(bus('boat'));
    src.start(t + 0.16, Math.random() * 2);
    src.stop(t + 0.46);

    // Anchor seated in bow roller
    tone(220, 0.43, 0.09, 0.11, 'sine', bus('boat'));
    tone(128, 0.45, 0.14, 0.12, 'triangle', bus('boat'));
  },
  /** Mooring cleat thump and taut dock-line creak. */
  tieUp() {
    vibrate([22, 35, 18]);
    const c = open('boat');
    if (!c) return;
    const bank = getNoiseBank(c);
    const t = c.currentTime;

    // Two solid wooden-pier / cleat thumps
    [0, 0.16].forEach((dt, i) => {
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(i === 0 ? 138 : 118, t + dt);
      o.frequency.exponentialRampToValueAtTime(54, t + dt + 0.12);
      og.gain.setValueAtTime(0.0001, t + dt);
      og.gain.linearRampToValueAtTime(i === 0 ? 0.16 : 0.13, t + dt + 0.008);
      og.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.15);
      o.connect(og).connect(bus('boat'));
      o.start(t + dt);
      o.stop(t + dt + 0.18);

      const src = c.createBufferSource(), f = c.createBiquadFilter(), ng = c.createGain();
      src.buffer = bank.pink;
      src.loop = true;
      f.type = 'bandpass';
      f.frequency.value = 420;
      f.Q.value = 1.6;
      ng.gain.setValueAtTime(0.0001, t + dt);
      ng.gain.linearRampToValueAtTime(0.11, t + dt + 0.006);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.065);
      src.connect(f).connect(ng).connect(bus('boat'));
      src.start(t + dt, Math.random() * 2);
      src.stop(t + dt + 0.09);
    });

    // Taut line creak settling onto the cleat
    const cr = c.createOscillator(), cf = c.createBiquadFilter(), cg = c.createGain();
    cr.type = 'sawtooth';
    cr.frequency.setValueAtTime(245, t + 0.10);
    cr.frequency.linearRampToValueAtTime(325, t + 0.28);
    cr.frequency.linearRampToValueAtTime(280, t + 0.44);
    cf.type = 'bandpass';
    cf.frequency.value = 620;
    cf.Q.value = 4.0;
    cg.gain.setValueAtTime(0.0001, t + 0.10);
    cg.gain.linearRampToValueAtTime(0.04, t + 0.22);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.46);
    cr.connect(cf).connect(cg).connect(bus('boat'));
    cr.start(t + 0.10);
    cr.stop(t + 0.50);
  },
  /** Mooring lines slipping off the cleat with a light line-whip and splash. */
  castOff() {
    const c = open('boat');
    if (!c) return;
    const bank = getNoiseBank(c);
    const t = c.currentTime;

    // Quick cleat release snap
    const o = c.createOscillator(), og = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(320, t);
    o.frequency.exponentialRampToValueAtTime(165, t + 0.08);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.10, t + 0.006);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(og).connect(bus('boat'));
    o.start(t);
    o.stop(t + 0.12);

    // Line sliding off the piling
    const src = c.createBufferSource(), f = c.createBiquadFilter(), ng = c.createGain();
    src.buffer = bank.pink;
    src.loop = true;
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1150, t + 0.02);
    f.frequency.exponentialRampToValueAtTime(520, t + 0.18);
    f.Q.value = 1.2;
    ng.gain.setValueAtTime(0.0001, t + 0.02);
    ng.gain.linearRampToValueAtTime(0.09, t + 0.05);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.20);
    src.connect(f).connect(ng).connect(bus('boat'));
    src.start(t + 0.02, Math.random() * 2);
    src.stop(t + 0.24);

    // Soft water flick
    tone(480, 0.13, 0.11, 0.05, 'sine', bus('boat'));
  },
  /** Classic maritime drawbridge warning bell (three bronze strikes), optional stereo `pan`. */
  bridgeBell(pan?: number) {
    const c = open('town');
    if (!c) return;
    const dest = route('town', pan);
    const fundamental = 660;
    const partials: readonly [number, number, number][] = [
      [1.0, 0.10, 0.52],
      [2.0, 0.055, 0.34],
      [2.76, 0.038, 0.24],
      [4.07, 0.02, 0.14],
    ];
    for (const strike of [0, 0.36, 0.72]) {
      for (const [ratio, gain, len] of partials) {
        tone(fundamental * ratio, strike, len, gain, 'sine', dest);
      }
    }
  },
  /** Distinct Schlooper ride offer chime: warm ascending maritime D-major-9 sparkle. */
  offer() {
    vibrate([20, 40, 20]);
    const notes: readonly [number, number, number][] = [
      [587.33, 0, 0.22],
      [739.99, 0.075, 0.24],
      [880.0, 0.15, 0.28],
      [1174.66, 0.23, 0.48],
    ];
    for (const [freq, at, len] of notes) {
      tone(freq, at, len, 0.095, 'sine');
      tone(freq * 2, at, len * 0.65, 0.025, 'triangle');
    }
  },
  /** Crisp fare payout / upgrade purchase confirmation chime. */
  payout() {
    vibrate([18, 28, 35]);
    const notes: readonly [number, number, number, number][] = [
      [1046.5, 0, 0.18, 0.085],
      [1318.5, 0.065, 0.20, 0.09],
      [1567.98, 0.13, 0.26, 0.095],
      [2093.0, 0.20, 0.56, 0.10],
    ];
    for (const [freq, at, len, gain] of notes) {
      tone(freq, at, len, gain, 'sine');
    }
    tone(1046.5, 0.20, 0.48, 0.055, 'triangle');
  },
  /** Dramatic cinematic Game Over sound cues tailored to each maritime failure kind. */
  gameOver(kind: 'sunk' | 'charge' | 'aground' | 'disabled' | 'incident' | 'police' | 'broke') {
    const c = open('chimes');
    if (!c) return;
    const t = c.currentTime;
    if (kind === 'sunk') {
      vibrate([80, 50, 120]);
      // Deep descending hull groan + low solemn fifth + rising underwater bubble rush
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(118, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 1.55);
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420, t);
      lp.frequency.exponentialRampToValueAtTime(120, t + 1.55);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.65);
      o.connect(lp).connect(g).connect(bus('chimes'));
      o.start(t);
      o.stop(t + 1.7);
      tone(196, 0.12, 1.35, 0.08, 'triangle');
      tone(130.8, 0.28, 1.45, 0.09, 'sine');
      const bank = getNoiseBank(c);
      const n = c.createBufferSource(), f = c.createBiquadFilter(), ng = c.createGain();
      n.buffer = bank.brown;
      f.type = 'bandpass';
      f.frequency.setValueAtTime(340, t + 0.25);
      f.frequency.exponentialRampToValueAtTime(920, t + 1.45);
      f.Q.value = 2.6;
      ng.gain.setValueAtTime(0.0001, t + 0.2);
      ng.gain.linearRampToValueAtTime(0.11, t + 0.55);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
      n.connect(f).connect(ng).connect(bus('chimes'));
      n.start(t + 0.2);
      n.stop(t + 1.65);
    } else if (kind === 'police') {
      vibrate([45, 35, 45, 35, 70]);
      // Crisp marine patrol two-tone siren chirp
      for (const off of [0, 0.34, 0.68]) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(660, t + off);
        o.frequency.linearRampToValueAtTime(940, t + off + 0.15);
        o.frequency.linearRampToValueAtTime(660, t + off + 0.30);
        g.gain.setValueAtTime(0.0001, t + off);
        g.gain.linearRampToValueAtTime(0.10, t + off + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + off + 0.32);
        o.connect(g).connect(bus('chimes'));
        o.start(t + off);
        o.stop(t + off + 0.34);
      }
    } else if (kind === 'charge' || kind === 'disabled') {
      vibrate([40, 40, 60]);
      // Descending electric drive power-down whine + soft distress tone
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(520, t);
      o.frequency.exponentialRampToValueAtTime(115, t + 0.95);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
      o.connect(g).connect(bus('chimes'));
      o.start(t);
      o.stop(t + 1.05);
      tone(329.6, 0.25, 0.45, 0.06, 'triangle');
      tone(246.9, 0.58, 0.72, 0.075, 'triangle');
    } else if (kind === 'broke') {
      vibrate([50, 50, 90]);
      // Dry descending brass repo sting (G3 -> F#3 -> F3 -> E3)
      const notes: readonly [number, number, number][] = [
        [196.0, 0, 0.26],
        [185.0, 0.24, 0.26],
        [174.6, 0.48, 0.26],
        [164.8, 0.72, 0.85],
      ];
      for (const [f, at, len] of notes) tone(f, at, len, 0.095, 'triangle');
    } else {
      vibrate([55, 45, 85]);
      // Solemn nautical klaxon + low minor chord (aground / incident)
      tone(220, 0, 0.42, 0.10, 'triangle');
      tone(164.8, 0.22, 0.78, 0.09, 'triangle');
      tone(130.8, 0.28, 0.88, 0.085, 'sine');
    }
  },
};

/** Browsers only allow sound after a tap or key press, so this is called from one. */
export function wake() {
  const c = audio();
  if (!c || bed) return;
  const bank = getNoiseBank(c);
  const noise = (type: BiquadFilterType, freq: number, q: number, buf: AudioBuffer) => {
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf;
    s.loop = true;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.value = 0;
    s.connect(f).connect(g).connect(under ?? out!);
    s.start(0, Math.random() * 2.5);
    return { f, g };
  };
  const w = noise('lowpass', 500, 0.4, bank.brown);
  bed = { wash: w.g, washF: w.f, drive: electricDrive(c, bus('motor'), bank.brown, activeBoat), around: new Soundscape(c, { water: bus('water'), town: bus('town'), animals: bus('animals') }, bank, { plain }) };
}

/** Water, wind (m/s), rain (0..1), sea state, bow slam, per-boat electric drive, and whatever else is within hearing. */
export function ambient(d: DriveState, wind: number, quiet: boolean, rain = 0, opts?: AmbientOpts) {
  const boat = opts?.boat ?? d.boat;
  if (boat && boat !== activeBoat) setBoatSound(boat);
  if (!ctx || !bed) return;
  const t = ctx.currentTime;
  if (trial && (t > trialEnd || !mix[trial.g] || !on)) trial = null;
  const only = trial?.g;
  /** 1 for a kind of sound that is to be heard now. During a trial that is only the one being set. */
  const plays = (g: Group) => (mix[g] > 0 && (only ? only === g : !quiet) ? 1 : 0);
  if (only) {
    d = { ...d, throttle: 0.7, speed: only === 'motor' ? 7 : 3, thrust: 0, charging: false, slam: 0 };
    opts = { boat: opts?.boat, heard: { ...QUIET, ...SCENE[only] } };
    rain = opts.heard!.rain;
    wind = opts.heard!.wind;
  }
  const k = plays('water'), run = plays('motor'), v = Math.min(1, d.speed / 13);
  const sea = opts?.sea ?? opts?.heard?.sea ?? d.sea ?? 0;
  const seaWash = Math.max(0, sea - 0.35) * 0.035;
  if (opts?.roll !== undefined) {
    // Tyres: a low rumble that brightens with speed, duller and louder on grass and sand.
    const r = Math.min(1, opts.roll / 20);
    bed.wash.gain.setTargetAtTime(run * mix.motor * (opts.paved ? 0.13 : 0.2) * Math.sqrt(r), t, 0.15);
    bed.washF.frequency.setTargetAtTime(opts.paved ? 260 + 900 * r : 160 + 420 * r, t, 0.2);
  } else {
    bed.wash.gain.setTargetAtTime(k * mix.water * (0.02 + 0.17 * v + seaWash) * (bed.around.washing ? 0.2 : 1), t, 0.35); // hardly needed once the recorded wake is here
    bed.washF.frequency.setTargetAtTime(320 + 1700 * v + Math.max(0, sea - 0.35) * 260, t, 0.4);
  }
  const heard = opts?.heard ?? { ...QUIET, wind, blow: wind, rain, sea, speed: d.speed };
  bed.around.set(opts?.roll === undefined ? heard : { ...heard, ashore: true }, t, { water: !!k, town: !!plays('town'), animals: !!plays('animals') });
  bed.drive.set(boat ? { ...d, boat } : d, t, !!run);

  const slam = opts?.slam ?? d.slam ?? 0;
  if (t < lastSlam) lastSlam = -Infinity;
  if (k && on && slam > 0.35 && t - lastSlam >= 0.55) {
    lastSlam = t;
    chime.slam(clamp((slam - 0.2) / 1.4, 0.15, 1));
  }
}
