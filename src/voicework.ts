// The sound side of voices, with no page and no browser in it, so that tests can run it. ui/voice.worklet.ts runs it away from the picture, where a
// slow frame can't make it stutter.
import { LAST, PIECE, RATE, pack, packer, unpack } from './voice.ts';

const LOBES = 8, FINE = 128;
/** Changes the number of samples a second. Feed it with `push`, read between the samples with `at`. */
export class Resampler {
  private readonly hist: Float32Array; private readonly table: Float32Array; private i = 0;
  /** Samples on either side that count. */ readonly half: number;
  constructor(from: number, to: number) {
    const cut = 0.46 * Math.min(1, to / from); // of the rate coming in
    const half = (this.half = Math.ceil(LOBES / (2 * cut)));
    this.hist = new Float32Array(half * 2);
    const t = (this.table = new Float32Array(half * FINE + 2));
    for (let k = 0; k < t.length; k++) { const x = k / FINE, a = 2 * Math.PI * cut * x, w = x >= half ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * x) / half); t[k] = 2 * cut * (a ? Math.sin(a) / a : 1) * w; }
  }
  push(v: number) { this.hist[this.i] = v; if (++this.i === this.hist.length) this.i = 0; }
  /** The sound `f` of the way, 0 to 1, from one of the samples in the middle of what has been pushed to the next. */
  at(f: number): number {
    const h = this.hist, n = h.length, t = this.table;
    let sum = 0, k = this.i;
    for (let j = 0; j < n; j++) { const x = Math.abs(j - this.half + 1 - f) * FINE, q = x | 0; sum += h[k] * (t[q] + (t[q + 1] - t[q]) * (x - q)); if (++k === n) k = 0; }
    return sum;
  }
}

/** Tells speech from the noise round it. */
export class Gate {
  private floor = 0.002; private hang = 0;
  /** `rms` of one piece. `echo` while other people can be heard, whose voices may come back in through the microphone. */
  hears(rms: number, echo: boolean): boolean {
    this.floor += (rms - this.floor) * (rms < this.floor ? 0.3 : 0.004); this.floor = Math.min(0.012, this.floor); // somebody who never stops talking is not noise
    const bar = Math.max(0.006, this.floor * 3) * (echo ? 2.5 : 1);
    if (rms > bar) this.hang = 12;
    else if (this.hang > 0 && rms < bar * 0.6) this.hang--;
    return this.hang > 0;
  }
}

/** From the microphone to pieces of speech. `want`: nothing, whenever somebody speaks, or all of it while a button is held. */
export class Capture {
  want: 'nothing' | 'speech' | 'all' = 'nothing'; echo = false;
  private readonly r: Resampler; private readonly step: number; private t = 0; private piece = new Float32Array(PIECE); private n = 0; private low = 0;
  private gate = new Gate(); private state = packer(); private talking = false; private tail = 0; private before: Float32Array[] = [];
  private readonly send: (piece: Uint8Array) => void;
  constructor(rate: number, send: (piece: Uint8Array) => void) { this.r = new Resampler(rate, RATE); this.step = rate / RATE; this.send = send; }
  hear(block: Float32Array) {
    for (let i = 0; i < block.length; i++) {
      this.r.push(block[i]); this.t += 1;
      while (this.t >= this.step) {
        this.t -= this.step; const v = this.r.at(1 - this.t); this.low += (v - this.low) * 0.035; // takes off what is under about 90 Hz: wind, hands, traffic
        this.piece[this.n++] = v - this.low; if (this.n === PIECE) { this.whole(this.piece); this.piece = new Float32Array(PIECE); this.n = 0; }
      }
    }
  }
  private whole(p: Float32Array) {
    let e = 0; for (const v of p) e += v * v; const speech = this.gate.hears(Math.sqrt(e / PIECE), this.echo);
    const on = this.want === 'all' || (this.want === 'speech' && speech); if (on) this.tail = this.want === 'all' ? 4 : 0;
    // Letting go of the button a moment early must not cut off the last word.
    const go = on || (this.want !== 'speech' && this.talking && this.tail-- > 0);
    if (go) {
      if (!this.talking) { const first = this.before[0] ?? p; for (let i = 0; i < 160; i++) first[i] *= i / 160; /* The moment before counts too, or words lose their beginning */ for (const b of this.before) this.send(pack(b, this.state)); }
      this.send(pack(p, this.state)); this.talking = true;
    } else if (this.talking) { for (let i = 0; i < PIECE; i++) p[i] *= Math.max(0, 1 - i / 320); this.send(pack(p, this.state, true)); this.talking = false; this.before = []; return; }
    // Only what was heard while the microphone was open to speech. With a button, nothing from before it was pressed is ever sent.
    this.before = this.want === 'speech' && !go ? [...this.before.slice(-1), p] : [];
  }
}

/** Plays one captain's pieces in order. They come unevenly, so a little is kept in hand, and more on a bad connection. */
export class Playback {
  private q: { pcm: Float32Array; last: boolean; seq: number }[] = []; private pos = 0; private v = 0; private ramp = 0; private r: Resampler; private readonly step: number; private t = 0; private idle = 0;
  /** Pieces kept in hand. */ keep = 2; private good = 0; private ended = true; private waited = 0; playing = false;
  constructor(rate: number) { this.r = new Resampler(RATE, rate); this.step = RATE / rate; }
  add(b: Uint8Array) {
    const end = this.q.at(-1), pcm = unpack(b); if (end && !end.last && b[1] !== ((end.seq + 1) & 255)) { for (let i = 0; i < 64; i++) { end.pcm[PIECE - 1 - i] *= i / 64; pcm[i] *= i / 64; } } // one went missing: no click
    this.q.push({ pcm, last: b[0] === LAST, seq: b[1] });
    if (this.q.length > this.keep + 10) { this.q.splice(0, this.q.length - this.keep - 1); this.pos = 0; this.ramp = 0; } // after a long hold-up, what is being said now matters more
  }
  /** False once it has been silent a while. */
  get busy() { return this.playing || this.q.length > 0 || this.idle < this.r.half * 2; }
  private next(): number {
    if (!this.playing) {
      this.waited = this.q.length ? this.waited + 1 : 0;
      if (this.q.length && (this.q.length >= this.keep || this.q.some((p) => p.last) || this.waited > (this.keep + 2) * PIECE)) { this.playing = true; this.ramp = 0; this.waited = 0; }
    }
    const p = this.playing ? this.q[0] : undefined;
    if (!p) {
      if (this.playing) { this.playing = false; if (!this.ended) { this.keep = Math.min(8, this.keep + 1); this.good = 0; } }
      this.idle++; return (this.v *= 0.97);
    }
    this.idle = 0; if (this.ramp < 1) this.ramp = Math.min(1, this.ramp + 1 / 64); this.v = p.pcm[this.pos] * this.ramp;
    if (++this.pos === PIECE) { this.pos = 0; this.ended = p.last; this.q.shift(); if (++this.good > 250) { this.good = 0; this.keep = Math.max(2, this.keep - 1); } }
    return this.v;
  }
  /** Fills `out`. True if there was anything in it. */
  play(out: Float32Array): boolean {
    if (!this.busy) return false;
    const step = this.step * (this.q.length > this.keep + 2 ? 1.05 : 1); // catches up so slightly that nobody notices
    for (let i = 0; i < out.length; i++) { this.t += step; while (this.t >= 1) { this.t -= 1; this.r.push(this.next()); } out[i] = this.r.at(this.t); }
    return true;
  }
}
