import assert from 'node:assert/strict';
import test from 'node:test';
import type { BoatId } from '../src/sim/boats.ts';
import { recordings } from '../src/ui/recordings.ts';
import {
  BOAT_SOUND_PROFILES,
  GROUPS,
  ambient,
  chime,
  electricDrive,
  getBoatSound,
  hush,
  readMix,
  readVolume,
  resetAudio,
  sample,
  evenMix,
  setMix,
  setBoatSound,
  setSound,
  setVolume,
  vibrate,
  wake,
} from '../src/ui/sound.ts';
import type { Group } from '../src/ui/sound.ts';
import { KINDS } from '../src/ui/soundpage.ts';

// ---- Lightweight Web Audio API mock ----

interface ParamCall {
  op: 'set' | 'linear' | 'exp' | 'target';
  value: number;
  time: number;
  tau?: number;
}

class MockAudioParam {
  value: number;
  readonly calls: ParamCall[] = [];
  constructor(initial = 0) {
    this.value = initial;
  }
  setValueAtTime(value: number, time: number) {
    this.value = value;
    this.calls.push({ op: 'set', value, time });
    return this;
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.value = value;
    this.calls.push({ op: 'linear', value, time });
    return this;
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    if (value <= 0) throw new RangeError('exponentialRampToValueAtTime value must be > 0');
    this.value = value;
    this.calls.push({ op: 'exp', value, time });
    return this;
  }
  setTargetAtTime(value: number, time: number, tau: number) {
    this.value = value;
    this.calls.push({ op: 'target', value, time, tau });
    return this;
  }
}

class MockAudioNode {
  readonly kind: string;
  readonly targets: MockAudioNode[] = [];
  constructor(kind: string) {
    this.kind = kind;
  }
  disconnect() { this.targets.length = 0; }
  connect(dest: MockAudioNode): MockAudioNode {
    this.targets.push(dest);
    return dest;
  }
}

class MockGainNode extends MockAudioNode {
  readonly gain = new MockAudioParam(1);
  constructor() { super('gain'); }
}

class MockBiquadFilterNode extends MockAudioNode {
  type: BiquadFilterType = 'lowpass';
  readonly frequency = new MockAudioParam(350);
  readonly Q = new MockAudioParam(1);
  constructor() { super('biquad'); }
}

class MockOscillatorNode extends MockAudioNode {
  type: OscillatorType = 'sine';
  readonly frequency = new MockAudioParam(440);
  readonly detune = new MockAudioParam(0);
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  constructor() { super('osc'); }
  start(when = 0) { this.startedAt = when; }
  stop(when = 0) { this.stoppedAt = when; }
}

class MockAudioBuffer {
  readonly numberOfChannels: number;
  readonly length: number;
  readonly sampleRate: number;
  private readonly channels: Float32Array[];
  constructor(channels: number, length: number, sampleRate: number) {
    this.numberOfChannels = channels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.channels = Array.from({ length: channels }, () => new Float32Array(length));
  }
  getChannelData(ch: number): Float32Array {
    return this.channels[ch];
  }
}

class MockBufferSourceNode extends MockAudioNode {
  buffer: MockAudioBuffer | null = null;
  loop = false;
  startedAt: number | null = null;
  offset = 0;
  stoppedAt: number | null = null;
  readonly playbackRate = new MockAudioParam(1);
  constructor() { super('bufferSource'); }
  start(when = 0, offset = 0) { this.startedAt = when; this.offset = offset; }
  stop(when = 0) { this.stoppedAt = when; }
}

class MockDynamicsCompressorNode extends MockAudioNode {
  readonly threshold = new MockAudioParam(-24);
  readonly knee = new MockAudioParam(30);
  readonly ratio = new MockAudioParam(12);
  readonly attack = new MockAudioParam(0.003);
  readonly release = new MockAudioParam(0.25);
  constructor() { super('compressor'); }
}

class MockStereoPannerNode extends MockAudioNode {
  readonly pan = new MockAudioParam(0);
  constructor() { super('panner'); }
}

interface MockContextOpts {
  sampleRate?: number;
  withPanner?: boolean;
  withCompressor?: boolean;
}

class MockAudioContext {
  state: AudioContextState = 'running';
  currentTime = 1.0;
  readonly sampleRate: number;
  readonly destination = new MockAudioNode('destination');
  readonly gains: MockGainNode[] = [];
  readonly filters: MockBiquadFilterNode[] = [];
  readonly oscillators: MockOscillatorNode[] = [];
  readonly sources: MockBufferSourceNode[] = [];
  readonly buffers: MockAudioBuffer[] = [];
  readonly compressors: MockDynamicsCompressorNode[] = [];
  readonly panners: MockStereoPannerNode[] = [];
  suspendCount = 0;
  resumeCount = 0;
  closeCount = 0;

  createStereoPanner?: () => MockStereoPannerNode;
  createDynamicsCompressor?: () => MockDynamicsCompressorNode;

  constructor(opts: MockContextOpts = {}) {
    this.sampleRate = opts.sampleRate ?? 8000;
    if (opts.withPanner !== false) {
      this.createStereoPanner = () => {
        const p = new MockStereoPannerNode();
        this.panners.push(p);
        return p;
      };
    }
    if (opts.withCompressor !== false) {
      this.createDynamicsCompressor = () => {
        const d = new MockDynamicsCompressorNode();
        this.compressors.push(d);
        return d;
      };
    }
  }
  createGain() { const g = new MockGainNode(); this.gains.push(g); return g; }
  createBiquadFilter() { const f = new MockBiquadFilterNode(); this.filters.push(f); return f; }
  createOscillator() { const o = new MockOscillatorNode(); this.oscillators.push(o); return o; }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const b = new MockAudioBuffer(channels, length, sampleRate);
    this.buffers.push(b);
    return b;
  }
  createBufferSource() { const s = new MockBufferSourceNode(); this.sources.push(s); return s; }
  suspend() { this.state = 'suspended'; this.suspendCount++; return Promise.resolve(); }
  resume() { this.state = 'running'; this.resumeCount++; return Promise.resolve(); }
  close() { this.state = 'closed'; this.closeCount++; return Promise.resolve(); }
}

/** Whether what goes into `from` comes out at `to`. */
function reaches(from: MockAudioNode, to: MockAudioNode): boolean {
  return from === to || (from.targets as MockAudioNode[]).some((n) => reaches(n, to));
}

function withMockAudio(opts: MockContextOpts, fn: (getCtx: () => MockAudioContext) => void): void {
  resetAudio();
  const prev = (globalThis as Record<string, unknown>).AudioContext;
  let created: MockAudioContext | null = null;
  class Ctx extends MockAudioContext {
    constructor() {
      super(opts);
      created = this;
    }
  }
  (globalThis as Record<string, unknown>).AudioContext = Ctx;
  try {
    fn(() => {
      assert.ok(created, 'Expected AudioContext to be constructed');
      return created;
    });
  } finally {
    resetAudio();
    if (prev === undefined) delete (globalThis as Record<string, unknown>).AudioContext;
    else (globalThis as Record<string, unknown>).AudioContext = prev;
  }
}

function withMockVibrate(fn: (calls: (number | number[])[]) => void): void {
  const calls: (number | number[])[] = [];
  const nav = globalThis.navigator as unknown as Record<string, unknown>;
  const hadOwn = Object.prototype.hasOwnProperty.call(nav, 'vibrate');
  const prevDesc = Object.getOwnPropertyDescriptor(nav, 'vibrate');
  Object.defineProperty(nav, 'vibrate', {
    value: (pattern: number | number[]) => { calls.push(pattern); return true; },
    configurable: true,
    writable: true,
  });
  try {
    fn(calls);
  } finally {
    if (hadOwn && prevDesc) Object.defineProperty(nav, 'vibrate', prevDesc);
    else delete nav.vibrate;
  }
}

// ---- Tests ----

test('graceful no-op when AudioContext is unavailable or throws', () => {
  resetAudio();
  const prev = (globalThis as Record<string, unknown>).AudioContext;
  delete (globalThis as Record<string, unknown>).AudioContext;
  try {
    assert.doesNotThrow(() => {
      wake();
      setSound(true);
      setVolume(0.5);
      setMix(evenMix());
      setBoatSound('catamaran');
      hush(true);
      hush(false);
      ambient({ throttle: 0.7, speed: 8, thrust: 0.2, charging: false, boat: 'launch', slam: 1.2, sea: 1.4 }, 10, false, 0.5);
      vibrate([20, 30]);
      chime.engage();
      chime.disengage();
      chime.arrive();
      chime.notice();
      chime.alert();
      chime.shanty();
      chime.siren(0.6, -0.4);
      chime.lockdown();
      chime.rattle();
      chime.plop();
      chime.latch();
      chime.thunder(0.8, 0.3);
      chime.fanfare();
      chime.step(2);
      chime.text();
      chime.tap();
      chime.crash(0.9, -0.5);
      chime.horn(0.2);
      chime.slam(0.8);
      chime.anchorDrop();
      chime.anchorWeigh();
      chime.tieUp();
      chime.castOff();
      chime.bridgeBell(0.4);
      chime.offer();
      chime.payout();
    });

    // Also verify constructor throwing is handled cleanly
    (globalThis as Record<string, unknown>).AudioContext = function Broken() {
      throw new Error('Blocked by policy');
    };
    resetAudio();
    assert.doesNotThrow(() => {
      wake();
      chime.horn();
      chime.crash(0.5);
    });
  } finally {
    resetAudio();
    if (prev === undefined) delete (globalThis as Record<string, unknown>).AudioContext;
    else (globalThis as Record<string, unknown>).AudioContext = prev;
  }
});

test('master DynamicsCompressorNode limiter sits between master gain and destination', () => {
  withMockAudio({}, (getCtx) => {
    wake();
    const c = getCtx();
    assert.equal(c.compressors.length, 1);
    const masterGain = c.gains[0];
    const limiter = c.compressors[0];

    assert.ok(masterGain.targets.includes(limiter), 'master gain should connect to limiter');
    assert.ok(!masterGain.targets.includes(c.destination), 'master gain should not bypass limiter');
    assert.ok(limiter.targets.includes(c.destination), 'limiter should connect to destination');
    assert.ok(limiter.threshold.value < 0 && limiter.threshold.value >= -12);
    assert.ok(limiter.ratio.value >= 8);
    assert.ok(limiter.attack.value > 0 && limiter.attack.value <= 0.01);
  });

  // Fallback when createDynamicsCompressor is unavailable
  withMockAudio({ withCompressor: false }, (getCtx) => {
    wake();
    const c = getCtx();
    assert.equal(c.compressors.length, 0);
    assert.ok(c.gains[0].targets.includes(c.destination), 'should fall back to direct destination connection');
  });
});

test('noise buffers (white, pink, brown) are pre-cached once per AudioContext and reused', () => {
  withMockAudio({}, (getCtx) => {
    wake();
    const c = getCtx();
    assert.equal(c.buffers.length, 3, 'exactly white, pink, and brown buffers allocated once');

    for (const buf of c.buffers) {
      const data = buf.getChannelData(0);
      let maxAbs = 0;
      for (let i = 0; i < data.length; i++) maxAbs = Math.max(maxAbs, Math.abs(data[i]));
      assert.ok(maxAbs > 0.05 && maxAbs <= 1.001, `buffer peak ${maxAbs} should be audible and bounded`);
    }

    const beforeSources = c.sources.length;
    for (let i = 0; i < 6; i++) {
      chime.crash(0.7);
      chime.slam(0.9);
      chime.thunder(0.8);
    }
    chime.anchorDrop();
    chime.anchorWeigh();
    chime.tieUp();
    chime.castOff();

    assert.equal(c.buffers.length, 3, 'no new AudioBuffers allocated on repeated crash/foley calls');
    const newSources = c.sources.slice(beforeSources);
    assert.ok(newSources.length >= 12);
    for (const src of newSources) {
      assert.ok(src.buffer && c.buffers.includes(src.buffer), 'each source uses a cached buffer');
      assert.ok(src.stoppedAt !== null, 'one-shot noise sources schedule stop()');
    }

    // Crash reuses the white buffer and slam the pink one
    const [white, pink] = c.buffers;
    // (`ok`, not `equal`: printing the difference between two buffers takes all the memory there is)
    const used = (fn: () => void) => { const n = c.sources.length; fn(); return c.sources.slice(n).map((s) => s.buffer); };
    assert.ok(newSources[0].buffer === white, 'crash uses cached white noise');
    assert.ok(used(() => chime.slam(0.9)).every((b) => b === pink), 'slam uses cached pink noise');
    assert.equal(used(() => chime.thunder(1)).length, 0, 'thunder is a recording or nothing');
  });
});

test('chime.alert() uses triangle waves routed through a lowpass BiquadFilterNode', () => {
  withMockAudio({}, (getCtx) => {
    chime.alert();
    const c = getCtx();
    const lp = c.filters.find((f) => f.type === 'lowpass');
    assert.ok(lp, 'alert should create a lowpass filter');
    assert.ok(lp.frequency.value >= 1200 && lp.frequency.value <= 2600);
    assert.ok(reaches(lp, c.gains[0]), 'lowpass filter leads to the overall volume');

    assert.equal(c.oscillators.length, 8, 'four two-tone alert pulses = 8 oscillators');
    for (const osc of c.oscillators) {
      assert.equal(osc.type, 'triangle', 'alert oscillators must be triangle, not harsh square');
      const g = osc.targets[0];
      assert.ok(g && g.targets.includes(lp), 'each alert tone routes through the lowpass filter');
      assert.ok(osc.stoppedAt !== null);
    }
  });
});

test('all 4 BoatIds have distinct electric drive profiles and support dynamic switching', () => {
  const boats: BoatId[] = ['yacht', 'runabout', 'catamaran', 'launch'];
  assert.deepEqual(Object.keys(BOAT_SOUND_PROFILES).sort(), [...boats].sort());

  // Profile acoustic differentiation
  assert.ok(BOAT_SOUND_PROFILES.runabout.baseFreq > BOAT_SOUND_PROFILES.yacht.baseFreq, 'runabout pitched higher than yacht');
  assert.ok(BOAT_SOUND_PROFILES.runabout.spinRate > BOAT_SOUND_PROFILES.yacht.spinRate, 'runabout spools faster');
  assert.ok(BOAT_SOUND_PROFILES.catamaran.stereoSpread >= 0.4, 'catamaran has wide stereo chorus spread');
  assert.ok(Math.abs(BOAT_SOUND_PROFILES.catamaran.twinDetune) >= 15, 'catamaran has pronounced dual-motor detune');
  assert.equal(BOAT_SOUND_PROFILES.catamaran.whineLoad, BOAT_SOUND_PROFILES.catamaran.twinLoad, 'catamaran twin motors are balanced');
  assert.ok(BOAT_SOUND_PROFILES.launch.baseFreq < 120, 'launch has deep low-frequency thrum');
  assert.ok(BOAT_SOUND_PROFILES.launch.subGain > BOAT_SOUND_PROFILES.yacht.subGain * 4, 'launch has strong sub-harmonic thrum');

  // Direct electricDrive() synthesis verification across all 4 boats
  const steadyFreqs: Record<BoatId, number> = { yacht: 0, runabout: 0, catamaran: 0, launch: 0 };
  const subGains: Record<BoatId, number> = { yacht: 0, runabout: 0, catamaran: 0, launch: 0 };
  const spreads: Record<BoatId, number> = { yacht: 0, runabout: 0, catamaran: 0, launch: 0 };

  for (const id of boats) {
    const c = new MockAudioContext();
    const dest = c.createGain();
    const buf = c.createBuffer(1, 512, 8000);
    const drive = electricDrive(c as unknown as BaseAudioContext, dest as unknown as AudioNode, buf as unknown as AudioBuffer, id);
    assert.equal(drive.boat, id);

    drive.set({ throttle: 0.8, speed: 8, thrust: 0, charging: false }, 1.0, true);
    drive.set({ throttle: 0.8, speed: 8, thrust: 0, charging: false }, 2.0, true);

    const [whine, , sub] = c.oscillators;
    steadyFreqs[id] = whine.frequency.value;
    subGains[id] = (sub.targets[0] as MockGainNode).gain.value;
    spreads[id] = Math.abs(c.panners[0].pan.value - c.panners[1].pan.value);
  }

  assert.ok(steadyFreqs.runabout > steadyFreqs.yacht, `runabout (${steadyFreqs.runabout}) > yacht (${steadyFreqs.yacht})`);
  assert.ok(steadyFreqs.yacht > steadyFreqs.launch, `yacht (${steadyFreqs.yacht}) > launch (${steadyFreqs.launch})`);
  assert.ok(subGains.launch > subGains.yacht * 3, 'launch sub-thrum dominates');
  assert.ok(spreads.catamaran > spreads.yacht * 2, 'catamaran stereo chorus is widest');

  // Dynamic switching via setBoatSound() and ambient()
  withMockAudio({}, (getCtx) => {
    setBoatSound('launch');
    assert.equal(getBoatSound(), 'launch');
    wake();
    const c = getCtx();
    assert.equal(c.oscillators[0].type, 'triangle', 'launch initializes with triangle primary voice');

    setBoatSound('catamaran');
    assert.equal(getBoatSound(), 'catamaran');
    assert.equal(c.oscillators[0].type, 'sine');
    assert.equal(c.oscillators[1].detune.value, BOAT_SOUND_PROFILES.catamaran.twinDetune);

    ambient({ throttle: 0.6, speed: 7, thrust: 0, charging: false }, 4, false, 0, { boat: 'runabout' });
    assert.equal(getBoatSound(), 'runabout');
    assert.equal(c.oscillators[1].type, 'triangle');
  });

  // electricDrive works without StereoPannerNode
  const noPanCtx = new MockAudioContext({ withPanner: false });
  const driveNoPan = electricDrive(
    noPanCtx as unknown as BaseAudioContext,
    noPanCtx.createGain() as unknown as AudioNode,
    noPanCtx.createBuffer(1, 512, 8000) as unknown as AudioBuffer,
    'catamaran',
  );
  assert.doesNotThrow(() => {
    driveNoPan.setBoat('launch');
    driveNoPan.set({ throttle: 0.5, speed: 5, thrust: 0.2, charging: false }, 1.0, true);
  });
});

test('maritime foley chimes and ambient() wave-slam cooldown / sea-state modulation', () => {
  withMockAudio({}, (getCtx) => {
    wake();
    const c = getCtx();

    const checkFoley = (name: string, fn: () => void, expectOsc: number, expectNoise: number) => {
      const o0 = c.oscillators.length, s0 = c.sources.length;
      fn();
      const newOsc = c.oscillators.slice(o0), newSrc = c.sources.slice(s0);
      assert.ok(newOsc.length >= expectOsc, `${name}: expected >= ${expectOsc} oscillators, got ${newOsc.length}`);
      assert.ok(newSrc.length >= expectNoise, `${name}: expected >= ${expectNoise} noise sources, got ${newSrc.length}`);
      for (const o of newOsc) assert.ok(o.stoppedAt !== null, `${name}: oscillator should stop`);
      for (const s of newSrc) assert.ok(s.stoppedAt !== null, `${name}: noise source should stop`);
      return { newOsc, newSrc };
    };

    checkFoley('slam', () => chime.slam(0.8), 1, 1);
    checkFoley('anchorDrop', () => chime.anchorDrop(), 10, 1);
    checkFoley('anchorWeigh', () => chime.anchorWeigh(), 6, 1);
    checkFoley('tieUp', () => chime.tieUp(), 3, 2);
    checkFoley('castOff', () => chime.castOff(), 2, 1);
    checkFoley('bridgeBell', () => chime.bridgeBell(), 12, 0);
    const offerRes = checkFoley('offer', () => chime.offer(), 8, 0);
    const payoutRes = checkFoley('payout', () => chime.payout(), 5, 0);

    // Distinct melodic fingerprints for offer vs payout vs notice
    assert.notEqual(offerRes.newOsc[0].frequency.value, 740, 'offer should be distinct from notice');
    assert.notEqual(offerRes.newOsc[0].frequency.value, payoutRes.newOsc[0].frequency.value, 'offer and payout differ');

    // Wave slam auto-trigger in ambient() with cooldown
    c.currentTime = 10.0;
    const beforeLow = c.oscillators.length;
    ambient({ throttle: 0.5, speed: 6, thrust: 0, charging: false, slam: 0.25, sea: 0.5 }, 5, false, 0);
    assert.equal(c.oscillators.length, beforeLow, 'slam <= 0.35 does not trigger hull slap');

    ambient({ throttle: 0.5, speed: 6, thrust: 0, charging: false, slam: 0.9, sea: 1.4 }, 5, false, 0);
    assert.equal(c.oscillators.length, beforeLow + 1, 'slam > 0.35 triggers hull slap');

    // Immediate next tick within cooldown must not re-trigger
    c.currentTime = 10.2;
    ambient({ throttle: 0.5, speed: 6, thrust: 0, charging: false, slam: 1.1, sea: 1.4 }, 5, false, 0);
    assert.equal(c.oscillators.length, beforeLow + 1, 'cooldown prevents repeated slams');

    // After cooldown expires, triggers again
    c.currentTime = 10.7;
    ambient({ throttle: 0.5, speed: 6, thrust: 0, charging: false, slam: 0.8, sea: 1.4 }, 5, false, 0);
    assert.equal(c.oscillators.length, beforeLow + 2, 'slam triggers again after cooldown');

    // Sea state enriches wash gain relative to calm water
    const washGain = c.gains[1]; // wash is first bed noise gain after masterGain
    c.currentTime = 12.0;
    ambient({ throttle: 0, speed: 0, thrust: 0, charging: false, sea: 0.2 }, 0, false, 0);
    const calmWash = washGain.gain.value;
    ambient({ throttle: 0, speed: 0, thrust: 0, charging: false, sea: 1.5 }, 0, false, 0);
    const roughWash = washGain.gain.value;
    assert.ok(roughWash > calmWash, `rough sea wash (${roughWash}) should exceed calm wash (${calmWash})`);
  });
});

test('optional stereo panning (-1..1) on crash, horn, siren with graceful fallback', () => {
  withMockAudio({}, (getCtx) => {
    chime.crash(0.7, -0.75);
    chime.horn(0.6);
    chime.siren(0.5, 1.8); // clamped to +1
    const c = getCtx();
    assert.equal(c.panners.length, 3);
    assert.equal(c.panners[0].pan.value, -0.75);
    assert.equal(c.panners[1].pan.value, 0.6);
    assert.equal(c.panners[2].pan.value, 1);
    for (const p of c.panners) assert.ok(reaches(p, c.gains[0]));

    // Calling without pan creates no StereoPannerNode
    const nBefore = c.panners.length;
    chime.crash(0.5);
    chime.horn();
    chime.siren(0.4);
    assert.equal(c.panners.length, nBefore);
  });

  // Fallback when StereoPannerNode is unavailable
  withMockAudio({ withPanner: false }, (getCtx) => {
    assert.doesNotThrow(() => {
      chime.crash(0.8, -0.9);
      chime.horn(0.5);
      chime.siren(0.6, 0.8);
      chime.bridgeBell(-0.5);
    });
    const c = getCtx();
    assert.equal(c.panners.length, 0);
    assert.ok(c.oscillators.length > 0);
  });
});

test('mobile haptics trigger on crash, tieUp, anchorDrop, offer, payout and respect hush', () => {
  withMockAudio({}, () => {
    withMockVibrate((calls) => {
      chime.crash(0.8);
      chime.tieUp();
      chime.anchorDrop();
      chime.offer();
      chime.payout();
      assert.equal(calls.length, 5);
      assert.ok(Array.isArray(calls[0]), 'hard crash uses multi-pulse pattern');
      assert.deepEqual(calls[1], [22, 35, 18]);
      assert.deepEqual(calls[2], [15, 25, 15, 25, 45]);
      assert.deepEqual(calls[3], [20, 40, 20]);
      assert.deepEqual(calls[4], [18, 28, 35]);

      // Hidden / hushed suppresses haptics
      hush(true);
      chime.offer();
      assert.equal(calls.length, 5, 'no vibration while hushed');
      hush(false);
      chime.offer();
      assert.equal(calls.length, 6);
    });
  });
});

test('mute, volume clamping, hush suspend/resume, and ambient toggle', () => {
  withMockAudio({}, (getCtx) => {
    wake();
    const c = getCtx();
    const masterGain = c.gains[0];

    setVolume(0.35);
    assert.equal(masterGain.gain.value, 0.35);
    setVolume(5);
    assert.equal(masterGain.gain.value, 1);
    setVolume(-2);
    assert.equal(masterGain.gain.value, 0);
    setVolume(0.7);
    assert.equal(masterGain.gain.value, 0.7);

    // Muting ramps master gain to 0 and stops chimes from creating nodes
    setSound(false);
    assert.equal(masterGain.gain.value, 0);
    const oscBefore = c.oscillators.length;
    chime.engage();
    chime.alert();
    chime.crash(0.8);
    chime.offer();
    chime.payout();
    chime.bridgeBell();
    assert.equal(c.oscillators.length, oscBefore, 'no oscillators created while muted');

    // Unmuting restores volume
    setSound(true);
    assert.equal(masterGain.gain.value, 0.7);
    chime.tap();
    assert.equal(c.oscillators.length, oscBefore + 1);

    // Hush suspends & resumes AudioContext
    hush(true);
    assert.equal(c.state, 'suspended');
    assert.equal(c.suspendCount, 1);
    hush(false);
    assert.equal(c.state, 'running');
    assert.equal(c.resumeCount, 1);

    // Weather and water at 0 silences the bed and suppresses wave slams
    setMix({ ...evenMix(), water: 0 });
    const oscBeforeSlam = c.oscillators.length;
    ambient({ throttle: 0.9, speed: 10, thrust: 0.5, charging: true, slam: 1.5, sea: 1.5 }, 14, false, 0.9);
    assert.equal(c.gains[1].gain.value, 0, 'wash muted when weather and water are off');
    assert.equal(c.oscillators.length, oscBeforeSlam, 'slam suppressed when weather and water are off');
  });
});

/** The volume each single sound goes by. */
const BELONGS: Record<keyof typeof chime, Group> = {
  engage: 'chimes', disengage: 'chimes', arrive: 'chimes', notice: 'chimes', alert: 'chimes', shanty: 'chimes', lockdown: 'chimes', rattle: 'chimes', latch: 'chimes',
  fanfare: 'chimes', step: 'chimes', text: 'chimes', tap: 'chimes', offer: 'chimes', payout: 'chimes', gameOver: 'chimes',
  key: 'town', siren: 'town', bridgeBell: 'town', thunder: 'water', slam: 'water',
  plop: 'boat', crash: 'boat', horn: 'boat', squeak: 'boat', anchorDrop: 'boat', anchorWeigh: 'boat', tieUp: 'boat', castOff: 'boat', shots: 'boat', ping: 'boat',
};
const quietBut = (g: Group) => ({ ...evenMix(), ...Object.fromEntries(GROUPS.map((k) => [k, k === g ? 0.4 : 0])) });

test('every single sound follows the volume of its own kind and no other', (t) => {
  t.mock.method(recordings, 'get', () => ({ duration: 8 }) as AudioBuffer);
  assert.deepEqual(Object.keys(BELONGS).sort(), Object.keys(chime).sort());
  for (const [name, g] of Object.entries(BELONGS) as [keyof typeof chime, Group][]) withMockAudio({}, (getCtx) => {
    const kinds = name === 'gameOver' ? ['sunk', 'charge', 'aground', 'police', 'broke'] : [0.8];
    const play = () => { for (const k of kinds) (chime[name] as (k: unknown) => void)(k); };
    chime.tap(); wake();
    const c = getCtx(), made = () => c.oscillators.length + c.sources.length;
    setMix({ ...evenMix(), [g]: 0 });
    const before = made(); play();
    assert.equal(made(), before, `${name} is silent with ${g} at 0`);
    setMix(quietBut(g));
    const o = c.oscillators.length, s = c.sources.length; play();
    const fresh = [...c.oscillators.slice(o), ...c.sources.slice(s)] as MockAudioNode[];
    assert.ok(fresh.length, `${name} plays with everything else at 0`);
    // whichever way out it takes, it passes a gain set to its own volume just before the overall one
    const last = (n: MockAudioNode): MockAudioNode[] => (n.targets as MockAudioNode[]).flatMap((m) => (m === c.gains[0] ? [n] : last(m)));
    for (const n of fresh.flatMap(last)) assert.equal((n as MockGainNode).gain.value, 0.4, `${name} goes through ${g}`);
  });
});

test('water, motor and tyres in the bed each follow their own volume', () => {
  withMockAudio({}, (getCtx) => {
    wake();
    const c = getCtx(), wash = c.gains[1].gain, d = { throttle: 0.8, speed: 10, thrust: 0, charging: false };
    const afloat = () => { ambient(d, 0, false); return wash.value; }, ashore = () => { ambient({ ...d, speed: 0 }, 0, false, 0, { roll: 12, paved: true }); return wash.value; };
    const sea = afloat(), road = ashore();
    setMix({ ...evenMix(), water: 0 }); assert.equal(afloat(), 0); assert.equal(ashore(), road);
    setMix({ ...evenMix(), motor: 0 }); assert.equal(afloat(), sea); assert.equal(ashore(), 0);
    setMix({ ...evenMix(), water: 0.5 }); assert.ok(Math.abs(afloat() - sea / 2) < 1e-9);
  });
});

test('setting a volume lets you hear that kind of sound for a moment, though the game is paused', () => {
  withMockAudio({}, (getCtx) => {
    wake();
    const c = getCtx(), wash = c.gains[1].gain, idle = { throttle: 0, speed: 0, thrust: 0, charging: false }, tick = () => ambient(idle, 0, true);
    tick(); assert.equal(wash.value, 0);
    sample('water'); tick(); assert.ok(wash.value > 0);
    c.currentTime += 5; tick(); assert.equal(wash.value, 0, 'then it is quiet again');
    sample('motor'); tick(); c.currentTime += 1; tick(); assert.equal(wash.value, 0, 'nothing but the one being set'); assert.ok(c.oscillators.some((o) => (o.targets as MockAudioNode[]).some((g) => g instanceof MockGainNode && g.gain.value > 0.005)));
    const n = c.oscillators.length; sample('chimes'); assert.ok(c.oscillators.length > n);
    c.currentTime += 5; setMix({ ...evenMix(), water: 0 }); sample('water'); tick(); assert.equal(wash.value, 0);
    setMix(evenMix()); setSound(false); sample('water'); tick(); assert.equal(wash.value, 0, 'not while the sound is off');
  });
});

test('saved volumes are read back, whatever is in there', () => {
  assert.deepEqual(readMix(null), evenMix());
  assert.deepEqual(readMix(null, '0', '1'), { ...evenMix(), water: 0, motor: 0 }, 'the old weather switch');
  assert.deepEqual(readMix(null, '1', '0'), { ...evenMix(), town: 0, animals: 0 }, 'the old city switch');
  assert.deepEqual(readMix(JSON.stringify({ water: 0.3, town: 7, animals: 'x', boat: -1, other: 0 }), '0', '0'), { ...evenMix(), water: 0.3, boat: 0 });
  for (const junk of ['', 'null', '[]', '{', '5']) assert.deepEqual(readMix(junk), evenMix());
  assert.equal(readVolume(null), 0.7); assert.equal(readVolume('0'), 0); assert.equal(readVolume('0.35'), 0.35); assert.equal(readVolume('9'), 1); assert.equal(readVolume('loud'), 0.7); assert.equal(readVolume(''), 0.7);
  assert.deepEqual(KINDS.map((k) => k.g), [...GROUPS], 'the page has a slider for every kind');
});
