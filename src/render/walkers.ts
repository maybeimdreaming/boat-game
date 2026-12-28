// People out for a walk in the streets near the boat. They keep to the pavement, turn round where a street ends, and run for the wall when a
// boat on wheels comes at them, so nobody is ever hit. Nothing here draws or touches the page, so tests can run it.
import { chance } from '../sim/city.ts';
import type { City } from '../sim/city.ts';

export interface Walker { x: number; y: number; /** The ground underfoot. */ z: number; /** The way they face, as a compass bearing. */ a: number; /** 0 to 1, for their clothes. */ look: number; /** Metres walked, which moves the legs. */ gait: number; /** 0 strolling to 1 running, arms up. */ fright: number; lane: number; s: number; dir: 1 | -1; side: 1 | -1; out: number; v: number }
/** What they look out for. `h` is a compass bearing, `on` false while she is afloat. */
export interface Danger { x: number; y: number; h: number; vx: number; vy: number; len: number; beam: number; on: boolean }
const WALK = 1.75, WALL = 2.3;
export class Walkers {
  readonly list: Walker[] = []; private city: City; private most: number; private reach: number; private n = 0; private wait = 0;
  constructor(city: City, most: number, reach: number) { this.city = city; this.most = most; this.reach = reach; }
  private put(x: number, y: number, inner: number) {
    let pick = null as { lane: number; s: number } | null, seen = 0; for (const q of this.city.pieces(x, y, this.reach)) { const d = Math.hypot(q.ax - x, q.ay - y); if (q.lane < 0 || d < inner || d > this.reach || (q.kind === 0 && chance(q.lane, q.s) > 0.12)) continue; seen++; if (chance(this.n, seen, 3) < 1 / seen) pick = q; }
    if (!pick) return; const [lo, hi] = this.city.walk(pick.lane); if (hi - lo < 8) return; const k = this.n++, c = (i: number) => chance(k, i, 7); this.list.push({ x: 0, y: 0, z: 0, a: 0, look: c(1), gait: c(2) * 9, fright: 0, lane: pick.lane, s: Math.max(lo, Math.min(hi, pick.s + c(3) * 10)), dir: c(4) < 0.5 ? 1 : -1, side: c(5) < 0.5 ? 1 : -1, out: WALK + (c(6) - 0.5) * 0.7, v: 1.1 + c(7) * 0.6 });
  }
  step(dt: number, x: number, y: number, boat: Danger) {
    for (let i = this.list.length - 1; i >= 0; i--) if (Math.hypot(this.list[i].x - x, this.list[i].y - y) > this.reach + 40 && this.list[i].x) this.list.splice(i, 1);
    if ((this.wait -= dt) <= 0) { this.wait = 0.25; const few = this.list.length < this.most / 3; for (let k = few ? 24 : 2; k > 0 && this.list.length < this.most; k--) this.put(x, y, few ? 12 : this.reach * 0.6); }
    for (const p of this.list) {
      // How soon she would be here, and whether she is coming this way.
      let scare = 0; if (boat.on) { const dx = p.x - boat.x, dy = p.y - boat.y, d = Math.hypot(dx, dy) || 1, sp = Math.hypot(boat.vx, boat.vy), to = (boat.vx * dx + boat.vy * dy) / d; if (d < boat.len * 0.5 + 5 || (d < 14 + sp * 1.6 && to > 0.6 * sp && sp > 1)) scare = 1; }
      p.fright += (scare - p.fright) * Math.min(1, dt * (scare ? 9 : 0.7)); const L = this.city.long(p.lane), [lo, hi] = this.city.walk(p.lane), v = p.v * (1 + 2.4 * p.fright);
      if (scare) { const [ax, ay] = this.city.at(p.lane, Math.max(0, p.s - 1)), [bx, by] = this.city.at(p.lane, Math.min(L, p.s + 1)); p.dir = (bx - ax) * (p.x - boat.x) + (by - ay) * (p.y - boat.y) > 0 ? 1 : -1; }
      p.s += p.dir * v * dt; p.gait += v * dt; if (p.s < lo || p.s > hi) { p.s = Math.max(lo, Math.min(hi, p.s)); p.dir = p.dir > 0 ? -1 : 1; }
      const [mx, my] = this.city.at(p.lane, p.s), [ax, ay] = this.city.at(p.lane, Math.max(0, p.s - 1.5)), [bx, by] = this.city.at(p.lane, Math.min(L, p.s + 1.5)), l = Math.hypot(bx - ax, by - ay) || 1, tx = (bx - ax) / l, ty = (by - ay) / l, o = this.city.width(p.lane) + p.out + (WALL - p.out) * p.fright; let X = mx + ty * p.side * o, Y = my - tx * p.side * o;
      // Whatever happens, never under her.
      if (boat.on) { const s = Math.sin(boat.h), c = Math.cos(boat.h), dx = X - boat.x, dy = Y - boat.y, f = dx * s + dy * c, r = dx * c - dy * s, hw = boat.beam / 2 + 0.9; if (Math.abs(f) < boat.len / 2 + 0.9 && Math.abs(r) < hw) { const m = (r < 0 ? -hw : hw) - r; X += c * m; Y -= s * m; } }
      const first = !p.x && !p.y, nx = first ? X : p.x + (X - p.x) * Math.min(1, dt * 7), ny = first ? Y : p.y + (Y - p.y) * Math.min(1, dt * 7); p.x = nx; p.y = ny; p.z = this.city.world.height(nx, ny); p.a = Math.atan2(tx * p.dir, ty * p.dir);
      if (boat.on) { const s = Math.sin(boat.h), c = Math.cos(boat.h), dx = p.x - boat.x, dy = p.y - boat.y, f = dx * s + dy * c, r = dx * c - dy * s, hw = boat.beam / 2 + 0.5; if (Math.abs(f) < boat.len / 2 + 0.5 && Math.abs(r) < hw) { const m = (r < 0 ? -hw : hw) - r; p.x += c * m; p.y -= s * m; } }
    }
  }
}
