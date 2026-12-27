// Driving herself on land: which roads to take, where on them to drive, and how fast. She keeps right, slows for bends and corners, stops
// behind cars and at a drawbridge that is not down, and pulls up at the spot on the road nearest to where she was sent.
import { centre } from '../render/cars.ts';
import type { Autopilot } from './autopilot.ts';
import type { BoatSpec } from './boats.ts';
import type { Controls } from './physics.ts';
import { Path } from './planner.ts';
import { STEP, rideOf } from './shore.ts';
import type { Shore } from './shore.ts';
import { clamp, segDist, wrap } from './world.ts';
import type { World } from './world.ts';

/** A car on the road, as src/render/cars.ts keeps them. */
export interface OnRoad { x: number; y: number; h: number; dx: number; dy: number; /** None for one that is standing where it was shoved. */ v?: number }
/** A way along the roads. */
export interface RoadRoute { path: Path; /** How high the road is, for every point of the path. */ z: number[]; /** Opening spans it crosses: which, and from where to where along it. */ gates: { gate: number; from: number; to: number }[]; /** What each stretch is called, and where it starts. */ names: { n: string; s: number }[] }
interface Spot { road: number; /** Metres along it. */ s: number; x: number; y: number; d: number }
interface Arm { road: number; to: number; dir: 1 | -1; len: number }

/** The furthest she will go across open ground to get to a road, and the furthest from a road a place can be. */
const REACH = 160, NEAR = 1300, SIDE = 2.4 /* m/s2 in a bend */, SLOW = 2.6 /* m/s2 when she plans to slow down */;
/** How much faster or slower than the cars each way of driving is. */
const PACE = { Sloth: 0.55, Chill: 0.8, Standard: 1, Hurry: 1.35 };

export class Roads {
  private lines: ReturnType<typeof centre>[]; private arms = new Map<number, Arm[]>(); private world: World;
  constructor(world: World) {
    this.world = world; const R = world.meta.roads ?? []; this.lines = R.map((r) => centre(r, 4)); const add = (k: number, a: Arm) => { const l = this.arms.get(k); if (l) l.push(a); else this.arms.set(k, [a]); };
    R.forEach((r, road) => { if (!r.e) return; const len = this.len(road); add(r.e[0], { road, to: r.e[1], dir: 1, len }); add(r.e[1], { road, to: r.e[0], dir: -1, len }); });
  }
  private len(i: number) { const L = this.lines[i]; return L[L.length - 1].s; }
  /** The nearest spots on the roads to a point, one for each road, nearest first. `z` leaves out roads far above or below. */
  spots(x: number, y: number, within: number, z?: number): Spot[] {
    const out: Spot[] = []; (this.world.meta.roads ?? []).forEach((r, road) => {
      if (!r.e) return; let best: Spot | null = null; const L = this.lines[road]; for (let i = 0; i + 1 < L.length; i++) { const a = L[i], b = L[i + 1]; if (Math.abs(a.x - x) > within + 10 || Math.abs(a.y - y) > within + 10) continue; const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(a.x + dx * t - x, a.y + dy * t - y); if (d < within && (!best || d < best.d) && (z === undefined || Math.abs(a.h - z) < 4 + d * 0.3)) best = { road, s: a.s + (b.s - a.s) * t, x: a.x + dx * t, y: a.y + dy * t, d }; }
      if (best) out.push(best);
    }); return out.sort((a, b) => a.d - b.d);
  }
  /** Every junction that can be driven to from some spots. */
  private joined(from: Spot[]): Set<number> { const out = new Set<number>(), walk = from.flatMap((f) => this.world.meta.roads![f.road].e!); while (walk.length) { const k = walk.pop()!; if (out.has(k)) continue; out.add(k); for (const a of this.arms.get(k) ?? []) walk.push(a.to); } return out; }
  /** Those of a list of places that have a road near them which joins up with the roads near here. */
  linked<T extends { x: number; y: number }>(x: number, y: number, z: number, list: T[]): T[] { const on = this.joined(this.spots(x, y, REACH, z).slice(0, 3)); return list.filter((p) => this.spots(p.x, p.y, NEAR).some((q) => on.has(this.world.meta.roads![q.road].e![0]))); }
  /** How far right of the middle of a road she keeps: in the outside lane, with all four wheels on the tarmac and clear of what stands in the middle. */
  private keep(i: number, s: BoatSpec) { const r = this.world.meta.roads![i], w = s.beam / 2 + 0.7, lane = Math.max(0, ...r.lanes.map(Math.abs)); return Math.max(0, Math.min(r.half - w - (lane > 5 ? 0.9 : 0.1) /* off the edge line, where there is a lane to spare on her left */, Math.max(lane, r.half > 7 ? w + 0.5 : w))); }
  /** The way from where she is, facing `h`, to a spot near `to`. Null if there is no way by road. */
  route(x: number, y: number, h: number, z: number, to: readonly [number, number], spec: BoatSpec, open: (x: number, y: number) => boolean = () => true): RoadRoute | null {
    const R = this.world.meta.roads ?? [], all = this.spots(x, y, REACH, z), on = all.filter((q) => q.d < R[q.road].half + 1), from = (on.length ? on : all.filter((q) => open(q.x, q.y))).slice(0, 3); /* already on a road, she does not cut across to another */ if (!from.length) return null;
    // Of the roads near the goal, the closest that she can get to.
    const reach = this.joined(from);
    const goal = this.spots(to[0], to[1], NEAR).find((q) => reach.has(R[q.road].e![0])); if (!goal) return null;
    // Shortest way, with what it costs to turn round at the start.
    interface Step { cost: number; node: number; back: Step | null; arm: Arm; at: Spot } const heap: Step[] = [], best = new Map<number, number>(); let end: { cost: number; step: Step | null; dir: 1 | -1; at: Spot } | null = null;
    for (const f of from) for (const dir of [1, -1] as const) {
      const L = this.lines[f.road], q = L[clamp(Math.round((f.s / this.len(f.road)) * (L.length - 1)), 0, L.length - 1)], away = Math.abs(wrap(Math.atan2(q.tx * dir, q.ty * dir) - h)), cost = f.d * 2 + away * 25 + (away > 1.4 && q.h - this.world.height(q.x, q.y) > 1.2 && R[f.road].half < spec.length * 0.42 ? 2000 : 0) /* no turning round on a narrow bridge */, left = dir > 0 ? this.len(f.road) - f.s : f.s;
      if (goal.road === f.road && (goal.s - f.s) * dir >= 0) { const c = cost + Math.abs(goal.s - f.s); if (!end || c < end.cost) end = { cost: c, step: null, dir, at: f }; } heap.push({ cost: cost + left, node: R[f.road].e![dir > 0 ? 1 : 0], back: null, arm: { road: f.road, to: 0, dir, len: left }, at: f });
    }
    while (heap.length) {
      let k = 0; for (let i = 1; i < heap.length; i++) if (heap[i].cost < heap[k].cost) k = i; const c = heap[k]; heap[k] = heap[heap.length - 1]; heap.pop(); if (end && c.cost >= end.cost) break; const id = c.node * 4096 + c.arm.road; if ((best.get(id) ?? Infinity) <= c.cost) continue; best.set(id, c.cost); const arms = this.arms.get(c.node)!;
      for (const a of arms) {
        if (a.road === c.arm.road && arms.length > 1) continue; const turn = a.road === c.arm.road ? 60 : 8; if (a.road === goal.road) { const d = a.dir > 0 ? goal.s : a.len - goal.s, cost = c.cost + turn + d; if (!end || cost < end.cost) end = { cost, step: { cost, node: a.to, back: c, arm: a, at: c.at }, dir: a.dir, at: c.at }; }
        heap.push({ cost: c.cost + turn + a.len, node: a.to, back: c, arm: a, at: c.at });
      }
    }
    if (!end) return null; const arms: Arm[] = []; for (let s: Step | null = end.step; s; s = s.back) arms.unshift(s.arm); if (!arms.length) arms.push({ road: goal.road, to: 0, dir: end.dir, len: 0 });
    return this.lay(arms, end.at, goal, spec, [x, y]);
  }
  /** A point on a road, `side` metres right of its middle, with its height and the way it runs. */
  private at(m: Arm, s: number, side: number): [number, number, number, number, number] {
    const L = this.lines[m.road], len = this.len(m.road), u = clamp((m.dir > 0 ? s : len - s) / len, 0, 1) * (L.length - 1), i = Math.min(L.length - 2, u | 0), t = u - i, b = L[i], c = L[i + 1], tx = (b.tx + (c.tx - b.tx) * t) * m.dir, ty = (b.ty + (c.ty - b.ty) * t) * m.dir, l = Math.hypot(tx, ty) || 1; return [b.x + (c.x - b.x) * t + (ty / l) * side, b.y + (c.y - b.y) * t - (tx / l) * side, b.h + (c.h - b.h) * t, tx / l, ty / l];
  }
  /** Bends a line round the columns that hold up bridges overhead, where they stand in the road. */
  private round(p: number[], h: number[], room: number[], spec: BoatSpec) {
    const n = h.length, w = this.world, wide = spec.beam / 2 + 1.1, S = new Float64Array(n), way = (i: number) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), x = p[2 * b] - p[2 * a], y = p[2 * b + 1] - p[2 * a + 1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }; for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
    const posts = Array.from({ length: n }, (_, i) => [...w.near(p[2 * i], p[2 * i + 1], 16)].filter((g) => g.s.k === 'pylon' && h[i] + 0.4 <= g.s.h - STEP)), hits = (i: number, o: number) => { const [tx, ty] = way(i), x = p[2 * i] + ty * o, y = p[2 * i + 1] - tx * o; return posts[i].some((g) => segDist(x, y, g.ax, g.ay, g.bx, g.by) - g.r < wide + 0.8); };
    const O = new Float64Array(n); for (let i = 0; i < n; i++) {
      if (!posts[i].length || !hits(i, 0)) continue; let j = i; for (let k = i; k < n && S[k] - S[j] < 14; k++) if (posts[k].length && hits(k, 0)) j = k; let best = NaN; const lo = Math.min(...room.slice(2 * i, 2 * j + 2).filter((_, k) => k % 2 === 1)), hi = Math.min(...room.slice(2 * i, 2 * j + 2).filter((_, k) => k % 2 === 0));
      for (let o = 0.5; o < 24 && Number.isNaN(best); o += 0.5) for (const q of [-o, o]) { if (q > hi || q < -lo) continue; let ok = true; for (let k = Math.max(0, i - 2); k <= Math.min(n - 1, j + 2) && ok; k++) ok = !hits(k, q); if (ok) { best = q; break; } }
      if (!Number.isNaN(best)) for (let k = 0; k < n; k++) { const d = S[k] < S[i] - 6 ? S[i] - 6 - S[k] : S[k] > S[j] + 6 ? S[k] - S[j] - 6 : 0, t = clamp(1 - d / (10 + Math.abs(best) * 4), 0, 1), v = best * t * t * (3 - 2 * t); if (Math.abs(v) > Math.abs(O[k])) O[k] = v; } i = j;
    }
    const W = Array.from({ length: n }, (_, i) => way(i)); for (let i = 1; i < n; i++) { p[2 * i] += W[i][1] * O[i]; p[2 * i + 1] -= W[i][0] * O[i]; }
  }
  /** Turns a list of roads into a line to follow, with room to swing round where one meets the next. */
  private lay(arms: Arm[], a: Spot, z: Spot, spec: BoatSpec, here: [number, number]): RoadRoute {
    const R = this.world.meta.roads!, room: number[] = [0, 0], p: number[] = [...here], h: number[] = [this.lines[a.road][0].h], gates: { gate: number; a: number; b: number }[] = [], names: { n: string; i: number }[] = [], put = (x: number, y: number, q: number) => { const n = p.length; if (Math.hypot(p[n - 2] - x, p[n - 1] - y) > 0.2) { p.push(x, y); h.push(q); room.push(...slack); } }; let slack = [0, 0];
    arms.forEach((m, k) => {
      const len = this.len(m.road), side = this.keep(m.road, spec), free = R[m.road].half - spec.beam / 2 - 0.8, first = k === 0, last = k === arms.length - 1, busy = (node: number) => (this.arms.get(node)?.length ?? 1) > 2, e = R[m.road].e!, room = (o: Arm | undefined, node: number) => Math.min(len * 0.42, o && busy(node) ? this.keep(o.road, spec) + R[o.road].half * 0.5 + 7 : 6);
      let s0 = first ? (m.dir > 0 ? a.s : len - a.s) : room(arms[k - 1], m.dir > 0 ? e[0] : e[1]), s1 = last ? (m.dir > 0 ? z.s : len - z.s) : len - room(arms[k + 1], m.to); if (first) { const u = this.at(m, s0, side), d = Math.hypot(u[0] - here[0], u[1] - here[1]); s0 = Math.min(s0 + clamp(d * 2.2, 6, 45), Math.max(s0, s1 - 1)); } /* eases into her lane */ if (last && !first) s1 = Math.max(s1, s0 + 1); if (first && last) s1 = Math.max(s1, s0 + 0.5);
      const at = (s: number) => this.at(m, s, side);
      const S = at(s0); if (!first) { const n = p.length, ax = p[n - 2], ay = p[n - 1], bx = ax - p[n - 4], by = ay - p[n - 3], bl = Math.hypot(bx, by) || 1, d = Math.hypot(S[0] - ax, S[1] - ay), f = (d * 0.55) / (1 + Math.max(0, (bx * S[3] + by * S[4]) / bl)) + 0.0001, h0 = h[h.length - 1]; for (let i = 1; i < 12; i++) { const t = i / 12, o = 1 - t, q = [o * o * o, 3 * o * o * t, 3 * o * t * t, t * t * t]; put(q[0] * ax + q[1] * (ax + (bx / bl) * f) + q[2] * (S[0] - S[3] * f) + q[3] * S[0], q[0] * ay + q[1] * (ay + (by / bl) * f) + q[2] * (S[1] - S[4] * f) + q[3] * S[1], h0 + (S[2] - h0) * t); } }
      if (names[names.length - 1]?.n !== R[m.road].n) names.push({ n: R[m.road].n, i: h.length - 1 }); const g0 = h.length; slack = [Math.max(0, free - side), Math.max(0, free + side)]; for (let s = s0; s < s1; s += 4) { const q = at(s); put(q[0], q[1], q[2]); } const E = at(s1); put(E[0], E[1], E[2]); if (R[m.road].gate !== undefined) gates.push({ gate: R[m.road].gate!, a: g0 - 1, b: h.length - 1 });
    });
    h[0] = h[1] ?? h[0]; this.round(p, h, room, spec); const path = new Path(p), S = path.s; return { path, z: h, gates: gates.map((g) => ({ gate: g.gate, from: S[g.a], to: S[g.b] })), names: names.map((q) => ({ n: q.n, s: S[q.i] })) };
  }
}

/** How fast the road lets her go at each 10 m of a route. */
export function roadSpeeds(r: RoadRoute): Float32Array<ArrayBuffer> {
  const P = r.path, n = Math.ceil(P.length / 5) + 1, fine = new Float32Array(n); for (let i = 0; i < n; i++) { const s = i * 5, a = P.at(Math.max(0, s - 5)), b = P.at(Math.min(P.length - 0.01, s + 5)), k = Math.abs(Math.atan2(a[2] * b[3] - a[3] * b[2], a[2] * b[2] + a[3] * b[3])) / 10; fine[i] = Math.min(15, Math.sqrt(SIDE / Math.max(k, 1e-3))); }
  fine[n - 1] = 0; for (let i = n - 2; i >= 0; i--) fine[i] = Math.min(fine[i], Math.sqrt(fine[i + 1] ** 2 + 2 * SLOW * 5)); const out = new Float32Array(Math.ceil(P.length / 10) + 1); for (let i = 0; i < out.length; i++) out[i] = fine[Math.min(n - 1, i * 2)]; return out;
}

/** The driver on land. `Autopilot` hands over to it while she is on her wheels. */
export class RoadPilot {
  readonly route: RoadRoute; private prof: Float32Array<ArrayBuffer>; private wait = 0; private lost = 0; private asks = 0; private turning = false; private i = 0;
  constructor(route: RoadRoute) { this.route = route; this.prof = roadSpeeds(route); }
  get speeds() { return this.prof; }
  /** How high the road is a way along the route, evenly between its points. */
  up(s: number): number { const S = this.route.path.s, z = this.route.z; let a = 0, b = S.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (S[m] > s) b = m; else a = m; } const t = clamp((s - S[a]) / (S[b] - S[a] || 1), 0, 1), h = z[Math.min(a, z.length - 1)]; return h + (z[Math.min(b, z.length - 1)] - h) * t; }
  private height(s: number) { const S = this.route.path.s; while (this.i > 0 && S[this.i] > s) this.i--; while (this.i < S.length - 2 && S[this.i + 1] < s) this.i++; return this.route.z[Math.min(this.i, this.route.z.length - 1)]; }
  /** One decision. Returns 'there' once she has arrived and 'lost' if she can't get on. */
  step(ap: Autopilot, b: { x: number; y: number; h: number; vx: number; vy: number; heave: number }, spec: BoatSpec, land: Shore, shut: (gate: number) => boolean, name: (gate: number) => string, dt: number): 'there' | 'lost' | null {
    const P = this.route.path, sh = Math.sin(b.h), ch = Math.cos(b.h), u = b.vx * sh + b.vy * ch, [s, off] = P.project(b.x, b.y, ap.s), left = P.length - s, half = spec.length / 2, wide = spec.beam / 2 + 0.7; ap.s = s; const c: Controls = ap.controls;
    if (left < (this.turning ? 8 : 2.5) && Math.abs(u) < 0.8) return 'there'; if (Math.abs(off) > 45 || this.height(s) - (b.heave - rideOf(spec)) > 4) return 'lost'; /* far to one side, or down under the bridge she should be on */
    const i = Math.min(this.prof.length - 1.001, s / 10), k = i | 0, road = this.prof[k] + (this.prof[k + 1] - this.prof[k]) * (i - k), cap = ap.landKn * 0.514444; let v = Math.min(cap, road * PACE[ap.profile], Math.sqrt(2 * SLOW * Math.max(0, left - 0.5))), why = '', detail = '';
    // Whoever is in the way, or will be by the time she gets there. She waits her turn, but not for ever: a car that has stopped clear of her is passed slowly.
    let block: OnRoad | null = null, spot: [number, number, number, number] | null = null; const z = this.height(s), see = clamp((u * u) / (2 * SLOW) + 22, 26, 90); let held = false;
    for (const q of land.cars?.() ?? []) {
      if (Math.abs(q.x - b.x) > 100 || Math.abs(q.y - b.y) > 100 || Math.abs(q.h - z) > 6) continue; const f = Math.hypot(q.dx, q.dy) || 1, qv = q.v ?? 0;
      for (let d = 0; d < see + half; d += 3) {
        const at = P.at(Math.min(P.length, s + d)), t = Math.min(2.5, d / Math.max(4, u)), qx = q.x + (q.dx / f) * qv * t, qy = q.y + (q.dy / f) * qv * t, across = Math.abs((q.dx / f) * at[3] - (q.dy / f) * at[2]), need = wide + (across > 0.5 ? 2.4 : 1) + 0.3, ex = qx - at[0], ey = qy - at[1], lat = Math.abs(ex * at[3] - ey * at[2]), lon = ex * at[2] + ey * at[3], nx = q.x - at[0], ny = q.y - at[1], now = Math.abs(nx * at[3] - ny * at[2]) < need && Math.abs(nx * at[2] + ny * at[3]) < 2;
        if (!now && !(qv > 1 && lat < need && Math.abs(lon) < 2)) continue; if (d < half * 0.5 && !now) break; const along = Math.max(0, ((q.dx / f) * at[2] + (q.dy / f) * at[3]) * qv), gap = d - half - 2.4 - 3.5, w = Math.sqrt(Math.max(0, 2 * SLOW * gap) + along * along * (gap > 0 ? 1 : 0.5)); if (w < v) { v = w; held = true; why = along > 2 ? 'Following a car' : 'Giving way'; block = now && qv < 0.4 ? q : null; spot = at; } break;
      }
    }
    for (const g of this.route.gates) if (!shut(g.gate) && s + half < g.from + 2 && g.from - s < 120) { const w = Math.sqrt(2 * SLOW * Math.max(0, g.from - s - half - 12)); if (w < v) { v = w; held = true; why = `Waiting for ${name(g.gate)}`; detail = 'It opens for boats'; } }
    this.wait = held && v < 0.5 && Math.abs(u) < 0.5 ? this.wait + dt : Math.abs(u) > 2 ? 0 : this.wait; ap.waited = this.wait; if (Math.abs(u) > 2) this.asks = 0;
    // Neither can go on: after a moment the car pulls over to whichever side is nearer and has room.
    if (block && spot && this.wait > 2.5 && land.aside) {
      const q: OnRoad = block, at: number[] = spot, lat = (q.x - at[0]) * at[3] - (q.y - at[1]) * at[2], f = Math.hypot(q.dx, q.dy) || 1, across = Math.abs((q.dx / f) * at[3] - (q.dy / f) * at[2]), want = wide + 1.5 + across * 1.6; let to: [number, number] | null = null;
      const side = lat >= 0 ? 1 : -1; for (const o of [0, 1.5, 3, 5].flatMap((m) => [side * (want + m), -side * (want + m)])) { if (this.asks > 3) break; /* it has been asked, and is still in the way */ const x = q.x + at[3] * (o - lat), y = q.y - at[2] * (o - lat), g = land.ground(x, y, q.h + 0.3).z; if (Math.abs(g - q.h) < 1 && Math.abs(P.project(x, y, s)[1]) > want - 0.3 && !land.inside(x, y, q.h + 0.5) && Math.hypot(x - q.x, y - q.y) > 0.4) { to = [x, y]; break; } } land.aside(q, to); this.asks++; this.wait = 0.6;
    }
    // Steers for a spot on the line a little way ahead, and turns on the spot if that is far off her bow.
    const look = 5.5 + 0.55 * Math.abs(u) + Math.min(8, Math.abs(off) * 0.6), [tx, ty] = P.at(Math.min(P.length + 6, s + look)), err = wrap(Math.atan2(tx - b.x, ty - b.y) - b.h); this.turning = Math.abs(err) > (this.turning ? 0.2 : 1.25); /* once she turns on the spot she finishes it, so as not to swing wide off a bridge */ if (Math.abs(err) > 0.75) v = Math.min(v, 2.2); if (this.turning) v = 0; if (Math.abs(off) > 3) v = Math.min(v, 7);
    c.rudder = this.turning && Math.abs(u) < 2.6 ? clamp(err * 3, -1, 1) : Math.abs(u) < 2.6 && Math.abs(err) > 0.75 ? Math.sign(err) : clamp(Math.atan((Math.sin(err) * spec.length * 0.66) / Math.max(look, 4)) / 0.5 , -1, 1); c.sway = c.yaw = 0;
    const e = v - u; c.throttle = v < 0.3 && Math.abs(u) < 0.4 ? 0 : e > 0 ? clamp(e * 0.45 + u * 0.025, 0.05, 1) : e > -0.7 ? 0.02 : clamp(e * 0.12, -0.6, -0.04); ap.target = v; ap.braking = e < -1.5;
    this.lost = !held && Math.abs(u) < 0.3 ? this.lost + dt : 0; if (this.lost > 10) return left < 15 ? 'there' : 'lost'; /* turning right round takes five seconds */
    let on = ''; for (const q of this.route.names) if (q.s <= s + 2) on = q.n; ap.status = why || (left < 60 ? 'Pulling up' : 'Driving'); ap.detail = detail || on; return null;
  }
}
/** Whether the straight way to a spot is clear of buildings and walls, for getting to a road across open ground. */
export function clearWay(land: Shore, ax: number, ay: number, bx: number, by: number, wide: number): boolean {
  const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 4)); for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n; for (const b of land.near(x, y, wide)) { let hit = !!land.inside(x, y, b.base + 0.1); for (let k = 0; k < b.p.length && !hit; k += 2) { const m = (k + 2) % b.p.length; hit = segDist(x, y, b.p[k], b.p[k + 1], b.p[m], b.p[m + 1]) < wide; } if (hit) return false; } if (land.world.height(x, y) < 0.2 && !land.ground(x, y, land.world.height(ax, ay) + 1).paved && L > 12) return false; } return true;
}
