// What is left on the water when a boat goes down: her crew in life rafts, and loose things that bob up over the wreck and drift off.
// Nothing here can be hit or hurt. A hull that comes through shoves it all gently aside.
import type { Env } from './physics.ts';
import { rng } from './traffic.ts';
import type { Kind, Vessel } from './traffic.ts';
import { goingDown } from './wreck.ts';
import { clamp } from './world.ts';
import type { World } from './world.ts';

export const BITS = ['plank', 'panel', 'drum', 'ring', 'cushion', 'cooler', 'jacket', 'raft'] as const;
export type BitKind = (typeof BITS)[number];
export interface Bit { k: BitKind; x: number; y: number; h: number; vx: number; vy: number; /** Turning, rad/s. */ r: number; size: number; /** Seconds since it came up; below 0 it is still under. */ t: number; /** Seconds it lasts. */ life: number }
/** Life rafts by kind of boat. Whoever is not listed had nobody aboard. */
const RAFTS: Partial<Record<Kind, number>> = { powerboat: 1, sailboat: 1, patrol: 1, tug: 1, dredger: 2, ship: 3, ferry: 4 };
export const raftsOf = (k: Kind) => RAFTS[k] ?? 0;
/** The most there can be, and how near the player has to be for a raft not to be picked up yet, in metres. */
export const MOST = 140; const SEEN = 420;
/** Seconds each takes to bob up, and to go under at the end. */
const RISE = 1.2, SINK = 6;
const RADIUS = { plank: 0.6, panel: 0.7, drum: 0.4, ring: 0.4, cushion: 0.4, cooler: 0.4, jacket: 0.4, raft: 1.6 } satisfies Record<BitKind, number>;

/** How far under the surface it is, 0 (afloat) to 1 (out of sight). */
export const sunkBy = (b: Bit) => clamp(Math.max(1 - b.t / RISE, 1 - (b.life - b.t) / SINK), 0, 1);

type Hull = { x: number; y: number; h: number; vx: number; vy: number };
export class Flotsam {
  readonly list: Bit[] = [];
  /** `v` has just gone under. */
  spill(v: Vessel) {
    const R = rng(v.id * 7919 + Math.round(v.x + v.y)), s = Math.sin(v.h), c = Math.cos(v.h), rafts = raftsOf(v.kind), n = Math.round(clamp(8 + v.len * 0.7, 12, 44)), over = goingDown(v), first = R() < 0.5 ? 1 : -1;
    const put = (k: BitKind, along: number, out: number, away: number, t: number, life: number, size = 1) => { const side = Math.sign(out) || 1; this.list.push({ k, x: v.x + s * along + c * out, y: v.y + c * along - s * out, h: R() * 6.283, vx: v.vx * 0.5 + c * side * away, vy: v.vy * 0.5 - s * side * away, r: (R() - 0.5) * 0.5, size, t, life }); };
    // The rafts are over the side before she goes, clear of her masts, and being paddled away from her.
    for (let i = 0; i < rafts; i++) put('raft', (rafts > 1 ? i / (rafts - 1) - 0.5 : 0) * v.len * 0.6, first * (i % 2 ? -1 : 1) * (v.beam / 2 + 3.5), 1.3, RISE, 240 + R() * 60);
    for (let i = 0; i < n; i++) {
      const q = R(), k: BitKind = q < 0.27 ? 'plank' : q < 0.47 ? 'panel' : q < 0.58 ? 'drum' : q < 0.67 ? 'ring' : q < 0.78 ? 'cushion' : q < 0.88 ? 'cooler' : 'jacket';
      put(k, (R() - 0.5) * v.len * 0.9, (R() - 0.5) * (v.beam + 3), R() * 0.7, -R() * over * 0.8, 120 + R() * 150, k === 'plank' || k === 'panel' ? 0.7 + R() * clamp(v.len / 14, 0.6, 1.8) : 1);
    }
    if (this.list.length > MOST) this.list.splice(0, this.list.length - MOST);
  }
  step(w: World, env: Env, own: Hull, long: number, wide: number, ashore: boolean, others: readonly Vessel[], dt: number, players: readonly Vessel[] = []) {
    const all = this.list; if (!all.length) return;
    for (let i = all.length - 1; i >= 0; i--) {
      const b = all[i], raft = b.k === 'raft', far = Math.hypot(b.x - own.x, b.y - own.y); b.t += dt;
      // Someone comes for a raft, though never while you are watching.
      if (raft && b.t > b.life - SINK && far < SEEN) b.t = b.life - SINK; if (b.t >= b.life) { all.splice(i, 1); continue; } if (b.t < 0) continue;
      const k = 1 - Math.exp(-dt * (raft ? 0.25 : 0.4)), sail = raft ? 0.035 : 0.015; b.vx += (env.cx + env.wx * sail - b.vx) * k; b.vy += (env.cy + env.wy * sail - b.vy) * k; b.r *= Math.exp(-dt * 0.15); b.h += b.r * dt;
      if (!ashore) shove(b, own, long, wide, dt); for (const v of others) if (v.sunk === undefined && Math.abs(v.x - b.x) < v.len && Math.abs(v.y - b.y) < v.len && v.kind !== 'whale' && v.kind !== 'swimmer' && v.kind !== 'towline') shove(b, v, v.len, v.beam, dt); for (const v of players) if (Math.abs(v.x - b.x) < v.len && Math.abs(v.y - b.y) < v.len) shove(b, v, v.len, v.beam, dt);
      const x = b.x + b.vx * dt, y = b.y + b.vy * dt, room = RADIUS[b.k], c = w.clearance(x, y); if (c < room && c < w.clearance(b.x, b.y)) { b.vx = b.vy = 0; continue; } // up against a pier, or on the beach
      b.x = x; b.y = y;
    }
  }
}
/** Pushes a bit out of the way of a hull, towards whichever side it is nearer. */
function shove(b: Bit, q: Hull, long: number, wide: number, dt: number) {
  const s = Math.sin(q.h), c = Math.cos(q.h), dx = b.x - q.x, dy = b.y - q.y, fwd = dx * s + dy * c, out = dx * c - dy * s, r = RADIUS[b.k], half = wide / 2 + r; if (Math.abs(fwd) > long / 2 + r || Math.abs(out) >= half) return;
  const side = out < 0 ? -1 : 1, by = Math.min(half - Math.abs(out), (3 + Math.hypot(q.vx, q.vy)) * dt); b.x += c * side * by; b.y -= s * side * by;
  const v = 0.8 + Math.hypot(q.vx, q.vy) * 0.18, k = Math.min(1, dt * 6); b.vx += (c * side * v + q.vx * 0.15 - b.vx) * k; b.vy += (-s * side * v + q.vy * 0.15 - b.vy) * k; b.r += side * dt * 1.2;
}
