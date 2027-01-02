// The self-driving stack. Layers, slowest to fastest:
//   route (A*, once) -> local plan (sampled trajectories, 4 Hz, judged by the learned model in brain.ts) -> path follower (10 Hz) -> controls
// plus a docking/anchoring controller that uses the thrusters to hold and move a full pose.
// With no usable brain every learned part falls back to its hand-written rule or setting.
import { BOAT, World, clamp, segDist, wrap } from './world.ts';
import { Path } from './planner.ts';
import { MASS, boatScales, idle, surgeDrag, swayDrag, windForce, yawDrag } from './physics.ts';
import type { Boat, Controls, Env } from './physics.ts';
import { foresee, isSmall, label } from './traffic.ts';
import type { Eyes } from './cameras.ts';
import { HEARD, SHORT, headroom } from './bridges.ts';
import type { Bridges, Draw } from './bridges.ts';
import type { Vessel } from './traffic.ts';
import type { AnchorSpot, Berth } from './berths.ts';
import { AFT, BOW, solidsNear } from './contact.ts';
import type { Solid } from './contact.ts';
import { stations } from './stations.ts';
import { ROLL, met, passBy, rollHull } from './rollout.ts';
import { clock, spent } from './spent.ts';
import { ROCK_REACH, rockBook, rockKey } from './rocks.ts';
import type { RockBook } from './rocks.ts';
import { HAND_DOCK, HAND_PACE, JUDGE, awaken } from './brain.ts';
import type { Brain, Decision, DockSet, Pace } from './brain.ts';
import { SHIPPED, SHIPPED_VERSION } from './weights.ts';

export const KN = 0.514444;
/** Miles an hour in a knot, and the most she will do on land by herself, in knots. */
export const MPH = 1.15078, LAND_KN = 40;
export type Phase = 'idle' | 'planning' | 'undock' | 'weigh' | 'cruise' | 'align' | 'dock' | 'anchor-approach' | 'anchor-set' | 'hold' | 'road';
export type Goal =
  | { mode: 'dock'; name: string; berth: Berth; x: number; y: number }
  | { mode: 'anchor'; name: string; spot: AnchorSpot; x: number; y: number }
  | { mode: 'hold'; name: string; x: number; y: number; /** Nowhere to go: she carries on from here to somewhere else, until told to stop. `last` has her stop once she gets there. */ roam?: { last: boolean }; /** Going there by road, on her wheels: the way, and what was asked for. */ road?: { route: RoadRoute; to: [x: number, y: number, mode: 'dock' | 'anchor' | 'hold'] } };
export type ProfileName = 'Sloth' | 'Chill' | 'Standard' | 'Hurry';
/** Cruise speed (kn), preferred gap to other vessels (m), braking (m/s2). */
export const PROFILES: Record<ProfileName, { kn: number; gap: number; brake: number }> = {
  Sloth: { kn: 8, gap: 70, brake: 0.35 }, Chill: { kn: 15, gap: 55, brake: 0.5 }, Standard: { kn: 21, gap: 42, brake: 0.7 }, Hurry: { kn: 27, gap: 32, brake: 0.9 },
};
export type PlanFn = (sx: number, sy: number, gx: number, gy: number) => number[] | null | Promise<number[] | null>;
import type { BoatSpec } from './boats.ts';
import type { Garage } from './upgrades.ts';
import { RoadPilot } from './roadpilot.ts';
import type { RoadRoute } from './roadpilot.ts';
import type { Shore } from './shore.ts';
export interface Host {
  /** The land, while she can drive on it. */ readonly coast?: Shore | null; /** With nowhere to go, finds her somewhere else to head for. False if there is nowhere. */ onward?(): boolean;
  world: World; boat: Boat; spec?: BoatSpec; garage?: Garage | null; /** What the cameras make out. The driver has no other way to know who is about. */ eyes: Eyes; bridges: Bridges; horn(): boolean; env(): Env; plan: PlanFn;
  secureLines(b: Berth): void; dropAnchor(depth: number, horiz: number): void; weighAnchor(): void; castOff(): void;
  /** The berth she is tied up at, if any. */ readonly moored?: Berth | null;
  isBerthOccupied?(b: Berth): boolean;
  altBerth?(b: Berth): Berth | null;
  emit(type: string, msg: string): void;
}

const DT_ROLL = 1.5, N_ROLL = 30, OFFSETS = [0, 12, -12, 25, -25, 45, -45, 75, -75, 115, -115, 170, -170], FACTORS = [1, 0.7, 0.4, 0];
const OWN_R = 6.8;
/** How far off the pier she lines up with a canopy's posts before going out between them, in metres. */
const CANOPY_LINE = 2.5;
/** Seconds for which she would rather keep to a new side-step. */
const SETTLE = 10;
/** How far the picture of a vessel's turn moves at each decision, four times a second: about 6 seconds' worth of it. */
const STEADY = 0.04;
/** Meeting somebody in less than this, in seconds, is no time for a long easy curve; and how much longer that curve is. */
const HASTE = 12, EASY = 3;
/** What it takes to change her mind: how much better the new choice has to be, and how much more than that just after the last change. */
const KEEP = 1.8, KEEN = 4;
/** A meeting further ahead than this, in seconds, is not yet certain. */
const SURE = 16;
/** Steps ahead for which a jet ski's course is worth anything: 15 seconds. */
const SKI_AHEAD = 9;
/** Numbers kept of each vessel in view: half its length, the gap to keep, how near it has to come to matter, how near is a hit, its half beam and her own room, its speed, its beam, and what sort it is: 1 small, 2 a ship, 3 a jet ski. */
const WHO = 8;
const PACES = [1, 0.85, 0.7, 0.4, 0], NC = PACES.length * OFFSETS.length, NF = JUDGE.length, MAX_OBS = 200;
/** Steps in each candidate trajectory, 1.5 s apart. */
export const STEPS = N_ROLL;
/** Posted-style speed zones, by how close the nearest shore, pier or shoal is. */
export function zoneLimit(clear: number): number { return clear < 26 ? 5 : clear < 55 ? 8 : clear < 100 ? 14 : 40; }
/** How fast each profile will go there. The slow ones keep to the limit and Standard goes a touch over, as most people do.
 *  Hurry looks at the water instead of the sign: as fast as still lets her stop before whatever is nearest. */
export function paceLimit(profile: ProfileName, clear: number): number {
  const lim = zoneLimit(clear); if (profile === 'Sloth' || profile === 'Chill') return lim; const over = lim * 1.15; return profile === 'Standard' ? over : Math.min(40, Math.max(over, Math.sqrt(2 * PROFILES.Hurry.brake * Math.max(0, clear - 12)) / KN));
}

interface DecisionFrame {
  id: number; x: number; y: number; speed: number; offset: number; factor: number;
  confidence: number; shadow: number | null; chosen: number; features: Float32Array;
}

export class Autopilot {
  /** Optional challenger scores only safe alternatives and never writes controls. */
  shadow: Brain | null = null;
  readonly clips: DecisionFrame[][] = [];
  private recent: DecisionFrame[] = [];
  get lastFrame() { return this.recent.at(-1); }
  engaged = false; phase: Phase = 'idle'; goal: Goal | null = null; path: Path | null = null;
  profile: ProfileName = 'Standard'; maxKn: number | null = null; // manual cap set from the UI
  status = 'Ready'; detail = ''; focus: Vessel | null = null; target = 0; limitKn = 40;
  s = 0; offset = 0; ribbon: number[] = []; ribbonSpeed: number[] = [];
  controls: Controls = idle();
  /** The learned model, or null for the hand-written driver. Swap it at any time; it takes effect at the next decision. */
  brain: Brain | null = awaken(SHIPPED, SHIPPED_VERSION);
  /** The latest choice, with every candidate considered. */
  readonly decision: Decision = { id: 0, learned: false, n: 0, chosen: 0, offset: new Float32Array(NC), factor: new Float32Array(NC), score: new Float32Array(NC), blocked: new Uint8Array(NC), confidence: 0, xy: new Float32Array(NC * N_ROLL * 2), len: new Uint8Array(NC) };
  /** For practice only: take this candidate instead of the best one, if it is clear. */
  tryOut = -1;
  private pc: Pace = HAND_PACE; private berth: Berth | null = null; private pin = new Float32Array(8); private din = new Float32Array(11);
  private host: Host; private prof = new Float32Array(0); private lastD = 0; private factor = 1; private tPlan = 0; private tCtl = 0; private tPhase = 0;
  private stuck = 0; private lost = 0; braking = false; private replans = 0; private seq = 0; private hd = 0; private ix = 0; private iy = 0; private slide = 0; private ax = 0; private ay = 0;

  constructor(host: Host) { this.host = host; }

  private get spec() { return this.host.spec; }
  private get ownR() { const s = this.spec; return !s || s.id === 'yacht' ? OWN_R : Math.hypot(s.length / 2, s.beam / 2) + 0.25; }
  private get headClear() { return headroom(this.spec); }
  private get len() { const s = this.spec; return !s || s.id === 'yacht' ? BOAT.length : s.length; }
  private get beam() { const s = this.spec; return !s || s.id === 'yacht' ? BOAT.beam : s.beam; }
  private get draft() { const s = this.spec; return !s || s.id === 'yacht' ? BOAT.draft : s.draft; }
  private get bowArm() { const s = this.spec; return !s || s.id === 'yacht' ? 5.5 : s.length * 0.44; }

  /** Speed the boat can take just now: lower when she is damaged or short of charge. */
  limpKn = 99;
  /** The road she is on, and how long she has waited there. */ driver: RoadPilot | null = null; waited = 0;
  /** The most she will do on land. */ get landKn() { return Math.min(this.maxKn ?? 99, LAND_KN, this.limpKn); }
  get cruiseKn() {
    if (this.driver) return this.landKn;
    const top = this.host.spec?.topKn ?? 99, prof = this.profile === 'Hurry' ? Math.max(PROFILES.Hurry.kn, top === 99 ? 27 : top) : PROFILES[this.profile].kn;
    return Math.min(this.maxKn ?? 99, prof, top, this.limpKn);
  }
  get remaining() { return this.path ? Math.max(0, this.path.length - this.s) : 0; }
  /** Estimated seconds to arrival from the speed profile. */
  eta(): number {
    if (this.path && !this.driver && this.profProfile !== this.profile) this.buildProf();
    if (!this.path) return 0; let t = 0; const c = this.cruiseKn * KN;
    for (let i = Math.floor(this.s / 10); i < this.prof.length; i++) t += 10 / Math.max(0.8, Math.min(c, this.prof[i]));
    return t + (this.driver ? 3 : this.goal?.mode === 'dock' ? 60 : 30);
  }

  setGoal(g: Goal | null) { this.seq++; /* a route still being worked out was for the old one */ this.goal = g; this.path = null; this.ribbon = []; this.replans = 0; this.driver = null; const r = g?.mode === 'hold' ? g.road : undefined; if (r) { this.driver = new RoadPilot(r.route); this.path = r.route.path; this.prof = this.driver.speeds; this.profProfile = this.profile; this.s = 0; this.waited = 0; if (this.engaged) this.phase = 'road'; return; } if (this.engaged && g) this.start(); else this.preview(); }
  /** Changes where she is heading without slowing down: she keeps to the old route until the new one is ready. */
  follow(g: Goal) { this.goal = g; const { boat } = this.host; this.replans = 0; this.request(boat.x, boat.y, null); }
  setSpeedCap(kn: number | null) { this.maxKn = kn; }

  // A berth is indexed from the boat origin. The physical stern extends
  // farther than the bow, and each hull can have a different berth origin.
  // Center the full outline between the canopy posts during the slide.
  private canopyShift(b: Berth, heading: number) {
    for (const station of stations(this.host.world)) {
      const center = station.berths[0];
      if (!station.marina || !center || Math.hypot(center.x - b.x, center.y - b.y) > 3) continue;
      const ahead = (center.x - b.x) * Math.sin(heading) + (center.y - b.y) * Math.cos(heading);
      return ahead + (AFT - BOW) * this.len / (2 * BOAT.length);
    }
    return 0;
  }
  private shift = 0;
  private routeEnd(): [number, number] {
    const g = this.goal!; return g.mode === 'dock' ? [g.berth.x + g.berth.ox * g.berth.off, g.berth.y + g.berth.oy * g.berth.off] : [g.x, g.y];
  }
  /** From a berth the route is worked out from the open water beside it, which is where she will set off from. Alongside, the nearest charted water can be on the wrong side of the pier. */
  private preview() { if (this.goal) { const { boat, moored: b } = this.host; if (b) this.request(b.x + b.ox * b.off, b.y + b.oy * b.off, null); else this.request(boat.x, boat.y, null); } }

  engage(moored: Berth | null, anchored: boolean): boolean {
    if (!this.goal) return false;
    this.recent = []; this.engaged = true; if (this.driver) { this.phase = 'road'; this.status = 'Driving'; this.detail = ''; } else this.start(moored, anchored); return true;
  }
  disengage() {
    if (this.engaged && this.recent.length) {
      this.clips.push(this.recent);
      if (this.clips.length > 8) this.clips.shift();
      this.recent = [];
    }
    this.engaged = false; this.phase = 'idle'; this.status = 'Manual control'; this.detail = ''; this.controls = idle(); this.ribbon = []; this.focus = null; this.seq++; if (this.goal?.mode === 'hold' && this.goal.roam) { this.goal = null; this.path = null; this.driver = null; } }

  private start(moored: Berth | null = null, anchored = false) {
    const { boat } = this.host; this.stuck = 0; this.ix = this.iy = 0; this.lastD = 0; this.still = null; this.clearS = this.slow = this.nudge = this.turned = this.doubt = 0; this.calm = 1; this.meet = 99;
    if (moored) {
      this.phase = 'undock'; this.status = 'Casting off'; this.detail = 'Clearing the dock'; this.hd = boat.h; this.tPhase = 0;
      this.shift = this.canopyShift(moored, this.hd);
      this.ax = moored.x + moored.ox * moored.off + Math.sin(this.hd) * this.shift;
      this.ay = moored.y + moored.oy * moored.off + Math.cos(this.hd) * this.shift; this.slide = 0; this.berth = moored; this.host.castOff();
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
      if (!p && this.goal?.mode === 'hold' && this.goal.roam && this.path) return; // somewhere else, then
      if (!p) { this.host.emit('takeover', 'No safe route to that spot'); if (this.engaged) this.disengage(); this.status = 'No safe route'; return; }
      this.setPath(p); if (then && this.engaged) this.phase = then;
    };
    const r = this.host.plan(x, y, gx, gy); if (r instanceof Promise) r.then(done); else done(r);
  }

  /** The planner works on a 10 m grid, so near walls and piers ease the route out to where the real geometry leaves room.
   *  When Stealth Suite Mk II is installed, also bends mid-route open-water waypoints wide of known police station patrol zones. */
  private clearOf(p: number[]): number[] {
    const w = this.host.world, rocks = new Set<Solid>(), solid = (x: number, y: number, m: number) => { m = w.structDist(x, y, m); for (const h of rocks) m = Math.min(m, Math.hypot(h.x - x, h.y - y) - h.r); return m; }; for (let i = 0; i < p.length; i += 4) for (const h of solidsNear(w, p[i], p[i + 1], 60)) rocks.add(h);
    const n = p.length / 2, q = p.slice(), WANT = 15, held = (i: number) => Math.min(Math.hypot(p[2 * i] - p[0], p[2 * i + 1] - p[1]), Math.hypot(p[2 * i] - p[2 * n - 2], p[2 * i + 1] - p[2 * n - 1])) < 32;
    const live: number[] = []; for (let i = 1; i < n - 1; i++) if (!held(i) && solid(q[2 * i], q[2 * i + 1], 40) < 40) live.push(i);
    for (let it = 0; it < 40; it++) for (const i of live) {
      const a = 2 * i, x0 = q[a], y0 = q[a + 1]; let x = x0 * 0.7 + (q[a - 2] + q[a + 2]) * 0.15, y = y0 * 0.7 + (q[a - 1] + q[a + 3]) * 0.15; const d = solid(x, y, 20);
      if (d < WANT) { const gx = solid(x + 1, y, 20) - solid(x - 1, y, 20), gy = solid(x, y + 1, 20) - solid(x, y - 1, 20), L = Math.hypot(gx, gy); if (L > 0.05) { const k = Math.min(1.5, (WANT - d) * 0.5) / L; x += gx * k; y += gy * k; } }
      if (w.depth(x, y) >= Math.min(3, w.depth(x0, y0)) && solid(x, y, 20) >= Math.min(WANT, solid(x0, y0, 20)) - 0.6) { q[a] = x; q[a + 1] = y; }
    }
    // Patrol-aware route bending (Stealth Suite Mk II): gently steer open-water mid-route legs wide of police stations.
    if (this.host.garage?.patrolRouteAvoid()) {
      const cops = (w.meta.sights ?? []).filter((s) => s.k === 'police');
      if (cops.length && n > 6) {
        const AVOID_R = 560;
        const nearEnd = (x: number, y: number) => Math.min(Math.hypot(x - q[0], y - q[1]), Math.hypot(x - q[2 * n - 2], y - q[2 * n - 1])) < 380;
        for (let pass = 0; pass < 24; pass++) {
          for (let i = 2; i < n - 2; i++) {
            const a = 2 * i, x0 = q[a], y0 = q[a + 1];
            if (nearEnd(x0, y0)) continue;
            let px = 0, py = 0;
            for (const c of cops) {
              const dx = x0 - c.x, dy = y0 - c.y, d = Math.hypot(dx, dy);
              if (d > 5 && d < AVOID_R) {
                const push = Math.min(14, ((AVOID_R - d) / AVOID_R) * 24);
                px += (dx / d) * push;
                py += (dy / d) * push;
              }
            }
            if (!px && !py) continue;
            const nx = (x0 + px) * 0.72 + (q[a - 2] + q[a + 2]) * 0.14;
            const ny = (y0 + py) * 0.72 + (q[a - 1] + q[a + 3]) * 0.14;
            if (w.inside(nx, ny) && w.clearance(nx, ny) > 38 && w.depth(nx, ny) >= 3.5 && !this.walled(q[a - 2], q[a - 1], nx, ny) && !this.walled(nx, ny, q[a + 2], q[a + 3])) {
              q[a] = nx;
              q[a + 1] = ny;
            }
          }
        }
      }
    }
    return q;
  }
  /** True when something solid lies between two points. */
  private walled(ax: number, ay: number, bx: number, by: number): boolean {
    const w = this.host.world, n = Math.ceil(Math.hypot(bx - ax, by - ay) / 6); for (let i = 1; i < n; i++) if (w.clearance(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n) < 1) return true; return false;
  }

  private profProfile: ProfileName = 'Standard';
  private buildProf() {
    if (!this.path) return;
    this.profProfile = this.profile;
    // Speed the whole route allows: zone limits, corner speed, then a backward pass so braking starts in time.
    const n = Math.ceil(this.path.length / 10) + 1, v = new Float32Array(n), w = this.host.world, brake = PROFILES[this.profile].brake;
    for (let i = 0; i < n; i++) {
      const s = Math.min(i * 10, this.path.length), [x, y] = this.path.at(s);
      v[i] = Math.min(paceLimit(this.profile, w.clearance(x, y)) * KN, Math.sqrt(this.pc.corner / Math.max(1e-4, this.path.curvature(clamp(s, 15, Math.max(15, this.path.length - 15))))));
    }
    v[n - 1] = this.endV;
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * brake * Math.min(this.pc.brake, HAND_PACE.brake) * 10));
    this.prof = v;
  }
  private setPath(p: number[]) {
    this.findRocks(); this.clearS = 0;
    // How to arrive: decided once, from the wind and current at the berth.
    this.hand = HAND_DOCK.handOver; this.endV = HAND_DOCK.endSpeed; if (this.brain && this.goal?.mode === 'dock') { const D = this.feelDock(1, 20, 0, this.goal.berth, 0); this.hand = D.handOver; this.endV = D.endSpeed; }
    this.pc = this.feelPace();
    this.path = new Path(this.clearOf(p)); this.s = this.path.project(this.host.boat.x, this.host.boat.y)[0]; this.lastD = 0; this.draws = this.host.bridges.along(this.path, this.spec); this.waiting = null; this.blew = 0;
    this.buildProf();
  }
  /** The drawbridges on the route. One she cannot get under yet is a stop line a little short of it, until it is fully open. */
  private draws: { b: Draw; s: number }[] = []; private blew = 0; /** The bridge she is lying off. */ waiting: Draw | null = null; private lying = false;
  private stopLine(s: number): number {
    const tall = this.headClear;
    let v = 99; for (const { b, s: at } of this.draws) { const room = at - SHORT - b.d.w / 2 - s; if (room < -SHORT || (b.state === 'open' && b.fits(tall))) continue; v = Math.min(v, room < 1 ? 0 : Math.sqrt(2 * 0.6 * PROFILES[this.profile].brake * Math.min(HAND_PACE.brake, this.pc.brake) * (room - 1))); } return v;
  }
  /** Asks the next bridge to open in good time, and says whether she is stopped for it. */
  private mindBridges(sp: number) {
    const tall = this.headClear;
    const next = this.draws.find((d) => d.s > this.s + 4); this.waiting = null; if (!next || (next.b.state === 'open' && next.b.fits(tall))) return; const { boat } = this.host, far = Math.hypot(next.b.x - boat.x, next.b.y - boat.y), left = next.s - this.s;
    if ((this.blew -= 0.1) <= 0 && far < HEARD - 30 && left < 60 + Math.max(sp, 4) * 45 && !next.b.d.every && (next.b.state === 'shut' || next.b.state === 'closing') && !next.b.asked) { this.blew = 20; this.host.horn(); }
    if (left < SHORT + next.b.d.w / 2 + 30 + sp * 8) this.waiting = next.b;
  }
  private vmax(s: number) { return this.draws.length ? Math.min(this.routeSpeed(s), this.stopLine(s)) : this.routeSpeed(s); }
  private routeSpeed(s: number) { const f = clamp(s / 10, 0, this.prof.length - 1.001), i = f | 0; return this.prof[i] + (this.prof[Math.min(i + 1, this.prof.length - 1)] - this.prof[i]) * (f - i); }

  step(dt: number): Controls {
    if (!this.engaged || !this.goal) return this.controls;
    this.tPhase += dt; this.tPlan -= dt; this.tCtl -= dt; if (this.tCtl > 0) return this.controls; this.tCtl = 0.1;
    if (this.driver) {
      const land = this.host.coast; if (!land) { this.disengage(); return this.controls; } const got = this.driver.step(this, this.host.boat, this.host.spec!, land, land.shut, (k) => this.host.bridges.list[k]?.d.n ?? 'the bridge', 0.1);
      const roam = this.goal.mode === 'hold' ? this.goal.roam : undefined; if (got === 'there' && roam && !roam.last && this.host.onward?.()) return this.controls;
      if (got === 'there') this.arrive(roam ? 'Parked' : `Arrived near ${this.goal.name}`); else if (got) { this.disengage(); this.host.emit('takeover', 'She has lost the road. Drive on yourself'); } return this.controls;
    }
    if (this.path && this.profProfile !== this.profile) this.buildProf();
    const { boat, world } = this.host, sp = Math.hypot(boat.vx, boat.vy); this.limitKn = zoneLimit(world.clearance(boat.x, boat.y));
    switch (this.phase) {
      case 'planning': this.pose(this.ax, this.ay, this.hd, 0.5); break;
      case 'undock': {
        const g = this.ax, k = this.ay, d = Math.hypot(g - boat.x, k - boat.y), b = this.berth;
        const D = this.feelDock(0, d, 0); let tx = g, ty = k;
        // Under a canopy she lines up between the posts first, just off the pier, and only then goes out through them.
        if (this.shift && b && this.tPhase < 40) {
          const out = (boat.x - b.x) * b.ox + (boat.y - b.y) * b.oy, side = (g - boat.x) * Math.sin(this.hd) + (k - boat.y) * Math.cos(this.hd);
          if (out < CANOPY_LINE + 1 && Math.abs(side) > 0.35) { tx -= b.ox * (b.off - CANOPY_LINE); ty -= b.oy * (b.off - CANOPY_LINE); }
        }
        this.pose(tx, ty, this.hd, 1.1, D); this.status = 'Casting off'; this.detail = `${d.toFixed(0)} m to clear water`;
        if (d < Math.min(D.clear, this.berth ? Math.max(3, this.berth.off * 0.35) : 3) && this.path) { this.phase = 'cruise'; [this.s, this.offset] = this.path.project(boat.x, boat.y); this.host.emit('info', 'Clear of the dock'); }
        break;
      }
      case 'weigh':
        this.pose(this.ax, this.ay, this.hd, 0.5); if (this.tPhase > 7 && this.path) { this.host.weighAnchor(); [this.s, this.offset] = this.path.project(boat.x, boat.y); this.phase = 'cruise'; } break;
      case 'cruise': this.cruise(sp); break;
      case 'align': {
        const g = this.goal; if (g.mode !== 'dock') break;
        if (this.host.isBerthOccupied?.(g.berth)) {
          const alt = this.host.altBerth?.(g.berth);
          if (alt) {
            const b0 = g.berth, sx = alt.x + alt.ox * alt.off, sy = alt.y + alt.oy * alt.off;
            this.host.emit('info', 'Berth occupied \u2014 moving to open slip');
            if (Math.hypot(alt.x - b0.x, alt.y - b0.y) < 45 && alt.ox * b0.ox + alt.oy * b0.oy > 0.5 && !this.walled(boat.x, boat.y, sx, sy)) {
              g.berth = alt; g.x = alt.x; g.y = alt.y;
              this.berth = alt;
              this.hd = Math.abs(wrap(alt.h - boat.h)) < Math.PI / 2 ? alt.h : wrap(alt.h + Math.PI);
              this.shift = this.canopyShift(alt, this.hd);
            } else {
              this.setGoal({ mode: 'dock', name: g.name, berth: alt, x: alt.x, y: alt.y });
              break;
            }
          } else {
            const [wx, wy] = this.routeEnd();
            this.berth = g.berth;
            this.pose(wx, wy, this.hd, 0.9, this.feelDock(1, Math.hypot(wx - boat.x, wy - boat.y), 0));
            this.status = 'Waiting for open berth';
            this.detail = 'Slip occupied';
            break;
          }
        }
        const [ax, ay] = this.routeEnd(), x = ax + Math.sin(this.hd) * this.shift, y = ay + Math.cos(this.hd) * this.shift, d = Math.hypot(x - boat.x, y - boat.y), e = Math.abs(wrap(this.hd - boat.h));
        this.berth = g.berth; const D = this.feelDock(1, d, 0); this.pose(x, y, this.hd, 1.4, D); this.status = 'Lining up with the berth'; this.detail = `${((e * 180) / Math.PI).toFixed(0)}\u00b0 to turn`;
        if (d < D.nearBy && e < D.square && sp < D.still && (!this.shift || (d < 0.6 && e < 0.06 && sp < 0.3))) { this.phase = 'dock'; this.slide = g.berth.off; this.ix = this.iy = 0; this.host.emit('info', 'Autodock'); }
        break;
      }
      case 'dock': {
        const g = this.goal; if (g.mode !== 'dock') break; const b = this.berth = g.berth;
        const real = (boat.x - b.x) * b.ox + (boat.y - b.y) * b.oy;
        if (real > 1.8 && this.host.isBerthOccupied?.(b)) {
          const alt = this.host.altBerth?.(b);
          if (alt) {
            const sx = alt.x + alt.ox * alt.off, sy = alt.y + alt.oy * alt.off;
            this.host.emit('info', 'Berth occupied \u2014 moving to open slip');
            if (Math.hypot(alt.x - b.x, alt.y - b.y) < 45 && alt.ox * b.ox + alt.oy * b.oy > 0.5 && !this.walled(boat.x, boat.y, sx, sy)) {
              g.berth = alt; g.x = alt.x; g.y = alt.y;
              this.berth = alt;
              this.hd = Math.abs(wrap(alt.h - boat.h)) < Math.PI / 2 ? alt.h : wrap(alt.h + Math.PI);
              this.shift = this.canopyShift(alt, this.hd);
              this.phase = 'align';
            } else {
              this.setGoal({ mode: 'dock', name: g.name, berth: alt, x: alt.x, y: alt.y });
            }
          } else {
            this.phase = 'align';
            this.status = 'Waiting for open berth';
            this.detail = 'Slip occupied';
          }
          break;
        }
        // Return to the requested tie-up position once the stern clears the posts.
        const shift = this.shift * clamp(this.slide / 4, 0, 1);
        const x = b.x + Math.sin(this.hd) * shift, y = b.y + Math.cos(this.hd) * shift;
        const side = Math.abs((boat.x - x) * b.oy - (boat.y - y) * b.ox);
        const D = this.feelDock(2, real, side);
        // The set-point slides toward the pier and waits if the hull lags or drifts out of line.
        if (side < 1.4 && Math.abs(real - this.slide) < 2.5) this.slide = Math.max(0, this.slide - (this.slide > D.ease ? D.fast : this.slide > 1.2 ? D.slow : Math.min(D.slow, HAND_DOCK.slow))); // the last metre is never faster than the hand-set touch speed
        this.pose(x + b.ox * this.slide, y + b.oy * this.slide, this.hd, 0.9, D); this.status = 'Docking'; this.detail = `${Math.max(0, real).toFixed(1)} m to go`;
        if (this.slide === 0 && Math.hypot(boat.x - b.x, boat.y - b.y) < 0.55 && Math.abs(wrap(this.hd - boat.h)) < 0.06) { this.host.secureLines(b); this.arrive(`Docked at ${g.name}`); }
        break;
      }
      case 'anchor-approach': {
        this.hd = this.intoWeather(); this.pose(this.goal.x, this.goal.y, this.hd, 1.2); this.status = 'Turning into the wind and current'; this.detail = '';
        if (this.tPhase > 5 && Math.hypot(this.goal.x - boat.x, this.goal.y - boat.y) < 4 && Math.abs(wrap(this.hd - boat.h)) < 0.15) {
          const depth = world.depth(boat.x, boat.y), chain = 5 * (depth + 1.5), room = Math.max(12, world.clearance(boat.x, boat.y) - 14), hz = Math.min(Math.sqrt(chain * chain - depth * depth), room), arm = this.bowArm;
          this.slide = hz; this.ax = boat.x + Math.sin(boat.h) * arm; this.ay = boat.y + Math.cos(boat.h) * arm; this.host.dropAnchor(depth, hz); this.phase = 'anchor-set'; this.tPhase = 0; this.ix = this.iy = 0; this.host.emit('info', `Anchor down in ${depth.toFixed(0)} m`);
        }
        break;
      }
      case 'anchor-set': {
        const arm = this.bowArm, back = Math.min(this.slide * 0.92, this.tPhase * 0.55) + arm;
        this.pose(this.ax - Math.sin(this.hd) * back, this.ay - Math.cos(this.hd) * back, this.hd, 0.8); this.status = 'Setting anchor'; this.detail = `${Math.max(0, back - arm).toFixed(0)} of ${this.slide.toFixed(0)} m scope`;
        if (this.tPhase * 0.55 > this.slide + 3) this.arrive(`Anchored at ${this.goal.name}`);
        break;
      }
      case 'hold': this.pose(this.goal.x, this.goal.y, this.intoWeather(), 1); this.status = 'Holding position'; this.detail = 'Too deep to anchor here'; break;
    }
    return this.controls;
  }

  private arrive(msg: string) { this.engaged = false; this.phase = 'idle'; this.controls = idle(); this.status = msg; this.detail = ''; this.path = null; this.driver = null; this.ribbon = []; this.goal = null; this.focus = null; this.host.emit('arrived', msg); }

  private intoWeather(): number {
    const e = this.host.env(), x = -e.cx * 900 - e.wx * 14, y = -e.cy * 900 - e.wy * 14; return Math.hypot(x, y) < 20 ? this.host.boat.h : Math.atan2(x, y);
  }

  // ---- cruising ------------------------------------------------------------------------------
  private cruise(sp: number) {
    const { boat, world } = this.host, path = this.path; if (!path) { this.phase = 'planning'; return; }
    [this.s, this.offset] = path.project(boat.x, boat.y, this.s);
    const [ex, ey] = this.routeEnd(), beside = this.brain !== null && path.length - this.s < this.hand && Math.hypot(ex - boat.x, ey - boat.y) > this.hand + 14;
    // Level with the end of the route but not at it: there may be a pier in between, so plan a way there instead of cutting across.
    if (beside && this.tPhase > 4) { this.tPhase = 0; this.request(boat.x, boat.y, null); }
    if (path.length - this.s < this.hand && !beside) {
      this.tPhase = 0; this.ix = this.iy = 0; this.ribbon = []; this.focus = null; const g = this.goal!;
      if (g.mode === 'dock') { this.hd = Math.abs(wrap(g.berth.h - boat.h)) < Math.PI / 2 ? g.berth.h : wrap(g.berth.h + Math.PI); this.shift = this.canopyShift(g.berth, this.hd); this.phase = 'align'; }
      else if (g.mode === 'anchor') this.phase = 'anchor-approach'; else { this.phase = 'hold'; this.host.emit('arrived', 'On station, holding position'); }
      return;
    }
    this.mindBridges(sp); const held = this.lying = this.waiting !== null && this.vmax(this.s) < 0.5; if (this.tPlan <= 0) { this.tPlan = 0.25; const t = clock.now(); this.localPlan(); spent.think += clock.now() - t; }
    const was = this.stuck; this.stuck = sp < 0.5 && !held ? this.stuck + 0.1 : 0; if (was < 15 && this.stuck >= 15) this.host.emit('recommend', 'Boat is waiting for a clear way ahead');
    // A wide side-step takes a while at low speed, so the learned driver only counts itself lost when it stops getting closer.
    const astray = Math.abs(this.offset - this.lastD), closing = this.brain !== null && astray < this.kept - 0.02; this.kept = astray; this.lost = astray > 60 && !closing ? this.lost + 0.1 : 0; if (this.brain && this.s > this.clearS + 300) { this.clearS = this.s; this.replans = 0; }
    // Nobody under way to wait for, and still no way on from out here beside the route: a new route from this very spot is the answer.
    if (this.stuck > (this.brain && !(this.focus && this.focus.spd > 0.3) && Math.abs(this.offset) > 12 ? 5 : 30) || this.lost > 12) {
      this.stuck = this.lost = 0; if (++this.replans > 4) { this.host.emit('takeover', 'The way ahead is blocked'); this.disengage(); return; }
      this.host.emit('info', 'Rerouting'); this.request(boat.x, boat.y, null);
    }
    // Follow the chosen trajectory with a speed-scaled lookahead, steering so the ground track (not the bow) goes there.
    const look = Math.max(14, this.pc.look * sp), d = this.lastD + (this.offset - this.lastD) * Math.exp(-look / (this.blend(sp) * (this.brain ? this.calm : 1))), [px, py, tx, ty] = path.at(Math.min(this.s + look, path.length)), e = this.host.env();
    let gx = px + ty * d - boat.x, gy = py - tx * d - boat.y; const L = Math.hypot(gx, gy) || 1; gx /= L; gy /= L;
    let vt = Math.min(this.vmax(this.s + sp * 0.8), this.cruiseKn * KN) * this.factor;
    // The route's speeds are for the route itself. Out on a side-step she may be nearer the shore, so the limit where she is, and where she is about to be, holds too.
    if (this.brain) { const b = PROFILES[this.profile].brake * Math.min(HAND_PACE.brake, this.pc.brake); for (const t of [0, 2, 4, 6]) { const lim = paceLimit(this.profile, world.clearance(boat.x + boat.vx * t, boat.y + boat.vy * t)) * KN; vt = Math.min(vt, Math.sqrt(lim * lim + 2 * b * sp * t)); } } this.target = vt;
    const wx = gx * vt - e.cx, wy = gy * vt - e.cy, hd = Math.hypot(wx, wy) > 0.3 ? Math.atan2(wx, wy) : boat.h, err = wrap(hd - boat.h);
    if (this.brain) {
      // Waiting is only safe while nothing is bearing down on the spot: if something is, get out of its way.
      if (this.evade(sp)) { this.still = null; this.braking = sp > 0.8 && this.blocked(sp); if (this.braking) this.controls.throttle = this.controls.throttle > 0 ? -0.6 : 0.4; return; }
      // Waiting for a clear way: hold this spot rather than drifting onto something. In a strong current she is still moving over the ground long after she has stopped in the water.
      if ((this.factor === 0 || held) && (sp < 0.8 || Math.hypot(boat.vx - e.cx, boat.vy - e.cy) < 1.2)) { this.still ??= [boat.x, boat.y, boat.h]; const [x, y, h] = this.still; if (Math.hypot(x - boat.x, y - boat.y) > 25) this.still = [boat.x, boat.y, boat.h]; if (held) this.sayBridge(); this.target = 0; const t = this.target; this.pose(x, y, h, 0.6); this.target = t; return; }
      if (this.still) { this.still = null; this.ix = this.iy = 0; }
    }
    // Passengers feel anything over about a metre a second squared. A swing onto a new line is no reason for that, so she eases off unless she means to stop.
    const ask = Math.hypot(wx, wy) * clamp(Math.cos(err) * 1.25 - 0.1, 0.05, 1), way = (boat.vx - e.cx) * Math.sin(boat.h) + (boat.vy - e.cy) * Math.cos(boat.h);
    this.drive(this.brain && this.factor > 0.4 && !this.boxed ? Math.max(ask, way - 1) : ask, err);
    // Independent of the planner: if the current motion would reach something solid before we could stop, stop.
    this.braking = sp > 0.8 && this.blocked(sp);
    if (this.braking) { this.controls.throttle = -0.6; this.status = 'Braking'; this.detail = 'Obstruction ahead'; return; }
    if (!this.focus && this.waiting) this.sayBridge(); else if (!this.focus) {
      const g = this.goal!, m = this.remaining, lim = zoneLimit(world.clearance(boat.x, boat.y));
      this.status = m < 250 ? (g.mode === 'dock' ? 'Approaching the dock' : 'Approaching anchorage') : lim < 40 ? 'Slow zone' : 'Following route'; this.detail = m < 250 ? g.name : lim < 40 ? `Limit ${lim} kn near shore` : '';
    }
  }
  private sayBridge() { const b = this.waiting; if (!b) return; /* a new route can come in between and forget it */ const t = b.wait; this.status = `Waiting for ${b.d.n}`; this.detail = b.state === 'opening' ? 'Opening now' : b.state === 'closing' ? 'It is coming down' : t === null ? 'Asking it to open' : `Opens in ${t < 90 ? `${Math.max(5, Math.round(t / 5) * 5)} s` : `${Math.round(t / 60)} min`}`; }
  private flee: { a: number; ahead: boolean; from: Vessel } | null = null; private fleeT = 0;
  /** A hard rule outside the network. While she waits, checks who would come too close if she stayed, and moves clear of them: bow first, or sideways and astern on the thrusters. */
  private evade(sp: number): boolean {
    const { boat, world, eyes } = this.host; if ((this.factor > 0 && !this.boxed && !this.lying) || sp > (this.flee ? 6 : 4)) { this.flee = null; return false; }
    this.fleeT -= 0.1;
    if (this.fleeT <= 0) {
      this.fleeT = 0.5; const near = eyes.list.filter((v) => !isSmall(v.kind) && Math.hypot(v.x - boat.x, v.y - boat.y) < v.len / 2 + 60 + v.spd * 45);
      // Room beyond what each vessel must be given; negative means too close. Once she is moving clear, she goes a little further than strictly needed.
      const extra = this.flee ? 14 : this.stuck > 10 ? 20 : 0, room = (v: Vessel) => (v.kind === 'ship' ? 45 : v.kind === 'whale' ? 40 : v.kind === 'ferry' || v.kind === 'swimmer' || v.kind === 'barge' ? 18 : 11) + extra;
      const ways = near.map((v) => { const w = new Float64Array(160); foresee(v, 1, 40, w, 0, this.turns.get(v.id)); return w; });
      const ownR = this.ownR, evadeClear = Math.max(7.5, ownR + 0.7), minDraft = this.draft + 0.7;
      const spare = (i: number, x: number, y: number, t: number) => { const v = near[i], w = ways[i], e = (t - 1) * 4, dx = x - w[e], dy = y - w[e + 1], sh = w[e + 2], ch = w[e + 3], past = Math.max(0, Math.abs(dx * sh + dy * ch) - v.len / 2); return Math.hypot(past, dx * ch - dy * sh) - v.beam / 2 - ownR - room(v); };
      let worst = 0, from: Vessel | null = null; for (let i = 0; i < near.length; i++) for (let t = 1; t <= 40; t += 2) { const q = spare(i, boat.x, boat.y, t); if (q < worst) { worst = q; from = near[i]; } }
      if (!from) this.flee = null; else {
        // Plays out one way of moving and rates it by the closest moment and by how much room there is over the whole time, so it still tells ways apart when she is already too close.
        const rate = (a: number, how: 'stay' | 'ahead' | 'aside'): number => {
          const ux = Math.sin(a), uy = Math.cos(a), turn = Math.abs(wrap(a - boat.h)); let x = boat.x, y = boat.y, v = Math.max(0, boat.vx * ux + boat.vy * uy), least = 0, sum = 0;
          for (let t = 1; t <= 40; t++) {
            v = how === 'stay' ? 0 : how === 'ahead' ? (t > turn / 0.2 ? Math.min(4, v + 0.6) : v * 0.8) : Math.min(1.1, v + 0.15);
            if (v) { const nx = x + ux * v, ny = y + uy * v; if (this.rockDist(nx, ny, world.structDist(nx, ny, Math.max(9, evadeClear + 1.5))) < evadeClear || world.depth(nx, ny) < minDraft) { if (Math.hypot(nx - boat.x, ny - boat.y) < 10 + v * v) return -Infinity; v = 0; } else { x = nx; y = ny; } }
            let q = 0; for (let i = 0; i < near.length; i++) { const g = spare(i, x, y, t), touch = g + room(near[i]); q = Math.min(q, touch < 4 ? g * 2 - 10 : g); } q *= 1 - t / 80; least = Math.min(least, q); sum += q;
          }
          return least + sum / 20;
        };
        let best = rate(boat.h, 'stay') + 2, pick: { a: number; ahead: boolean; from: Vessel } | null = null;
        for (let j = 0; j < 24; j++) for (const ahead of [true, false]) {
          const a = (j * Math.PI) / 12, score = rate(a, ahead ? 'ahead' : 'aside') - (ahead ? Math.abs(wrap(a - boat.h)) * 0.6 : 1) + (this.flee && this.flee.ahead === ahead && Math.abs(wrap(this.flee.a - a)) < 0.3 ? 4 : 0);
          if (score > best) { best = score; pick = { a, ahead, from }; }
        }
        this.flee = pick;
      }
    }
    const f = this.flee; if (!f) return false; this.ix = this.iy = 0;
    if (f.ahead) { const err = wrap(f.a - boat.h); this.drive(4 * clamp(Math.cos(err) * 1.5 - 0.5, 0, 1), err); this.target = 4; } else this.pose(boat.x + Math.sin(f.a) * 12, boat.y + Math.cos(f.a) * 12, boat.h, 1.2);
    this.focus = f.from; this.status = `Moving clear of ${f.from.name || label(f.from)}`; this.detail = `${Math.hypot(f.from.x - boat.x, f.from.y - boat.y).toFixed(0)} m away`; return true;
  }
  private blocked(sp: number): boolean {
    const { boat, world } = this.host, halfLen = this.len / 2, halfBeam = this.beam / 2, minDepth = this.draft + 0.2, lim = Math.max(8, halfBeam + 6), ux = boat.vx / sp, uy = boat.vy / sp, stop = (sp * sp) / 1.8 + halfLen + 2;
    for (let d = halfLen; d <= stop; d += 3) { const x = boat.x + ux * d, y = boat.y + uy * d; if (this.rockDist(x, y, world.structDist(x, y, lim)) < halfBeam + 0.4 || world.depth(x, y) < minDepth) return true; }
    return false;
  }
  private blend(sp: number) { return Math.max(26, sp * this.pc.blend); }
  /** How gently she moves over to a side-step: 1 is as quickly as she steers best, more is a longer, flatter curve for when there is time. */
  private calm = 1; private meet = 99;

  private drive(want: number, err: number) {
    const { boat } = this.host, sc = boatScales(this.spec), e = this.host.env(), sh = Math.sin(boat.h), ch = Math.cos(boat.h), rx = boat.vx - e.cx, ry = boat.vy - e.cy, u = rx * sh + ry * ch;
    const [wX0] = windForce((e.wx - boat.vx) * sh + (e.wy - boat.vy) * ch, 0), wX = wX0 * sc.windScale, c = this.controls;
    c.throttle = clamp((surgeDrag(want) * sc.surgeScale - wX + (want - u) * 9000 * (sc.mass / MASS)) / sc.fMax, -0.6, 1);
    const rWant = clamp(err * this.pc.steer, -0.32, 0.32), N = yawDrag(rWant, u) * sc.inertiaScale + sc.inertia * (rWant - boat.r) * 2.2, auth = sc.rudderK * u * Math.abs(u);
    c.rudder = Math.abs(auth) > 400 ? clamp(N / auth, -1, 1) : 0; c.yaw = clamp((N - c.rudder * auth) / sc.yawMax, -1, 1); c.sway = 0;
    // Slow enough for the side thrusters to bite: use them to stop wind and current setting her sideways.
    if (this.brain && Math.abs(u) < 4.5 && Math.abs(err) < 1.2) { const v = rx * ch - ry * sh, wv = want * Math.sin(err), [, wY0] = windForce(0, (e.wx - boat.vx) * ch - (e.wy - boat.vy) * sh), wY = wY0 * sc.windScale; c.sway = clamp((swayDrag(wv, u) * sc.lenScale - wY + sc.mass * (wv - v) * this.pc.crab) / sc.swayMax, -1, 1) * clamp((4.5 - Math.abs(u)) / 1.5, 0, 1); }
  }

  // ---- what the learned model sees and does --------------------------------------------------------
  private feelPace(): Pace {
    const B = this.brain; if (!B) return HAND_PACE; const { boat, world } = this.host, e = this.host.env(), x = this.pin, sh = Math.sin(boat.h), ch = Math.cos(boat.h), p = this.path;
    x[0] = Math.hypot(boat.vx, boat.vy) / 14; x[1] = (this.cruiseKn * KN) / 14; x[2] = (e.cx * sh + e.cy * ch) / 1.5; x[3] = Math.abs(e.cx * ch - e.cy * sh) / 1.5; x[4] = (e.wx * sh + e.wy * ch) / 12; x[5] = Math.abs(e.wx * ch - e.wy * sh) / 12;
    x[6] = world.clearance(boat.x, boat.y) / 250; x[7] = p && p.length > 60 ? Math.min(1.5, p.curvature(clamp(this.s + 40, 15, p.length - 15)) * 60) : 0; return B.pace(x);
  }
  private feelDock(stage: 0 | 1 | 2, dist: number, side: number, b = this.berth, turn = Math.abs(wrap(this.hd - this.host.boat.h))): DockSet {
    const B = this.brain; if (!B || !b) return HAND_DOCK; const { boat } = this.host, e = this.host.env(), x = this.din;
    x[0] = x[1] = x[2] = 0; x[stage] = 1; x[3] = dist / 20; x[4] = side / 2; x[5] = Math.min(1.5, turn); x[6] = Math.hypot(boat.vx, boat.vy); x[7] = e.cx * b.ox + e.cy * b.oy; x[8] = Math.abs(e.cx * b.oy - e.cy * b.ox);
    x[9] = (e.wx * b.ox + e.wy * b.oy) / 12; x[10] = Math.abs(e.wx * b.oy - e.wy * b.ox) / 12; return B.dock(x);
  }

  /** How near a whale she may choose to go: no closer than the hundred yards the law asks for, or than she already is when one comes up inside it. Kept waiting by one in a narrow place, she may creep by a little nearer. */
  private whaleRoom(v: Vessel): number { const { boat } = this.host, s = Math.sin(v.h), c = Math.cos(v.h), dx = boat.x - v.x, dy = boat.y - v.y, past = Math.max(0, Math.abs(dx * s + dy * c) - v.len / 2); return clamp(Math.hypot(past, dx * c - dy * s) - v.beam / 2 - this.ownR - 6, 20, 88 - 35 * clamp((this.slow - 12) / 20, 0, 1)); }
  /** Charted rocks, wrecks and buoys within 700 m of where she last looked, which structures and depth alone do not show. */
  private rocks: RockBook | null = null; private rockX = 0; private rockY = 0;
  private findRocks() { const { boat, world } = this.host; this.rocks = rockBook(world); this.rockX = boat.x; this.rockY = boat.y; }
  private rockDist(x: number, y: number, m: number): number {
    const l = this.rocks && (m <= ROCK_REACH ? this.rocks.by.get(rockKey(x, y)) : this.rocks.all); if (!l) return m;
    for (let i = 0; i < l.length; i++) { const q = l[i]; if (Math.abs(q.x - this.rockX) < 700 && Math.abs(q.y - this.rockY) < 700) { const d = Math.hypot(q.x - x, q.y - y) - q.r; if (d < m) m = d; } } return m;
  }
  /** What the judge saw of each candidate at the last decision, JUDGE.length numbers each. */
  readonly feats = new Float32Array(NC * NF); private roll = new Float64Array(N_ROLL * 7); private helm = new Float64Array(N_ROLL * 5); private span = new Int16Array(MAX_OBS * 2); private ob = new Float64Array(MAX_OBS * N_ROLL * 4); private still: [number, number, number] | null = null; private kept = 0; private hand = HAND_DOCK.handOver; private endV = HAND_DOCK.endSpeed; private clearS = 0; private slow = 0; private nudge = 0; private turned = 0; private doubt = 0; private boxed = false; private away = 0;
  /** How fast each vessel in view has been turning over the last few seconds. Most turn a little at a time, a second on the wheel and two off it, so the turn at any one moment says little about where they will be. */
  private turns = new Map<number, number>();
  private watchTurns() {
    const was = this.turns, now = new Map<number, number>(); for (const v of this.host.eyes.list) { const r = v.turn ?? 0, q = was.get(v.id); now.set(v.id, q === undefined ? r / 3 : q + (r - q) * STEADY); } this.turns = now;
  }
  private way = new Float64Array(N_ROLL * ROLL); private who = new Float64Array(MAX_OBS * WHO); private ground = { worst: 0, first: 99, room: 0, shore: 0 };
  /** Goes along one way ahead and looks at what is charted beside it. Leaves the points in the decision and what it found in `ground`. */
  private shoreside(at: number, K: number, d: number, behind: boolean, midClear: number, endOff: number, endClear: number, endCheck: number, draft: number) {
    const { world } = this.host, R = this.roll, way = this.way, xy = this.decision.xy, G = this.ground, out = Math.abs(d) > Math.abs(this.offset) || (!behind && Math.abs(d) > 10); let worst = 0, first = 99, room = 0, shore = 0;
    for (let k = 0; k < K; k++) {
      const q = k * 7, off = way[k * ROLL], lag = way[k * ROLL + 1], on = R[q] - this.s, px = R[q + 2], py = R[q + 3], x = px + R[q + 5] * off - R[q + 4] * lag, y = py - R[q + 4] * off - R[q + 5] * lag; xy[at + 2 * k] = x; xy[at + 2 * k + 1] = y;
      const cl = world.clearance(x, y);
      if (cl < 12 && on > 3) { const t = (k + 1) * DT_ROLL, r = this.rockDist(x, y, world.structDist(x, y, Math.max(9, midClear + 5.6))), dep = world.depth(x, y); let ends = false;
        // Close in, the bow and stern have to clear it too, not just the middle of the boat.
        if (r < endCheck) { const psi = way[k * ROLL + 2], c1 = Math.cos(psi) * endOff, s1 = Math.sin(psi) * endOff, bx = R[q + 4] * c1 + R[q + 5] * s1, by = R[q + 5] * c1 - R[q + 4] * s1; ends = this.rockDist(x + bx, y + by, world.structDist(x + bx, y + by, Math.max(4, endClear + 1.6))) < endClear || this.rockDist(x - bx, y - by, world.structDist(x - bx, y - by, Math.max(4, endClear + 1.6))) < endClear; }
        // Off the planned route the prediction is a few metres out, so ask for more room there.
        if (r < midClear + clamp((Math.abs(off) - 6) * 0.25, 0, midClear) || ends || dep < draft + 0.35) { worst += 400 * (1 - t / 60); first = 0; } else room += Math.max(0, 7 - r); }
      if (out && Math.abs(off) > 10 && R[q + 6] < Math.abs(off) && this.walled(px, py, x, y)) { worst += 300 * (1 - ((k + 1) * DT_ROLL) / 90); first = 0; }
      if (d && cl < 45) shore += 45 - cl;
    }
    G.worst = worst; G.first = first; G.room = room; G.shore = shore;
  }
  /** The learned local planner: rolls every side-step and speed 45 s ahead, throws out those that would hit something, and lets the brain pick from the rest. */
  private think(B: Brain) {
    this.pc = this.feelPace();
    const { boat, world, eyes } = this.host, sc = boatScales(this.spec), ownR = this.ownR, custom = !!this.spec && this.spec.id !== 'yacht', halfBeam = this.beam / 2, draft = this.draft, endOff = custom ? this.len / 2 - halfBeam * 0.7 : 4.85, endClear = custom ? halfBeam + 0.4 : 2.4, midClear = custom ? halfBeam + 1.4 : 3.4, endCheck = custom ? Math.max(8, halfBeam + 6) : 8;
    const path = this.path!, P = PROFILES[this.profile], sp = Math.hypot(boat.vx, boat.vy), cruise = this.cruiseKn * KN, D = this.decision, F = this.feats, R = this.roll, ob = this.ob, len = this.blend(sp), xy = D.xy;
    this.findRocks(); const swift = Math.max(sp, cruise);
    const reachOf = (v: Vessel, gap: number) => v.len / 2 + Math.max(1.5 * gap + v.beam / 2 + ownR, v.spd > 0.8 ? 40 + v.spd * 9 : 0), gapOf = (k: Vessel['kind']) => (k === 'log' || k === 'pot' || k === 'mark' ? 14 : k === 'container' ? 18 : k === 'swimmer' ? 45 : k === 'dredger' ? 38 : k === 'moored' || k === 'kayak' ? 24 : k === 'whale' ? 125 : k === 'ship' ? P.gap * 3.1 : P.gap * 1.7); // wider than the hand-written rules ask for, since these predictions are close enough to be trusted
    const obs: Vessel[] = []; for (const v of eyes.list) { const far = Math.hypot(v.x - boat.x, v.y - boat.y); if (obs.length < MAX_OBS && far < (isSmall(v.kind) ? 320 : 1000) + v.len / 2 && far < reachOf(v, gapOf(v.kind)) + 175 + (swift + v.spd) * 46) obs.push(v); }
    const span = this.span, M = this.helm; this.slow = sp < 0.35 * Math.min(this.vmax(this.s), cruise) && this.factor < 1 ? this.slow + 0.25 : Math.max(0, this.slow - 0.5); const tired = clamp((this.slow - 6) / 25, 0, 1.5);
    this.watchTurns(); obs.forEach((o, i) => foresee(o, DT_ROLL, N_ROLL, ob, i * N_ROLL * 4, this.turns.get(o.id)));
    const who = this.who; obs.forEach((v2, i) => { const k = v2.kind, gap = gapOf(k), small = isSmall(k); who.set([v2.len / 2, gap, reachOf(v2, gap), small ? 4 : k === 'swimmer' ? 18 : k === 'whale' ? this.whaleRoom(v2) : k === 'ship' ? 40 : 11, v2.beam / 2 + ownR, v2.spd, v2.beam, small ? 1 : k === 'ship' ? 2 : k === 'jetski' ? 3 : 0], i * WHO); });
    let threat: Vessel | null = null, tSep = Infinity, far1 = 1, c = 0, anyClear = false, mine = false, meet = 99; F.fill(0);
    // Whoever she would meet soon, at the last look, gets a prompt move out of the way. With time in hand she goes over in one long easy curve, and home again the same way.
    this.calm = this.meet < HASTE ? 1 : Math.min(EASY, this.calm + 0.2); const calm = this.calm;
    // How she is moving relative to the route now: heading and ground track.
    const [, , tx0, ty0] = path.at(this.s), lane = Math.atan2(tx0, ty0), psi0 = wrap(boat.h - lane), chi0 = sp > 0.7 ? wrap(Math.atan2(boat.vx, boat.vy) - lane) : psi0;
    // Side-steps close up as the route runs out, so she arrives at the end of it and not beside it.
    const [rx, ry] = path.at(this.s), behind = Math.abs(this.offset) > 10 && this.walled(rx, ry, boat.x, boat.y); // already on the far side of something from her route
    const widest = Math.max(0, (path.length - this.s - 30) * 0.4);
    for (const f of PACES) {
      // Speed and distance along the route depend only on the speed choice, so all side-steps share them.
      let s = this.s, v = sp, K = 0, ask = 0;
      for (let k = 0; k < N_ROLL; k++) {
        const want = Math.min(this.vmax(s), cruise) * f; if (!k) ask = Math.abs(want - v); v += clamp(want - v, -P.brake * 1.6 * DT_ROLL, 1.2 * DT_ROLL); s += v * DT_ROLL;
        const [px, py, tx, ty] = path.at(Math.min(s, path.length)), q = k * 7; R[q] = s; R[q + 1] = v; R[q + 2] = px; R[q + 3] = py; R[q + 4] = tx; R[q + 5] = ty; R[q + 6] = world.clearance(px, py); K++;
        const u = Math.max(v, 0.3), look = Math.max(14, this.pc.look * u), h = k * 5; M[h] = look; M[h + 1] = Math.exp(-look / (Math.max(26, u * this.pc.blend) * calm)); M[h + 2] = (sc.rudderK * u * u + sc.yawMax * clamp(1.4 - u / 4, 0, 1)) / sc.inertia; M[h + 3] = 1 - Math.exp((-(800 + 1500 * u) * sc.lenScale / sc.mass) * 0.5); M[h + 4] = 1 - Math.exp(-(2.2 + (60_000 + 12_000 * u) * sc.inertiaScale / sc.inertia) * 0.5); if (s >= path.length) break;
      }
      // Which steps of this speed choice could bring each vessel near any side-step.
      for (let i = 0; i < obs.length; i++) { const L = who[i * WHO + 2] + 175, r2 = L * L; let a = K, b = -1; for (let k = 0, e = i * N_ROLL * 4; k < K; k++, e += 4) { const dx = R[k * 7 + 2] - ob[e], dy = R[k * 7 + 3] - ob[e + 1]; if (dx * dx + dy * dy < r2) { if (k < a) a = k; b = k; } } span[2 * i] = a; span[2 * i + 1] = b; }
      const gone = s - this.s; if (f === 1) far1 = Math.max(1, gone);
      for (const side of OFFSETS) {
        const d = clamp(side, -widest, widest), o = c * NF, at = c * N_ROLL * 2, same = !d || Math.abs(d - this.lastD) < 1;
        rollHull(this.way, R, M, K, d, this.offset, psi0, chi0, boat.r, this.pc.steer, sc.inertiaScale, sc.inertia);
        this.shoreside(at, K, d, behind, midClear, endOff, endClear, endCheck, draft); let { worst, first } = this.ground; const { room, shore } = this.ground;
        let near = 0, sum = 0, bow = 0, soon = 0, close = 0, over = 0, mov = 0, tight = 0, log = 0, ship = 0;
        for (let i = 0; i < obs.length; i++) {
          const kb = span[2 * i + 1]; if (kb < 0) continue; const w = i * WHO, gap = who[w + 1], sort = who[w + 7];
          // A jet ski is never where its course says for long: past the first few seconds that is a guess, and no reason to swing about now.
          passBy(xy, at, ob, i * N_ROLL * 4, span[2 * i], sort === 3 ? Math.min(kb, SKI_AHEAD) : kb, who[w + 2], who[w], who[w + 4], who[w + 3], gap, f === 0 ? 60 : 240, who[w + 5], who[w + 6], DT_ROLL); const n1 = met.near, least = met.least;
          if (f === 1 && same && met.gapAt < meet) meet = met.gapAt; if (f === 1 && !d && met.tight < 1e9 && met.tight - gap < tSep) { tSep = met.tight - gap; threat = obs[i]; } worst += met.worst; if (met.first < first) first = met.first; if (met.bow) bow = 1;
          sum += n1; if (n1 > near) { const v2 = obs[i]; near = n1; soon = 1 - met.nearAt / 45; const dx = v2.x - boat.x, dy = v2.y - boat.y;
            close = clamp(((boat.vx * f - v2.vx) * dx + (boat.vy * f - v2.vy) * dy) / Math.max(1, Math.hypot(dx, dy)) / 15, -2, 2); over = v2.vx * boat.vx + v2.vy * boat.vy > 0.7 * v2.spd * sp && v2.spd > 0.8 ? 1 : 0; mov = v2.spd > 0.8 ? 1 : 0; }
          if (sort === 1) log = Math.max(log, 1 - least / 30); else { tight = Math.max(tight, Math.min(1.2, 1 - least / (1.5 * gap))); if (sort === 2) ship = Math.max(ship, Math.min(1.2, 1 - least / 110)); }
        }
        F[o] = 1 - f; F[o + 1] = Math.abs(d) / 100; F[o + 2] = Math.abs(d - this.lastD) / 100; F[o + 3] = f !== this.factor ? 1 : 0; F[o + 4] = room / 10; F[o + 5] = shore / 100; F[o + 6] = near; F[o + 7] = bow;
        F[o + 8] = threat && d < -5 && Math.abs(wrap(threat.h - boat.h)) > 2.5 ? 1 : 0; F[o + 9] = Math.min(3, sum); F[o + 10] = tight; F[o + 11] = log; F[o + 12] = ship;
        F[o + 13] = near * soon; F[o + 14] = near * close; F[o + 15] = near * over; F[o + 16] = 1 - gone / far1; F[o + 17] = Math.min(1.5, ask / 8); F[o + 18] = Math.min(3, Math.abs(d - this.offset) / len); F[o + 19] = d / 100; F[o + 20] = ((1 - f) * cruise) / 14; F[o + 21] = near * mov; F[o + 22] = (1 - f) * tired;
        const stop = (sp * sp) / (2 * P.brake * this.pc.brake) + len;
        F[o + 23] = f * clamp(1 - eyes.shoreAhead / stop, 0, 1);
        F[o + 24] = F[o + 4] * halfBeam / 3;
        F[o + 25] = f * clamp(1 - eyes.sight / 900, 0, 1);
        D.offset[c] = d; D.factor[c] = f; D.len[c] = K;
        // What is under way far off seldom ends up exactly where it is expected. If her own way ahead only meets it a good while from now, she keeps on until that has held true for a moment.
        if (worst && first > SURE && f === this.factor && Math.abs(d - this.lastD) < 1) { this.doubt += 0.25; if (this.doubt < 2) worst = 0; mine = true; }
        D.blocked[c] = worst > 0 ? 1 : 0; D.score[c] = B.score(F, o) + worst; if (!worst) anyClear = true; c++;
      }
    }
    this.meet = meet; if (!mine) this.doubt = 0;
    // Once the route itself is clear again she is drawn back to it, more strongly the longer she has been away.
    this.away = !threat && Math.abs(this.lastD) > 5 ? this.away + 0.25 : 0; const home = clamp((this.away - 4) / 4, 0, 6); if (home) for (let i = 0; i < c; i++) D.score[i] += (home * Math.abs(D.offset[i])) / 25;
    // Debris and boats at anchor will still be there however long she waits, so stopping for one is only ever for a moment.
    this.nudge = threat && threat.spd < 0.3 && this.slow > 6 ? 20 : Math.max(0, this.nudge - 0.25); if (this.nudge && !(threat && threat.spd > 0.3)) for (let i = 0; i < c; i++) if (D.factor[i] === 0) D.score[i] += 25;
    // Having just swung one way, she does not swing back or further for a small gain: it takes a better reason, less so as the seconds pass.
    this.turned = Math.max(0, this.turned - 0.25); if (this.turned) { const keen = this.turned / SETTLE, lean = this.lastD - this.offset; for (let i = 0; i < c; i++) { const go = D.offset[i] - this.offset; if (Math.abs(D.offset[i] - this.lastD) > 6) D.score[i] += keen * (KEEN + (Math.abs(lean) > 6 && go * lean < 0 ? 4 : 0)); } }
    // Hard rule, outside the network: a trajectory that hits something is out while any clear one exists. If none is clear, the hand-written cost decides.
    let best = -1; const cost = (i: number) => { if (anyClear) return D.blocked[i] ? Infinity : D.score[i]; const o = i * NF; return D.score[i] - B.score(F, o) + F[o] * 9 + F[o + 1] * 2.8 + F[o + 2] * 2 + F[o + 6] * 16 + F[o + 7] * 6; };
    let bc = Infinity; for (let i = 0; i < c; i++) { const q = cost(i); if (q < bc) { bc = q; best = i; } }
    // Something only a little better is not worth changing her mind for.
    if (anyClear && best >= 0) for (let i = 0; i < c; i++) if (D.factor[i] === this.factor && Math.abs(D.offset[i] - this.lastD) < 1 && cost(i) < bc + KEEP) { best = i; bc = cost(i); break; } if (best < 0) best = NC - OFFSETS.length;
    this.boxed = !anyClear; if (this.tryOut >= 0 && !D.blocked[this.tryOut]) best = this.tryOut;
    const bd = D.offset[best], bf = PACES[(best / OFFSETS.length) | 0]; let all = 0, same = 0; for (let i = 0; i < c; i++) if (!anyClear || !D.blocked[i]) { const e = Math.exp(bc - cost(i)); all += e; if (D.factor[i] === D.factor[best] && Math.abs(D.offset[i] - bd) <= 15) same += e; }
    D.id++; D.learned = true; D.n = c; D.chosen = best; D.confidence = all > 0 ? same / all : 0;
    let shadow: number | null = null;
    if (this.shadow && anyClear) {
      let low = Infinity;
      for (let i = 0; i < c; i++) {
        if (D.blocked[i]) continue;
        const score = this.shadow.score(F, i * NF) + home * Math.abs(D.offset[i]) / 25;
        if (score < low) { low = score; shadow = i; }
      }
    }
    this.recent.push({ id: D.id, x: boat.x, y: boat.y, speed: sp, offset: bd, factor: bf,
      confidence: D.confidence, chosen: best, shadow, features: F.slice(best * NF, (best + 1) * NF) });
    if (this.recent.length > 40) this.recent.shift();
    if (Math.abs(bd - this.lastD) > 6) this.turned = SETTLE; this.lastD = bd; this.factor = bf; this.ribbon = [boat.x, boat.y]; this.ribbonSpeed = [sp]; let v = sp, s = this.s;
    for (let k = 0; k < D.len[best]; k++) { const i = (best * N_ROLL + k) * 2, want = Math.min(this.vmax(s), cruise) * bf; v += clamp(want - v, -P.brake * 1.6 * DT_ROLL, 1.2 * DT_ROLL); s += v * DT_ROLL; this.ribbon.push(xy[i], xy[i + 1]); this.ribbonSpeed.push(v); }
    this.tell(threat, bd, bf);
  }

  /** Picks the way ahead: the learned planner when there is a brain, otherwise the hand-written one below. */
  private localPlan() {
    if (this.brain) { this.think(this.brain); return; } this.pc = HAND_PACE;
    // Samples side-steps and speeds along the route, simulates each 45 s ahead, and keeps the cheapest.
    const { boat, world, eyes } = this.host, ownR = this.ownR, midClear = !this.spec || this.spec.id === 'yacht' ? 3.4 : this.beam / 2 + 1.4, draft = this.draft, path = this.path!, P = PROFILES[this.profile], sp = Math.hypot(boat.vx, boat.vy), cruise = this.cruiseKn * KN;
    this.findRocks();
    const obs = eyes.list.filter((v) => { const d = Math.hypot(v.x - boat.x, v.y - boat.y); return d < (isSmall(v.kind) ? 320 : 1000) + v.len / 2; });
    const widest = Math.max(0, (path.length - this.s - 30) * 0.4);
    let best = Infinity, bd = 0, bf = 0, bPts: number[] = [], bV: number[] = [], threat: Vessel | null = null, tSep = Infinity;
    for (const f of FACTORS) for (const side of OFFSETS) {
      const d = clamp(side, -widest, widest);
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
          const room = this.rockDist(x, y, world.structDist(x, y, Math.max(9, midClear + 5.6))), dep = world.depth(x, y);
          if (room < midClear || dep < draft + 0.35) { cost += 400 * (1 - t / 60); bad = true; } else cost += Math.max(0, 7 - room) * 0.5;
        }
        // A side-step only counts if it stays on the route's side of every wall.
        if (Math.abs(off) > 10 && Math.abs(d) > Math.abs(this.offset) && world.clearance(px, py) < Math.abs(off) && this.walled(px, py, x, y)) { cost += 300 * (1 - t / 90); bad = true; }
        if (d && c < 45) cost += (45 - c) * 0.02;
        for (const o of obs) {
          const ox = o.x + o.vx * t, oy = o.y + o.vy * t, dx = x - ox, dy = y - oy, rough = Math.hypot(dx, dy); if (rough > o.len / 2 + 180) continue;
          const hx = Math.sin(o.h), hy = Math.cos(o.h), H = o.len / 2, sep = segDist(x, y, ox - hx * H, oy - hy * H, ox + hx * H, oy + hy * H) - o.beam / 2 - ownR;
          const small = isSmall(o.kind), gap = small ? 14 : o.kind === 'swimmer' ? 45 : o.kind === 'moored' || o.kind === 'kayak' ? 24 : o.kind === 'whale' ? 91 : o.kind === 'ship' ? P.gap * 2.4 : P.gap * 1.3, hard = small ? 4 : o.kind === 'swimmer' ? 18 : 11;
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
    this.lastD = bd; this.factor = bf; this.ribbon = [boat.x, boat.y, ...bPts]; this.ribbonSpeed = [sp, ...bV]; const D = this.decision;
    D.id++; D.learned = false; D.n = 1; D.chosen = 0; D.offset[0] = bd; D.factor[0] = bf; D.score[0] = best; D.blocked[0] = 0; D.confidence = 0; D.xy.set(bPts); D.len[0] = bV.length; this.tell(threat, bd, bf);
  }
  private tell(threat: Vessel | null, bd: number, bf: number) {
    const { boat } = this.host; this.focus = threat; if (!threat) return;
    const n = threat.name || label(threat), dist = Math.hypot(threat.x - boat.x, threat.y - boat.y);
    this.status = bf === 0 ? `Stopping for ${n}` : bf < 0.8 ? `Yielding to ${n}` : Math.abs(bd) > 5 ? `Moving around ${n}` : `Watching ${n}`; this.detail = `${dist.toFixed(0)} m away`;
  }

  // ---- low-speed pose control (docking, anchoring, station keeping) ------------------------------
  private pose(x: number, y: number, h: number, vCap: number, D: DockSet = HAND_DOCK) {
    vCap *= D.cap;
    const { boat } = this.host, sc = boatScales(this.spec), e = this.host.env(), c = this.controls, sh = Math.sin(boat.h), ch = Math.cos(boat.h), ex = x - boat.x, ey = y - boat.y, d = Math.hypot(ex, ey);
    if (d < 6) { this.ix = clamp(this.ix + ex * 0.1, -20, 20); this.iy = clamp(this.iy + ey * 0.1, -20, 20); }
    const k = d ? Math.min(D.reach * d, vCap) / d : 0, vx = ex * k, vy = ey * k; // wanted ground velocity
    const wu = (vx - e.cx) * sh + (vy - e.cy) * ch, wv = (vx - e.cx) * ch - (vy - e.cy) * sh; // the water-relative speed that needs
    const du = (vx - boat.vx) * sh + (vy - boat.vy) * ch, dv = (vx - boat.vx) * ch - (vy - boat.vy) * sh, iu = this.ix * sh + this.iy * ch, iv = this.ix * ch - this.iy * sh;
    const ax = e.wx - boat.vx, ay = e.wy - boat.vy, [wX0, wY0] = windForce(ax * sh + ay * ch, ax * ch - ay * sh), wX = wX0 * sc.windScale, wY = wY0 * sc.windScale;
    c.throttle = clamp((surgeDrag(wu) * sc.surgeScale - wX + sc.mass * du * D.damp + iu * D.trim * (sc.mass / MASS)) / sc.fMax, -0.5, 0.5);
    c.sway = clamp((swayDrag(wv, wu) * sc.lenScale - wY + sc.mass * dv * D.damp + iv * D.trim * (sc.mass / MASS)) / sc.swayMax, -1, 1);
    const rw = clamp(wrap(h - boat.h) * D.turn, -D.turnCap, D.turnCap); c.rudder = 0; c.yaw = clamp((yawDrag(rw, wu) * sc.inertiaScale + sc.inertia * (rw - boat.r) * 1.6) / sc.yawMax, -1, 1);
    this.target = Math.hypot(vx, vy);
  }
}

export const hullPoints = (b: { x: number; y: number; h: number }, spec?: BoatSpec): [number, number][] => {
  const len = spec && spec.id !== 'yacht' ? spec.length : BOAT.length;
  const beam = spec && spec.id !== 'yacht' ? spec.beam : BOAT.beam;
  return [-1, -0.5, 0, 0.5, 1].map((k) => { const l = k * (len / 2 - beam * 0.35); return [b.x + Math.sin(b.h) * l, b.y + Math.cos(b.h) * l]; });
};
