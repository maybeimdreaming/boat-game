// The harbor patrol. Speeding by hand near shore gets a warning first, then a boat with a blue light. Stop and it is a ticket;
// run and be caught, and the trip is over.
import { KN, zoneLimit } from './autopilot.ts';
import type { Sim } from './sim.ts';
import type { Vessel } from './traffic.ts';
import { clamp, wrap } from './world.ts';

const AWAY = 1e7, TOP = 18.5, SLACK = 3, STOPPED = 3 * KN;
export const PATROL = 5000;
export class Police {
  state: 'off' | 'chase' | 'ticket' | 'leave' = 'off'; /** How much speeding they have seen, in rough seconds. */ heat = 0;
  /** Knots over the limit at the worst moment, and how many tickets there have been. */ worst = 0; tickets = 0;
  /** Counts how long she has been stopped for them, from 0 to 1. */ writing = 0;
  readonly v: Vessel = { id: PATROL, kind: 'patrol', x: AWAY, y: AWAY, h: 0, spd: 0, vx: 0, vy: 0, len: 10, beam: 3.3, name: 'Harbor Patrol', seg: 0, dir: 1, wait: 0, cruise: TOP, off: 0, seen: false };
  private warned = false; private crumbs: [number, number][] = []; private t = 0; private lost = 0; private grab = 0; private try = 0; private a = 0;

  /** The fine for what they saw, higher every time. */
  get fine() { return Math.round((40 + this.worst * 6) * (1 + 0.5 * this.tickets) * this.strict / 5) * 5; }
  /** 1 as a rule; higher means bigger fines and less patience. */ strict = 1;
  get gap() { return this.away; } private away = AWAY;
  /** Puts them back in harbour. */
  clear() { Object.assign(this.v, { x: AWAY, y: AWAY, spd: 0, vx: 0, vy: 0, turn: 0, px: 0, py: 0, halt: 0 }); this.state = 'off'; this.heat = this.worst = this.writing = this.t = this.lost = this.grab = 0; this.warned = false; this.away = AWAY; }

  step(sim: Sim, dt: number) {
    const b = sim.boat, w = sim.world, sp = Math.hypot(b.vx, b.vy), last = this.crumbs.at(-1);
    if (!last || Math.hypot(last[0] - b.x, last[1] - b.y) > 12) { if (last && Math.hypot(last[0] - b.x, last[1] - b.y) > 200) this.crumbs.length = 0; this.crumbs.push([b.x, b.y]); if (this.crumbs.length > 160) this.crumbs.shift(); }
    // Only a person at the helm can speed; the self-driving keeps to the limit.
    const lim = zoneLimit(w.clearance(b.x, b.y)), over = sp / KN - lim, bad = !sim.over && !sim.moored && !sim.ap.engaged && over > SLACK; this.heat = bad ? Math.min(20, this.heat + dt * Math.min(3, over / 6)) : Math.max(0, this.heat - dt * 0.3); if (bad) this.worst = Math.max(this.worst, over); else if (!this.heat && this.state === 'off') { this.worst = 0; this.warned = false; }
    if (this.state === 'off') {
      if (this.heat > 2.5 && !this.warned) { this.warned = true; sim.emit('speeding', `The limit here is ${lim} kn`); }
      if (this.heat > 11 / this.strict ** 1.5 && (this.try -= dt) <= 0) { this.try = 1; if (this.launch(sim)) { this.state = 'chase'; this.t = this.lost = this.grab = this.writing = 0; if (!sim.traffic.list.includes(this.v)) sim.traffic.list.push(this.v); sim.emit('police', 'Stop the boat and wait for them'); } }
      return;
    }
    const v = this.v, d = (this.away = Math.hypot(v.x - b.x, v.y - b.y)); this.t += dt;
    if (this.state === 'leave') { this.drive(sim, v.x + Math.sin(this.a) * 90, v.y + Math.cos(this.a) * 90, 11, dt); if (d > 900 || this.t > 90) this.clear(); return; }
    if (sim.over) { this.drive(sim, b.x, b.y, d < 28 ? 0 : 6, dt); return; }
    // Follow the boat's own track where the straight line would cross something solid.
    let to: [number, number] = [b.x, b.y]; if (!this.open(sim, v.x, v.y, b.x, b.y)) for (let i = this.crumbs.length - 1; i >= 0; i--) if (i === 0 || this.open(sim, v.x, v.y, ...this.crumbs[i])) { to = this.crumbs[i]; break; }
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
  /** Starts them on open water a little way off, astern if there is room. */
  private launch(sim: Sim) {
    const b = sim.boat, w = sim.world; for (const r of [330, 260, 420, 200]) for (let k = 0; k < 16; k++) {
      const a = b.h + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.39, x = b.x + Math.sin(a) * r, y = b.y + Math.cos(a) * r; if (w.clearance(x, y) < 30 || !w.reachable(x, y) || !this.open(sim, x, y, b.x, b.y) || sim.traffic.list.some((v) => Math.hypot(v.x - x, v.y - y) < v.len + 25)) continue;
      Object.assign(this.v, { x, y, h: Math.atan2(b.x - x, b.y - y), spd: 9, turn: 0, px: 0, py: 0, halt: 0 }); this.away = r; return true;
    } return false;
  }
  private drive(sim: Sim, tx: number, ty: number, want: number, dt: number) {
    const v = this.v; let aim = Math.atan2(tx - v.x, ty - v.y); if (want <= 0.1) aim = v.h;
    // Round other boats rather than through them.
    for (const o of sim.traffic.list) { if (o === v) continue; const dx = o.x - v.x, dy = o.y - v.y, d = Math.hypot(dx, dy); if (d > o.len / 2 + 25 + v.spd * 4) continue; const off = wrap(Math.atan2(dx, dy) - aim); if (Math.abs(off) < 0.7) aim -= (off < 0 ? -1 : 1) * (0.8 - Math.abs(off)); }
    const err = wrap(aim - v.h), top = 0.55 * clamp(v.spd / 3, 0.1, 1); if (Math.abs(err) > 0.6) want = Math.min(want, 7); v.spd += clamp(want - v.spd, -3.2 * dt, 2.2 * dt); const turn = clamp(err * 1.6, -top, top); v.h = wrap(v.h + turn * dt); v.turn = turn;
    v.vx = Math.sin(v.h) * v.spd + (v.px ?? 0); v.vy = Math.cos(v.h) * v.spd + (v.py ?? 0); if (v.px || v.py) { const k = Math.exp(-dt / 2); v.px! *= k; v.py! *= k; }
    const nx = v.x + v.vx * dt, ny = v.y + v.vy * dt; if (sim.world.clearance(nx, ny) > 4 || sim.world.clearance(v.x, v.y) <= 4) { v.x = nx; v.y = ny; } else v.spd *= 0.9;
  }
}
