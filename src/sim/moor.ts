// Tying up and anchoring by hand: where it can be done from, and the lines that pull her in.
import { findBerths } from './berths.ts';
import type { Berth } from './berths.ts';
import type { Boat } from './physics.ts';
import { isThing } from './traffic.ts';
import type { Vessel } from './traffic.ts';
import { clamp, wrap } from './world.ts';
import type { World } from './world.ts';

/** How fast the lines bring her in, in metres a second. */
export const HAUL = 1.1;
const REACH_OUT = 7, REACH_ALONG = 6.5, SLOW = 1.1, SQUARE = 0.6;

/** The heading to lie on at a berth, whichever way round she already is. */
export const lieAt = (b: Berth, h: number) => (Math.abs(wrap(b.h - h)) < Math.PI / 2 ? b.h : wrap(b.h + Math.PI));

/** The berth she can throw lines to: close by, on its open side, nearly stopped, lying roughly along it, and with nobody in it. */
export function tieSpot(w: World, o: Boat, others: readonly Vessel[]): Berth | null {
  if (Math.hypot(o.vx, o.vy) > SLOW || w.structDist(o.x, o.y, 14) >= 14) return null;
  let best: Berth | null = null, near = Infinity;
  for (const b of findBerths(w, o.x, o.y, 10, 6)) {
    const dx = o.x - b.x, dy = o.y - b.y, out = dx * b.ox + dy * b.oy, along = Math.abs(dx * b.oy - dy * b.ox), d = Math.hypot(dx, dy);
    if (out < -0.8 || out > REACH_OUT || along > REACH_ALONG || Math.abs(wrap(lieAt(b, o.h) - o.h)) > SQUARE || d >= near) continue;
    if (others.some((v) => !isThing(v.kind) && Math.hypot(v.x - b.x, v.y - b.y) < v.len / 2 + 7)) continue;
    near = d; best = b;
  }
  return best;
}

/** Moves her up to `step` metres in along her lines. True once she lies in the berth. */
export function haul(o: Boat, b: Berth, step: number): boolean {
  const dx = b.x - o.x, dy = b.y - o.y, d = Math.hypot(dx, dy), k = d > step ? step / d : 1, turn = wrap(lieAt(b, o.h) - o.h), most = step * 0.35;
  o.x += dx * k; o.y += dy * k; o.h = (o.h + clamp(turn, -most, most) + 2 * Math.PI) % (2 * Math.PI); o.vx = o.vy = o.r = 0;
  return k === 1 && Math.abs(turn) <= most;
}

/** Depth and swinging room if the anchor went down here, or null if she is moving, or it is too deep, too shallow or too tight. */
export function anchorSpot(w: World, o: Boat): { depth: number; horiz: number } | null {
  const depth = w.depth(o.x, o.y), room = w.clearance(o.x, o.y); if (Math.hypot(o.vx, o.vy) > SLOW || depth < 2.4 || depth > 16 || room < 34) return null;
  const chain = 5 * (depth + 1.5); return { depth, horiz: Math.min(Math.sqrt(chain * chain - depth * depth), Math.max(12, room - 14)) };
}
