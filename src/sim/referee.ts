// Settles crashes between the players of a room, on the server. A game only says that it ran into somebody, and when. How hard it was, where it
// landed and whose doing it was are worked out here from where both boats had said they were, so both games hear the same and neither can make it up.
import { bump, heft } from './bump.ts';
import type { Shove } from './bump.ts';
import { hullToHull, outline, reachOf } from './contact.ts';
import type { Touch } from './contact.ts';
import { boatById } from './boats.ts';
import { QUIET, SAME, SOFT, afloat, aloft, sail } from './mates.ts';
import type { Blow, MateState } from './mates.ts';
import { boatScales } from './physics.ts';
import type { Afloat } from './physics.ts';
import { KN } from './autopilot.ts';

/** How long what somebody said is kept, in seconds of the game, and the most of it. */
const KEPT = 8, MOST = 48;
/** How far either side of the moment it was felt the two are looked at, one step of that, and how near they have to come to have touched, in metres. */
const BEFORE = 0.5, AFTER = 0.7, STEP = 1 / 30, NEAR = 2.5;
/** Further off than this nobody has to be looked at, and from here on they are sure to have been clear of each other. */
const CLEAR = 30, JUMP = 80;
/** One boat is over the other, on a bridge or in the air, with more than this between their waterlines, in metres. */
export const OVER = 2.5;

interface Seat { said: MateState[]; clear: Set<number> }
const key = (a: number, b: number) => Math.min(a, b) * 1000 + Math.max(a, b);

export class Referee {
  private seats = new Map<number, Seat>(); private dealt = new Map<number, { t: number; j: number }>();

  /** Somebody says where they are. `now` is the room's time. */
  pose(id: number, p: MateState, now: number) {
    let s = this.seats.get(id); if (!s) this.seats.set(id, (s = { said: [], clear: new Set() })); const last = s.said[s.said.length - 1], t = p.t !== undefined && p.t <= now + 2 && p.t > now - KEPT ? p.t : now; if (last && last.t! > t) return;
    if (!last || last.boat !== p.boat || Math.hypot(last.x - p.x, last.y - p.y) > JUMP) { s.said.length = 0; s.clear.clear(); for (const o of this.seats.values()) o.clear.delete(id); }
    s.said.push(p.t === t ? p : { ...p, t }); while (s.said.length > MOST || s.said[0].t! < t - KEPT) s.said.shift();
    // Two who start on one berth go through each other until they have been apart.
    for (const [other, o] of this.seats) { if (other === id || s.clear.has(other) || !o.said.length) continue; const q = o.said[o.said.length - 1], d = Math.hypot(q.x - p.x, q.y - p.y); if (d > CLEAR || hullToHull(outline(p, boatById(p.boat)), outline(q, boatById(q.boat))).gap > 0.5) { s.clear.add(other); o.clear.add(id); } }
  }
  leave(id: number) { this.seats.delete(id); for (const s of this.seats.values()) s.clear.delete(id); for (const k of this.dealt.keys()) if (Math.floor(k / 1000) === id || k % 1000 === id) this.dealt.delete(k); }

  /** What somebody last said before `t`. */
  private before(s: Seat, t: number) { for (let i = s.said.length - 1; i >= 0; i--) if (s.said[i].t! <= t) return s.said[i]; return s.said[0]; }
  /** Where somebody was at `t`, going by what they had said before it, and that word itself. Null if it can't be told. */
  where(id: number, t: number, now: number): { at: Afloat; p: MateState } | null {
    const s = this.seats.get(id); if (!s?.said.length || !(t <= now + 2 && t > now - KEPT)) return null; const p = this.before(s, t); if (t - p.t! > QUIET) return null;
    const at = afloat(p), k = boatScales(boatById(p.boat)); for (let n = p.t!; n < t - 1e-6; n += STEP) sail(at, p, k, Math.min(STEP, t - n)); return { at, p };
  }
  /** `id` says they ran into `to` at `t`. Null if they can't have, or if it has been counted already. Otherwise each one's half of it. */
  claim(id: number, to: number, t: number, now: number): [Blow, Blow] | null {
    const A = this.seats.get(id), B = this.seats.get(to); if (!A?.said.length || !B?.said.length || id === to || !A.clear.has(to) || !(t <= now + 2 && t > now - KEPT)) return null;
    const a0 = A.said[A.said.length - 1], b0 = B.said[B.said.length - 1]; if (a0.lost || b0.lost || a0.tied || now - a0.t! > QUIET * 1.5 || now - b0.t! > QUIET * 1.5) return null;
    const p = this.before(A, t - 0.05), q = this.before(B, t - 0.05); if (Math.hypot(p.x - q.x, p.y - q.y) > 400) return null;
    const flies = p.up !== undefined || q.up !== undefined; if (!flies && Math.abs(p.z - q.z) > OVER) return null;
    const S = boatById(p.boat), T = boatById(q.boat), sp = boatScales(S), sq = boatScales(T), a = afloat(p), b = afloat(q), reach = reachOf(S) + reachOf(T) + NEAR, first = Math.max(p.t!, q.t!, t - BEFORE);
    for (let n = p.t!; n < first - 1e-6; n += STEP) sail(a, p, sp, Math.min(STEP, first - n)); for (let n = q.t!; n < first - 1e-6; n += STEP) sail(b, q, sq, Math.min(STEP, first - n));
    let best: { t: number; touch: Touch; a: Afloat; b: Afloat; ua: number; ub: number } | null = null; for (let n = first; n < t + AFTER; n += STEP) {
      const [za, ua] = aloft(p, n - p.t!), [zb, ub] = aloft(q, n - q.t!);
      if (Math.hypot(a.x - b.x, a.y - b.y) < reach && (!flies || Math.abs(za - zb) <= OVER)) { const touch = hullToHull(outline(a, S), outline(b, T)); if (!best || touch.gap < best.touch.gap) best = { t: n, touch, a: { ...a }, b: { ...b }, ua: za > zb ? ua : 0, ub: zb > za ? ub : 0 }; if (touch.gap < 0) break; } sail(a, p, sp, STEP); sail(b, q, sq, STEP);
    }
    if (!best || best.touch.gap > NEAR) return null; const s = bump(best.a, heft(S), best.b, heft(T), best.touch, Math.max(0, -best.ua - best.ub)); if (!s || s.j < SOFT) return null;
    const k = key(id, to), e = this.dealt.get(k); let j = s.j; if (e && t - e.t < SAME && e.t - t < SAME) { j -= e.j; if (j < SOFT) return null; e.j = s.j; } else this.dealt.set(k, { t, j: s.j });
    return [half(best.a, best.touch, s, 1, j, best.t, -best.ua), half(best.b, best.touch, s, -1, j, best.t, -best.ub)];
  }
}
function half(b: Afloat, t: Touch, s: Shove, way: 1 | -1, j: number, at: number, fell: number): Blow {
  const c = Math.cos(b.h), n = Math.sin(b.h), dx = t.x - b.x, dy = t.y - b.y, toward = -way * ((b.vx + b.r * dy) * t.nx + (b.vy - b.r * dx) * t.ny);
  return { t: at, j, px: s.px * way, py: s.py * way, ahead: dx * n + dy * c, across: dx * c - dy * n, kn: s.hit / KN, ours: s.hit > s.vn ? (toward * s.vn + Math.max(0, fell) ** 2) / s.hit ** 2 : toward / s.vn };
}
