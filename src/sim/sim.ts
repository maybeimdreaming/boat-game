// Fixed-step simulation tying the world, boat, traffic and autopilot together. Deterministic for a given seed.
import { BOAT, World, clamp, segDist, wrap } from './world.ts';
import type { Place } from './world.ts';
import { idle, newBoat, stepBoat } from './physics.ts';
import type { Boat, Controls, Env } from './physics.ts';
import { Traffic, label, rng } from './traffic.ts';
import type { Vessel } from './traffic.ts';
import { Autopilot, KN, hullPoints } from './autopilot.ts';
import type { Goal, Host, PlanFn } from './autopilot.ts';
import { findAnchorSpot, findBerths } from './berths.ts';
import type { Berth } from './berths.ts';

export interface SimEvent { t: number; type: string; msg: string }
export interface SimOpts { seed?: number; density?: number; tide?: number; wind?: number; plan: PlanFn }
export const DT = 1 / 30;
const USE = 1 / 2600; // battery fraction per second at full throttle

export class Sim implements Host {
  readonly world: World; readonly boat: Boat; readonly traffic: Traffic; readonly ap: Autopilot; readonly plan: PlanFn;
  t = 0; events: SimEvent[] = []; moored: Berth | null = null; anchor: { x: number; y: number; horiz: number; depth: number } | null = null;
  manual: Controls = idle(); charge = 1; streak = 0;
  stats = { distance: 0, selfDriven: 0, interventions: 0, collisions: 0, groundings: 0, minSep: Infinity, minSepKind: '' };
  tide: number; wind: number; private windDir: number; private _env: Env = { cx: 0, cy: 0, wx: 0, wy: 0, t: 0, sea: 1 }; private tEnv = 0; private hitAt = -99; private groundAt = -99;

  constructor(world: World, o: SimOpts) {
    this.world = world; this.plan = o.plan; const seed = o.seed ?? 1, R = rng(seed * 77 + 5);
    this.traffic = new Traffic(world, seed, o.density ?? 1); this.tide = o.tide ?? R(); this.wind = o.wind ?? 4 + R() * 5; this.windDir = 1.4 + (R() - 0.5) * 0.6; // blowing toward the east, as it mostly does
    this.boat = newBoat(0, 0, 0); this._env.shelter = (x, y) => world.shelter(x, y); this._env.wake = (x, y) => this.wakeAt(x, y); this.ap = new Autopilot(this); this.updateEnv();
  }

  env() { return this._env; }
  private wakers: Vessel[] = [];
  /** The two arms of waves trailing behind passing vessels, which rock the boat as she crosses them. */
  private wakeAt(x: number, y: number): number {
    let z = 0; for (const v of this.wakers) {
      const s = Math.hypot(v.vx, v.vy), hx = v.vx / s, hy = v.vy / s, back = v.len * 0.4 - (x - v.x) * hx - (y - v.y) * hy, side = Math.abs((x - v.x) * hy - (y - v.y) * hx); if (back < 4 || back > 520) continue;
      const off = (side - v.beam / 2 - 0.3536 * back) / (4 + 0.09 * back); if (Math.abs(off) > 2.5) continue; const k = (9.81 * 1.5) / (s * s);
      z += Math.min(0.55, v.beam * 0.045) * Math.min(1, s / 7) * Math.cbrt(30 / (30 + back)) * Math.exp(-off * off) * Math.sin(k * (back * 0.8165 + side * 0.5774));
    } return z;
  }
  private updateEnv() {
    const phase = Math.sin(this.tide * 2 * Math.PI + (this.t * 2 * Math.PI) / 44_712), [cx, cy] = this.world.peakCurrent(this.boat.x, this.boat.y), gust = 1 + 0.18 * Math.sin(this.t * 0.31) + 0.1 * Math.sin(this.t * 0.83 + 1);
    const w = this.wind * gust, e = this._env; e.cx = cx * phase; e.cy = cy * phase; e.wx = Math.sin(this.windDir) * w; e.wy = Math.cos(this.windDir) * w; e.t = this.t;
    e.sea = clamp(this.wind / 8, 0.3, 1.4); // shelter() then calms it near shore
    this.wakers = this.traffic.list.filter((v) => Math.hypot(v.vx, v.vy) > 3 && Math.hypot(v.x - this.boat.x, v.y - this.boat.y) < 600);
  }

  emit(type: string, msg: string) { this.events.push({ t: this.t, type, msg }); if (this.events.length > 200) this.events.splice(0, 100); }
  secureLines(b: Berth) { this.moored = b; this.anchor = null; const o = this.boat; o.vx = o.vy = o.r = 0; }
  castOff() { this.moored = null; }
  dropAnchor(depth: number, horiz: number) { const b = this.boat; this.anchor = { x: b.x + Math.sin(b.h) * 5.5, y: b.y + Math.cos(b.h) * 5.5, horiz, depth }; }
  weighAnchor() { this.anchor = null; }

  startAtBerth(b: Berth) { Object.assign(this.boat, newBoat(b.x, b.y, (b.h + 2 * Math.PI) % (2 * Math.PI))); this.moored = b; this.anchor = null; this.updateEnv(); }

  /** Turns a tapped point or a named place into something the boat can do: dock, anchor or hold. */
  resolve(x: number, y: number, name = '', prefer: Place['mode'] | null = null, radius = 450): Goal | null {
    const w = this.world, water = w.depth(x, y) > 1.5;
    if (prefer !== 'anchor') {
      const b = findBerths(w, x, y, prefer === 'dock' ? radius : water ? 45 : 300, 1)[0];
      if (b) return { mode: 'dock', name: name || this.nameNear(b.x, b.y, 'dock'), berth: b, x: b.x, y: b.y };
    }
    const spot = findAnchorSpot(w, this.traffic, x, y, prefer === 'anchor' ? 600 : 90);
    if (spot) return { mode: 'anchor', name: name || this.nameNear(spot.x, spot.y, 'anchor'), spot, x: spot.x, y: spot.y };
    if (w.reachable(x, y) && w.clearance(x, y) >= 30) return { mode: 'hold', name: name || this.nameNear(x, y, 'hold'), x, y };
    const far = findAnchorSpot(w, this.traffic, x, y, 900);
    return far && { mode: 'anchor', name: name || this.nameNear(far.x, far.y, 'anchor'), spot: far, x: far.x, y: far.y };
  }
  private nameNear(x: number, y: number, kind: string): string {
    let best = '', d = kind === 'dock' ? 600 : 900;
    for (const p of [...this.world.meta.places, ...this.world.meta.labels.filter((l) => l.k === 'water' || kind === 'dock')]) { const q = Math.hypot(p.x - x, p.y - y); if (q < d && p.n !== 'San Francisco Bay') { d = q; best = p.n; } }
    return best || 'Dropped pin';
  }
  setDestination(g: Goal | null) { this.ap.setGoal(g); }
  engage(): boolean {
    if (this.ap.engaged || !this.ap.goal) return false; const m = this.moored, a = !!this.anchor; this.manual = idle();
    const ok = this.ap.engage(m, a); if (ok) this.emit('engage', 'Self-driving on'); return ok;
  }
  disengage(why = 'You took over') { if (!this.ap.engaged) return; this.ap.disengage(); this.stats.interventions++; this.streak = 0; this.emit('disengage', why); }

  step() {
    const dt = DT, b = this.boat; this.t += dt;
    if ((this.tEnv -= dt) <= 0) { this.tEnv = 0.2; this.updateEnv(); } this._env.t = this.t;
    this.traffic.step(dt, b);
    const m = this.manual, active = Math.abs(m.throttle) + Math.abs(m.rudder) + Math.abs(m.sway) > 0.05;
    if (active) { if (this.ap.engaged) this.disengage(); if (this.moored) this.castOff(); if (this.anchor) this.weighAnchor(); }
    const c = this.ap.engaged ? this.ap.step(dt) : { ...m, yaw: m.rudder * 0.8 };
    if (this.moored) { this.charge = Math.min(1, this.charge + dt / 900); const x = b.x, y = b.y, h = b.h; stepBoat(b, idle(), this._env, dt); b.x = x; b.y = y; b.h = h; b.vx = b.vy = b.r = 0; return; }
    const ox = b.x, oy = b.y, extra = { fx: 0, fy: 0, n: 0 };
    if (this.anchor && !this.ap.engaged) {
      const bx = b.x + Math.sin(b.h) * 5.5, by = b.y + Math.cos(b.h) * 5.5, dx = this.anchor.x - bx, dy = this.anchor.y - by, d = Math.hypot(dx, dy), over = d - this.anchor.horiz * 0.9;
      if (over > 0) { const F = Math.min(26_000, over * 2600), fx = (dx / d) * F - b.vx * 2500, fy = (dy / d) * F - b.vy * 2500; extra.fx = fx; extra.fy = fy; extra.n = (fx * Math.cos(b.h) - fy * Math.sin(b.h)) * 5.5; }
    }
    stepBoat(b, c, this._env, dt, extra); this.contacts(ox, oy);
    this.charge = Math.max(0.01, this.charge - (Math.abs(b.throttle) + 0.02) * dt * USE); // about 35 nmi of range at cruise
    const v = Math.hypot(b.vx, b.vy) * dt; this.stats.distance += v; if (this.ap.engaged) { this.stats.selfDriven += v; this.streak += v; }
  }

  private contacts(ox: number, oy: number) {
    const b = this.boat, w = this.world, R = BOAT.beam / 2, sp = Math.hypot(b.vx, b.vy); let hit = '', ground = false;
    const pts = hullPoints(b);
    for (const [x, y] of pts) {
      if (w.depth(x, y) < BOAT.draft || !w.inside(x, y)) ground = true;
      else if (w.structDist(x, y, 8) < R) hit = 'a pier';
    }
    for (const q of w.meta.hazards) if (Math.abs(q.x - b.x) < 20 && Math.abs(q.y - b.y) < 20) for (const [x, y] of pts) if (Math.hypot(q.x - x, q.y - y) < q.r * 0.5 + R) hit = `a ${q.k}`;
    for (const v of this.traffic.list) {
      if (Math.abs(v.x - b.x) > 250 || Math.abs(v.y - b.y) > 250) continue; const sep = this.separation(v, pts);
      if (sep < this.stats.minSep) { this.stats.minSep = sep; this.stats.minSepKind = v.kind; } if (sep < 0) hit = `a ${label(v)}`;
    }
    if (ground || hit) {
      b.x = ox; b.y = oy; const k = ground ? 0.2 : -0.25; b.vx *= k; b.vy *= k; b.r *= 0.3;
      if (ground && this.t - this.groundAt > 8) { this.stats.groundings++; this.emit('ground', 'Aground'); } if (ground) this.groundAt = this.t;
      if (hit && this.t - this.hitAt > 8) { this.stats.collisions++; this.emit('collision', `Hit ${hit}${sp > 0.5 ? ` at ${(sp / KN).toFixed(0)} kn` : ''}`); } if (hit) this.hitAt = this.t;
    }
  }
  /** Hull-to-hull gap to a vessel in metres. */
  separation(v: Vessel, pts = hullPoints(this.boat)): number {
    const H = v.len / 2 - v.beam / 2, sx = Math.sin(v.h) * H, sy = Math.cos(v.h) * H; let m = Infinity;
    for (const [x, y] of pts) m = Math.min(m, segDist(x, y, v.x - sx, v.y - sy, v.x + sx, v.y + sy) - v.beam / 2 - BOAT.beam / 2); return m;
  }
  get speedKn() { return Math.hypot(this.boat.vx, this.boat.vy) / KN; }
  get courseDelta() { return wrap(Math.atan2(this.boat.vx, this.boat.vy) - this.boat.h); }
}
