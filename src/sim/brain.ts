// The learned part of the driver: one small neural network with three heads, all in a single Float32Array.
//   judge  scores each candidate trajectory (lower is better)            -> which way to go and how fast
//   pace   sets how the route is followed: corner speed, braking, look-ahead
//   dock   sets how the last metres are handled: gains, speeds, when to stop lining up and start sliding in
// The judge is a linear path plus a two-layer residual network, so it can start as an exact copy of the hand-written
// cost and then drift from it with practice (see practice.ts and tools/train.ts). The other two heads can only move each
// setting between fixed limits. Nothing here can choose a trajectory that hits something: see Autopilot.think().

/** What the judge sees of one candidate trajectory, rolled 45 s ahead. All are roughly 0..1. */
export const JUDGE = [
  'slowing', 'side-step', 'change of side-step', 'change of speed', 'tight room', 'near shore', 'closeness', 'crossing ahead of a bow', 'port side of oncoming',
  'closeness of all vessels', 'closest pass', 'debris', 'ship', 'how soon', 'closing speed', 'overtaking', 'progress lost', 'braking', 'swerve', 'starboard', 'slowing at speed', 'closeness while moving', 'waiting too long', 'visual stopping risk', 'beam in tight room', 'speed in poor visibility',
] as const;
/** What the pace head sees. */
export const PACE_IN = ['speed', 'cruise speed', 'current ahead', 'cross current', 'wind ahead', 'cross wind', 'open water', 'bend ahead'] as const;
/** Settings the pace head controls: [lowest, hand-set value, highest]. */
export const PACE = { corner: [0.9, 1.3, 1.9], brake: [0.42, 0.6, 0.85], look: [1.7, 2.6, 3.8], blend: [3.2, 5, 7.5], steer: [0.65, 0.9, 1.4], crab: [0.1, 0.5, 1.5] } as const;
/** Hand-set values, used when there is no brain. */
export const HAND_PACE = Object.fromEntries(Object.entries(PACE).map(([k, v]) => [k, v[1]])) as Record<keyof typeof PACE, number>;
/** What the dock head sees. Off = away from the pier, along = parallel to it. */
export const DOCK_IN = ['leaving', 'lining up', 'sliding in', 'distance', 'along error', 'heading error', 'speed', 'current off', 'current along', 'wind off', 'wind along'] as const;
/** Settings the dock head controls. `fast` and `slow` are metres the set-point slides per 0.1 s; `slow` is the touch speed. */
export const DOCK = {
  reach: [0.18, 0.28, 0.6], cap: [0.8, 1, 1.9], damp: [0.6, 0.9, 2], trim: [40, 120, 300], turn: [0.4, 0.6, 1.2], turnCap: [0.14, 0.2, 0.34], fast: [0.04, 0.07, 0.13], slow: [0.02, 0.035, 0.045], ease: [2.5, 5, 7],
  nearBy: [1, 1.6, 3], square: [0.05, 0.07, 0.16], still: [0.25, 0.35, 0.7], clear: [2, 3, 8], endSpeed: [0.4, 0.5, 1.3], handOver: [5, 7, 13],
} as const;
export const HAND_DOCK = Object.fromEntries(Object.entries(DOCK).map(([k, v]) => [k, v[1]])) as Record<keyof typeof DOCK, number>;
export type Pace = Record<keyof typeof PACE, number>;
export type DockSet = Record<keyof typeof DOCK, number>;

const NJ = JUDGE.length, HJ = 12, NP = PACE_IN.length, HP = 6, ND = DOCK_IN.length, HD = 8;
const PK = Object.keys(PACE) as (keyof typeof PACE)[], DK = Object.keys(DOCK) as (keyof typeof DOCK)[];
const J1 = NJ, J2 = J1 + HJ * (NJ + 1), RES = J2 + HJ, P0 = RES + HJ * (HJ + 1), P1 = P0 + HP * (NP + 1), D0 = P1 + PK.length * (HP + 1), D1 = D0 + HD * (ND + 1);
/** How many weights the whole network has. */
export const SIZE = D1 + DK.length * (HD + 1);
/** Hidden units in the judge. */
export const HIDDEN = HJ;
/** Which weights belong to which head: [from, to). */
export const HEADS = { judge: [0, P0], pace: [P0, D0], dock: [D0, SIZE] } as const;
/** The hand-written cost, expressed as the judge's linear weights. */
const HAND = [9, 2.8, 2, 0.5, 5, 2, 16, 6, 2.5], PATIENCE = 6;

/** A network that drives exactly like the hand-written rules: hidden layers are random but not yet connected to the output. */
export function newborn(seed = 7): Float32Array {
  const w = new Float32Array(SIZE); w.set(HAND); w[22] = PATIENCE; let a = seed; // the last is new: the hand-written rules could wait for ever
  const R = () => { a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff; return a / 0x7fffffff - 0.5; };
  for (let i = J1; i < J2; i++) w[i] = R() * 2; for (let i = P0; i < P1; i++) w[i] = R() * 2; for (let i = D0; i < D1; i++) w[i] = R() * 2; return w;
}
/** Step size for each weight when practising, so one step matters about as much everywhere. */
export function stepSizes(): Float32Array {
  const s = new Float32Array(SIZE).fill(0.35);
  for (let i = 0; i < NJ; i++) s[i] = i < HAND.length ? 0.15 * HAND[i] + 0.3 : 1; for (let i = J2; i < RES; i++) s[i] = 1; return s;
}

const ranges = (t: Record<string, readonly [number, number, number]>, k: string[]) => k.map((n) => { const [lo, mid, hi] = t[n], q = (mid - lo) / (hi - lo); return [lo, hi - lo, Math.log(q / (1 - q))]; });
const PR = ranges(PACE, PK), DR = ranges(DOCK, DK);

export class Brain {
  readonly w: Float32Array; readonly version: number;
  private pace_ = {} as Pace; private dock_ = {} as DockSet; private hid = new Float64Array(16);
  /** Throws nothing: check `usable()` first, or use `awaken()`. */
  constructor(w: Float32Array, version = 1) { this.w = w; this.version = version; }

  /** Cost of one candidate whose features start at `f[o]`. */
  score(f: Float32Array, o: number): number {
    const w = this.w; let y = 0; for (let i = 0; i < NJ; i++) y += w[i] * f[o + i];
    const hid = this.hid;
    for (let h = 0, k = J1; h < HJ; h++) {
      let a = 0;
      for (let i = 0; i < NJ; i++) a += w[k++] * f[o + i];
      hid[h] = Math.tanh(a + w[k++]);
    }
    for (let h = 0, k = RES; h < HJ; h++) {
      let a = 0;
      for (let i = 0; i < HJ; i++) a += w[k++] * hid[i];
      y += w[J2 + h] * (hid[h] + Math.tanh(a + w[k++]));
    }
    return y;
  }

  /** Backpropagate through both the direct feature path and residual block. */
  gradient(f: Float32Array, o: number, dy: number, g: Float64Array) {
    this.score(f, o);
    const w = this.w, hid = this.hid, dh = new Float64Array(HJ);
    for (let i = 0; i < NJ; i++) g[i] += dy * f[o + i];
    for (let h = 0, k = RES; h < HJ; h++, k += HJ + 1) {
      let a = w[k + HJ];
      for (let i = 0; i < HJ; i++) a += w[k + i] * hid[i];
      const r = Math.tanh(a), delta = dy * w[J2 + h] * (1 - r * r);
      g[J2 + h] += dy * (hid[h] + r);
      dh[h] += dy * w[J2 + h];
      for (let i = 0; i < HJ; i++) { g[k + i] += delta * hid[i]; dh[i] += delta * w[k + i]; }
      g[k + HJ] += delta;
    }
    for (let h = 0, k = J1; h < HJ; h++, k += NJ + 1) {
      const delta = dh[h] * (1 - hid[h] ** 2);
      for (let i = 0; i < NJ; i++) g[k + i] += delta * f[o + i];
      g[k + NJ] += delta;
    }
  }
  private head(x: ArrayLike<number>, n: number, H: number, at: number, names: string[], R: number[][], out: Record<string, number>) {
    const w = this.w, hid = this.hid; let k = at;
    for (let h = 0; h < H; h++) { let a = 0; for (let i = 0; i < n; i++) a += w[k++] * x[i]; hid[h] = Math.tanh(a + w[k++]); }
    for (let j = 0; j < names.length; j++) { let a = 0; for (let h = 0; h < H; h++) a += w[k++] * hid[h]; a += w[k++]; const [lo, span, mid] = R[j]; out[names[j]] = lo + span / (1 + Math.exp(-(mid + a))); }
  }
  /** Returns a shared object: read it before the next call. */
  pace(x: ArrayLike<number>): Pace { this.head(x, NP, HP, P0, PK, PR, this.pace_); return this.pace_; }
  dock(x: ArrayLike<number>): DockSet { this.head(x, ND, HD, D0, DK, DR, this.dock_); return this.dock_; }
}

export const usable = (w: Float32Array | null | undefined): w is Float32Array => !!w && w.length === SIZE && w.every((v) => Number.isFinite(v) && Math.abs(v) < 1e4);
/** A brain from weights, or null (meaning: use the hand-written driver) when they are missing, the wrong size or not finite. */
export const awaken = (w: Float32Array | null | undefined, version = 1): Brain | null => (usable(w) ? new Brain(w, version) : null);

export function pack(w: Float32Array): string { const b = new Uint8Array(w.buffer, w.byteOffset, w.byteLength); let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s); }
export function unpackWeights(s: string): Float32Array | null {
  try { const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); return b.length % 4 ? null : new Float32Array(b.buffer); } catch { return null; }
}

/** The last choice the driver made, for showing its thinking. Arrays are reused: read them, don't keep them. */
export interface Decision {
  /** Counts up with every choice (4 a second while cruising). */ id: number;
  /** False when the hand-written rules made the choice. Only `chosen`, `offset`, `factor` are then meaningful, with n = 1. */ learned: boolean;
  /** How many candidates there are, and which won. */ n: number; chosen: number;
  /** Side-step in metres (+ = starboard) and speed as a fraction of cruise. */ offset: Float32Array; factor: Float32Array;
  /** Lower is better. */ score: Float32Array; /** 1 = would hit something, never chosen while a clear one exists. */ blocked: Uint8Array;
  /** Share of a softmax over the clear candidates that agree with the choice (same speed, side-step within 15 m), 0..1. */ confidence: number;
  /** Points of each candidate, STEPS pairs of x, y: candidate c starts at c * STEPS * 2. `len[c]` pairs are valid. */ xy: Float32Array; len: Uint8Array;
}
