// The self-driving stack. Layers, slowest to fastest:
//   route (A*, once) -> local plan (sampled trajectories, 4 Hz) -> path follower (10 Hz) -> controls
// plus a docking/anchoring controller that uses the thrusters to hold and move a full pose.
import { BOAT, World, clamp, segDist, wrap } from './world.ts';
import { Path } from './planner.ts';
import { F_MAX, INERTIA, MASS, RUDDER_K, SWAY_MAX, YAW_MAX, idle, surgeDrag, swayDrag, windForce, yawDrag } from './physics.ts';
import type { Boat, Controls, Env } from './physics.ts';
import { label } from './traffic.ts';
import type { Traffic, Vessel } from './traffic.ts';
import type { AnchorSpot, Berth } from './berths.ts';

export const KN = 0.514444;
export type Phase = 'idle' | 'planning' | 'undock' | 'weigh' | 'cruise' | 'align' | 'dock' | 'anchor-approach' | 'anchor-set' | 'hold';
export type Goal =
  | { mode: 'dock'; name: string; berth: Berth; x: number; y: number }
  | { mode: 'anchor'; name: string; spot: AnchorSpot; x: number; y: number }
  | { mode: 'hold'; name: string; x: number; y: number };
export type ProfileName = 'Drift' | 'Chill' | 'Standard' | 'Hurry';
/** Cruise speed (kn), preferred gap to other vessels (m), braking (m/s2). */
export const PROFILES: Record<ProfileName, { kn: number; gap: number; brake: number }> = {
  Drift: { kn: 8, gap: 70, brake: 0.35 }, Chill: { kn: 15, gap: 55, brake: 0.5 }, Standard: { kn: 21, gap: 42, brake: 0.7 }, Hurry: { kn: 27, gap: 32, brake: 0.9 },
};
export type PlanFn = (sx: number, sy: number, gx: number, gy: number) => number[] | null | Promise<number[] | null>;
export interface Host {
  world: World; boat: Boat; traffic: Traffic; env(): Env; plan: PlanFn;
  secureLines(b: Berth): void; dropAnchor(depth: number, horiz: number): void; weighAnchor(): void; castOff(): void;
  emit(type: string, msg: string): void;
}

const DT_ROLL = 1.5, N_ROLL = 30, OFFSETS = [0, 12, -12, 25, -25, 45, -45, 75, -75, 115, -115, 170, -170], FACTORS = [1, 0.7, 0.4, 0];
const OWN_R = 6.8;
/** Posted-style speed zones, by how close the nearest shore, pier or shoal is. */
export function zoneLimit(clear: number): number { return clear < 26 ? 5 : clear < 55 ? 8 : clear < 100 ? 14 : 40; }

export class Autopilot {
  engaged = false; phase: Phase = 'idle'; goal: Goal | null = null; path: Path | null = null;
  profile: ProfileName = 'Standard'; maxKn: number | null = null; // manual cap set from the UI
  status = 'Ready'; detail = ''; focus: Vessel | null = null; target = 0; limitKn = 40;
  s = 0; offset = 0; ribbon: number[] = []; ribbonSpeed: number[] = [];
  controls: Controls = idle();
  private host: Host; private prof = new Float32Array(0); private lastD = 0; private factor = 1; private tPlan = 0; private tCtl = 0; private tPhase = 0;
  private stuck = 0; private lost = 0; braking = false; private replans = 0; private seq = 0; private hd = 0; private ix = 0; private iy = 0; private slide = 0; private ax = 0; private ay = 0;

  constructor(host: Host) { this.host = host; }

  get cruiseKn() { return Math.min(this.maxKn ?? 99, PROFILES[this.profile].kn); }
  get remaining() { return this.path ? Math.max(0, this.path.length - this.s) : 0; }
  /** Estimated seconds to arrival from the speed profile. */
  eta(): number {
    if (!this.path) return 0; let t = 0; const c = this.cruiseKn * KN;
    for (let i = Math.floor(this.s / 10); i < this.prof.length; i++) t += 10 / Math.max(0.8, Math.min(c, this.prof[i]));
    return t + (this.goal?.mode === 'dock' ? 60 : 30);
  }

  setGoal(g: Goal | null) { this.goal = g; this.path = null; this.ribbon = []; this.replans = 0; if (this.engaged && g) this.start(); else this.preview(); }
  setSpeedCap(kn: number | null) { this.maxKn = kn; }

  private routeEnd(): [number, number] {
    const g = this.goal!; return g.mode === 'dock' ? [g.berth.x + g.berth.ox * g.berth.off, g.berth.y + g.berth.oy * g.berth.off] : [g.x, g.y];
  }
  private preview() { if (this.goal) { const { boat } = this.host; this.request(boat.x, boat.y, null); } }

  engage(moored: Berth | null, anchored: boolean): boolean {
    if (!this.goal) return false;
    this.engaged = true; this.start(moored, anchored); return true;
  }
  disengage() { this.engaged = false; this.phase = 'idle'; this.status = 'Manual control'; this.detail = ''; this.controls = idle(); this.ribbon = []; this.focus = null; this.seq++; }

  private start(moored: Berth | null = null, anchored = false) {
    const { boat } = this.host; this.stuck = 0; this.ix = this.iy = 0; this.lastD = 0;
    if (moored) {
      this.phase = 'undock'; this.status = 'Casting off'; this.detail = 'Clearing the dock'; this.hd = boat.h; this.tPhase = 0;
      this.ax = moored.x + moored.ox * moored.off; this.ay = moored.y + moored.oy * moored.off; this.slide = 0; this.host.castOff();
      this.request(this.ax, this.ay, null);
    } else if (anchored) {
      this.phase = 'weigh'; this.status = 'Weighing anchor'; this.detail = ''; this.tPhase = 0; this.hd = boat.h; this.ax = boat.x; this.ay = boat.y; this.request(boat.x, boat.y, null);
    } else if (this.phase === 'undock' || this.phase === 'weigh') this.request(this.ax, this.ay, null);
    else { this.phase = 'planning'; this.status = 'Planning route'; this.detail = ''; this.hd = boat.h; this.ax = boat.x; this.ay = boat.y; this.request(boat.x, boat.y, 'cruise'); }
  }

  private request(x: number, y: number, then: Phase | null) {
    const id = ++this.seq, [gx, gy] = this.routeEnd();
    const done = (p: number[] | null) => {
      if (id !== this.seq) return;
      if (!p) { this.host.emit('takeover', 'No safe route to that spot'); if (this.engaged) this.disengage(); this.status = 'No safe route'; return; }
      this.setPath(p); if (then && this.engaged) this.phase = then;
    };
    const r = this.host.plan(x, y, gx, gy); if (r instanceof Promise) r.then(done); else done(r);
  }

  /** The planner works on a 10 m grid, so near walls and piers ease the route out to where the real geometry leaves room. */
  private clearOf(p: number[]): number[] {
    const w = this.host.world, n = p.length / 2, q = p.slice(), WANT = 15, held = (i: number) => Math.min(Math.hypot(p[2 * i] - p[0], p[2 * i + 1] - p[1]), Math.hypot(p[2 * i] - p[2 * n - 2], p[2 * i + 1] - p[2 * n - 1])) < 32;
    const live: number[] = []; for (let i = 1; i < n - 1; i++) if (!held(i) && w.structDist(q[2 * i], q[2 * i + 1], 40) < 40) live.push(i);
    for (let it = 0; it < 40; it++) for (const i of live) {
      const a = 2 * i, x0 = q[a], y0 = q[a + 1]; let x = x0 * 0.7 + (q[a - 2] + q[a + 2]) * 0.15, y = y0 * 0.7 + (q[a - 1] + q[a + 3]) * 0.15; const d = w.structDist(x, y, 20);
      if (d < WANT) { const gx = w.structDist(x + 1, y, 20) - w.structDist(x - 1, y, 20), gy = w.structDist(x, y + 1, 20) - w.structDist(x, y - 1, 20), L = Math.hypot(gx, gy); if (L > 0.05) { const k = Math.min(1.5, (WANT - d) * 0.5) / L; x += gx * k; y += gy * k; } }
      if (w.depth(x, y) >= Math.min(3, w.depth(x0, y0)) && w.structDist(x, y, 20) >= Math.min(WANT, w.structDist(x0, y0, 20)) - 0.6) { q[a] = x; q[a + 1] = y; }
    }
    return q;
  }
  /** True when something solid lies between two points. */
  private walled(ax: number, ay: number, bx: number, by: number): boolean {
    const w = this.host.world, n = Math.ceil(Math.hypot(bx - ax, by - ay) / 6); for (let i = 1; i < n; i++) if (w.clearance(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n) < 1) return true; return false;
  }

  private setPath(p: number[]) {
    this.path = new Path(this.clearOf(p)); this.s = this.path.project(this.host.boat.x, this.host.boat.y)[0]; this.lastD = 0;
    // Speed the whole route allows: zone limits, corner speed, then a backward pass so braking starts in time.
    const n = Math.ceil(this.path.length / 10) + 1, v = new Float32Array(n), w = this.host.world, brake = PROFILES[this.profile].brake;
    for (let i = 0; i < n; i++) {
      const s = Math.min(i * 10, this.path.length), [x, y] = this.path.at(s);
      v[i] = Math.min(zoneLimit(w.clearance(x, y)) * KN, Math.sqrt(1.3 / Math.max(1e-4, this.path.curvature(clamp(s, 15, Math.max(15, this.path.length - 15))))));
    }
    v[n - 1] = 0.5;
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * 0.6 * 10));
    this.prof = v;
  }
  private vmax(s: number) { const f = clamp(s / 10, 0, this.prof.length - 1.001), i = f | 0; return this.prof[i] + (this.prof[Math.min(i + 1, this.prof.length - 1)] - this.prof[i]) * (f - i); }

  step(dt: number): Controls {
    if (!this.engaged || !this.goal) return this.controls;
    this.tPhase += dt; this.tPlan -= dt; this.tCtl -= dt; if (this.tCtl > 0) return this.controls; this.tCtl = 0.1;
    const { boat, world } = this.host, sp = Math.hypot(boat.vx, boat.vy); this.limitKn = zoneLimit(world.clearance(boat.x, boat.y));
    switch (this.phase) {
      case 'planning': this.pose(this.ax, this.ay, this.hd, 0.5); break;
      case 'undock': {
        const g = this.ax, k = this.ay, d = Math.hypot(g - boat.x, k - boat.y);
        this.pose(g, k, this.hd, 1.1); this.status = 'Casting off'; this.detail = `${d.toFixed(0)} m to clear water`;
        if (d < 3 && this.path) { this.phase = 'cruise'; this.path.project(boat.x, boat.y); this.host.emit('info', 'Clear of the dock'); }
        break;
      }
      case 'weigh':
        this.pose(this.ax, this.ay, this.hd, 0.5); if (this.tPhase > 7 && this.path) { this.host.weighAnchor(); this.phase = 'cruise'; } break;
      case 'cruise': this.cruise(sp); break;
      case 'align': {
        const g = this.goal; if (g.mode !== 'dock') break; const [x, y] = this.routeEnd(), d = Math.hypot(x - boat.x, y - boat.y), e = Math.abs(wrap(this.hd - boat.h));
        this.pose(x, y, this.hd, 1.4); this.status = 'Lining up with the berth'; this.detail = `${((e * 180) / Math.PI).toFixed(0)}\u00b0 to turn`;
        if (d < 1.6 && e < 0.07 && sp < 0.35) { this.phase = 'dock'; this.slide = g.berth.off; this.ix = this.iy = 0; this.host.emit('info', 'Autodock'); }
        break;
      }
      case 'dock': {
        const g = this.goal; if (g.mode !== 'dock') break; const b = g.berth;
        const real = (boat.x - b.x) * b.ox + (boat.y - b.y) * b.oy, side = Math.abs((boat.x - b.x) * b.oy - (boat.y - b.y) * b.ox);
        // The set-point slides toward the pier and waits if the hull lags or drifts out of line.
        if (side < 1.4 && Math.abs(real - this.slide) < 2.5) this.slide = Math.max(0, this.slide - (this.slide > 5 ? 0.07 : 0.035));
        this.pose(b.x + b.ox * this.slide, b.y + b.oy * this.slide, this.hd, 0.9); this.status = 'Docking'; this.detail = `${Math.max(0, real).toFixed(1)} m to go`;
        if (this.slide === 0 && Math.hypot(boat.x - b.x, boat.y - b.y) < 0.55 && Math.abs(wrap(this.hd - boat.h)) < 0.06) { this.host.secureLines(b); this.arrive(`Docked at ${g.name}`); }
        break;
      }
      case 'anchor-approach': {
        this.hd = this.intoWeather(); this.pose(this.goal.x, this.goal.y, this.hd, 1.2); this.status = 'Turning into the wind and current'; this.detail = '';
        if (this.tPhase > 5 && Math.hypot(this.goal.x - boat.x, this.goal.y - boat.y) < 4 && Math.abs(wrap(this.hd - boat.h)) < 0.15) {
          const depth = world.depth(boat.x, boat.y), chain = 5 * (depth + 1.5), room = Math.max(12, world.clearance(boat.x, boat.y) - 14), hz = Math.min(Math.sqrt(chain * chain - depth * depth), room);
          this.slide = hz; this.ax = boat.x + Math.sin(boat.h) * 5.5; this.ay = boat.y + Math.cos(boat.h) * 5.5; this.host.dropAnchor(depth, hz); this.phase = 'anchor-set'; this.tPhase = 0; this.ix = this.iy = 0; this.host.emit('info', `Anchor down in ${depth.toFixed(0)} m`);
        }
        break;
      }
      case 'anchor-set': {
        const back = Math.min(this.slide * 0.92, this.tPhase * 0.55) + 5.5;
        this.pose(this.ax - Math.sin(this.hd) * back, this.ay - Math.cos(this.hd) * back, this.hd, 0.8); this.status = 'Setting anchor'; this.detail = `${Math.max(0, back - 5.5).toFixed(0)} of ${this.slide.toFixed(0)} m scope`;
        if (this.tPhase * 0.55 > this.slide + 3) this.arrive(`Anchored at ${this.goal.name}`);
        break;
      }
      case 'hold': this.pose(this.goal.x, this.goal.y, this.intoWeather(), 1); this.status = 'Holding position'; this.detail = 'Too deep to anchor here'; break;
    }
    return this.controls;
  }

  private arrive(msg: string) { this.engaged = false; this.phase = 'idle'; this.controls = idle(); this.status = msg; this.detail = ''; this.path = null; this.ribbon = []; this.goal = null; this.focus = null; this.host.emit('arrived', msg); }

  private intoWeather(): number {
    const e = this.host.env(), x = -e.cx * 900 - e.wx * 14, y = -e.cy * 900 - e.wy * 14; return Math.hypot(x, y) < 20 ? this.host.boat.h : Math.atan2(x, y);
  }

  // ---- cruising ------------------------------------------------------------------------------
  private cruise(sp: number) {
    const { boat, world } = this.host, path = this.path; if (!path) { this.phase = 'planning'; return; }
    [this.s, this.offset] = path.project(boat.x, boat.y, this.s);
    if (path.length - this.s < 7) {
      this.tPhase = 0; this.ix = this.iy = 0; this.ribbon = []; this.focus = null; const g = this.goal!;
      if (g.mode === 'dock') { this.hd = Math.abs(wrap(g.berth.h - boat.h)) < Math.PI / 2 ? g.berth.h : wrap(g.berth.h + Math.PI); this.phase = 'align'; }
      else if (g.mode === 'anchor') this.phase = 'anchor-approach'; else { this.phase = 'hold'; this.host.emit('arrived', 'On station, holding position'); }
      return;
    }
    if (this.tPlan <= 0) { this.tPlan = 0.25; this.localPlan(); }
    const was = this.stuck; this.stuck = sp < 0.5 ? this.stuck + 0.1 : 0; if (was < 15 && this.stuck >= 15) this.host.emit('recommend', 'Boat is waiting for a clear way ahead');
    this.lost = Math.abs(this.offset - this.lastD) > 60 ? this.lost + 0.1 : 0;
    if (this.stuck > 30 || this.lost > 12) {
      this.stuck = this.lost = 0; if (++this.replans > 4) { this.host.emit('takeover', 'The way ahead is blocked'); this.disengage(); return; }
      this.host.emit('info', 'Rerouting'); this.request(boat.x, boat.y, null);
    }
    // Follow the chosen trajectory with a speed-scaled lookahead, steering so the ground track (not the bow) goes there.
    const look = Math.max(14, 2.6 * sp), d = this.lastD + (this.offset - this.lastD) * Math.exp(-look / this.blend(sp)), [px, py, tx, ty] = path.at(Math.min(this.s + look, path.length)), e = this.host.env();
    let gx = px + ty * d - boat.x, gy = py - tx * d - boat.y; const L = Math.hypot(gx, gy) || 1; gx /= L; gy /= L;
    const vt = this.target = Math.min(this.vmax(this.s + sp * 0.8), this.cruiseKn * KN) * this.factor;
    const wx = gx * vt - e.cx, wy = gy * vt - e.cy, hd = Math.hypot(wx, wy) > 0.3 ? Math.atan2(wx, wy) : boat.h, err = wrap(hd - boat.h);
    this.drive(Math.hypot(wx, wy) * clamp(Math.cos(err) * 1.25 - 0.1, 0.05, 1), err);
    // Independent of the planner: if the current motion would reach something solid before we could stop, stop.
    this.braking = sp > 0.8 && this.blocked(sp);
    if (this.braking) { this.controls.throttle = -0.6; this.status = 'Braking'; this.detail = 'Obstruction ahead'; return; }
    if (!this.focus) {
      const g = this.goal!, m = this.remaining, lim = zoneLimit(world.clearance(boat.x, boat.y));
      this.status = m < 250 ? (g.mode === 'dock' ? 'Approaching the dock' : 'Approaching anchorage') : lim < 40 ? 'Slow zone' : 'Following route'; this.detail = m < 250 ? g.name : lim < 40 ? `Limit ${lim} kn near shore` : '';
    }
  }
  private blocked(sp: number): boolean {
    const { boat, world } = this.host, ux = boat.vx / sp, uy = boat.vy / sp, stop = (sp * sp) / 1.8 + BOAT.length / 2 + 2;
    for (let d = BOAT.length / 2; d <= stop; d += 3) { const x = boat.x + ux * d, y = boat.y + uy * d; if (world.structDist(x, y, 8) < BOAT.beam / 2 + 0.4 || world.depth(x, y) < BOAT.draft + 0.2) return true; }
    return false;
  }
  private blend(sp: number) { return Math.max(26, sp * 5); }

  private drive(want: number, err: number) {
    const { boat } = this.host, e = this.host.env(), sh = Math.sin(boat.h), ch = Math.cos(boat.h), rx = boat.vx - e.cx, ry = boat.vy - e.cy, u = rx * sh + ry * ch;
    const [wX] = windForce((e.wx - boat.vx) * sh + (e.wy - boat.vy) * ch, 0), c = this.controls;
    c.throttle = clamp((surgeDrag(want) - wX + (want - u) * 9000) / F_MAX, -0.6, 1);
    const rWant = clamp(err * 0.9, -0.32, 0.32), N = yawDrag(rWant, u) + INERTIA * (rWant - boat.r) * 2.2, auth = RUDDER_K * u * Math.abs(u);
    c.rudder = Math.abs(auth) > 400 ? clamp(N / auth, -1, 1) : 0; c.yaw = clamp((N - c.rudder * auth) / YAW_MAX, -1, 1); c.sway = 0;
  }

  /** Samples side-steps and speeds along the route, simulates each 45 s ahead, and keeps the cheapest. */
  private localPlan() {
    const { boat, world, traffic } = this.host, path = this.path!, P = PROFILES[this.profile], sp = Math.hypot(boat.vx, boat.vy), cruise = this.cruiseKn * KN;
    const obs = traffic.list.filter((v) => { const d = Math.hypot(v.x - boat.x, v.y - boat.y); return d < (v.kind === 'log' ? 320 : 1000) + v.len / 2; });
    let best = Infinity, bd = 0, bf = 0, bPts: number[] = [], bV: number[] = [], threat: Vessel | null = null, tSep = Infinity;
    for (const f of FACTORS) for (const d of OFFSETS) {
      let s = this.s, v = sp, cost = (1 - f) * 9 + Math.abs(d) * 0.028 + Math.abs(d - this.lastD) * 0.02 + (f !== this.factor ? 0.5 : 0), near = 0, bow = 0, bad = false;
      const pts: number[] = [], vs: number[] = [], len = this.blend(sp);
      for (let k = 1; k <= N_ROLL; k++) {
        const t = k * DT_ROLL, want = Math.min(this.vmax(s), cruise) * f;
        v += clamp(want - v, -P.brake * 1.6 * DT_ROLL, 1.2 * DT_ROLL); s += v * DT_ROLL;
        const off = d + (this.offset - d) * Math.exp(-(s - this.s) / len), end = s >= path.length, [px, py, tx, ty] = path.at(Math.min(s, path.length)), x = px + ty * off, y = py - tx * off;
        pts.push(x, y); vs.push(v);
        const c = world.clearance(x, y);
        // The 10 m grid is too coarse for harbour entrances, so check tight spots against the real geometry.
        if (c < 12 && s - this.s > 3) {
          const room = world.structDist(x, y, 9), dep = world.depth(x, y);
          if (room < 3.4 || dep < BOAT.draft + 0.35) { cost += 400 * (1 - t / 60); bad = true; } else cost += Math.max(0, 7 - room) * 0.5;
        }
        // A side-step only counts if it stays on the route's side of every wall.
        if (Math.abs(off) > 10 && Math.abs(d) > Math.abs(this.offset) && world.clearance(px, py) < Math.abs(off) && this.walled(px, py, x, y)) { cost += 300 * (1 - t / 90); bad = true; }
        if (d && c < 45) cost += (45 - c) * 0.02;
        for (const o of obs) {
          const ox = o.x + o.vx * t, oy = o.y + o.vy * t, dx = x - ox, dy = y - oy, rough = Math.hypot(dx, dy); if (rough > o.len / 2 + 180) continue;
          const hx = Math.sin(o.h), hy = Math.cos(o.h), H = o.len / 2, sep = segDist(x, y, ox - hx * H, oy - hy * H, ox + hx * H, oy + hy * H) - o.beam / 2 - OWN_R;
          const gap = o.kind === 'log' ? 14 : o.kind === 'moored' || o.kind === 'kayak' ? 24 : o.kind === 'whale' ? 91 : o.kind === 'ship' ? P.gap * 2.4 : P.gap * 1.3, hard = o.kind === 'log' ? 4 : 11;
          if (f === 1 && !d && sep < gap && sep - gap < tSep) { tSep = sep - gap; threat = o; }
          if (sep < hard) { cost += (f === 0 ? 60 : 240) * (1 - t / 70); bad = true; } else if (sep < gap) near = Math.max(near, (1 - (sep - hard) / (gap - hard)) * 16 * (1 - t / 80));
          // Rules of the road: pass astern of crossing traffic, not across its bow.
          if (o.spd > 0.8) { const ahead = dx * hx + dy * hy, side = Math.abs(dx * hy - dy * hx); if (ahead > 0 && ahead < H + 40 + o.spd * 9 && side < o.beam / 2 + 22) bow = 6; }
        }
        if (bad && cost > best) break; if (end) break;
      }
      cost += near + bow;
      if (threat && d < -5 && Math.abs(wrap(threat.h - boat.h)) > 2.5) cost += 2.5; // head-on: both turn to starboard
      if (cost < best) { best = cost; bd = d; bf = f; bPts = pts; bV = vs; }
    }
    this.lastD = bd; this.factor = bf; this.ribbon = [boat.x, boat.y, ...bPts]; this.ribbonSpeed = [sp, ...bV]; this.focus = threat;
    if (threat) {
      const n = threat.name || label(threat), dist = Math.hypot(threat.x - boat.x, threat.y - boat.y);
      this.status = bf === 0 ? `Stopping for ${n}` : bf < 1 ? `Yielding to ${n}` : Math.abs(bd) > 5 ? `Moving around ${n}` : `Watching ${n}`; this.detail = `${dist.toFixed(0)} m away`;
    }
  }

  // ---- low-speed pose control (docking, anchoring, station keeping) ------------------------------
  private pose(x: number, y: number, h: number, vCap: number) {
    const { boat } = this.host, e = this.host.env(), c = this.controls, sh = Math.sin(boat.h), ch = Math.cos(boat.h), ex = x - boat.x, ey = y - boat.y, d = Math.hypot(ex, ey);
    if (d < 6) { this.ix = clamp(this.ix + ex * 0.1, -20, 20); this.iy = clamp(this.iy + ey * 0.1, -20, 20); }
    const k = d ? Math.min(0.28 * d, vCap) / d : 0, vx = ex * k, vy = ey * k; // wanted ground velocity
    const wu = (vx - e.cx) * sh + (vy - e.cy) * ch, wv = (vx - e.cx) * ch - (vy - e.cy) * sh; // the water-relative speed that needs
    const du = (vx - boat.vx) * sh + (vy - boat.vy) * ch, dv = (vx - boat.vx) * ch - (vy - boat.vy) * sh, iu = this.ix * sh + this.iy * ch, iv = this.ix * ch - this.iy * sh;
    const ax = e.wx - boat.vx, ay = e.wy - boat.vy, [wX, wY] = windForce(ax * sh + ay * ch, ax * ch - ay * sh);
    c.throttle = clamp((surgeDrag(wu) - wX + MASS * du * 0.9 + iu * 120) / F_MAX, -0.5, 0.5);
    c.sway = clamp((swayDrag(wv, wu) - wY + MASS * dv * 0.9 + iv * 120) / SWAY_MAX, -1, 1);
    const rw = clamp(wrap(h - boat.h) * 0.6, -0.2, 0.2); c.rudder = 0; c.yaw = clamp((yawDrag(rw, wu) + INERTIA * (rw - boat.r) * 1.6) / YAW_MAX, -1, 1);
    this.target = Math.hypot(vx, vy);
  }
}

export const hullPoints = (b: { x: number; y: number; h: number }): [number, number][] => [-1, -0.5, 0, 0.5, 1].map((k) => { const l = k * (BOAT.length / 2 - BOAT.beam * 0.35); return [b.x + Math.sin(b.h) * l, b.y + Math.cos(b.h) * l]; });
