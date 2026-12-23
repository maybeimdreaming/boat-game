// The harbor patrol. A few boats go about their rounds, and somebody has to see you before anything happens: one of them, another
// boat, or people on shore, who call it in to the nearest patrol. Stop and it is a ticket, whoever was driving; run and be caught, and the trip is over.
import { KN, zoneLimit } from './autopilot.ts';
import type { Sim } from './sim.ts';
import { isThing, rng } from './traffic.ts';
import type { Vessel } from './traffic.ts';
import { clamp, wrap } from './world.ts';

const AWAY = 1e7, TOP = 18.5, SLACK = 3, STOPPED = 3 * KN, UNITS = 6;
/** What there is to see: a little over the limit, a lot over it, or handling that puts people at risk. */
export type Offence = 'speeding' | 'excess' | 'danger';
/** Chance in each second that somebody right beside you takes notice and does something about it. Patrols are looking for it; other people mostly let it go. */
const NOTICE: Record<Offence, { patrol: number; boat: number; shore: number }> = { speeding: { patrol: 0.03, boat: 0.0006, shore: 0.0004 }, excess: { patrol: 0.2, boat: 0.012, shore: 0.007 }, danger: { patrol: 0.3, boat: 0.035, shore: 0.015 } };
/** How far off each of them can make out what you are doing, by day. */
const SIGHT = { patrol: 1100, boat: 550, shore: 420 }, EXCESS = 9, HAIL = 2600;
export const PATROL = 5000;
export class Police {
  state: 'off' | 'called' | 'chase' | 'ticket' | 'leave' = 'off'; /** How much speeding they have seen, in rough seconds. */ heat = 0;
  /** Knots over the limit at the worst moment, and how many tickets there have been. */ worst = 0; tickets = 0;
  /** Counts how long she has been stopped for them, from 0 to 1. */ writing = 0;
  /** Every boat on patrol, and the one dealing with you, or the last that did. */
  readonly units: Vessel[] = Array.from({ length: UNITS }, (_, i) => ({ id: PATROL + i, kind: 'patrol' as const, x: AWAY, y: AWAY, h: 0, spd: 0, vx: 0, vy: 0, len: 10, beam: 3.3, name: 'Harbor Patrol', seg: 0, dir: 1 as const, wait: 0, cruise: TOP, off: 0, seen: false }));
  v: Vessel = this.units[0]; /** 1 in full daylight, less in the dark, when everyone sees less. The game sets it. */ light = 1; /** 1 on a clear day, less when rain or fog hides you. The weather sets it. */ haze = 1; /** Set when a saved trip was left in the middle of a chase: they are waiting where you come back. */ wanted = false;
  /** What was seen, and who saw it. */ offence: Offence = 'speeding'; witness: 'patrol' | 'boat' | 'shore' = 'patrol'; private rnd: (() => number) | null = null; private look = 0; private risk = 0; private hits = 0; private seenAt: [number, number] = [0, 0]; private beats = new Map<number, [number, number]>();
  private warned = false; private crumbs: [number, number][] = []; private t = 0; private lost = 0; private grab = 0; private a = 0;

  /** The fine for what they saw, higher every time. */
  get fine() { return Math.round((40 + this.worst * 6) * (1 + 0.5 * this.tickets) * this.strict / 5) * 5; }
  /** 1 as a rule; higher means bigger fines and less patience. */ strict = 1;
  get gap() { return this.away; } private away = AWAY;
  /** Takes them all off the water. They start their rounds afresh the next time they are asked to step. */
  clear() { for (const v of this.units) Object.assign(v, { x: AWAY, y: AWAY, spd: 0, vx: 0, vy: 0, turn: 0, px: 0, py: 0, halt: 0 }); this.beats.clear(); this.rnd = null; this.stand(); }
  /** Lets you go, and goes back to its rounds. */
  private stand() { this.state = 'off'; this.heat = this.worst = this.writing = this.t = this.lost = this.grab = 0; this.warned = false; this.away = AWAY; this.risk = 0; }

  step(sim: Sim, dt: number) {
    const b = sim.boat, w = sim.world, sp = Math.hypot(b.vx, b.vy), last = this.crumbs.at(-1);
    if (!last || Math.hypot(last[0] - b.x, last[1] - b.y) > 12) { if (last && Math.hypot(last[0] - b.x, last[1] - b.y) > 200) this.crumbs.length = 0; this.crumbs.push([b.x, b.y]); if (this.crumbs.length > 160) this.crumbs.shift(); }
    if (!this.rnd) this.post(sim); if (this.wanted) { this.wanted = false; this.waiting(sim); } for (const u of this.units) if (u !== this.v || this.state === 'off') this.round(sim, u, dt);
    // What she is doing that anyone could object to. It counts the same whoever is driving.
    const lim = zoneLimit(w.clearance(b.x, b.y)), over = sp / KN - lim, about = !sim.over && !sim.moored, bad = about && over > SLACK; this.heat = bad ? Math.min(20, this.heat + dt * Math.min(3, over / 6)) : Math.max(0, this.heat - dt * 0.3); if (bad) this.worst = Math.max(this.worst, over); else if (!this.heat && this.state === 'off') { this.worst = 0; this.warned = false; }
    const hits = sim.stats.collisions; if (hits > this.hits && about) this.risk = 6; this.hits = hits; this.risk = Math.max(0, this.risk - dt); if (about && sp > 11 * KN && sim.traffic.list.some((o) => !isThing(o.kind) && o.kind !== 'patrol' && Math.abs(o.x - b.x) < 60 && Math.abs(o.y - b.y) < 60 && Math.hypot(o.x - b.x, o.y - b.y) < o.len / 2 + 14)) this.risk = Math.max(this.risk, 3);
    if (this.state === 'off') {
      if (this.heat > 2.5 && !this.warned && !sim.ap.engaged) { this.warned = true; sim.emit('speeding', `The limit here is ${lim} kn`); }
      if ((this.look -= dt) > 0) return; this.look = 1; const what: Offence | null = this.risk > 0 ? 'danger' : bad && this.heat > 1.5 ? (over > EXCESS ? 'excess' : 'speeding') : null; if (!what) return;
      const who = this.noticed(sim, what); if (!who) return; const unit = this.nearest(sim, who === 'patrol' ? SIGHT.patrol : HAIL); if (!unit) return;
      this.offence = what; this.witness = who; this.v = unit; this.seenAt = [b.x, b.y]; this.t = this.lost = this.grab = this.writing = 0; this.away = Math.hypot(unit.x - b.x, unit.y - b.y);
      if (who === 'patrol') this.chase(sim); else { this.state = 'called'; sim.emit('reported', who === 'boat' ? 'Another boat has called you in' : 'Somebody on shore has called you in'); }
      return;
    }
    const v = this.v, d = (this.away = Math.hypot(v.x - b.x, v.y - b.y)); this.t += dt;
    if (this.state === 'leave') { this.drive(sim, v.x + Math.sin(this.a) * 90, v.y + Math.cos(this.a) * 90, 11, dt); if (d > 500 || this.t > 60) this.stand(); return; }
    // Answering a call, they only know where you were. They have to get there and still find you.
    if (this.state === 'called') { if (sim.over || sim.moored) { this.stand(); return; } if (d < 700 && this.sees(sim, v)) { this.chase(sim); return; } const [x, y] = this.seenAt; this.drive(sim, ...this.toward(sim, v, x, y), Math.hypot(x - v.x, y - v.y) < 60 ? 3 : 15, dt); if (Math.hypot(x - v.x, y - v.y) < 80 || this.t > 200) { sim.emit('missed', 'The patrol came, but you had gone'); this.stand(); } return; }
    if (sim.over) { this.drive(sim, b.x, b.y, d < 28 ? 0 : 6, dt); return; }
    // Follow the boat's own track where the straight line would cross something solid.
    let to: [number, number] = [b.x, b.y]; if (!this.open(sim, v.x, v.y, b.x, b.y)) { const c = this.crumbs.findLast((q) => this.open(sim, v.x, v.y, ...q)); to = c ?? this.toward(sim, v, b.x, b.y); }
    const halted = sp < STOPPED || !!sim.moored;
    if (d < 70 && to[0] === b.x) { // draw up alongside, on whichever side they already are, and match her speed
      const s = Math.sin(b.h), c = Math.cos(b.h), across = (v.x - b.x) * c - (v.y - b.y) * s, side = across < 0 ? -1 : 1, off = (halted ? 15 : 10.5) * side, aft = halted ? 4 : 2, sx = b.x + c * off - s * aft, sy = b.y - s * off - c * aft, ds = Math.hypot(sx - v.x, sy - v.y), on = (sx - v.x) * s + (sy - v.y) * c;
      if (halted) this.drive(sim, sx, sy, ds < 7 || d < 17 ? 0 : Math.min(7, ds * 0.3), dt); else { const L = 14 + sp * 1.4, clear = Math.abs(across) > 7.5; this.drive(sim, sx + s * L, sy + c * L, Math.min(TOP, Math.max(0, sp + clamp(on * 0.3, -5, clear ? 5 : on > 16 ? 3 : -2.5))), dt); }
    } else this.drive(sim, ...to, Math.min(TOP, sp + 1.5 + (d - 40) / 7 + 4), dt);
    if (halted && d < 48) { this.state = 'ticket'; this.writing = Math.min(1, this.writing + dt / 5); if (this.writing >= 1) { sim.emit('ticket', String(this.fine)); this.tickets++; this.state = 'leave'; this.t = 0; this.heat = this.worst = 0; this.warned = false; this.a = this.wayOut(sim); } return; }
    if (this.state === 'ticket' && !halted) { this.state = 'chase'; this.writing = 0; }
    if (sp > 5.5 * KN && d < 20) { this.grab += dt; if (this.grab > 4) { if (sim.harm) sim.caught(); else { this.worst += 10; sim.emit('ticket', String(this.fine)); this.tickets++; this.state = 'leave'; this.t = 0; this.a = this.wayOut(sim); } } } else this.grab = Math.max(0, this.grab - dt);
    this.lost = d > 620 ? this.lost + dt : 0; if (this.lost > 12 || this.t > 240) { sim.emit('escaped', 'They lost sight of you'); this.state = 'leave'; this.t = 0; this.a = this.wayOut(sim); this.heat = 0; }
  }
  private open(sim: Sim, ax: number, ay: number, bx: number, by: number) { const L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L / 12); for (let i = 1; i < n; i++) if (sim.world.clearance(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n) < 7) return false; return true; }
  private wayOut(sim: Sim) { let best = this.v.h, far = -1; for (let k = 0; k < 16; k++) { const a = (k * Math.PI) / 8; let s = 20; while (s < 700 && sim.world.clearance(this.v.x + Math.sin(a) * s, this.v.y + Math.cos(a) * s) > 14) s += 20; const toMe = Math.cos(a - Math.atan2(sim.boat.x - this.v.x, sim.boat.y - this.v.y)); s *= toMe > 0.5 ? 0.15 : 1; if (s > far) { far = s; best = a; } } return best; }
  private chase(sim: Sim) { this.state = 'chase'; this.t = this.lost = this.grab = this.writing = 0; sim.emit('police', this.offence === 'danger' ? 'Stop the boat. That was dangerous' : 'Stop the boat and wait for them'); }
  /** Whether land stands between a boat and hers. */
  private sees(sim: Sim, o: { x: number; y: number }) { const b = sim.boat, L = Math.hypot(o.x - b.x, o.y - b.y), n = Math.ceil(L / 40); for (let i = 1; i < n; i++) if (sim.world.height(b.x + ((o.x - b.x) * i) / n, b.y + ((o.y - b.y) * i) / n) > 5) return false; return true; }
  /** Who takes notice this second, if anyone. The nearer they are, the likelier. */
  private noticed(sim: Sim, what: Offence): 'patrol' | 'boat' | 'shore' | null {
    const b = sim.boat, N = NOTICE[what], dim = (0.45 + 0.55 * this.light) * this.haze, k = this.strict ** 1.5, chance = (d: number, far: number, p: number) => (d < far * dim ? p * k * (1 - d / (far * dim)) : 0);
    for (const u of this.units) { const p = chance(Math.hypot(u.x - b.x, u.y - b.y), SIGHT.patrol, N.patrol); if (p && this.rnd!() < p * 2 && this.sees(sim, u)) return 'patrol'; }
    for (const o of sim.traffic.list) { if (o.kind === 'patrol' || isThing(o.kind) || o.kind === 'whale') continue; const p = chance(Math.hypot(o.x - b.x, o.y - b.y), SIGHT.boat, N.boat); if (p && this.rnd!() < p && this.sees(sim, o)) return 'boat'; }
    for (const q of sim.world.meta.places) { if (q.mode !== 'dock') continue; const p = chance(Math.max(0, Math.hypot(q.x - b.x, q.y - b.y) - 200), SIGHT.shore, N.shore); if (p && this.rnd!() < p) return 'shore'; } return null;
  }
  private nearest(sim: Sim, far: number): Vessel | null { const b = sim.boat; let best: Vessel | null = null; for (const u of this.units) { const d = Math.hypot(u.x - b.x, u.y - b.y); if (d < far) { far = d; best = u; } } return best; }
  /** Puts the patrols out on the water, spread around and none too close. */
  private post(sim: Sim) {
    const R = (this.rnd = rng((Math.abs(Math.round(sim.boat.x * 7 + sim.boat.y * 13)) + 11) | 0)), w = sim.world, b = sim.boat; this.hits = sim.stats.collisions;
    for (const u of this.units) { for (let i = 0; i < 400; i++) { const x = (R() - 0.5) * 1.7 * w.halfX, y = (R() - 0.5) * 1.8 * w.halfY; if (w.clearance(x, y) < 60 || !w.reachable(x, y) || Math.hypot(x - b.x, y - b.y) < 700 || this.units.some((o) => o !== u && Math.hypot(o.x - x, o.y - y) < 1800)) continue; Object.assign(u, { x, y, h: R() * 6.283 }); break; } if (!sim.traffic.list.includes(u)) sim.traffic.list.push(u); }
  }
  private waiting(sim: Sim) {
    const b = sim.boat, u = this.units[0]; if (sim.moored || sim.over) return; for (const r of [330, 230, 430, 160]) for (let k = 0; k < 16; k++) { const a = b.h + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.39, x = b.x + Math.sin(a) * r, y = b.y + Math.cos(a) * r; if (sim.world.clearance(x, y) < 20 || !this.open(sim, x, y, b.x, b.y)) continue; Object.assign(u, { x, y, h: a + Math.PI, spd: 9 }); this.v = u; this.away = r; this.chase(sim); return; }
  }
  /** An unhurried beat: from one stretch of open water to the next it can see. */
  private round(sim: Sim, u: Vessel, dt: number) {
    if (u.x >= AWAY) return; let to = this.beats.get(u.id); if (!to || Math.hypot(to[0] - u.x, to[1] - u.y) < 70 || this.rnd!() < dt / 240) { to = [u.x, u.y]; for (let i = 0; i < 10; i++) { const a = u.h + (this.rnd!() - 0.5) * (2 + i * 0.5), s = 300 + this.rnd!() * 1100, x = u.x + Math.sin(a) * s, y = u.y + Math.cos(a) * s; if (sim.world.reachable(x, y) && sim.world.clearance(x, y) > 45 && this.open(sim, u.x, u.y, x, y)) { to = [x, y]; break; } } this.beats.set(u.id, to); } this.drive(sim, ...to, 4.5, dt, u);
  }
  /** The next point to make for on the way to a place, round whatever is in between. */
  private toward(sim: Sim, u: Vessel, x: number, y: number): [number, number] { if (this.open(sim, u.x, u.y, x, y)) return [x, y]; let best: [number, number] = [x, y], score = Infinity; const L = 260; for (let k = -6; k <= 6; k++) { const a = Math.atan2(x - u.x, y - u.y) + k * 0.4, px = u.x + Math.sin(a) * L, py = u.y + Math.cos(a) * L; if (!this.open(sim, u.x, u.y, px, py)) continue; const s = Math.hypot(x - px, y - py) + 60 * Math.abs(wrap(a - u.h)); if (s < score) { score = s; best = [px, py]; } } return best; }
  private drive(sim: Sim, tx: number, ty: number, want: number, dt: number, v = this.v) {
    let aim = Math.atan2(tx - v.x, ty - v.y); if (want <= 0.1) aim = v.h;
    // Round other boats rather than through them.
    for (const o of sim.traffic.list) { if (o === v) continue; const dx = o.x - v.x, dy = o.y - v.y, d = Math.hypot(dx, dy); if (d > o.len / 2 + 25 + v.spd * 4) continue; const off = wrap(Math.atan2(dx, dy) - aim); if (Math.abs(off) < 0.7) aim -= (off < 0 ? -1 : 1) * (0.8 - Math.abs(off)); }
    // Room ahead comes first: with the shore close under the bow, turn for the most open water on offer.
    const W = sim.world, room = (a: number) => Math.min(W.clearance(v.x + Math.sin(a) * 12, v.y + Math.cos(a) * 12), W.clearance(v.x + Math.sin(a) * 26, v.y + Math.cos(a) * 26)); if (want > 0.1 && room(aim) < 7) { let best = -Infinity, to = aim; for (let k = -7; k <= 8; k++) { const a = aim + (k * Math.PI) / 8, s = Math.min(30, room(a)) - Math.abs(k) * 1.2; if (s > best) { best = s; to = a; } } aim = to; }
    const err = wrap(aim - v.h), top = 0.55 * clamp(v.spd / 3, 0.3, 1); if (Math.abs(err) > 0.6) want = Math.min(want, 7); v.spd += clamp(want - v.spd, -3.2 * dt, 2.2 * dt); const turn = clamp(err * 1.6, -top, top); v.h = wrap(v.h + turn * dt); v.turn = turn;
    v.vx = Math.sin(v.h) * v.spd + (v.px ?? 0); v.vy = Math.cos(v.h) * v.spd + (v.py ?? 0); if (v.px || v.py) { const k = Math.exp(-dt / 2); v.px! *= k; v.py! *= k; }
    const nx = v.x + v.vx * dt, ny = v.y + v.vy * dt; if (sim.world.clearance(nx, ny) > Math.min(4, sim.world.clearance(v.x, v.y) - 0.01)) { v.x = nx; v.y = ny; } else v.spd *= 0.9;
  }
}
