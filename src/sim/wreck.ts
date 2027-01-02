// Damage to everyone else's boats. The first knock gives a boat a body of her own, the same sort the player's has. Holed, she fills;
// badly enough hurt, she stops; full, she goes down and is taken off the water. Some time later, well out of sight, another takes her place.
import { crippled, leak, list, sound, strike, zoneAt } from './damage.ts';
import type { Hazards } from './hazards.ts';
import { nearest } from './traffic.ts';
import type { Kind, Traffic, Vessel } from './traffic.ts';
import { clamp } from './world.ts';

/** Joules it takes to break each kind of hull. Whoever is not listed cannot be sunk: people and whales end the trip instead. */
const HULL: Partial<Record<Kind, number>> = { powerboat: 90_000, sailboat: 120_000, moored: 130_000, patrol: 230_000, ferry: 1_600_000, tug: 3_000_000, dredger: 5_000_000, barge: 5_000_000, ship: 60_000_000 };
/** How tall each stands, which is how far down she has to go. Masts go by length. */
const TALL: Partial<Record<Kind, number>> = { powerboat: 5, patrol: 6, ferry: 18, tug: 16, dredger: 26, barge: 12, ship: 62 };
/** Seconds before another boat takes the place of one that sank, and how far off the player must be, in metres. */
const REPLACED = 300, UNSEEN = 1800;

/** Whether a boat of her kind can be broken at all. */
export const breakable = (v: Vessel) => HULL[v.kind] !== undefined;

/** Seconds from her decks going under until there is nothing left to see. */
export const goingDown = (v: Vessel) => clamp(16 + v.len * 0.6, 20, 80);
/** How far through going down she is, 0 to 1. */
export const sinking = (v: Vessel) => (v.sunk === undefined ? 0 : clamp(v.sunk / goingDown(v), 0, 1));
/** Too far under to be in anyone's way. */
export const under = (v: Vessel) => sinking(v) > 0.3;
/** Nobody at the helm any more: she only drifts. */
export const adrift = (v: Vessel) => v.sunk !== undefined || (!!v.body && crippled(v.body));

/** A blow on `v` at (x, y). Returns true if it is the one that holed her. */
export function batter(v: Vessel, joules: number, x: number, y: number): boolean {
  const strength = HULL[v.kind]; if (!strength || v.sunk !== undefined) return false;
  const dx = x - v.x, dy = y - v.y, s = Math.sin(v.h), c = Math.cos(v.h), was = v.body ? leak(v.body, true, PUMPS) > 0 : false, b = v.body ?? sound();
  // `strike` reckons for a hull of 300 kJ, so a weaker one feels the same blow as a harder one. Its sides are those of a 12.5 m boat.
  if (strike(b, joules, zoneAt(((dx * s + dy * c) * 12.5) / v.len, dx * c - dy * s), 300_000 / strength, false) <= 0) return false;
  v.body = b; return !was && leak(b, true, PUMPS) > 0;
}
const PUMPS = 0.5;

/** How she sits in the water: metres lower than usual, and how far she leans to starboard and dips her bow, in radians. */
export function settle(v: Vessel): { down: number; lean: number; dip: number } {
  if (!v.body) return { down: 0, lean: 0, dip: 0 };
  const w = Math.min(1, v.body.water), u = sinking(v), [l, d] = list(v.body), big = Math.min(1, 14 / v.len), side = Math.abs(l) > 0.1 ? l : (v.id % 2 ? 0.4 : -0.4), end = Math.abs(d) > 0.1 ? d : v.id % 3 ? -0.5 : 0.5;
  return { down: w * 0.5 + u * u * ((TALL[v.kind] ?? v.len * 1.5) + 2), lean: side * (0.28 * w + 0.7 * u) * (0.4 + 0.6 * big), dip: end * (0.14 * w + 0.75 * u) * (0.3 + 0.7 * big) };
}

export class Wrecks {
  private lost: { v: Vessel; x: number; y: number; t: number }[] = [];
  /** Water coming in, boats going under, and others turning up later. Calls `down` as each one's decks go under. */
  step(tr: Traffic, hz: Hazards | null, players: { x: number; y: number } | readonly { x: number; y: number }[], light: number, dt: number, down: (v: Vessel) => void) {
    const all = tr.list;
    for (let i = all.length - 1; i >= 0; i--) {
      const v = all[i], b = v.body; if (!b || v.x > 1e6) continue;
      if (v.sunk === undefined) {
        b.water = clamp(b.water + leak(b, true, PUMPS) * Math.min(1, Math.sqrt(15 / v.len)) * dt, 0, 1); if (adrift(v)) hz?.release(v);
        if (b.water >= 1) { v.sunk = 0; down(v); }
      } else if ((v.sunk += dt) >= goingDown(v)) { all.splice(i, 1); this.lost.push({ v, x: v.x, y: v.y, t: REPLACED }); v.x = v.y = 1e7; v.spd = v.vx = v.vy = 0; }
    }
    for (let i = this.lost.length - 1; i >= 0; i--) {
      const q = this.lost[i], v = q.v, own = nearest(players, q); if (v.sunk === undefined) { this.lost.splice(i, 1); continue; } // the patrol has already sent another
      if ((q.t -= dt) > 0 || Math.hypot(q.x - own.x, q.y - own.y) < UNSEEN || (v.own && light < 0.3)) continue;
      this.lost.splice(i, 1); mended(v); Object.assign(v, { x: q.x, y: q.y }); if (!all.includes(v)) all.push(v);
    }
  }
}
/** As good as new, with nowhere in particular to be. */
export function mended(v: Vessel) { Object.assign(v, { spd: 0, vx: 0, vy: 0, px: 0, py: 0, turn: 0, halt: 0 }); v.body = undefined; v.sunk = undefined; v.goal = undefined; v.berth = undefined; v.dockPhase = undefined; v.from = undefined; }
