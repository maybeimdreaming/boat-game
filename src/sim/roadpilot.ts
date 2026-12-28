// Driving herself on land: which roads to take, where on them to drive, and how fast. She keeps right, slows for bends and corners, stops
// behind cars and at a drawbridge that is not down, and pulls up at the spot on the road nearest to where she was sent.
import { centre } from '../render/cars.ts';
import { kerbside } from './city.ts';
import type { Streets } from './city.ts';
import type { Autopilot } from './autopilot.ts';
import type { BoatSpec } from './boats.ts';
import type { Controls } from './physics.ts';
import { Path } from './planner.ts';
import { STEP, rideOf } from './shore.ts';
import type { Shore } from './shore.ts';
import { Net } from './streetnet.ts';
import type { Lane } from './streetnet.ts';
import { clamp, segDist, wrap } from './world.ts';
import type { Road, World } from './world.ts';

/** A car on the road, as src/render/cars.ts keeps them. */
export interface OnRoad { x: number; y: number; h: number; dx: number; dy: number; /** None for one that is standing where it was shoved. */ v?: number }
/** A way along the roads. */
export interface RoadRoute { path: Path; /** How high the road is, for every point of the path. */ z: number[]; /** Opening spans it crosses: which, and from where to where along it. */ gates: { gate: number; from: number; to: number }[]; /** What each stretch is called, and where it starts. */ names: { n: string; s: number }[]; /** The roads themselves, and where along the path she is on each. */ legs: (Leg & { from: number; to: number })[] }
interface Spot { line: number; /** Metres along it. */ s: number; x: number; y: number; d: number }
/** A stretch of one road, the way she drives it: from `s0` to `s1`, both measured from the end she comes from. */
interface Leg { line: number; dir: 1 | -1; s0: number; s1: number }
/** The network from one junction to the next. */
interface Arm { line: number; /** Which of the junctions on that line it ends at. */ stop: number; dir: 1 | -1; len: number }
type Sample = ReturnType<typeof centre>;

/** The furthest she will go across open ground to get to a road, and the furthest from a road a place can be. */
const REACH = 160, NEAR = 1300, SIDE = 2.4 /* m/s2 in a bend */, SLOW = 2.6 /* m/s2 when she plans to slow down */, CREST = 5 /* m/s2 over the top of a hill */;
/** How much faster or slower than the cars each way of driving is. */
const PACE = { Sloth: 0.55, Chill: 0.8, Standard: 1, Hurry: 1.35 };
/** How much further she will go by main road rather than take small streets, what a turn is worth in metres, and how much road lies ahead of her with nowhere to go. */
const BACK = 1.35, TURN = 10, AHEAD = 2600;

export class Roads {
  readonly net: Net; private world: World; private lines: (Sample | undefined)[]; private base: number[] = []; private states = 0; private alive: Uint8Array | null = null; /** How often she has been down each stretch with nowhere to go. */ private been = new Map<number, number>(); private seed = 20;
  constructor(world: World, streets: Streets | null = null) {
    this.world = world; const lanes: Lane[] = []; if (streets) for (let i = 0; i < streets.n; i++) { if (streets.kind[i] === 2) continue; const a = streets.from[i], n = streets.from[i + 1] - a, p = new Float32Array(2 * n); for (let k = 0; k < n; k++) { p[2 * k] = streets.x[a + k]; p[2 * k + 1] = streets.y[a + k]; } lanes.push({ p, half: streets.half[i], street: i }); }
    this.net = new Net(world.meta.roads ?? [], lanes, (x, y) => world.height(x, y)); this.lines = new Array(this.net.lines.length); for (const l of this.net.lines) { this.base.push(this.states); this.states += l.stops.length; }
  }
  private road(i: number): Road | null { const n = this.net.lines[i].road; return n < 0 ? null : this.world.meta.roads![n]; }
  /** The middle of a road or street at even steps. A street lies on the ground. */
  private line(i: number): Sample { let L = this.lines[i]; if (!L) { const r = this.road(i); L = centre(r ?? { p: this.net.lines[i].p } as Road, 4); if (!r) for (const q of L) q.h = this.world.height(q.x, q.y); this.lines[i] = L; } return L; }
  /** The nearest spots on the roads to a point, one for each road, nearest first. `z` leaves out roads far above or below. */
  spots(x: number, y: number, within: number, z?: number): Spot[] {
    return this.net.near(x, y, within).filter((q) => { if (z === undefined) return true; const l = this.net.lines[q.line], r = this.road(q.line), [i, t] = this.net.where(l, q.s), h = r?.h ? r.h[i] + (r.h[i + 1] - r.h[i]) * t : this.world.height(q.x, q.y); return Math.abs(h - z) < 4 + q.d * 0.3; });
  }
  /** Those of a list of places that have a road near them which joins up with the roads near here. */
  linked<T extends { x: number; y: number }>(x: number, y: number, z: number, list: T[]): T[] { const on = this.reach(this.spots(x, y, REACH, z).slice(0, 3)); return list.filter((p) => this.nearest(p.x, p.y, on)); }
  private reach(from: Spot[]): (line: number) => boolean { const parts = new Set(from.map((f) => this.net.part(f.line)).filter((p) => p >= 0)), own = new Set(from.map((f) => f.line)); return (l) => own.has(l) || parts.has(this.net.part(l)); }
  private nearest(x: number, y: number, on: (line: number) => boolean): Spot | undefined { for (const r of [90, 350, NEAR]) { const q = this.spots(x, y, r).find((s) => on(s.line)); if (q) return q; } return undefined; }
  /** How far right of the middle of a road she keeps: in the outside lane, with all four wheels on the tarmac and clear of what stands in the middle. In a small street she takes the middle, or what the parked cars leave of it. */
  private keep(i: number, dir: 1 | -1, s: BoatSpec) {
    const r = this.road(i), w = s.beam / 2 + 0.7; if (!r) { const l = this.net.lines[i], h = l.half; return h >= 6 ? clamp(h - 2.4 - w, 0, 2.5) : h >= 4.5 ? -kerbside(l.street) * dir * clamp(h - w, 0, 1.05) : 0; }
    const lane = Math.max(0, ...r.lanes.map(Math.abs)); return Math.max(0, Math.min(r.half - w - (lane > 5 ? 0.9 : 0.1) /* off the edge line, where there is a lane to spare on her left */, Math.max(lane, r.half > 7 ? w + 0.5 : w)));
  }
  /** The ways on from a junction she has come to along `a`, without turning back unless it is the end of a main road and there is nothing else. */
  private on(a: Arm, back = true): Arm[] {
    const { net } = this, out: Arm[] = [], at = net.nodes[net.lines[a.line].stops[a.stop].node].at; for (const { line, stop } of at) for (const dir of [1, -1] as const) { if (line === a.line && dir !== a.dir) continue; const S = net.lines[line].stops, n = S[stop + dir]; if (n) out.push({ line, stop: stop + dir, dir, len: Math.abs(n.s - S[stop].s) }); }
    if (back && !out.length && at.length === 1 && net.lines[a.line].road >= 0) { const S = net.lines[a.line].stops, n = S[a.stop - a.dir]; if (n) out.push({ line: a.line, stop: a.stop - a.dir, dir: -a.dir as 1 | -1, len: Math.abs(n.s - S[a.stop].s) }); } return out;
  }
  /** The first junction beyond a spot. */
  private next(line: number, s: number, dir: 1 | -1): number { const S = this.net.lines[line].stops; if (dir > 0) { const i = S.findIndex((q) => q.s > s + 0.5); return i; } for (let i = S.length - 1; i >= 0; i--) if (S[i].s < s - 0.5) return i; return -1; }
  /** Where she could get on to a road from here. Already on one, she does not cut across to another. */
  private start(x: number, y: number, z: number, open: (x: number, y: number) => boolean): Spot[] { const all = this.spots(x, y, REACH, z), on = all.filter((q) => q.d < this.net.lines[q.line].half + 1), out = on.slice(0, 3); if (!on.length) for (const q of all) { if (open(q.x, q.y)) out.push(q); if (out.length > 2) break; } return out; }
  /** What it is worth, in metres, not to have to turn round to drive a road that way. */
  private away(f: Spot, dir: 1 | -1, h: number, spec: BoatSpec): number { const L = this.line(f.line), l = this.net.lines[f.line], q = L[clamp(Math.round((f.s / l.len) * (L.length - 1)), 0, L.length - 1)], a = Math.abs(wrap(Math.atan2(q.tx * dir, q.ty * dir) - h)); return a * 25 + (a > 1.4 && q.h - this.world.height(q.x, q.y) > 1.2 && l.half < spec.length * 0.42 ? 2000 : 0) /* no turning round on a narrow bridge */; }
  /** The way from where she is, facing `h`, to a spot near `to`. Null if there is no way by road. */
  route(x: number, y: number, h: number, z: number, to: readonly [number, number], spec: BoatSpec, open: (x: number, y: number) => boolean = () => true): RoadRoute | null {
    const { net } = this, from = this.start(x, y, z, open); if (!from.length) return null;
    // Of the roads near the goal, the closest that she can get to.
    const goal = this.nearest(to[0], to[1], this.reach(from)); if (!goal) return null;
    interface Step { /** Its cost and at least what is still to come. */ f: number; cost: number; arm: Arm; back: Step | null; at: Spot; end: boolean } const heap: Step[] = [], done = new Uint8Array(this.states * 2), worth = (l: number) => (net.lines[l].road >= 0 ? 1 : net.lines[l].half < 4 ? BACK * 1.2 : BACK);
    const push = (q: Step) => { let i = heap.push(q) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p].f <= q.f) break; heap[i] = heap[p]; i = p; } heap[i] = q; };
    const pop = (): Step => { const top = heap[0], q = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].f < heap[c].f) c++; if (heap[c].f >= q.f) break; heap[i] = heap[c]; i = c; } heap[i] = q; } return top; };
    /** On along a line from `s`: to the goal if it is on this stretch, and to the next junction. */
    const go = (line: number, s: number, dir: 1 | -1, stop: number, cost: number, back: Step | null, at: Spot) => {
      const S = net.lines[line].stops, w = worth(line), e = stop >= 0 ? S[stop]?.s : undefined, g = (goal.s - s) * dir; if (line === goal.line && g >= 0 && (e === undefined || g <= (e - s) * dir)) push({ f: cost + g * w, cost: cost + g * w, arm: { line, stop: -1, dir, len: g }, back, at, end: true });
      if (e !== undefined) { const c = cost + Math.abs(e - s) * w, n = net.nodes[S[stop].node]; push({ f: c + Math.hypot(n.x - goal.x, n.y - goal.y) * 0.98, cost: c, arm: { line, stop, dir, len: Math.abs(e - s) }, back, at, end: false }); }
    };
    for (const f of from) for (const dir of [1, -1] as const) go(f.line, f.s, dir, this.next(f.line, f.s, dir), f.d * 2 + this.away(f, dir, h, spec), null, f);
    let end: Step | null = null; while (heap.length) {
      const c = pop(); if (c.end) { end = c; break; } const a = c.arm, id = 2 * (this.base[a.line] + a.stop) + (a.dir > 0 ? 1 : 0); if (done[id]) continue; done[id] = 1; const S = net.lines[a.line].stops;
      for (const { line, stop } of net.nodes[S[a.stop].node].at) if (line === goal.line) for (const dir of [1, -1] as const) if (!net.lines[line].stops[stop + dir] && (line !== a.line || dir === a.dir)) go(line, net.lines[line].stops[stop].s, dir, -1, c.cost + (line === a.line ? 0 : TURN), c, c.at); // up a dead end, where the goal is
      for (const n of this.on(a)) go(n.line, net.lines[n.line].stops[n.stop - n.dir].s, n.dir, n.stop, c.cost + (n.line !== a.line ? TURN : n.dir !== a.dir ? 60 : 0), c, c.at);
    }
    if (!end) return null; const arms: Arm[] = []; for (let s: Step | null = end; s; s = s.back) arms.unshift(s.arm); return this.lay(this.legs(arms, end.at.s, goal.s), spec, [x, y]);
  }
  /** Strings stretches together: straight on along one road is all one leg. */
  private legs(arms: Arm[], from: number, to?: number): Leg[] {
    const out: Leg[] = []; let s = from; for (const [k, a] of arms.entries()) {
      const l = this.net.lines[a.line], S = l.stops, e = a.stop >= 0 ? S[a.stop].s : to ?? s, b = k ? (a.stop >= 0 ? S[a.stop - a.dir].s : out[out.length - 1].line === a.line ? ((e - s) * a.dir > -0.5 ? s : a.dir > 0 ? 0 : l.len) : S[this.stopAt(a.line, arms[k - 1])].s) : s, u = (q: number) => (a.dir > 0 ? q : l.len - q), last = out[out.length - 1];
      if (last && last.line === a.line && last.dir === a.dir && Math.abs(last.s1 - u(b)) < 1 /* not past where a ring closes */) last.s1 = u(e); else out.push({ line: a.line, dir: a.dir, s0: u(b), s1: u(e) }); s = e;
    } return out;
  }
  /** Which junction of a line it is that she comes to by another. */
  private stopAt(line: number, by: Arm): number { const n = this.net.lines[by.line].stops[by.stop].node; return this.net.lines[line].stops.findIndex((q) => q.node === n); }

  /** Somewhere to drive with nowhere to go: on from where she is, or on from the end of `now` with what is left of it first. Null if she is not near a road. */
  roam(x: number, y: number, h: number, z: number, spec: BoatSpec, now: { route: RoadRoute; s: number } | null = null, open: (x: number, y: number) => boolean = () => true): RoadRoute | null {
    const { net } = this; let legs: Leg[], a: Arm | null; const S = (l: number) => net.lines[l].stops, k = now ? now.route.legs.findIndex((q) => now.s < q.to) : -1;
    if (now && k >= 0) {
      const q = now.route.legs[k], at = net.near(x, y, 30).find((p) => p.line === q.line); if (!at) return null; const u = q.dir > 0 ? at.s : net.lines[q.line].len - at.s; legs = now.route.legs.slice(k).map((l) => ({ line: l.line, dir: l.dir, s0: l.s0, s1: l.s1 })); legs[0].s0 = Math.min(u, legs[0].s1 - 1);
      const e = legs[legs.length - 1], s = e.dir > 0 ? e.s1 : net.lines[e.line].len - e.s1, i = S(e.line).findIndex((p) => Math.abs(p.s - s) < 1); if (i < 0) return null; a = { line: e.line, stop: i, dir: e.dir, len: 0 };
    } else {
      const from = this.start(x, y, z, open); let best = Infinity, f: Spot | null = null; a = null; for (const q of from) for (const d of [1, -1] as const) { const n = this.next(q.line, q.s, d); if (n < 0) continue; const m: Arm = { line: q.line, stop: n, dir: d, len: Math.abs(S(q.line)[n].s - q.s) }, c = q.d * 2 + this.away(q, d, h, spec) + (this.on(m, false).length ? 0 : 600); if (c < best) { best = c; f = q; a = m; } }
      if (!f || !a) return null; legs = this.legs([a], f.s);
    }
    let L = legs.reduce((s, q) => s + Math.abs(q.s1 - q.s0), 0); const arms: Arm[] = []; while (L < AHEAD && arms.length < 200) {
      const on = this.on(a!, false); if (!on.length) break; const w = on.map((n) => { const id = this.edge(n), l = net.lines[n.line]; return (this.lasting()[id] ? 1 : 0.004) * (l.road >= 0 ? 1 : (l.half < 4 ? 0.25 : 1) * (net.lines[a!.line].road >= 0 ? 0.03 : 0.2)) * (n.line === a!.line ? 5 : 1) / (1 + 3 * (this.been.get(id) ?? 0)); });
      let r = this.chance() * w.reduce((p, q) => p + q, 0), i = 0; while (i < w.length - 1 && (r -= w[i]) > 0) i++; a = on[i]; const id = this.edge(a); this.been.set(id, (this.been.get(id) ?? 0) + 1); arms.push(a); L += a.len;
    }
    for (const n of arms) { const l = net.lines[n.line], u = (s: number) => (n.dir > 0 ? s : l.len - s), last = legs[legs.length - 1], e = u(l.stops[n.stop].s), b = u(l.stops[n.stop - n.dir].s); if (last.line === n.line && last.dir === n.dir && Math.abs(last.s1 - b) < 1) last.s1 = e; else legs.push({ line: n.line, dir: n.dir, s0: b, s1: e }); }
    return this.lay(legs, spec, [x, y]);
  }
  private chance() { return (this.seed = (this.seed * 48271) % 2147483647) / 2147483647; }
  /** A stretch between two junctions, by the lower of them. */
  private edge(a: Arm) { return this.base[a.line] + Math.min(a.stop, a.stop - a.dir); }
  /** Which stretches are not just the way to a dead end. */
  private lasting(): Uint8Array {
    if (this.alive) return this.alive; const { net } = this, on = this.alive = new Uint8Array(this.states), deg = net.nodes.map(() => 0); net.lines.forEach((l, n) => { for (let i = 0; i + 1 < l.stops.length; i++) { on[this.base[n] + i] = 1; deg[l.stops[i].node]++; deg[l.stops[i + 1].node]++; } });
    const todo = deg.flatMap((d, i) => (d === 1 ? [i] : [])); while (todo.length) { const i = todo.pop()!; if (deg[i] !== 1) continue; for (const { line, stop } of net.nodes[i].at) for (const d of [0, -1]) { const e = this.base[line] + stop + d, q = net.lines[line].stops[stop + (d ? -1 : 1)]; if (!q || !on[e]) continue; on[e] = 0; deg[i]--; if (--deg[q.node] === 1) todo.push(q.node); } } return on;
  }
  /** A point on a road, `side` metres right of its middle, with its height and the way it runs. */
  private at(m: Leg, s: number, side: number): [number, number, number, number, number] {
    const L = this.line(m.line), len = this.net.lines[m.line].len, u = clamp((m.dir > 0 ? s : len - s) / len, 0, 1) * (L.length - 1), i = Math.min(L.length - 2, u | 0), t = u - i, b = L[i], c = L[i + 1], tx = (b.tx + (c.tx - b.tx) * t) * m.dir, ty = (b.ty + (c.ty - b.ty) * t) * m.dir, l = Math.hypot(tx, ty) || 1; return [b.x + (c.x - b.x) * t + (ty / l) * side, b.y + (c.y - b.y) * t - (tx / l) * side, b.h + (c.h - b.h) * t, tx / l, ty / l];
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
  private lay(legs: Leg[], spec: BoatSpec, here: [number, number]): RoadRoute {
    const { net } = this, room: number[] = [0, 0], p: number[] = [...here], h: number[] = [this.at(legs[0], legs[0].s0, 0)[2]], gates: { gate: number; a: number; b: number }[] = [], names: { n: string; i: number }[] = [], marks: { a: number; b: number }[] = [], put = (x: number, y: number, q: number) => { const n = p.length; if (Math.hypot(p[n - 2] - x, p[n - 1] - y) > 0.2) { p.push(x, y); h.push(q); room.push(...slack); } }; let slack = [0, 0];
    legs.forEach((m, k) => {
      const r = this.road(m.line), half = net.lines[m.line].half, len = m.s1 - m.s0, side = this.keep(m.line, m.dir, spec), free = Math.max(0, half - spec.beam / 2 - 0.8), first = k === 0, last = k === legs.length - 1;
      const room = (o: Leg | undefined, s: number, t: number) => { if (!o) return 0; const u = this.at(m, s, 0), v = this.at(o, t, 0), bend = Math.abs(Math.atan2(u[3] * v[4] - u[4] * v[3], u[3] * v[3] + u[4] * v[4])), apart = Math.hypot(u[0] - v[0], u[1] - v[1]); return Math.min(len * 0.42, 6 + apart * 0.6 + Math.abs(this.keep(o.line, o.dir, spec) - this.keep(m.line, m.dir, spec)) * 5 * Math.max(0, 1 - bend / 0.6) /* moves over gently where a road only gets wider */ + (Math.abs(this.keep(o.line, o.dir, spec)) + net.lines[o.line].half * 0.5 + 1) * Math.min(1, bend / 0.9)); };
      let s0 = m.s0 + (first ? 0 : room(legs[k - 1], m.s0, legs[k - 1].s1)), s1 = m.s1 - (last ? 0 : room(legs[k + 1], m.s1, legs[k + 1].s0)); if (first) { const u = this.at(m, s0, side), d = Math.hypot(u[0] - here[0], u[1] - here[1]); s0 = Math.min(s0 + clamp(d * 2.2, 6, 45), Math.max(s0, s1 - 1)); } /* eases into her lane */ s1 = Math.max(s1, s0 + 0.5);
      const at = (s: number) => this.at(m, s, side);
      const S = at(s0); if (!first) { const n = p.length, ax = p[n - 2], ay = p[n - 1], bx = ax - p[n - 4], by = ay - p[n - 3], bl = Math.hypot(bx, by) || 1, d = Math.hypot(S[0] - ax, S[1] - ay), f = (d * 0.55) / (1 + Math.max(0, (bx * S[3] + by * S[4]) / bl)) + 0.0001, h0 = h[h.length - 1], W = this.world, low = (x: number, y: number, z: number) => Math.abs(z - W.height(x, y)) < 1.8, flat = low(ax, ay, h0) && low(S[0], S[1], S[2]) /* both on the ground, so the corner lies on it too */; for (let i = 1; i < 12; i++) { const t = i / 12, o = 1 - t, q = [o * o * o, 3 * o * o * t, 3 * o * t * t, t * t * t], turn = (x: number, y: number, z: number) => put(x, y, flat ? Math.max(W.height(x, y), Math.min(z, W.height(x, y) + 1)) : z); turn(q[0] * ax + q[1] * (ax + (bx / bl) * f) + q[2] * (S[0] - S[3] * f) + q[3] * S[0], q[0] * ay + q[1] * (ay + (by / bl) * f) + q[2] * (S[1] - S[4] * f) + q[3] * S[1], h0 + (S[2] - h0) * t); } }
      const n = r?.n ?? ''; if (names[names.length - 1]?.n !== n) names.push({ n, i: h.length - 1 }); const g0 = h.length; slack = [Math.max(0, free - side), Math.max(0, free + side)]; for (let s = s0; s < s1; s += 4) { const q = at(s); put(q[0], q[1], q[2]); } const E = at(s1); put(E[0], E[1], E[2]); if (r?.gate !== undefined) gates.push({ gate: r.gate, a: g0 - 1, b: h.length - 1 }); marks.push({ a: g0 - 1, b: h.length - 1 });
    });
    h[0] = h[1] ?? h[0]; this.round(p, h, room, spec); const path = new Path(p), S = path.s; return { path, z: h, gates: gates.map((g) => ({ gate: g.gate, from: S[g.a], to: S[g.b] })), names: names.map((q) => ({ n: q.n, s: S[q.i] })), legs: legs.map((l, i) => ({ ...l, from: S[marks[i].a], to: S[marks[i].b] })) };
  }
}

/** How fast the road lets her go at each 10 m of a route. */
export function roadSpeeds(r: RoadRoute): Float32Array<ArrayBuffer> {
  const P = r.path, n = Math.ceil(P.length / 5) + 1, fine = new Float32Array(n), slow = new Float32Array(n).fill(SLOW); for (let i = 0; i < n; i++) { const s = i * 5, a = P.at(Math.max(0, s - 5)), b = P.at(Math.min(P.length - 0.01, s + 5)), k = Math.abs(Math.atan2(a[2] * b[3] - a[3] * b[2], a[2] * b[2] + a[3] * b[3])) / 10; fine[i] = Math.min(15, Math.sqrt(SIDE / Math.max(k, 1e-3))); }
  { // over the top of a hill no faster than her wheels stay down
    const S = P.s, up = new Float32Array(n); for (let i = 0, k = 0; i < n; i++) { const s = Math.min(P.length, i * 5); while (k < S.length - 2 && S[k + 1] < s) k++; const a = r.z[Math.min(k, r.z.length - 1)], b = r.z[Math.min(k + 1, r.z.length - 1)]; up[i] = a + (b - a) * Math.min(1, Math.max(0, (s - S[k]) / (S[k + 1] - S[k] || 1))); }
    for (let i = 2; i < n - 2; i++) { const bend = (2 * up[i] - up[i - 2] - up[i + 2]) / 100; if (bend > 0.02) fine[i] = Math.min(fine[i], Math.max(4, Math.sqrt(CREST / bend))); }
    for (let i = 0; i < n - 1; i++) slow[i] = clamp(SLOW - 1.7 * (up[i] - up[i + 1]), 0.8, SLOW); /* brakes hold her less going downhill */
  }
  fine[n - 1] = 0; for (let i = n - 2; i >= 0; i--) fine[i] = Math.min(fine[i], Math.sqrt(fine[i + 1] ** 2 + 2 * slow[i] * 5)); const out = new Float32Array(Math.ceil(P.length / 10) + 1); for (let i = 0; i < out.length; i++) out[i] = fine[Math.min(n - 1, i * 2)]; return out;
}

/** The driver on land. `Autopilot` hands over to it while she is on her wheels. */
export class RoadPilot {
  readonly route: RoadRoute; private prof: Float32Array<ArrayBuffer>; private wait = 0; private lost = 0; private asks = 0; private turning = false; private i = 0; private far = 0; private stall = 0; private mark = 0; private push = 0; private back = 0;
  constructor(route: RoadRoute) { this.route = route; this.prof = roadSpeeds(route); }
  get speeds() { return this.prof; }
  /** How high the road is a way along the route, evenly between its points. */
  up(s: number): number { const S = this.route.path.s, z = this.route.z; let a = 0, b = S.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (S[m] > s) b = m; else a = m; } const t = clamp((s - S[a]) / (S[b] - S[a] || 1), 0, 1), h = z[Math.min(a, z.length - 1)]; return h + (z[Math.min(b, z.length - 1)] - h) * t; }
  private height(s: number) { const S = this.route.path.s; while (this.i > 0 && S[this.i] > s) this.i--; while (this.i < S.length - 2 && S[this.i + 1] < s) this.i++; return this.route.z[Math.min(this.i, this.route.z.length - 1)]; }
  /** One decision. Returns 'there' once she has arrived and 'lost' if she can't get on. */
  step(ap: Autopilot, b: { x: number; y: number; h: number; vx: number; vy: number; heave: number }, spec: BoatSpec, land: Shore, shut: (gate: number) => boolean, name: (gate: number) => string, dt: number): 'there' | 'lost' | null {
    const P = this.route.path, sh = Math.sin(b.h), ch = Math.cos(b.h), u = b.vx * sh + b.vy * ch, [at0, off] = P.project(b.x, b.y, ap.s); if (at0 > this.far || at0 < this.far - 40) this.far = at0; /* where the way doubles back, the start of the turn can be nearer than its end: she never goes round again */ const s = Math.max(at0, this.far - 3); if (Math.abs(this.far - this.mark) > 1.5) { this.mark = this.far; this.stall = 0; } const left = P.length - s, half = spec.length / 2, wide = spec.beam / 2 + 0.7; ap.s = s; const c: Controls = ap.controls;
    if (left < (this.turning ? 8 : 2.5) && Math.abs(u) < 0.8) return 'there'; if (Math.abs(off) > 45 || this.height(s) - (b.heave - rideOf(spec)) > 4) return left < 10 && Math.abs(off) < 16 ? 'there' : 'lost'; /* far to one side, or down under the bridge she should be on */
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
    const look = 5.5 + 0.55 * Math.abs(u) + Math.min(8, Math.abs(off) * 0.6), [tx, ty] = P.at(Math.min(P.length + 6, s + look)), err = wrap(Math.atan2(tx - b.x, ty - b.y) - b.h); this.turning = Math.abs(err) > (this.turning ? 0.2 : 1.25); /* once she turns on the spot she finishes it, so as not to swing wide off a bridge */ if (Math.abs(err) > 0.75) v = Math.min(v, 2.2); if (this.turning) v = 0;
    // Getting nowhere: she aims further on, and if something is in front of her she backs off it first.
    this.stall = held ? 0 : this.stall + dt; if (this.stall > 7 && Math.hypot(P.at(Math.min(P.length, this.far + 5))[0] - b.x, P.at(Math.min(P.length, this.far + 5))[1] - b.y) < 16) { this.far = this.mark = Math.min(P.length, this.far + 4); this.stall = 5.5; }
    this.push = c.throttle > 0.4 && Math.abs(u) < 0.5 ? this.push + dt : 0; if (this.push > 1.5) { this.back = 3; this.push = 0; } this.back -= dt; if (this.back > 0.8) { this.stall = Math.min(this.stall, 5.5); v = -1.6; this.turning = false; } if (Math.abs(off) > 3) v = Math.min(v, 7);
    c.rudder = this.turning && Math.abs(u) < 2.6 ? clamp(err * 3, -1, 1) : Math.abs(u) < 2.6 && Math.abs(err) > 0.75 ? Math.sign(err) : clamp(Math.atan((Math.sin(err) * spec.length * 0.66) / Math.max(look, 4)) / 0.5 , -1, 1); c.sway = c.yaw = 0;
    const e = v - u; c.throttle = v < 0.3 && v > -0.5 && Math.abs(u) < 0.4 ? 0 : e > 0 ? clamp(e * 0.45 + u * 0.025, 0.05, 1) : e > -0.7 ? 0.02 : e < -3 ? clamp(e * 0.2, -1, -0.6) : clamp(e * 0.12, -0.6, -0.04); ap.target = v; ap.braking = e < -1.5;
    this.lost = !held && Math.abs(u) < 0.3 ? this.lost + dt : 0; if (this.lost > 10) return left < 15 ? 'there' : 'lost'; /* turning right round takes five seconds */
    let on = ''; for (const q of this.route.names) if (q.s <= s + 2) on = q.n; ap.status = why || (left < 60 ? 'Pulling up' : 'Driving'); ap.detail = detail || on; return null;
  }
}
/** Whether the straight way to a spot is clear of buildings and walls, for getting to a road across open ground. */
export function clearWay(land: Shore, ax: number, ay: number, bx: number, by: number, wide: number): boolean {
  const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 4)); for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n; for (const b of land.near(x, y, wide)) { let hit = !!land.inside(x, y, b.base + 0.1); for (let k = 0; k < b.p.length && !hit; k += 2) { const m = (k + 2) % b.p.length; hit = segDist(x, y, b.p[k], b.p[k + 1], b.p[m], b.p[m + 1]) < wide; } if (hit) return false; } if (land.world.height(x, y) < 0.2 && !land.ground(x, y, land.world.height(ax, ay) + 1).paved && L > 12) return false; } return true;
}
