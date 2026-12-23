// Where the driver practises: short, hard situations set up on the real bay, a score for how each went, and the
// evolution-strategy step that turns scores into better weights. No DOM: tools/train.ts runs it in Node to make the
// shipped weights, and practice.worker.ts runs the same code on the player's own machine.
import { World, clamp, wrap } from './world.ts';
import { Planner } from './planner.ts';
import { DT, Sim } from './sim.ts';
import { KN, PROFILES, zoneLimit } from './autopilot.ts';
import type { ProfileName } from './autopilot.ts';
import { findBerths } from './berths.ts';
import type { Berth } from './berths.ts';
import { rng } from './traffic.ts';
import type { Kind, Vessel } from './traffic.ts';
import { HEADS, SIZE, awaken, stepSizes } from './brain.ts';
import type { Brain } from './brain.ts';

/** `sail` is under way among other vessels (trains the judge and pace heads); `berth` is leaving and docking (the dock head). */
export type Group = 'sail' | 'berth';
export type Kind2 = 'crossing' | 'head-on' | 'overtaking' | 'busy' | 'debris' | 'harbour' | 'dock' | 'undock';
/** What happened in one practice run. */
export interface Outcome {
  kind: Kind2; profile: ProfileName; /** Overall cost, lower is better. */ cost: number; ok: boolean; time: number; collisions: number; groundings: number; takeovers: number;
  /** Vessels passed too close for comfort (see NEAR_MISS). */ nearMisses: number; /** Closest pass to any vessel, metres. */ minSep: number; /** Seconds inside the preferred gap, weighted by how far inside. */ crowding: number;
  /** Seconds spent close across a moving vessel's bow. */ bow: number; /** Root-mean-square jerk (m/s3) and yaw rate (rad/s). */ jerk: number; yaw: number; /** Seconds over the posted limit. */ speeding: number;
  /** Seconds lining up and sliding in, and speed at the pier (m/s). NaN when not a docking. */ dockTime: number; touch: number;
}
/** Hull-to-hull distance that counts as a near miss, metres. */
export const NEAR_MISS: Record<Kind, number> = { log: 2, moored: 6, kayak: 12, sailboat: 10, powerboat: 10, ferry: 20, ship: 40, whale: 45 };
const SIZE_OF: Partial<Record<Kind, [number, number, number]>> = { ferry: [40, 11, 14], ship: [290, 40, 5.5], sailboat: [11, 3.4, 2.8], powerboat: [9, 3, 8], kayak: [4.5, 0.8, 1.2], whale: [13, 3.5, 1.1], log: [5, 0.8, 0] };
const NAMES: ProfileName[] = ['Drift', 'Chill', 'Standard', 'Hurry'], ROUTES = 56;

/** Watches a sim and keeps score. Used on practice runs and on full trips alike. */
export class Referee {
  private sim: Sim; private n = 0; private u0 = NaN; private a0 = NaN; private j2 = 0; private nj = 0; private y2 = 0; private ny = 0; private seen = new Map<number, number>();
  crowding = 0; bow = 0; speeding = 0; minSep = Infinity; dockTime = 0; touch = NaN; private last = 0; private c0: number; private g0: number;
  constructor(sim: Sim) { this.sim = sim; this.c0 = sim.stats.collisions; this.g0 = sim.stats.groundings; }
  /** Call after every sim step. */
  tick() {
    const { sim } = this, b = sim.boat, ph = sim.ap.phase, sp = Math.hypot(b.vx, b.vy); if (sim.ap.engaged && (ph === 'align' || ph === 'dock')) this.dockTime += DT; if (sim.moored) { if (Number.isNaN(this.touch)) this.touch = this.last; } else this.last = sp;
    if (this.n++ % 6) return; const T = 6 * DT, gapWant = PROFILES[sim.ap.profile].gap;
    this.y2 += b.r * b.r; this.ny++; if (sp > (zoneLimit(sim.world.clearance(b.x, b.y)) + 2) * KN && ph === 'cruise') this.speeding += T;
    for (const v of sim.traffic.list) {
      const dx = b.x - v.x, dy = b.y - v.y, R = v.len / 2 + 130; if (dx * dx + dy * dy > R * R) continue; const s = sim.separation(v); if (sim.moored) continue; if (s < this.minSep) this.minSep = s; this.seen.set(v.id, Math.min(this.seen.get(v.id) ?? 1e9, s - NEAR_MISS[v.kind]));
      const want = v.kind === 'log' ? 8 : v.kind === 'whale' ? 91 : v.kind === 'ship' ? gapWant * 2.4 : v.kind === 'moored' || v.kind === 'kayak' ? 24 : gapWant; if (s < want) this.crowding += T * (1 - s / want);
      if (v.spd > 0.8) { const hx = Math.sin(v.h), hy = Math.cos(v.h), ahead = dx * hx + dy * hy - v.len / 2; if (ahead > 0 && ahead < 30 + v.spd * 6 && Math.abs(dx * hy - dy * hx) < v.beam / 2 + 12) this.bow += T; }
    }
    if (this.n % 18 === 1) { const u = b.vx * Math.sin(b.h) + b.vy * Math.cos(b.h), a = (u - this.u0) / 0.6; if (!Number.isNaN(a) && !Number.isNaN(this.a0)) { const j = (a - this.a0) / 0.6; this.j2 += j * j; this.nj++; } this.a0 = a; this.u0 = u; }
  }
  get nearMisses() { let n = 0; for (const v of this.seen.values()) if (v < 0) n++; return n; }
  finish(kind: Kind2, time: number, ok: boolean, takeovers: number): Outcome {
    const { sim } = this, collisions = sim.stats.collisions - this.c0, groundings = sim.stats.groundings - this.g0, jerk = Math.sqrt(this.j2 / Math.max(1, this.nj)), yaw = Math.sqrt(this.y2 / Math.max(1, this.ny)), dock = ok && !Number.isNaN(this.touch), nearMisses = this.nearMisses;
    const cost = time / 8 + 40 * (collisions + groundings + (ok ? 0 : 1)) + 5 * nearMisses + 0.3 * this.crowding + 0.25 * this.bow + (this.j2 * 0.6) * 0.12 + (this.y2 * 6 * DT) * 1.5 + 0.4 * this.speeding + (dock ? 25 * Math.max(0, this.touch - 0.3) : 0);
    return { kind, profile: sim.ap.profile, cost, ok, time, collisions, groundings, takeovers, nearMisses, minSep: this.minSep, crowding: this.crowding, bow: this.bow, jerk, yaw, speeding: this.speeding, dockTime: dock ? this.dockTime : NaN, touch: dock ? this.touch : NaN };
  }
}

export class Gym {
  readonly world: World; private planner: Planner; private bank = new Map<number, number[]>(); private berths: { b: Berth; n: string }[] | null = null; private legs = new Map<string, number[] | null>();
  constructor(world: World) { this.world = world; this.planner = new Planner(world); }

  /** A real planned route across the bay. Held-out routes are never the same as practice ones. */
  private route(i: number, held: boolean): number[] {
    const key = held ? 100_000 + i : i, old = this.bank.get(key); if (old) return old; const w = this.world, R = rng(key * 9973 + 17), P = w.meta.places;
    const end = (): [number, number] => {
      if (R() < 0.55) { const p = P[(R() * P.length) | 0]; if (p.mode === 'anchor') return [p.x, p.y]; const b = findBerths(w, p.x, p.y, 450, 1)[0]; if (b) return [b.x + b.ox * b.off, b.y + b.oy * b.off]; }
      for (;;) { const x = (R() - 0.5) * 1.6 * w.halfX, y = (R() - 0.5) * 1.7 * w.halfY; if (w.reachable(x, y) && w.clearance(x, y) > 40) return [x, y]; }
    };
    for (;;) { const [a, b] = [end(), end()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d < 2200 || d > 9000) continue; const p = this.planner.plan(a[0], a[1], b[0], b[1]); if (p) { this.bank.set(key, p); return p; } }
  }
  private berthList() { return (this.berths ??= this.world.meta.places.filter((p) => p.mode === 'dock').flatMap((p) => findBerths(this.world, p.x, p.y, 450, 7).map((b) => ({ b, n: p.n })))); }

  /** Sets up run number `n`. The same number always gives the same situation. */
  setup(group: Group, n: number, held = false): { sim: Sim; kind: Kind2; from: number; dist: number; limit: number } {
    const w = this.world, R = rng((n * 7919 + (group === 'sail' ? 1 : 2) * 104_729 + (held ? 0x5bd1e995 : 0)) | 0), pickOf = <T>(a: readonly T[]) => a[(R() * a.length) | 0], profile = NAMES[(R() * 4) | 0], cruise = PROFILES[profile].kn * KN;
    const x = R(), kind: Kind2 = group === 'berth' ? (x < 0.8 ? 'dock' : 'undock') : x < 0.25 ? 'crossing' : x < 0.4 ? 'head-on' : x < 0.55 ? 'overtaking' : x < 0.78 ? 'busy' : x < 0.88 ? 'debris' : 'harbour';
    let path: number[] = []; const plan = (sx: number, sy: number, gx: number, gy: number) => (path.length && Math.hypot(sx - path[0], sy - path[1]) < 40 ? path : this.planner.plan(sx, sy, gx, gy));
    const sim = new Sim(w, { seed: (n % 1e6) + 1, density: 0, tide: R(), wind: 2 + R() * (group === 'berth' ? 11 : 8), plan }); sim.ap.profile = profile;
    if (group === 'berth') {
      if (R() < 0.4) (sim as unknown as { windDir: number }).windDir = R() * 6.283;
      const all = this.berthList(), pool = all.filter((_, i) => (i % 3 === 0) === held), { b, n: name } = pickOf(pool), sx = b.x + b.ox * b.off, sy = b.y + b.oy * b.off, v = (R() * 4) | 0, key = `${b.x.toFixed(1)},${b.y.toFixed(1)},${v}`;
      let leg = this.legs.get(key);
      if (leg === undefined) { const Q = rng(Math.round(b.x * 7 + b.y * 13) + v * 101); leg = null; for (let i = 0; i < 60 && !leg; i++) { const a = Q() * 6.283, d = 160 + Q() * 260, px = sx + Math.cos(a) * d, py = sy + Math.sin(a) * d; if (w.reachable(px, py) && w.clearance(px, py) > 15) { const p = this.planner.plan(px, py, sx, sy); if (p && p.length < 140) leg = p; } } this.legs.set(key, leg); }
      if (!leg) return this.setup(group, n + 15_485_863, held); if (kind === 'dock') { let i = leg.length - 2, L = 0; while (i > 0 && L < 90) { L += Math.hypot(leg[i] - leg[i - 2], leg[i + 1] - leg[i - 1]); i -= 2; } leg = leg.slice(i); } const goal = { mode: 'dock' as const, name, berth: b, x: b.x, y: b.y };
      if (kind === 'undock') { path = []; for (let i = leg.length - 2; i >= 0; i -= 2) path.push(leg[i], leg[i + 1]); sim.startAtBerth(b); if (R() < 0.5) sim.boat.h = wrap(b.h + Math.PI) + (wrap(b.h + Math.PI) < 0 ? 6.28318 : 0); sim.setDestination({ mode: 'hold', name: '', x: leg[0], y: leg[1] }); sim.engage(); return { sim, kind, from: 0, dist: 60, limit: 150 }; }
      const h = Math.atan2(leg[2] - leg[0], leg[3] - leg[1]); path = leg; Object.assign(sim.boat, { x: leg[0], y: leg[1], h: (h + 6.28318) % 6.28318, vx: Math.sin(h) * 2, vy: Math.cos(h) * 2 }); sim.setDestination(goal); sim.engage(); return { sim, kind, from: 0, dist: Infinity, limit: 420 };
    }
    const full = this.route((R() * ROUTES) | 0, held), m = full.length / 2, secs = 45 + R() * 20, want = cruise * secs;
    // Start somewhere along the route: near its harbour end for `harbour`, anywhere for the rest.
    const span = Math.min(m - 12, Math.ceil(want / 10) + 12), first = kind === 'harbour' ? (R() < 0.5 ? 4 : Math.max(0, m - span - 2)) : (R() * Math.max(1, m - span - 2)) | 0; path = full.slice(2 * first);
    const h = Math.atan2(path[4] - path[0], path[5] - path[1]), v0 = Math.min(cruise, zoneLimit(w.clearance(path[0], path[1])) * KN); Object.assign(sim.boat, { x: path[0], y: path[1], h: (h + 6.28318) % 6.28318, vx: Math.sin(h) * v0, vy: Math.cos(h) * v0 });
    sim.setDestination({ mode: 'hold', name: '', x: full[2 * m - 2], y: full[2 * m - 1] }); sim.engage(); const ap = sim.ap, P = ap.path!;
    const add = (k: Kind, px: number, py: number, hd: number, k1: number, straight: boolean) => {
      if (w.clearance(px, py) < 22 || !w.reachable(px, py) || Math.hypot(px - path[0], py - path[1]) < (k === 'ship' ? 330 : 55 + (SIZE_OF[k]?.[0] ?? 10) / 2)) return false; const [len, beam, c] = SIZE_OF[k] ?? [10, 3.2, 0], spd = c * k1;
      if (k === 'ship' && (w.clearance(px, py) < 120 || w.clearance(px + Math.sin(hd) * 150, py + Math.cos(hd) * 150) < 100 || w.clearance(px - Math.sin(hd) * 150, py - Math.cos(hd) * 150) < 100)) return false;
      const v: Vessel = { id: 1000 + sim.traffic.list.length, kind: k, x: px, y: py, h: wrap(hd), spd, vx: Math.sin(hd) * spd, vy: Math.cos(hd) * spd, len, beam, name: '', seg: 0, dir: 1, wait: 0, cruise: spd, off: 0, seen: false };
      if (straight && spd) v.goal = [px + Math.sin(hd) * 3000, py + Math.cos(hd) * 3000]; sim.traffic.list.push(v); return true;
    };
    /** Aims a vessel to reach the same spot on our route at the same moment we do. */
    const meet = (rel: () => number, kinds: readonly Kind[]) => { for (let i = 0; i < 14; i++) { const k = pickOf(kinds), T = 10 + R() * 35, [px, py, tx, ty] = P.at(Math.min(P.length, v0 * T)), hd = Math.atan2(tx, ty) + rel(), k1 = 0.8 + R() * 0.4, sp = SIZE_OF[k]![2] * k1, late = (R() - 0.5) * 10, off = (R() - 0.5) * 40; if (add(k, px - Math.sin(hd) * sp * (T + late) + ty * off, py - Math.cos(hd) * sp * (T + late) - tx * off, hd, k1, R() < 0.6)) return; } };
    const near = () => { const [px, py, tx, ty] = P.at(Math.min(P.length, 60 + R() * want)), off = (R() - 0.5) * 400; return [px + ty * off, py - tx * off] as const; }, clutter = (c: number, kinds: readonly Kind[]) => { for (let i = 0; i < c; i++) { const [px, py] = near(); add(pickOf(kinds), px, py, R() * 6.283, 0.8 + R() * 0.4, R() < 0.3); } };
    const cross = () => (R() < 0.5 ? 1 : -1) * (0.7 + R() * 1.6), ahead = () => Math.PI + (R() - 0.5) * 0.6, along = () => (R() - 0.5) * 0.6, big: Kind[] = ['ferry', 'sailboat', 'powerboat', 'powerboat', 'ship', 'sailboat', 'whale'], small: Kind[] = ['sailboat', 'powerboat', 'kayak', 'sailboat', 'moored'];
    if (kind === 'crossing') { meet(cross, big); if (R() < 0.5) meet(cross, big); clutter(2, ['log', 'sailboat']); } else if (kind === 'head-on') { meet(ahead, ['ferry', 'powerboat', 'sailboat', 'ship']); if (R() < 0.4) meet(cross, big); }
    else if (kind === 'overtaking') { meet(along, ['sailboat', 'kayak', 'whale', 'ship', 'sailboat']); if (R() < 0.5) meet(ahead, ['powerboat', 'sailboat', 'ferry']); } else if (kind === 'busy') { meet(cross, big); meet(cross, ['sailboat', 'powerboat']); meet(ahead, ['ferry', 'powerboat', 'sailboat']); clutter(5 + ((R() * 7) | 0), ['sailboat', 'powerboat', 'log', 'kayak', 'moored']); }
    else if (kind === 'debris') for (let i = 0; i < 7; i++) { const [px, py, tx, ty] = P.at(Math.min(P.length, 70 + R() * want)), off = (R() - 0.5) * 50; add('log', px + ty * off, py - tx * off, R() * 6.283, 0, false); } else { meet(ahead, small.slice(0, 3)); clutter(3, small); }
    return { sim, kind, from: ap.s, dist: Math.min(want, P.length - ap.s - 60), limit: secs * 2.6 + 20 };
  }

  /** Plays one run through with a brain (null = the hand-written driver). */
  play(group: Group, n: number, brain: Brain | null, held = false, edit?: (s: Sim) => void): Outcome {
    const { sim, kind, from, dist, limit } = this.setup(group, n, held); sim.ap.brain = brain; edit?.(sim); const ref = new Referee(sim), t0 = sim.t, ap = sim.ap; sim.ap.setGoal(ap.goal); // re-plan with this brain in charge
    let ok = false;
    while (sim.t - t0 < limit) { sim.step(); ref.tick(); if (!ap.engaged) { ok = !!sim.moored; break; } if (ap.phase === 'cruise' && ap.s - from >= dist) { ok = true; break; } if (ap.phase === 'hold') { ok = true; break; } }
    let time = sim.t - t0; const takeovers = sim.events.filter((e) => e.type === 'takeover').length; if (!ok && group === 'sail') time += (Math.max(0, from + dist - ap.s) / (PROFILES[sim.ap.profile].kn * KN)) * 1.5; return ref.finish(kind, time, ok, takeovers);
  }
}

// ---- learning ----------------------------------------------------------------------------------
/** The random nudge number `seed` for the weights of one or more heads, already scaled per weight. */
export function nudge(seed: number, heads: readonly (keyof typeof HEADS)[], sigma: number, out = new Float32Array(SIZE)): Float32Array {
  const R = rng(seed), S = SCALE; out.fill(0);
  for (const h of heads) for (let i = HEADS[h][0]; i < HEADS[h][1]; i++) out[i] = Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.283185 * R()) * S[i] * sigma; return out;
}
const SCALE = stepSizes();
export const headsOf = (g: Group): readonly (keyof typeof HEADS)[] => (g === 'sail' ? ['judge', 'pace'] : ['dock']);
/** Plays the same runs with weights nudged one way and the other: returns cost(+) - cost(-), clipped so one disaster can't drown out everything else. */
export function tryPair(gym: Gym, w: Float32Array, group: Group, seed: number, sigma: number, runs: readonly number[]): number {
  const e = nudge(seed, headsOf(group), sigma), a = awaken(w.map((v, i) => v + e[i])), b = awaken(w.map((v, i) => v - e[i])); let d = 0;
  for (const n of runs) d += clamp(gym.play(group, n, a).cost - gym.play(group, n, b).cost, -12, 12); return d / runs.length;
}
/** Evolution strategies with Adam: gathers paired tries and steps the weights downhill. */
export class Learner {
  w: Float32Array; t = 0; private m = new Float32Array(SIZE); private v = new Float32Array(SIZE);
  constructor(w: Float32Array) { this.w = w.slice(); }
  step(group: Group, tries: readonly { seed: number; d: number }[], sigma: number, rate: number) {
    const g = new Float32Array(SIZE), e = new Float32Array(SIZE), heads = headsOf(group), sd = Math.sqrt(tries.reduce((s, q) => s + q.d * q.d, 0) / tries.length) || 1; this.t++;
    for (const q of tries) { nudge(q.seed, heads, 1, e); for (let i = 0; i < SIZE; i++) if (e[i]) g[i] += ((q.d / sd) * e[i]) / SCALE[i] / tries.length; }
    for (const h of heads) for (let i = HEADS[h][0]; i < HEADS[h][1]; i++) { this.m[i] = 0.9 * this.m[i] + 0.1 * g[i]; this.v[i] = 0.98 * this.v[i] + 0.02 * g[i] * g[i]; const mh = this.m[i] / (1 - 0.9 ** this.t), vh = this.v[i] / (1 - 0.98 ** this.t); this.w[i] -= (rate * sigma * SCALE[i] * mh) / (Math.sqrt(vh) + 0.02); }
  }
}
