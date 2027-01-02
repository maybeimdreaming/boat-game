// More to watch out for than other boats: people swimming off the beaches, strings of crab pots, a dinghy race, jet skis, a tug with a barge on a long line,
// a dredger at work beside the channel, and containers that fell off something. They join the list of vessels, so everything that already
// looks out for other boats, by eye, by camera or on contact, looks out for these too. A place can say how many it has, or exactly where.
import { isThing, nearest, rng, vessel } from './traffic.ts';
import type { Kind, Own, Traffic, Vessel } from './traffic.ts';
import { clamp, segDist, wrap } from './world.ts';
import type { World } from './world.ts';
import { adrift } from './wreck.ts';

/** How many of each, or the exact spots. Swimmers, pots and racers come in groups. */
export type Wild = Partial<Record<'swimmers' | 'pots' | 'races' | 'jetskis' | 'tows' | 'dredgers' | 'containers', number | [number, number][]>>;
const USUAL: Record<keyof Wild, number> = { swimmers: 9, pots: 12, races: 1, jetskis: 4, tows: 1, dredgers: 1, containers: 5 };
const LINE = 105, TUG = { len: 26, beam: 9 }, BARGE = { len: 68, beam: 18 };
interface Tow { tug: Vessel; barge: Vessel; line: Vessel; to: [number, number] | null }
interface Racer { v: Vessel; marks: [number, number][]; leg: number; off: number }
interface Roamer { v: Vessel; home: [number, number]; r: number; to: [number, number]; t: number }

export class Hazards {
  private w: World; private tr: Traffic; private R: () => number; private id = 20_000; private tows: Tow[] = []; private racers: Racer[] = []; private skis: Roamer[] = []; private swimmers: Roamer[] = []; private tidy = 0; private out = true;
  constructor(w: World, tr: Traffic, seed: number, much = 1) {
    this.w = w; this.tr = tr; const R = (this.R = rng(seed * 131 + 71)), want = { ...USUAL, ...w.meta.wild }, each = (k: keyof Wild, ok: (x: number, y: number) => boolean, put: (x: number, y: number) => void) => {
      const q = want[k]!; if (Array.isArray(q)) { for (const [x, y] of q) put(x, y); return; } const n = Math.round(q * much), had: [number, number][] = [];
      for (let t = 0; had.length < n && t < 6000; t++) { const x = (R() - 0.5) * 1.8 * w.halfX, y = (R() - 0.5) * 1.8 * w.halfY; if (!w.reachable(x, y) || !ok(x, y) || had.some(([a, b]) => Math.hypot(a - x, b - y) < 500)) continue; had.push([x, y]); put(x, y); }
    };
    const c = (x: number, y: number) => w.clearance(x, y), off = (x: number, y: number, lane: number, dock: number) => this.fromLanes(x, y) > lane && !w.meta.places.some((p) => Math.hypot(p.x - x, p.y - y) < dock);
    each('swimmers', (x, y) => c(x, y) > 14 && c(x, y) < 42 && off(x, y, 260, 380) && !this.steep(x, y), (x, y) => { const n = 1 + Math.floor(R() * 4); for (let i = 0; i < n; i++) { const a = R() * 6.28, d = R() * 16, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d; if (w.depth(px, py) < 1) continue; const v = this.add('swimmer', px, py, R() * 6.28, 1.8, 0.9, 0.7 + R() * 0.3); this.swimmers.push({ v, home: [x, y], r: 45, to: [x, y], t: 0 }); } });
    each('pots', (x, y) => c(x, y) > 60 && c(x, y) < 230 && w.depth(x, y) < 22 && off(x, y, 170, 420), (x, y) => { const a = R() * 6.28, n = 4 + Math.floor(R() * 4); for (let i = 0; i < n; i++) { const d = (i - (n - 1) / 2) * 46, px = x + Math.sin(a) * d + (R() - 0.5) * 8, py = y + Math.cos(a) * d + (R() - 0.5) * 8; if (c(px, py) > 35) this.add('pot', px, py, R() * 6.28, 0.6, 0.6, 0); } });
    each('containers', (x, y) => c(x, y) > 80 && off(x, y, 90, 500), (x, y) => this.add('container', x, y, R() * 6.28, 12.2, 2.4, 0));
    each('dredgers', (x, y) => c(x, y) > 130 && this.fromLanes(x, y) > 110 && this.fromLanes(x, y) < 330 && off(x, y, 110, 900), (x, y) => { const h = R() * 6.28; this.add('dredger', x, y, h, 58, 17, 0, 'Dredger'); for (const [f, s] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const px = x + Math.sin(h) * 62 * f + Math.cos(h) * 44 * s, py = y + Math.cos(h) * 62 * f - Math.sin(h) * 44 * s; if (c(px, py) > 30) this.add('mark', px, py, 0, 1.6, 1.6, 0); } });
    each('races', (x, y) => c(x, y) > 240 && this.fromLanes(x, y) > 420 && [0, 1, 2].every((i) => c(x + Math.sin(i * 2.094) * 330, y + Math.cos(i * 2.094) * 330) > 130) && off(x, y, 420, 900), (x, y) => {
      const a = R() * 6.28, marks = [0, 1, 2].map((i): [number, number] => [x + Math.sin(a + i * 2.094) * 300, y + Math.cos(a + i * 2.094) * 300]); for (const [mx, my] of marks) this.add('mark', mx, my, 0, 1.6, 1.6, 0);
      for (let i = 0; i < 8; i++) { const leg = i % 3, [ax, ay] = marks[(leg + 2) % 3], [bx, by] = marks[leg], u = 0.15 + R() * 0.7, off = 14 + R() * 26, L = Math.hypot(bx - ax, by - ay), v = this.add('sailboat', ax + (bx - ax) * u + ((by - ay) / L) * off, ay + (by - ay) * u - ((bx - ax) / L) * off, Math.atan2(bx - ax, by - ay), 6.4, 2.3, 2.5 + R() * 0.9, 'Racing dinghy'); this.racers.push({ v, marks, leg, off }); } });
    each('jetskis', (x, y) => c(x, y) > 70 && c(x, y) < 200 && off(x, y, 220, 700), (x, y) => { const v = this.add('jetski', x, y, R() * 6.28, 3.2, 1.2, 9 + R() * 4); this.skis.push({ v, home: [x, y], r: 330, to: [x, y], t: 0 }); });
    each('tows', (x, y) => c(x, y) > 235 && off(x, y, 330, 900), (x, y) => {
      const h = R() * 6.28, s = Math.sin(h), q = Math.cos(h), tug = this.add('tug', x, y, h, TUG.len, TUG.beam, 2.7, 'Tug and tow'), back = TUG.len / 2 + LINE, line = this.add('towline', x - s * (TUG.len / 2 + LINE / 2), y - q * (TUG.len / 2 + LINE / 2), h, LINE, 0.6, 0), barge = this.add('barge', x - s * (back + BARGE.len / 2), y - q * (back + BARGE.len / 2), h, BARGE.len, BARGE.beam, 0, 'Barge under tow'); this.tows.push({ tug, barge, line, to: null }); });
  }
  private add(kind: Kind, x: number, y: number, h: number, len: number, beam: number, cruise: number, name = ''): Vessel { const v = vessel({ id: this.id++, kind, x, y, h: wrap(h), spd: 0, vx: 0, vy: 0, len, beam, name, seg: 0, dir: 1, wait: 0, cruise, off: 0, seen: false, own: true }); this.tr.list.push(v); return v; }
  /** Metres to the nearest ferry or ship lane. */
  private fromLanes(x: number, y: number): number { let m = 1e9; for (const r of this.w.meta.routes) { const p = r.p; for (let i = 0; i + 3 < p.length; i += 6) { const j = Math.min(i + 6, p.length - 2); if (Math.abs(p[i] - x) < m + 200 && Math.abs(p[i + 1] - y) < m + 200) m = Math.min(m, segDist(x, y, p[i], p[i + 1], p[j], p[j + 1])); } } return m; }
  /** Whether the nearest shore is a wall or a pier and not somewhere to wade in from. */
  private steep(x: number, y: number) { return this.w.structDist(x, y, 45) < 45; }

  /** `light` is 1 by day and 0 at night, when nobody goes swimming, racing or jet skiing. */
  step(dt: number, players: Own | readonly Own[], light = 1) {
    if ((this.tidy -= dt) <= 0) { this.tidy = 2; this.check(players, light); }
    for (const q of this.tows) this.tow(q, dt); if (!this.out) return;
    for (const q of this.racers) {
      const [mx, my] = q.marks[q.leg], [px, py] = q.marks[(q.leg + 2) % 3], L = Math.hypot(mx - px, my - py), ux = (mx - px) / L, uy = (my - py) / L, v = q.v, on = (v.x - px) * ux + (v.y - py) * uy; if (on > L + 8) q.leg = (q.leg + 1) % 3; // round the mark, leaving it to port
      const ahead = on + 45; this.steer(v, px + ux * ahead + uy * q.off, py + uy * ahead - ux * q.off, this.yield(v, nearest(players, v), v.cruise), 0.45, 0.5, dt);
    }
    for (const q of this.skis) {
      const v = q.v, own = nearest(players, v), dx = own.x - v.x, dy = own.y - v.y, d = Math.hypot(dx, dy); q.t -= dt; if (q.t <= 0 || Math.hypot(q.to[0] - v.x, q.to[1] - v.y) < 25) { q.t = 5 + this.R() * 9; q.to = this.near(q, 45); }
      // They show off, but not into you: anything that would bring them close makes them peel away.
      const rx = v.vx - own.vx, ry = v.vy - own.vy, rr = rx * rx + ry * ry, t = rr ? clamp((dx * rx + dy * ry) / rr, 0, 9) : 0, cpa = Math.hypot(dx - rx * t, dy - ry * t); let [tx, ty] = q.to, want = v.cruise; if (d < 170 && cpa < 70) { tx = v.x - dx; ty = v.y - dy; if (d > 0.01 && this.w.clearance(v.x - (dx / d) * 60, v.y - (dy / d) * 60) < 25) { want = d < 60 ? 0 : 3; } } if (this.w.clearance(v.x + Math.sin(v.h) * 22, v.y + Math.cos(v.h) * 22) < 15) { [tx, ty] = q.home; want = Math.min(want, 3); if (this.w.clearance(v.x + Math.sin(v.h) * 9, v.y + Math.cos(v.h) * 9) < 4) want = v.spd = 0; } /* never up the beach */ this.steer(v, tx, ty, want, 1.1, 4, dt);
    }
    for (const q of this.swimmers) { const v = q.v; if (Math.hypot(q.to[0] - v.x, q.to[1] - v.y) < 4 || (q.t -= dt) <= 0) { q.t = 60; q.to = this.near(q, 9); } this.steer(v, ...q.to, v.cruise, 0.5, 0.5, dt); }
  }
  /** Slows for the player's boat close ahead, as anyone would. */
  private yield(v: Vessel, own: Own, want: number) { const dx = own.x - v.x, dy = own.y - v.y, d = Math.hypot(dx, dy); return d < 60 && Math.abs(wrap(Math.atan2(dx, dy) - v.h)) < 0.9 ? want * clamp((d - 18) / 30, 0, 1) : want; }
  private near(q: Roamer, clear: number): [number, number] { for (let i = 0; i < 12; i++) { const a = this.R() * 6.28, d = q.r * Math.sqrt(this.R()), x = q.home[0] + Math.cos(a) * d, y = q.home[1] + Math.sin(a) * d; if (this.open(q.v.x, q.v.y, x, y, clear)) return [x, y]; } return q.home; }
  private open(ax: number, ay: number, bx: number, by: number, clear: number) { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 15); for (let i = 1; i <= n; i++) if (this.w.clearance(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n) < clear) return false; return true; }
  private steer(v: Vessel, tx: number, ty: number, want: number, turn: number, acc: number, dt: number) {
    if (v.halt && v.halt > 0) { v.halt -= dt; want = 0; } const lost = !!v.body && adrift(v); if (lost) want = 0; const err = wrap(Math.atan2(tx - v.x, ty - v.y) - v.h), r = lost ? 0 : clamp(err * 1.6, -turn, turn); v.spd += clamp(want * (Math.abs(err) > 1.2 ? 0.55 : 1) - v.spd, -acc * 1.5 * dt, acc * dt); v.turn = r; v.h = wrap(v.h + r * dt); v.vx = Math.sin(v.h) * v.spd; v.vy = Math.cos(v.h) * v.spd;
    if (v.px || v.py) { const k = Math.exp(-dt / 4); v.px! *= k; v.py! *= k; if (Math.hypot(v.px!, v.py!) < 0.02) v.px = v.py = 0; else if (this.w.depth(v.x + v.px! * dt, v.y + v.py! * dt) > 0.8) { v.vx += v.px!; v.vy += v.py!; } } v.x += v.vx * dt; v.y += v.vy * dt;
  }
  /** The tug holds her course whatever you do, since she cannot stop with that behind her. The barge follows like a trailer. */
  private tow(q: Tow, dt: number) {
    const { tug, barge, line } = q; if (!q.to || Math.hypot(q.to[0] - tug.x, q.to[1] - tug.y) < 90) q.to = this.course(tug); this.steer(tug, ...q.to, tug.cruise, 0.028, 0.05, dt);
    const sx = tug.x - Math.sin(tug.h) * (TUG.len / 2), sy = tug.y - Math.cos(tug.h) * (TUG.len / 2), H = barge.len / 2, x0 = barge.x, y0 = barge.y, h0 = barge.h; let bx = x0 + Math.sin(h0) * H, by = y0 + Math.cos(h0) * H; const d = Math.hypot(sx - bx, sy - by); if (d > LINE) { bx += ((sx - bx) / d) * (d - LINE); by += ((sy - by) / d) * (d - LINE); }
    const h = Math.atan2(bx - x0, by - y0); barge.h = wrap(h); barge.x = bx - Math.sin(h) * H; barge.y = by - Math.cos(h) * H; barge.vx = (barge.x - x0) / dt; barge.vy = (barge.y - y0) / dt; barge.spd = Math.hypot(barge.vx, barge.vy); barge.turn = wrap(h - h0) / dt; barge.px = barge.py = 0;
    line.x = (sx + bx) / 2; line.y = (sy + by) / 2; line.h = Math.atan2(sx - bx, sy - by); line.len = Math.max(4, Math.hypot(sx - bx, sy - by)); line.vx = (tug.vx + barge.vx) / 2; line.vy = (tug.vy + barge.vy) / 2; line.spd = Math.hypot(line.vx, line.vy); line.turn = 0; line.px = line.py = 0;
  }
  /** One end of a tow is wrecked: the line is let go, a tug still afloat goes about her business, and a barge lies where she is. */
  release(v: Vessel) {
    const i = this.tows.findIndex((q) => q.tug === v || q.barge === v); if (i < 0) return; const { tug, barge, line } = this.tows[i], k = this.tr.list.indexOf(line);
    if (k >= 0) this.tr.list.splice(k, 1); this.tows.splice(i, 1); tug.own = false; barge.spd = barge.vx = barge.vy = barge.turn = 0;
  }
  private course(t: Vessel): [number, number] {
    for (let k = 0; k < 60; k++) { const a = t.h + (this.R() - 0.5) * (k < 25 ? 1.8 : 6.28), d = 500 + this.R() * 1100, x = t.x + Math.sin(a) * d, y = t.y + Math.cos(a) * d; if (this.open(t.x, t.y, x, y, k < 40 ? 170 : 110) && (k > 40 || this.fromLanes(x, y) > 220)) return [x, y]; } return [t.x - Math.sin(t.h) * 300, t.y - Math.cos(t.h) * 300];
  }
  /** Keeps a tow whole or not at all, and sends people ashore at nightfall, though never while you are looking. */
  private check(players: Own | readonly Own[], light: number) {
    const list = this.tr.list, has = new Set(list); for (let i = this.tows.length - 1; i >= 0; i--) { const q = this.tows[i], all = [q.tug, q.barge, q.line]; if (all.every((v) => has.has(v))) continue; for (const v of all) { const k = list.indexOf(v); if (k >= 0) list.splice(k, 1); } this.tows.splice(i, 1); }
    const day = light > (this.out ? 0.12 : 0.3); if (day === this.out) return; const who = [...this.swimmers, ...this.racers, ...this.skis].map((q) => q.v); if (who.some((v) => { if (!day && !has.has(v)) return false; const own = nearest(players, v); return Math.hypot(v.x - own.x, v.y - own.y) < 700; })) return; this.out = day;
    for (const v of who) { const k = list.indexOf(v); if (day && k < 0) list.push(v); else if (!day && k >= 0) list.splice(k, 1); }
  }
}
/** Whatever goes round the propeller. */
export const fouls = (k: Kind) => k === 'pot';
export const person = (k: Kind) => k === 'kayak' || k === 'swimmer' || k === 'jetski';
export { isThing };
