import { checkpoint } from './rewind.ts';
// Where the driver practises: short, hard situations set up on the available maps, a score for how each went, and the
// evolution-strategy step that turns scores into better weights. No DOM: tools/train.ts runs it in Node to make the
// shipped weights, and practice.worker.ts runs the same code on the player's own machine.
import { World, clamp, wrap } from './world.ts';
import { BOATS } from './boats.ts';
import { Planner } from './planner.ts';
import { DT, Sim } from './sim.ts';
import { KN, PROFILES, paceLimit } from './autopilot.ts';
import type { ProfileName } from './autopilot.ts';
import { findBerths } from './berths.ts';
import type { Berth } from './berths.ts';
import { rng } from './traffic.ts';
import type { Kind, Vessel } from './traffic.ts';
import { HEADS, JUDGE, SIZE, awaken, stepSizes } from './brain.ts';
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
export const NEAR_MISS: Record<Kind, number> = { log: 2, moored: 6, kayak: 12, sailboat: 10, powerboat: 10, ferry: 20, ship: 40, whale: 45, patrol: 4, swimmer: 15, pot: 2, container: 4, dredger: 15, tug: 15, barge: 15, towline: 12, jetski: 10, mark: 2 };
const SIZE_OF: Partial<Record<Kind, [number, number, number]>> = { ferry: [40, 11, 14], ship: [290, 40, 5.5], sailboat: [11, 3.4, 2.8], powerboat: [9, 3, 8], kayak: [4.5, 0.8, 1.2], whale: [13, 3.5, 1.1], log: [5, 0.8, 0], swimmer: [1.8, 0.6, 0], pot: [0.6, 0.6, 0], container: [12.2, 2.4, 0] };
const NAMES: ProfileName[] = ['Sloth', 'Chill', 'Standard', 'Hurry'], ROUTES = 56;

/** Watches a sim and keeps score. Used on practice runs and on full trips alike. */
export class Referee {
  private sim: Sim; private n = 0; private u0 = NaN; private a0 = NaN; private j2 = 0; private nj = 0; private y2 = 0; private ny = 0; private seen = new Map<number, number>();
  crowding = 0; bow = 0; speeding = 0; minSep = Infinity; dockTime = 0; touch = NaN; private last = 0; private c0: number; private g0: number;
  constructor(sim: Sim) { this.sim = sim; this.c0 = sim.stats.collisions; this.g0 = sim.stats.groundings; }
  /** Call after every sim step. */
  tick() {
    const { sim } = this, b = sim.boat, ph = sim.ap.phase, sp = Math.hypot(b.vx, b.vy); if (sim.ap.engaged && (ph === 'align' || ph === 'dock')) this.dockTime += DT; if (sim.moored) { if (Number.isNaN(this.touch)) this.touch = this.last; } else this.last = sp;
    if (this.n++ % 6) return; const T = 6 * DT, gapWant = PROFILES[sim.ap.profile].gap;
    this.y2 += b.r * b.r; this.ny++; if (sp > (paceLimit(sim.ap.profile, sim.world.clearance(b.x, b.y)) + 2) * KN && ph === 'cruise') this.speeding += T;
    for (const v of sim.traffic.list) {
      const dx = b.x - v.x, dy = b.y - v.y, R = v.len / 2 + 130; if (dx * dx + dy * dy > R * R) continue; const s = sim.separation(v); if (sim.moored) continue; if (s < this.minSep) this.minSep = s; this.seen.set(v.id, Math.min(this.seen.get(v.id) ?? 1e9, s - NEAR_MISS[v.kind]));
      const want = v.kind === 'log' || v.kind === 'pot' || v.kind === 'container' ? 8 : v.kind === 'swimmer' ? 30 : v.kind === 'whale' ? 91 : v.kind === 'ship' ? gapWant * 2.4 : v.kind === 'moored' || v.kind === 'kayak' ? 24 : gapWant; if (s < want) this.crowding += T * (1 - s / want);
      if (v.spd > 0.8) { const hx = Math.sin(v.h), hy = Math.cos(v.h), ahead = dx * hx + dy * hy - v.len / 2; if (ahead > 0 && ahead < 30 + v.spd * 6 && Math.abs(dx * hy - dy * hx) < v.beam / 2 + 12) this.bow += T; }
    }
    if (this.n % 18 === 1) { const u = b.vx * Math.sin(b.h) + b.vy * Math.cos(b.h), a = (u - this.u0) / 0.6; if (!Number.isNaN(a) && !Number.isNaN(this.a0)) { const j = (a - this.a0) / 0.6; this.j2 += j * j; this.nj++; } this.a0 = a; this.u0 = u; }
  }
  get nearMisses() { let n = 0; for (const v of this.seen.values()) if (v < 0) n++; return n; }
  finish(kind: Kind2, time: number, ok: boolean, takeovers: number): Outcome {
    const { sim } = this, collisions = sim.stats.collisions - this.c0, groundings = sim.stats.groundings - this.g0, jerk = Math.sqrt(this.j2 / Math.max(1, this.nj)), yaw = Math.sqrt(this.y2 / Math.max(1, this.ny)), dock = ok && !Number.isNaN(this.touch), nearMisses = this.nearMisses;
    const cost = time / 8 + 40 * (collisions + groundings + (ok ? 0 : 1)) + 8 * nearMisses + 0.8 * this.crowding + 0.05 * Math.max(0, 70 - this.minSep) + 0.4 * this.bow + (this.j2 * 0.6) * 0.12 + (this.y2 * 6 * DT) * 1.5 + 0.4 * this.speeding + (dock ? 80 * Math.max(0, this.touch - 0.24) : 0);
    return { kind, profile: sim.ap.profile, cost, ok, time, collisions, groundings, takeovers, nearMisses, minSep: this.minSep, crowding: this.crowding, bow: this.bow, jerk, yaw, speeding: this.speeding, dockTime: dock ? this.dockTime : NaN, touch: dock ? this.touch : NaN };
  }
}

export class Gym {
  readonly world: World; private planner: Planner; private bank = new Map<number, number[]>(); private berths: { b: Berth; n: string }[] | null = null; private legs = new Map<string, number[] | null>();
  private rotation: Gym[] = [];
  /** Share of the runs under way in which she has to find everyone in the camera pictures, as she does at sea on a computer. It costs three times as much, so the player's own machine leaves it at none. */
  pictures = 0;
  private hull = 0;
  constructor(world: World) { this.world = world; this.planner = new Planner(world); }

  /** Rotate maps fastest so a consecutive block covers every hull/map pairing. */
  static fleet(worlds: World[]) {
    const root = new Gym(worlds[0]);
    root.rotation = worlds.map(w => new Gym(w));
    return root;
  }
  scenario(n: number) {
    const maps = this.rotation.length;
    return { world: maps ? this.rotation[n % maps].world : this.world, boat: BOATS[maps ? Math.floor(n / maps) % BOATS.length : this.hull].id };
  }

  /** A planned route across the map. Held-out routes are never the same as practice ones. */
  private route(i: number, held: boolean): number[] {
    const key = held ? 100_000 + i : i, old = this.bank.get(key); if (old) return old; const w = this.world, R = rng(key * 9973 + 17), P = w.meta.places;
    const end = (): [number, number] => {
      if (R() < 0.55) { const p = P[(R() * P.length) | 0]; if (p.mode === 'anchor') return [p.x, p.y]; const b = findBerths(w, p.x, p.y, 450, 1)[0]; if (b) return [b.x + b.ox * b.off, b.y + b.oy * b.off]; }
      for (;;) { const x = (R() - 0.5) * 1.6 * w.halfX, y = (R() - 0.5) * 1.7 * w.halfY; if (w.reachable(x, y) && w.clearance(x, y) > 40) return [x, y]; }
    };
    for (;;) { const [a, b] = [end(), end()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d < 2200 || d > 9000) continue; const p = this.planner.plan(a[0], a[1], b[0], b[1]); if (p) { this.bank.set(key, p); return p; } }
  }
  private berthList() { return (this.berths ??= this.world.meta.places.filter((p) => p.mode === 'dock').flatMap((p) => findBerths(this.world, p.x, p.y, 450, 7, BOATS[this.hull]).map((b) => ({ b, n: p.n })))); }

  /** Sets up run number `n`. The same number always gives the same situation. */
  setup(group: Group, n: number, held = false): { sim: Sim; kind: Kind2; from: number; dist: number; limit: number } {
    if (this.rotation.length) {
      const gym = this.rotation[n % this.rotation.length];
      const hull = Math.floor(n / this.rotation.length) % BOATS.length;
      if (gym.hull !== hull) { gym.hull = hull; gym.berths = null; }
      gym.pictures = this.pictures; return gym.setup(group, n, held);
    }
    const w = this.world, R = rng((n * 7919 + (group === 'sail' ? 1 : 2) * 104_729 + (held ? 0x5bd1e995 : 0)) | 0), pickOf = <T>(a: readonly T[]) => a[(R() * a.length) | 0], profile = NAMES[(R() * 4) | 0], cruise = PROFILES[profile].kn * KN;
    const x = R(), kind: Kind2 = group === 'berth' ? (x < 0.8 ? 'dock' : 'undock') : x < 0.25 ? 'crossing' : x < 0.4 ? 'head-on' : x < 0.55 ? 'overtaking' : x < 0.78 ? 'busy' : x < 0.88 ? 'debris' : 'harbour';
    let path: number[] = []; const plan = (sx: number, sy: number, gx: number, gy: number) => (path.length && Math.hypot(sx - path[0], sy - path[1]) < 40 ? path : this.planner.plan(sx, sy, gx, gy));
    const sim = new Sim(w, { seed: (n % 1e6) + 1, boat: BOATS[this.hull].id, weather: n % 5 !== 0, hazards: n % 3 === 1 ? 0.35 : 0, density: 0, tide: R(), wind: 2 + R() * (group === 'berth' ? 11 : 8), plan }); sim.ap.profile = profile;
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
    const h = Math.atan2(path[4] - path[0], path[5] - path[1]), v0 = Math.min(cruise, paceLimit(profile, w.clearance(path[0], path[1])) * KN); Object.assign(sim.boat, { x: path[0], y: path[1], h: (h + 6.28318) % 6.28318, vx: Math.sin(h) * v0, vy: Math.cos(h) * v0 });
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
    // Half the time the cameras have something against them: the dark, or rain and fog. It has dice of its own, so the rest of the situation is the same either way.
    const see = rng(n * 53 + (held ? 9 : 4)), q = see(); if (q < 0.25) sim.eyes.light = see() * 0.25; else if (q < 0.5) sim.eyes.sight = 260 + see() ** 2 * 1800; if (this.pictures && rng(n * 91 + 7)() < this.pictures) sim.eyes.pictures = true;
    if (kind === 'crossing') { meet(cross, big); if (R() < 0.5) meet(cross, big); clutter(2, ['log', 'sailboat']); } else if (kind === 'head-on') { meet(ahead, ['ferry', 'powerboat', 'sailboat', 'ship']); if (R() < 0.4) meet(cross, big); }
    else if (kind === 'overtaking') { meet(along, ['sailboat', 'kayak', 'whale', 'ship', 'sailboat']); if (R() < 0.5) meet(ahead, ['powerboat', 'sailboat', 'ferry']); } else if (kind === 'busy') { meet(cross, big); meet(cross, ['sailboat', 'powerboat']); meet(ahead, ['ferry', 'powerboat', 'sailboat']); clutter(5 + ((R() * 7) | 0), ['sailboat', 'powerboat', 'log', 'kayak', 'moored']); }
    else if (kind === 'debris') for (let i = 0; i < 7; i++) { const [px, py, tx, ty] = P.at(Math.min(P.length, 70 + R() * want)), off = (R() - 0.5) * 50; add(see() < 0.5 ? 'log' : (['swimmer', 'pot', 'container', 'swimmer'] as const)[(see() * 4) | 0], px + ty * off, py - tx * off, R() * 6.283, 0, false); } else { meet(ahead, small.slice(0, 3)); clutter(3, small); }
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
export function tryPair(gym: Gym, w: Float32Array, group: Group, seed: number, sigma: number, runs: readonly number[], heads = headsOf(group)): number {
  const e = nudge(seed, heads, sigma), a = awaken(w.map((v, i) => v + e[i])), b = awaken(w.map((v, i) => v - e[i])); let d = 0;
  for (const n of runs) d += clamp(gym.play(group, n, a).cost - gym.play(group, n, b).cost, -12, 12); return d / runs.length;
}
/** Evolution strategies with Adam: gathers paired tries and steps the weights downhill. */
export class Learner {
  w: Float32Array; t = 0; private m = new Float32Array(SIZE); private v = new Float32Array(SIZE);
  constructor(w: Float32Array) { this.w = w.slice(); }
  step(group: Group, tries: readonly { seed: number; d: number }[], sigma: number, rate: number, heads = headsOf(group)) {
    const g = new Float32Array(SIZE), e = new Float32Array(SIZE), sd = Math.sqrt(tries.reduce((s, q) => s + q.d * q.d, 0) / tries.length) || 1; this.t++;
    for (const q of tries) { nudge(q.seed, heads, 1, e); for (let i = 0; i < SIZE; i++) if (e[i]) g[i] += ((q.d / sd) * e[i]) / SCALE[i] / tries.length; }
    for (const h of heads) for (let i = HEADS[h][0]; i < HEADS[h][1]; i++) { this.m[i] = 0.9 * this.m[i] + 0.1 * g[i]; this.v[i] = 0.98 * this.v[i] + 0.02 * g[i] * g[i]; const mh = this.m[i] / (1 - 0.9 ** this.t), vh = this.v[i] / (1 - 0.98 ** this.t); this.w[i] -= (rate * sigma * SCALE[i] * mh) / (Math.sqrt(vh) + 0.02); }
  }
}

// ---- learning by trying the alternatives ---------------------------------------------------------
/** One moment under way: what the judge saw of several candidates, and what each really cost over the next half minute. */
export interface Lesson { x: Float32Array; q: Float32Array }
type Bag = Record<string, unknown>;
/** Remembers the whole state of a sim so a moment can be lived again. The traffic's dice must be a `dice()`. */
export function snapshot(sim: Sim, die: { a: number }): () => void {
  const state = checkpoint({ sim, die }, [sim.world, sim.eyes]), eyes = sim.eyes.mark();
  return () => { state(); eyes(); };
}
export const dice = (seed: number) => { const s = { a: seed }, f = () => { s.a = (s.a + 0x6d2b79f5) | 0; let t = Math.imul(s.a ^ (s.a >>> 15), 1 | s.a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return { s, f }; };
export const LOOK = { hold: 2, ahead: 36, tries: 9, moments: 3 } as const;
/** Drives run `n`, stops at a few interesting moments, and from each plays several candidates for real: hold the choice for 2 s, then carry on as usual. */
export function ponder(gym: Gym, brain: Brain, n: number): { lessons: Lesson[]; runs: number } {
  const { sim, from, dist, limit } = gym.setup('sail', n), ap = sim.ap, R = rng(n * 31 + 7), d = dice(n + 99), NF = JUDGE.length, lessons: Lesson[] = []; let runs = 0; (sim.traffic as unknown as Bag).rnd = d.f; ap.brain = brain; ap.setGoal(ap.goal);
  let wait = R() * 6; const t0 = sim.t, cruise = PROFILES[ap.profile].kn * KN;
  while (sim.t - t0 < Math.min(limit, 110) && ap.phase === 'cruise' && ap.s - from < dist && lessons.length < LOOK.moments) {
    const id = ap.decision.id; sim.step(); wait -= DT; const D = ap.decision; if (D.id === id || wait > 0 || !(ap.focus || D.factor[D.chosen] < 1 || D.offset[D.chosen])) continue; wait = 5 + R() * 16;
    // The current choice, its closest rivals, and a few at random.
    const clear: number[] = []; for (let c = 0; c < D.n; c++) if (!D.blocked[c]) clear.push(c); if (clear.length < 3) continue; clear.sort((a, b) => D.score[a] - D.score[b]); const pick = clear.splice(0, 5); while (pick.length < LOOK.tries && clear.length) pick.push(clear.splice((R() * clear.length) | 0, 1)[0]);
    const x = new Float32Array(pick.length * NF), q = new Float32Array(pick.length); pick.forEach((c, i) => x.set(ap.feats.subarray(c * NF, (c + 1) * NF), i * NF)); const back = snapshot(sim, d.s), s0 = ap.s, tb = sim.t;
    pick.forEach((c, i) => {
      const ref = new Referee(sim); ap.tryOut = c; while (sim.t - tb < LOOK.ahead && ap.engaged && ap.phase === 'cruise') { if (sim.t - tb > LOOK.hold) ap.tryOut = -1; sim.step(); ref.tick(); }
      const o = ref.finish('busy', 0, ap.engaged, 0); q[i] = clamp(o.cost + ((sim.t - tb) - (ap.s - s0) / cruise) / 8 + 0.004 * Math.abs(ap.offset), -20, 60); back(); ap.tryOut = -1; runs++;
    }); lessons.push({ x, q });
  }
  return { lessons, runs };
}
/** Fits the judge to lessons: gradient descent on the cost it would expect if it picked by softmax, staying near where it started. */
export function study(start: Float32Array, lessons: readonly Lesson[], o: { epochs: number; rate: number; keep: number; temp?: number; seed?: number }): Float32Array {
  const NF = JUDGE.length, w = start.slice(), [a, b] = HEADS.judge, g = new Float64Array(b), m = new Float64Array(b), v = new Float64Array(b), R = rng(o.seed ?? 1), order = lessons.map((_, i) => i), T = o.temp ?? 1.5, B = 64; let t = 0;
  for (let e = 0; e < o.epochs; e++) {
    for (let i = order.length - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; } const lr = o.rate * (1 - e / o.epochs) + o.rate * 0.05;
    for (let s = 0; s < order.length; s += B) {
      g.fill(0); const batch = order.slice(s, s + B), brain = awaken(w); if (!brain) break;
      for (const li of batch) {
        const { x, q } = lessons[li], n = q.length, y = Array.from({ length: n }, (_, c) => brain.score(x, c * NF)), lo = Math.min(...y), p = y.map((u) => Math.exp((lo - u) / T)), Z = p.reduce((k, u) => k + u, 0); let mean = 0; for (let c = 0; c < n; c++) mean += (p[c] /= Z) * q[c];
        for (let c = 0; c < n; c++) {
          const dy = (-p[c] * (clamp(q[c] - mean, -10, 10))) / T / batch.length; if (Math.abs(dy) < 1e-7) continue; const f = c * NF; // d(expected cost)/d(score)
          brain.gradient(x, f, dy, g);
        }
      }
      t++; for (let i = a; i < b; i++) { const G = g[i] + (o.keep * (w[i] - start[i])) / (SCALE[i] * SCALE[i]); m[i] = 0.9 * m[i] + 0.1 * G; v[i] = 0.999 * v[i] + 0.001 * G * G; w[i] = clamp(w[i] - (lr * SCALE[i] * (m[i] / (1 - 0.9 ** t))) / (Math.sqrt(v[i] / (1 - 0.999 ** t)) + 1e-8), -9000, 9000); }
    }
  }
  return w;
}
/** How much cost a judge leaves on the table: the average extra cost of its picks over the best of the tried candidates. */
export function regret(w: Float32Array, lessons: readonly Lesson[]): number { const b = awaken(w)!, NF = JUDGE.length; let r = 0; for (const { x, q } of lessons) { let k = 0, best = Infinity; for (let c = 0; c < q.length; c++) { const y = b.score(x, c * NF); if (y < best) { best = y; k = c; } } r += q[k] - Math.min(...q); } return r / Math.max(1, lessons.length); }

/** One adopted (or shipped) model. `score` is how much lower its cost is than the hand-written driver's on the fixed check runs, in percent. */
export interface Milestone { version: number; trips: number; score: number; at: number }
export interface CoachStart { w: Float32Array; version: number; trips: number }
export interface CoachNews {
  trips: number; doing: 'measuring' | 'practising' | 'checking'; /** 0..1 through what it is doing. */ progress: number; score: number;
  /** Present only when a new model has just won. */ adopted?: { w: Float32Array; milestone: Milestone }; /** Result of the last comparison: cost change (negative = better) and its 95% margin. */ last?: { change: number; margin: number; adopted: boolean };
}
export interface CoachSize { pairs: number; gens: number; check: number }
type Safety = Pick<Outcome, 'collisions' | 'groundings' | 'takeovers' | 'nearMisses' | 'ok'>;
/** Every paired scenario must retain its safety record independently. */
export function safePair(candidate: Safety[], baseline: Safety[]) {
  return candidate.length === baseline.length && candidate.every((a, i) => {
    const b = baseline[i];
    return (a.ok || !b.ok) && a.collisions <= b.collisions && a.groundings <= b.groundings &&
      a.takeovers <= b.takeovers && a.nearMisses <= b.nearMisses;
  });
}
/** Keeps practising from a starting model and only ever replaces it with one that proves better. Call next() on practise(): each call plays one run (a few tenths of a second). */
export class Coach {
  private hard: Record<Group, number[]> = { sail: [], berth: [] };
  private gym: Gym; private champ: Float32Array; private version: number; private trips: number; private score = 0; private next: number; private size: CoachSize;
  constructor(gym: Gym, from: CoachStart, size: CoachSize = { pairs: 10, gens: 6, check: 60 }) { this.gym = gym; this.champ = from.w.slice(); this.version = from.version; this.trips = from.trips; this.size = size; this.next = 100_000_000 + ((from.trips * 7) % 100_000_000); }

  private *playAll(w: Float32Array | null, g: Group, first: number, doing: CoachNews['doing'], a: number, b: number): Generator<CoachNews, Outcome[]> {
    const out: Outcome[] = [], brain = awaken(w), n = this.size.check; for (let i = 0; i < n; i++) { out.push(this.gym.play(g, first + i, brain)); yield this.news(doing, a + ((b - a) * (i + 1)) / n); } return out;
  }
  private news(doing: CoachNews['doing'], progress: number): CoachNews { return { trips: this.trips, doing, progress, score: this.score }; }

  *practise(): Generator<CoachNews, never> {
    const FIXED = 90_000_000, cap = (o: Outcome) => Math.min(60, o.cost), avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length, mean = (o: Outcome[]) => avg(o.map(cap)), G = ['sail', 'berth'] as const;
    const hand = { sail: 1, berth: 1 }, known: Record<Group, Outcome[]> = { sail: [], berth: [] }; let k = 0;
    for (const g of G) { hand[g] = mean(yield* this.playAll(null, g, FIXED, 'measuring', k++ / 4, k / 4)); known[g] = yield* this.playAll(this.champ, g, FIXED, 'measuring', k++ / 4, k / 4); }
    const rate = () => 50 * (2 - mean(known.sail) / hand.sail - mean(known.berth) / hand.berth); this.score = rate(); const learners: Record<Group, Learner> = { sail: new Learner(this.champ), berth: new Learner(this.champ) };
    const compare = (a: Outcome[], b: Outcome[]) => { const d = a.map((o, i) => cap(o) - cap(b[i])), m = avg(d); return { change: m, margin: 1.96 * Math.sqrt(avg(d.map((v) => (v - m) ** 2)) / d.length) }; };
    // Each round works on one part of the driver and is judged on runs that use that part.
    for (let round = 0; ; round++) {
      const { pairs, gens } = this.size, group: Group = round % 3 === 2 ? 'berth' : 'sail', learner = learners[group], total = gens * pairs * 4, sigma = 0.2; let done = 0;
      for (let g = 0; g < gens; g++) {
        const tries: { seed: number; d: number }[] = [];
        for (let p = 0; p < pairs; p++) {
          const seed = this.next, e = nudge(seed, headsOf(group), sigma), up = awaken(learner.w.map((v, i) => v + e[i])), down = awaken(learner.w.map((v, i) => v - e[i])); let d = 0;
          for (let r = 0; r < 2; r++) { const replay = this.hard[group];
            const n = r && p % 2 && replay.length ? replay.shift()! : this.next++;
            const first = this.gym.play(group, n, up), a = first.cost;
            if ((!first.ok || first.nearMisses || first.collisions || first.groundings) && replay.length < 64) replay.push(n); this.trips++; yield this.news('practising', ++done / total); const b = this.gym.play(group, n, down).cost; this.trips++; yield this.news('practising', ++done / total); d += clamp(a - b, -12, 12) / 2; }
          tries.push({ seed, d });
        }
        learner.step(group, tries, sigma, 0.3);
      }
      // First the fixed runs, then a fresh set nobody has seen, so a lucky fit to the fixed ones is not enough.
      const mine = yield* this.playAll(learner.w, group, FIXED, 'checking', 0, 0.34), c1 = compare(mine, known[group]); let won = c1.change + c1.margin < 0 && safePair(mine, known[group]), last = { ...c1, adopted: false };
      if (won) { const fresh = this.next; this.next += this.size.check; const a = yield* this.playAll(learner.w, group, fresh, 'checking', 0.34, 0.67), b = yield* this.playAll(this.champ, group, fresh, 'checking', 0.67, 1), c2 = compare(a, b); won = c2.change + c2.margin * 0.84 < 0 && safePair(a, b); last = { ...c2, adopted: won }; }
      if (won) {
        const other = learners[group === 'sail' ? 'berth' : 'sail'];
        for (const h of headsOf(group)) for (let i = HEADS[h][0]; i < HEADS[h][1]; i++) this.champ[i] = other.w[i] = learner.w[i]; // keep both learners aligned with adopted heads
        known[group] = mine; this.version++; this.score = rate(); yield { ...this.news('checking', 1), last, adopted: { w: this.champ.slice(), milestone: { version: this.version, trips: this.trips, score: this.score, at: Date.now() } } };
      } else { if (c1.change - c1.margin > 0) learners[group] = new Learner(this.champ); yield { ...this.news('checking', 1), last }; }
    }
  }
}
