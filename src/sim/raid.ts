// Several patrols closing in at once on a boat that has been told to stay put: they surround her, one comes alongside, and then they go.
import type { Look } from './look.ts';
import type { Sim } from './sim.ts';
import type { Vessel } from './traffic.ts';
import { clamp, wrap } from './world.ts';

/** How far off they start, their best speed out here, how near the one that comes alongside gets, and the rest of the ring. Metres and m/s. */
const FROM = 850, FAST = 24, BESIDE = 14, RING = 25;
export const BOATS = 4;
interface Post { v: Vessel; /** Which side of her this one takes, as a compass bearing. */ a: number; r: number }
export class Raid {
  /** `closing` in, `aboard` once she is surrounded and one of them is alongside, and `leaving` when they have what they came for. */
  phase: 'closing' | 'aboard' | 'leaving' = 'closing'; private t = 0; readonly posts: Post[];
  /** Somebody they are taking with them. */ prisoner: Look | null = null;
  /** The first of `units` is the one that comes alongside, to port. */
  constructor(sim: Sim, units: Vessel[]) {
    const b = sim.boat, w = sim.world; this.posts = units.slice(0, BOATS).map((v, i) => ({ v, a: wrap(b.h - Math.PI / 2 + (i * Math.PI) / 2), r: i ? RING : BESIDE }));
    for (const { v, a } of this.posts) {
      const out = (s: number) => [b.x + Math.sin(a) * s, b.y + Math.cos(a) * s] as const; let s = 40; while (s < FROM && w.clearance(...out(s + 20)) > 20) s += 20; // as far off as there is open water
      const [x, y] = out(s); Object.assign(v, { x, y, h: wrap(a + Math.PI), spd: Math.min(18, s / 12), vx: 0, vy: 0, turn: 0, px: 0, py: 0, halt: 0 });
    }
  }
  has(v: Vessel) { return this.posts.some((p) => p.v === v); }
  /** The one that comes alongside. */
  get boarder() { return this.posts[0].v; }
  /** Whether she has to stay where she is. */
  get holds() { return this.phase !== 'leaving'; }
  /** Metres to the nearest of them. */
  gap(sim: Sim) { return Math.min(...this.posts.map(({ v }) => Math.hypot(v.x - sim.boat.x, v.y - sim.boat.y))); }

  /** Returns false when the last of them has gone. */
  step(sim: Sim, dt: number): boolean {
    this.t += dt; const b = sim.boat; if (sim.over && this.holds) this.go();
    if (this.phase === 'leaving') { let near = 0; for (const p of this.posts) if (this.away(sim, p, dt) < 600) near++; return near > 0 && this.t < 80; }
    let there = 0; for (const p of this.posts) if (this.close(sim, p, dt)) there++;
    if (this.phase === 'closing') { const v = this.boarder; if ((there >= 3 && Math.hypot(v.x - b.x, v.y - b.y) < BESIDE + 4) || this.t > 100) { this.phase = 'aboard'; this.t = 0; } }
    else if (this.t > 8) this.go(); return true;
  }
  private go() { this.phase = 'leaving'; this.t = 0; }
  /** Makes for its place round her, and keeps it. */
  private close(sim: Sim, { v, a, r }: Post, dt: number): boolean {
    const b = sim.boat, x = b.x + Math.sin(a) * r, y = b.y + Math.cos(a) * r, dx = x - v.x, dy = y - v.y, d = Math.hypot(dx, dy);
    if (d > 9) { this.run(sim, v, Math.atan2(dx, dy), Math.min(FAST, 1.5 + d * 0.26), dt); return false; }
    const k = Math.min(0.5, 1.6 / Math.max(0.01, d)); v.spd = Math.max(0, v.spd - 4 * dt); this.slip(sim, v, dx * k + Math.sin(v.h) * v.spd * 0.3, dy * k + Math.cos(v.h) * v.spd * 0.3, clamp(wrap(Math.atan2(b.x - v.x, b.y - v.y) - v.h), -0.3, 0.3), dt); return d < 5;
  }
  /** Backs off first, so nobody swings across her, then turns and goes. */
  private away(sim: Sim, { v, a, r }: Post, dt: number): number {
    const b = sim.boat, d = Math.hypot(v.x - b.x, v.y - b.y); if (d < r + 14 && Math.cos(v.h - a) < 0.3) { v.spd = 0; this.slip(sim, v, Math.sin(a) * 2.6, Math.cos(a) * 2.6, 0, dt); } else this.run(sim, v, a, 12, dt); return d;
  }
  private run(sim: Sim, v: Vessel, aim: number, want: number, dt: number) { const err = wrap(aim - v.h); if (Math.abs(err) > 0.6) want = Math.min(want, 5); v.spd += clamp(want - v.spd, -4 * dt, 3 * dt); const turn = clamp(err * 1.6, -0.6, 0.6) * clamp(v.spd / 3, 0.3, 1), h = v.h + turn * dt; this.slip(sim, v, Math.sin(h) * v.spd, Math.cos(h) * v.spd, turn, dt); }
  private slip(sim: Sim, v: Vessel, vx: number, vy: number, turn: number, dt: number) { v.turn = turn; v.h = wrap(v.h + turn * dt); v.vx = vx; v.vy = vy; const x = v.x + vx * dt, y = v.y + vy * dt; if (sim.world.clearance(x, y) > 8) { v.x = x; v.y = y; } else v.vx = v.vy = v.spd = 0; }
}
