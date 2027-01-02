// What the boat feels like through a DualSense: how hard each trigger pushes back, and every knock, tap and shiver. Only sums, no controller in here.
// Kept light on purpose, since a hand may be on it for hours: full power sits at about half of what the triggers can do, and nothing hums for long.
import { LOOSE, buzz, click, push } from './dualsense.ts';
import type { Ask, Effect } from './dualsense.ts';

export interface Helm {
  /** Somebody is at the controls and the game is running. Otherwise everything is let go. */ live: boolean;
  /** Tied up, at anchor or self-driving: a firm pull takes over. */ idle: boolean;
  /** Triggers are the side thrusters, in the one-stick layout. */ thrusters: boolean;
  /** Metres a second ahead through the water. */ u: number; ashore: boolean; aground: boolean; charge: number; /** Little enough charge left that power is held back. */ weak: boolean; motors: number; fouled: boolean;
  /** How much of the throttle she takes here, 0 to 1: less by a dock. */ share: number;
  /** How hard the bow last hit the water, 0 to 2. */ slam: number; police: string;
}
export const calm = (): Helm => ({ live: false, idle: false, thrusters: false, u: 0, ashore: false, aground: false, charge: 1, weak: false, motors: 1, fouled: false, share: 1, slam: 0, police: 'off' });
export interface Taste { /** The triggers, and how strong, 1 being usual. */ pull: boolean; force: number; /** The shakers. */ rumble: boolean }

const bell = (u: number, at: number, wide: number) => Math.exp(-(((u - at) / wide) ** 2)), clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), step = (v: number, n: number) => Math.round(v * n) / n;
/** How hard the motors are working for a given pull: a lot from a standstill, most while she climbs over her own bow wave, and much less once she planes. The hump is where surgeDrag() in physics.ts has it. */
export const load = (u: number) => { const v = Math.max(0, u); return v < 5.8 ? 0.7 + 0.3 * bell(v, 5.8, 2.6) : 0.35 + 0.65 * bell(v, 5.8, 2.6); };
const ten = (f: (i: number) => number) => Array.from({ length: 10 }, (_, i) => f(i));
/** Spread out like a spring: nothing at first, `most` right down. */
const spring = (most: number) => ten((i) => (i ? 1 + (most - 1) * (i / 9) : 0));
/** Kinder than it was asked to be never rounds away to nothing. */
const by = (z: number[], k: number) => z.map((v) => (v > 0 ? Math.max(1, v * k) : 0));

/** The triggers, right then left. `t` is in seconds. */
export function pulls(h: Helm, k: number, t: number): [Effect, Effect] {
  if (!h.live) return [LOOSE, LOOSE];
  if (h.idle) { const notch = click(3, 4, Math.max(1, 3 * k)); return h.thrusters ? [LOOSE, LOOSE] : [notch, notch]; } // where a pull starts to count
  if (h.charge <= 0 || h.motors <= 0) { const dead = click(2, 3, 1); return [dead, dead]; } // a switch with nothing behind it
  if (h.fouled && !h.ashore) { const e = buzz(by(ten((i) => (i ? 4 : 0)), k), Math.floor(t * 2) % 2 ? 7 : 12); return [e, e]; } // a line round the propeller catches and slips
  if (h.motors < 0.6 && !h.ashore && t % 3 < 0.5) { const e = buzz(by(ten((i) => (i ? 2 : 0)), k), 22); return [e, e]; } // hurt motors run rough now and then
  if (h.thrusters) { const e = push(by(spring(2), k)); return [e, e]; }
  // Right: forward.
  const soft = 0.5 + 0.5 * clamp(h.share, 0, 1); let fore: number[];
  if (h.ashore) fore = spring(3); else if (h.aground) fore = ten((i) => (i ? 6 : 0)); else fore = spring(1 + 5 * step(load(h.u), 12) * step(soft, 6));
  if (h.weak) fore = fore.map((v, i) => (i < 4 ? v : 7)); // only the first part of the pull still does anything
  // Left: a gear that drops in, then an even push. While she runs ahead it holds like a brake instead, harder the faster she goes.
  const ahead = clamp(h.u / 14, 0, 1), aft = h.u > 2 ? ten((i) => (i ? 2 + 4 * step(ahead, 8) : 0)) : h.aground ? spring(2) : [0, 4, 1, 2, 2, 2, 3, 3, 3, 3];
  return [push(by(fore, k)), push(by(aft, k))];
}

interface Beat { from: number; to: number; low: number; high: number }
const SIDE: Record<string, readonly [low: number, high: number]> = { bow: [1, 0.8], stern: [1, 0.5], port: [1, 0.2], starboard: [0.3, 1] };
export class Feel {
  private beats: Beat[] = []; private pending: number[][] = []; private slam = 0; private slamAt = -9; private police = 'off'; private shook = false;
  private add(at: number, ms: number, low: number, high: number) { if (this.beats.length < 40) this.beats.push({ from: at, to: at + ms / 1000, low: clamp(low, 0, 1), high: clamp(high, 0, 1) }); }
  /** The same bumps a phone gets, as lengths on and off in milliseconds. Played a moment later, unless it turns out to be a knock that is felt better from the blow itself. */
  tap(pattern: number | readonly number[]) { if (this.pending.length < 4) this.pending.push(typeof pattern === 'number' ? [pattern] : [...pattern]); }
  /** A blow: `k` 0 to 1, and which side took it. The left hand feels port and the right hand starboard. */
  knock(t: number, k: number, zone: string) { const [l, r] = SIDE[zone] ?? SIDE.bow, a = 0.25 + 0.75 * clamp(k, 0, 1); this.pending.length = 0; this.add(t, 50 + 50 * k, a * l, a * r); this.add(t + 0.05 + 0.05 * k, 90, a * 0.45 * l, a * 0.3 * r); if (k > 0.35) this.add(t + 0.24, 120, a * 0.25 * l, a * 0.15 * r); }
  /** Something is still to be felt. */
  get busy() { return this.shook || this.beats.length > 0 || this.pending.length > 0; }
  /** Milliseconds until something starts or stops, for shakers that are told how long to go on. */
  until(t: number) { let n = t + 5; for (const b of this.beats) { if (b.from > t) n = Math.min(n, b.from); else if (b.to > t) n = Math.min(n, b.to); } return (n - t) * 1000; }
  clear() { this.beats.length = this.pending.length = 0; }
  /** Everything for this moment. `t` is in seconds and only ever goes up. */
  now(t: number, h: Helm, o: Taste): Ask {
    const k = clamp(o.force, 0.4, 1.4); let low = 0, high = 0;
    for (const p of this.pending) { let at = t; p.forEach((ms, i) => { if (i % 2 === 0) { const a = clamp(0.2 + ms / 260, 0, 0.7); this.add(at, Math.max(30, ms), a, a * 0.8); } at += ms / 1000; }); } this.pending.length = 0;
    if (h.live) {
      if (h.slam > 0.5 && h.slam > this.slam + 0.1 && t - this.slamAt > 0.35) { this.slamAt = t; const a = clamp((h.slam - 0.3) * 0.32, 0.06, 0.5); this.add(t, 60, a, a * 0.3); this.add(t + 0.06, 90, a * 0.35, 0); }
      if (h.police !== this.police) { if (h.police === 'chase') for (let i = 0; i < 6; i++) this.add(t + i * 0.24, 110, i % 2 ? 0 : 0.28, i % 2 ? 0.32 : 0); else if (h.police === 'ticket') for (const d of [0, 0.16]) this.add(t + d, 60, 0.2, 0.3); }
      this.police = h.police;
    } this.slam = h.slam;
    this.beats = this.beats.filter((b) => b.to > t); if (o.rumble) for (const b of this.beats) if (b.from <= t) { low = Math.max(low, b.low); high = Math.max(high, b.high); }
    const shake = low > 0 || high > 0 || this.shook; this.shook = low > 0 || high > 0;
    const [right, left] = o.pull ? pulls(h, k, t) : [LOOSE, LOOSE]; return { right, left, low: step(low, 16), high: step(high, 16), shake };
  }
}
