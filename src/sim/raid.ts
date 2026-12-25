// Several patrols closing in at once on a boat that has been told to stay put: they surround her, one comes alongside, and then they go.
import type { Look } from './look.ts';
import type { Sim } from './sim.ts';
import type { Vessel } from './traffic.ts';
import { clamp, wrap } from './world.ts';

/** How far off they start, or start from when there was no time to creep up, how close they creep, their best speed out here, how near the one that comes alongside gets, and the rest of the ring. Metres and m/s. */
const FROM = 750, SHORT = 450, LURK = 250, FAST = 30, BESIDE = 14, RING = 25;
export const BOATS = 4;
interface Post { v: Vessel; /** Which side of her this one takes, as a compass bearing. */ a: number; r: number }
export class Raid {
  /** `lurking` a way off with their lights out until somebody says go, `closing` in, `aboard` once she is surrounded and one of them is alongside, and `leaving` when they have what they came for. */
  phase: 'lurking' | 'closing' | 'aboard' | 'leaving'; /** Lights and siren. */ loud: boolean; private t = 0; private kept = 0; readonly posts: Post[];
  /** Somebody they are taking with them. */ prisoner: Look | null = null;
  /** The first of `units` is the one that comes alongside, to port. */
  constructor(sim: Sim, units: Vessel[], quiet = false) {
    this.phase = quiet ? 'lurking' : 'closing'; this.loud = !quiet; const from = quiet ? FROM : SHORT;
    const b = sim.boat, w = sim.world; this.posts = units.slice(0, BOATS).map((v, i) => ({ v, a: wrap(b.h - Math.PI / 2 + (i * Math.PI) / 2), r: i ? RING : BESIDE }));
    for (const { v, a } of this.posts) {
      let bestA = a, bestS = 0;
      for (const da of [0, 0.4, -0.4, 0.9, -0.9, 1.5, -1.5, Math.PI]) {
        const q = a + da, out = (s: number) => [b.x + Math.sin(q) * s, b.y + Math.cos(q) * s] as const;
        let s = 20; while (s < from && w.clearance(...out(s + 20)) > 16) s += 20;
        if (w.clearance(...out(s)) > 12 && s > bestS) { bestS = s; bestA = q; if (s >= from * 0.6) break; }
      }
      let s = bestS || 40, x = b.x + Math.sin(bestA) * s, y = b.y + Math.cos(bestA) * s; if (w.clearance(x, y) <= 8) search: for (let r = 60; r <= from; r += 30) for (let k = 1; k < 16; k++) { const q = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.39, X = b.x + Math.sin(q) * r, Y = b.y + Math.cos(q) * r; if (w.clearance(X, Y) > 20 && w.reachable(X, Y)) { x = X; y = Y; s = r; break search; } } // never on a pier or the shore
      Object.assign(v, { x, y, h: wrap(Math.atan2(b.x - x, b.y - y)), spd: Math.min(quiet ? 18 : 24, s / 12), vx: 0, vy: 0, turn: 0, px: 0, py: 0, halt: 0 });
    }
  }
  has(v: Vessel) { return this.posts.some((p) => p.v === v); }
  /** The one that comes alongside. */
  get boarder() { return this.posts[0].v; }
  /** Whether she has to stay where she is. */
  get holds() { return this.phase === 'closing' || this.phase === 'aboard'; }
  /** Keeps them waiting out there. Unless somebody keeps asking, they think better of it and go. */
  keep() { this.kept = 0; }
  /** Now. */
  pounce() { if (this.phase === 'lurking') { this.phase = 'closing'; this.loud = true; this.t = 0; } }
  /** Metres to the nearest of them. */
  gap(sim: Sim) { return Math.min(...this.posts.map(({ v }) => Math.hypot(v.x - sim.boat.x, v.y - sim.boat.y))); }

  /** Returns false when the last of them has gone. */
  step(sim: Sim, dt: number): boolean {
    this.t += dt; const b = sim.boat; if ((sim.over && this.phase !== 'leaving') || (this.phase === 'lurking' && (this.kept += dt) > 2)) this.go();
    if (this.phase === 'leaving') { let near = 0; for (const p of this.posts) if (this.away(sim, p, dt) < 600) near++; return near > 0 && this.t < 80; }
    if (this.phase === 'lurking') { for (const p of this.posts) this.close(sim, p, dt, LURK); return true; }
    let there = 0; for (const p of this.posts) if (this.close(sim, p, dt)) there++;
    if (this.phase === 'closing') { const v = this.boarder; if ((there >= 3 && Math.hypot(v.x - b.x, v.y - b.y) < BESIDE + 4) || this.t > 45) { this.phase = 'aboard'; this.t = 0; } }
    else if (this.t > 5) this.go(); return true;
  }
  private go() { this.phase = 'leaving'; this.t = 0; }
  /** Makes for its place round her, and keeps it. */
  private close(sim: Sim, { v, a, r: near }: Post, dt: number, r = near): boolean {
    const b = sim.boat, x = b.x + Math.sin(a) * r, y = b.y + Math.cos(a) * r, dx = x - v.x, dy = y - v.y, d = Math.hypot(dx, dy);
    if (d > 9) { this.run(sim, v, Math.atan2(dx, dy), Math.min(FAST, 2 + Math.sqrt(8 * (d - 9))), dt); return false; }
    const k = Math.min(0.5, 1.6 / Math.max(0.01, d)); v.spd = Math.max(0, v.spd - 4 * dt); this.slip(sim, v, dx * k + Math.sin(v.h) * v.spd * 0.3, dy * k + Math.cos(v.h) * v.spd * 0.3, clamp(wrap(Math.atan2(b.x - v.x, b.y - v.y) - v.h), -0.3, 0.3), dt); return d < 5;
  }
  /** Backs off first, so nobody swings across her, then turns and goes. */
  private away(sim: Sim, { v, a, r }: Post, dt: number): number {
    const b = sim.boat, d = Math.hypot(v.x - b.x, v.y - b.y); if (d < r + 14 && Math.cos(v.h - a) < 0.3) { v.spd = 0; this.slip(sim, v, Math.sin(a) * 2.6, Math.cos(a) * 2.6, 0, dt); } else this.run(sim, v, a, 12, dt); return d;
  }
  private run(sim: Sim, v: Vessel, aim: number, want: number, dt: number) { const err = wrap(aim - v.h); if (Math.abs(err) > 0.6) want = Math.min(want, 5); v.spd += clamp(want - v.spd, -6 * dt, 5 * dt); const turn = clamp(err * 1.6, -0.6, 0.6) * clamp(v.spd / 3, 0.3, 1), h = v.h + turn * dt; this.slip(sim, v, Math.sin(h) * v.spd, Math.cos(h) * v.spd, turn, dt); }
  private slip(sim: Sim, v: Vessel, vx: number, vy: number, turn: number, dt: number) { v.turn = turn; v.h = wrap(v.h + turn * dt); v.vx = vx; v.vy = vy; const x = v.x + vx * dt, y = v.y + vy * dt; if (sim.world.clearance(x, y) > 8) { v.x = x; v.y = y; } else v.vx = v.vy = v.spd = 0; }
}
