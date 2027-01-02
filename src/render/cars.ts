// Cars on the roads near the boat. They keep to their lane, follow the car ahead, take turns where roads meet, wait at a drawbridge that is not
// shut, and turn round where a road ends. They never share a place with another car. Nothing here draws or touches the page, so tests can run it.
import type { Road } from '../sim/world.ts';

/** One lane from the place it leaves one junction to the place it reaches the next. */
export interface Lane { road: number; to: number; from: number; /** Points in space: east, north, up. */ p: Float32Array; s: Float32Array; len: number; v: number; /** Counted from the middle of the road. */ rank: number; /** Metres right of the middle of the road, as the road runs. */ side: number; gate: number; out: Turn[]; cars: Car[]; edge: boolean }
/** The way across a junction, from the end of one lane to the start of another. */
export interface Turn { a: Lane; b: Lane; p: Float32Array; s: Float32Array; len: number; v: number; id: number; /** Other ways across that come too close to this one. */ hit: Set<number>; cars: Car[] }
export interface Car { x: number; y: number; h: number; /** The way it faces, along the ground and up it. */ dx: number; dy: number; dh: number; v: number; s: number; on: Lane | Turn; next: Turn | null; look: number; idle: number }
/** Something that drives where cars do. `s` and `c` are the way it faces, `vx` and `vy` how it moves, `floor` how high the ground is under a car. */
export interface Block { x: number; y: number; h: number; long: number; wide: number; s: number; c: number; vx: number; vy: number; floor: (x: number, y: number, h: number) => number }
export interface Loose { x: number; y: number; h: number; dx: number; dy: number; dh: number; look: number; vx: number; vy: number; vh: number; spin: number; t: number; /** Where it is pulling over to, if it was asked and not shoved. */ to?: [x: number, y: number] }
interface Junction { x: number; y: number; arms: number[]; into: number[]; turns: Turn[]; inside: Car[]; green: number; t: number; round: number }

const HALF = 2.4, GAP = 1.4, SPACE = 2 * HALF + GAP, WIDE = 2.3; // half a car, the least gap between two, and how far apart two lanes have to be
const isTurn = (o: Lane | Turn): o is Turn => 'a' in o;

/** A smooth way from the end of one line, on the way it is going, to the start of another. */
function way(a: Float32Array, b: Float32Array, round: boolean): Float32Array {
    const n = a.length / 3, A = a.subarray(3 * n - 3), Z = a.subarray(3 * n - 6), B = b, d = Math.hypot(B[0] - A[0], B[1] - A[1], 0.01), u = Math.hypot(A[0] - Z[0], A[1] - Z[1]) || 1, w = Math.hypot(B[3] - B[0], B[4] - B[1]) || 1, ax = (A[0] - Z[0]) / u, ay = (A[1] - Z[1]) / u, bx = (B[3] - B[0]) / w, by = (B[4] - B[1]) / w, k = round ? 17 : d * (0.36 + 0.16 * (1 - ax * bx - ay * by)), m = Math.max(4, Math.ceil((d + (round ? 26 : 0)) / 2)), p = new Float32Array(3 * m + 3);
    for (let i = 0; i <= m; i++) { const t = i / m, o = 1 - t, f = [o * o * o, 3 * o * o * t, 3 * o * t * t, t * t * t]; p[3 * i] = f[0] * A[0] + f[1] * (A[0] + ax * k) + f[2] * (B[0] - bx * k) + f[3] * B[0]; p[3 * i + 1] = f[0] * A[1] + f[1] * (A[1] + ay * k) + f[2] * (B[1] - by * k) + f[3] * B[1]; p[3 * i + 2] = A[2] + (B[2] - A[2]) * t; }
    return p;
}
function measure(p: Float32Array): Float32Array { const n = p.length / 3, s = new Float32Array(n); for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(p[3 * i] - p[3 * i - 3], p[3 * i + 1] - p[3 * i - 2], p[3 * i + 2] - p[3 * i - 1]); return s; }
/** Centre line of a road at even steps, with the way it runs. */
export function centre(r: Road, step = 6): { x: number; y: number; h: number; tx: number; ty: number; s: number }[] {
  const n = r.p.length / 2, S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(r.p[2 * i] - r.p[2 * i - 2], r.p[2 * i + 1] - r.p[2 * i - 1])); const L = S[n - 1], m = Math.max(2, Math.ceil(L / step)), out: { x: number; y: number; h: number; tx: number; ty: number; s: number }[] = []; let k = 1;
  for (let i = 0; i <= m; i++) { const s = (L * i) / m; while (k < n - 1 && S[k] < s) k++; const l = S[k] - S[k - 1] || 1, t = (s - S[k - 1]) / l, h = r.h; out.push({ x: r.p[2 * k - 2] + (r.p[2 * k] - r.p[2 * k - 2]) * t, y: r.p[2 * k - 1] + (r.p[2 * k + 1] - r.p[2 * k - 1]) * t, h: h ? h[k - 1] + (h[k] - h[k - 1]) * t : 2, tx: 0, ty: 0, s }); }
  out.forEach((q, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(m, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; q.tx = (b.x - a.x) / l; q.ty = (b.y - a.y) / l; }); return out;
}

export class Cars {
  readonly lanes: Lane[] = []; readonly list: Car[] = []; readonly junctions = new Map<number, Junction>(); /** Places where a car can join, so that new ones can be put in at a distance. */ private slots: { l: Lane; s: number; x: number; y: number }[] = [];
  /** Something big in the road that they stop for, if there is one: where it is, its height and half its length and width. */ block: Block | null = null; /** More of them: other players on their wheels. */ others: readonly Block[] = [];
  /** Cars she has shoved off the road. They slide, spin and come to rest, and are gone once she has left them behind. */ readonly loose: Loose[] = [];
  /** How far ahead of a car the thing in the road is, or a very long way. */
  private ahead(c: Car): number { let d = this.before(c, this.block); for (const b of this.others) d = Math.min(d, this.before(c, b)); return d; }
  private before(c: Car, b: Block | null): number {
    if (!b) return 1e9; const dx = b.x - c.x, dy = b.y - c.y; if (Math.abs(dx) > 60 || Math.abs(dy) > 60 || Math.abs(b.h - c.h) > 4) return 1e9; const f = Math.hypot(c.dx, c.dy) || 1, ux = c.dx / f, uy = c.dy / f, on = dx * ux + dy * uy, off = Math.abs(dx * uy - dy * ux), k = Math.abs(ux * b.s + uy * b.c), q = Math.sqrt(Math.max(0, 1 - k * k)); // how far it reaches along the car's way, and across it
    return on > 0 && off < b.long * q + b.wide * k + 1.3 ? Math.max(0, on - b.long * k - b.wide * q) : 1e9;
  }
  /** Where a car stands against the thing in the road, if they touch: metres to its right and ahead of its middle. */
  private touch(c: { x: number; y: number; h: number }, b: Block): [number, number] | null { const dx = c.x - b.x, dy = c.y - b.y, f = dx * b.s + dy * b.c, a = dx * b.c - dy * b.s; return Math.abs(f) < b.long + 1.2 && Math.abs(a) < b.wide + 1.1 && Math.abs(c.h - b.h) < 3.5 ? [a, f] : null; }
  /** Has a car pull over to a spot, to let her by. Without one it is taken off the road. */
  aside(c: object, to: [number, number] | null) {
    const l = this.loose.find((q) => q === c); if (l) { if (to) { l.to = to; l.t = 0; } else this.loose.splice(this.loose.indexOf(l), 1); return; }
    const i = this.list.findIndex((q) => q === c), k = this.list[i]; if (!k) return; this.drop(i); if (to) this.loose.push({ x: k.x, y: k.y, h: k.h, dx: k.dx, dy: k.dy, dh: 0, look: k.look, vx: 0, vy: 0, vh: 0, spin: 0, t: 0, to });
  }
  /** Sends whatever she runs into out of her way. Returns how fast the hardest of them was hit. */
  private shove(dt: number): number {
    const own = this.block; let hard = 0; for (const b of own ? [own, ...this.others] : this.others) for (let i = this.list.length - 1; i >= 0; i--) { const c = this.list[i], at = this.touch(c, b); if (!at) continue; const v = Math.hypot(b.vx - c.dx * c.v, b.vy - c.dy * c.v); if (v < 0.5) continue; if (b === own) hard = Math.max(hard, v); this.drop(i); const side = (Math.sign(at[0]) || 1) * (1 + v * 0.3); this.loose.push({ x: c.x, y: c.y, h: c.h, dx: c.dx, dy: c.dy, dh: 0, look: c.look, vx: b.vx * 1.15 + b.c * side, vy: b.vy * 1.15 - b.s * side, vh: Math.min(4, v * 0.28), spin: (Math.sign(at[0]) || 1) * Math.min(5, v * 0.35), t: 0 }); }
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const c = this.loose[i]; c.t += dt; if ((c.t > 12 && Math.hypot(c.x - this.bx, c.y - this.by) > 160) || this.loose.length > 24) { this.loose.splice(i, 1); continue; }
      if (c.to) { const dx = c.to[0] - c.x, dy = c.to[1] - c.y, d = Math.hypot(dx, dy), v = Math.min(2.6, d * 1.6 + 0.2); if (d < 0.1) c.to = undefined; else { c.x += (dx / d) * Math.min(d, v * dt); c.y += (dy / d) * Math.min(d, v * dt); } }
      let b = own, at = b && this.touch(c, b); for (const o of this.others) { if (at) break; b = o; at = this.touch(c, o); } if (at && b) { const side = Math.sign(at[0]) || 1, out = b.wide + 1.15 - Math.abs(at[0]); c.x += b.c * side * out * Math.min(1, dt * 8); c.y -= b.s * side * out * Math.min(1, dt * 8); c.vx = b.vx + b.c * side * 2; c.vy = b.vy - b.s * side * 2; }
      const floor = own ? own.floor(c.x, c.y, c.h) : c.h; c.vh -= 9.81 * dt; c.h += c.vh * dt; if (c.h <= floor) { c.h = Math.min(floor, c.h + 6 * dt); c.vh = c.vh < -2 ? -c.vh * 0.25 : 0; const v = Math.hypot(c.vx, c.vy), k = v > 0 ? Math.max(0, 1 - (7 * dt) / v) : 0; c.vx *= k; c.vy *= k; c.spin *= Math.exp(-dt * 2.2) * (k ? 1 : 0); }
      c.x += c.vx * dt; c.y += c.vy * dt; const s = Math.sin(c.spin * dt), k = Math.cos(c.spin * dt), dx = c.dx * k + c.dy * s; c.dy = c.dy * k - c.dx * s; c.dx = dx; const m = Math.hypot(c.dx, c.dy) || 1; c.dx /= m; c.dy /= m; c.dh = 0;
    }
    return hard;
  }
  private seed = 7; private wait = 0; private near: { l: Lane; s: number; x: number; y: number }[] = []; private bx = 0; private by = 0; private cx = 1e9; private cy = 1e9; private want: number; private reach: number;
  /** Trim at each end of each road: how far from the middle of the junction its lanes stop. */ readonly trim: [number, number][];
  /** `most` is how many cars there are at once at the most, `reach` how far off the last of them is. */
  constructor(roads: readonly Road[], halfX: number, halfY: number, most = 160, reach = 1500) {
    this.want = most; this.reach = reach; const lines = roads.map((r) => centre(r)), ends = new Map<number, { i: number; z: 0 | 1 }[]>(); roads.forEach((r, i) => { if (r.e) for (const z of [0, 1] as const) { const l = ends.get(r.e[z]); if (l) l.push({ i, z }); else ends.set(r.e[z], [{ i, z }]); } });
    const side = (i: number) => Math.max(0, ...roads[i].lanes.map(Math.abs)); this.trim = roads.map(() => [6, 6]);
    for (const [, arms] of ends) for (const a of arms) {
      const A = lines[a.i], La = A[A.length - 1].s, walk = (L: typeof A, z: number, d: number) => { const n = L.length - 1, i = Math.min(n, Math.round((d / L[n].s) * n)); return L[z ? n - i : i]; }; let t = arms.length === 1 ? 16 : arms.length === 2 ? 5 : 9;
      for (const b of arms) { if (a === b) continue; const B = lines[b.i], apart = side(a.i) + side(b.i) + WIDE; for (let d = 6; d < 120 && d < La; d += 3) { const q = walk(A, a.z, d); let m = 1e9; for (let e = 0; e < d + 40 && e < B[B.length - 1].s; e += 5) { const w = walk(B, b.z, e); m = Math.min(m, Math.hypot(w.x - q.x, w.y - q.y)); } if (m < apart) t = Math.max(t, d + 3); } }
      this.trim[a.i][a.z] = Math.min(t, Math.max(1, La * 0.42));
    }
    const spot = (i: number, s: number, d: number): [number, number, number] => { const L = lines[i], n = L.length - 1, len = L[n].s; const u = Math.min(n - 1e-6, Math.max(0, (d / len) * n)), k = u | 0, t = u - k, a = L[k], b = L[k + 1], tx = a.tx + (b.tx - a.tx) * t, ty = a.ty + (b.ty - a.ty) * t, m = Math.hypot(tx, ty) || 1; return [a.x + (b.x - a.x) * t + (ty / m) * s, a.y + (b.y - a.y) * t - (tx / m) * s, a.h + (b.h - a.h) * t]; };
    // Which lanes of another road a lane may turn into: right from the outside, left from the inside, and straight on from any.
    const heading = (a: { i: number; z: 0 | 1 }) => { const L = lines[a.i], n = L.length - 1, c = L[a.z ? n : 0], q = L[a.z ? n - Math.min(n, 5) : Math.min(n, 5)], l = Math.hypot(q.x - c.x, q.y - c.y) || 1; return [(q.x - c.x) / l, (q.y - c.y) / l]; };
    const ways = (a: { i: number; z: 0 | 1 }, s: number, b: { i: number; z: 0 | 1 }, many: boolean): number | null => {
      const ins = roads[a.i].lanes.filter((q) => q > 0 === (a.z === 1)).sort((p, q) => Math.abs(p) - Math.abs(q)), outs = roads[b.i].lanes.filter((q) => q > 0 === (b.z === 0)).sort((p, q) => Math.abs(p) - Math.abs(q)), k = ins.indexOf(s); if (!outs.length) return null; if (!many) return outs[Math.min(outs.length - 1, k)];
      const [ax, ay] = heading(a), [bx, by] = heading(b), turn = -ax * by + ay * bx, back = ax * bx + ay * by > -0.75; if (!back || Math.abs(turn) < 0.3) return outs[Math.min(outs.length - 1, k)]; return turn < 0 ? (k === ins.length - 1 ? outs[outs.length - 1] : null) : k === 0 ? outs[0] : null;
    };
    // Where the way round a sharp corner would brush a car waiting on the next road, everybody waits a little further back.
    for (const [, arms] of ends) for (let go = 0; go < 18; go++) {
      const stub = (a: { i: number; z: 0 | 1 }, s: number) => { const len = lines[a.i][lines[a.i].length - 1].s, d = this.trim[a.i][a.z]; return new Float32Array([0, 2.5, 5, 7.5].flatMap((q) => spot(a.i, s, a.z ? len - d - q : d + q))); }, rev = (p: Float32Array) => { const o = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) o.set(p.subarray(p.length - 3 - i, p.length - i), i); return o; };
      const all = arms.flatMap((a) => roads[a.i].lanes.map((s) => ({ a, s, p: stub(a, s), out: s > 0 === (a.z === 0) }))), wide = new Set<{ i: number; z: 0 | 1 }>(); for (const f of all) if (!f.out) for (const t of all) { if (!t.out || (f.a === t.a && arms.length > 1) || ways(f.a, f.s, t.a, arms.length > 2) !== t.s) continue; const w = way(rev(f.p), t.p, arms.length === 1); for (const o of all) if (o !== f && o !== t && this.close(w, o.p, o.a === f.a || o.a === t.a ? 2.8 : 3.8)) for (const q of [f.a, t.a, o.a]) wide.add(q); }
      let more = false; for (const a of wide) { const len = lines[a.i][lines[a.i].length - 1].s, t = Math.min(this.trim[a.i][a.z] + 4, len * 0.42); if (t > this.trim[a.i][a.z] + 0.5) { this.trim[a.i][a.z] = t; more = true; } } if (!more) break;
    }
    roads.forEach((r, i) => {
      if (!r.e) return; const L = lines[i], len = L[L.length - 1].s, [t0, t1] = this.trim[i], turnV = r.half > 9 ? 17 : 13; for (const s of r.lanes) {
        const at = (d: number) => spot(i, s, d), m = Math.max(2, Math.ceil((len - t0 - t1) / 6)), P: number[] = []; for (let k = 0; k <= m; k++) P.push(...at(t0 + ((len - t0 - t1) * (s > 0 ? k : m - k)) / m)); const p = new Float32Array(P), S = measure(p);
        this.lanes.push({ road: i, from: s > 0 ? r.e[0] : r.e[1], to: s > 0 ? r.e[1] : r.e[0], p, s: S, len: S[m], v: turnV, rank: r.lanes.filter((q) => q * s > 0 && Math.abs(q) < Math.abs(s)).length, side: s, gate: r.gate ?? -1, out: [], cars: [], edge: false });
      }
    });
    let id = 0; const into = new Map<number, Lane[]>(), away = new Map<number, Lane[]>(), add = (m: Map<number, Lane[]>, k: number, l: Lane) => { const q = m.get(k); if (q) q.push(l); else m.set(k, [l]); }; for (const l of this.lanes) { add(into, l.to, l); add(away, l.from, l); }
    for (const [node, arms] of ends) {
      const { i, z } = arms[0], c = lines[i][z ? lines[i].length - 1 : 0], J: Junction = { x: c.x, y: c.y, arms: arms.map((a) => a.i), into: (into.get(node) ?? []).map((l) => this.lanes.indexOf(l)), turns: [], inside: [], green: 0, t: 0, round: 0 }; this.junctions.set(node, J); const off = Math.abs(c.x) > halfX - 260 || Math.abs(c.y) > halfY - 260;
      for (const a of into.get(node) ?? []) {
        if (arms.length === 1 && off) { a.edge = true; continue; } const outs = away.get(node) ?? [];
        for (const many of arms.length > 2 ? [true, false] : [false]) { if (a.out.length) break; for (const r of new Set(outs.map((b) => b.road))) { if (r === a.road && arms.length > 1) continue; const A = arms.find((q) => q.i === a.road)!, B = arms.find((q) => q.i === r)!, s = ways(A, a.side, B, many), b = s === null ? null : outs.find((l) => l.road === r && l.side === s); if (!b) continue; const t = this.turn(a, b, id++, arms.length === 1); a.out.push(t); J.turns.push(t); } } // from a lane that would lead nowhere, anywhere will do
      }
      for (const a of J.turns) for (const b of J.turns) if (a.id < b.id && a.a !== b.a && this.close(a.p, b.p, a.a.road === b.a.road && a.b.road === b.b.road && a.b !== b.b ? 2.7 : 3.6)) { a.hit.add(b.id); b.hit.add(a.id); }
    }
    const beyond = new Set(this.lanes.flatMap((l) => (l.gate < 0 ? [] : l.out.map((t) => t.b)))); /* kept free for those coming off an opening span */ for (const l of this.lanes) if (l.gate < 0 && !beyond.has(l)) for (let s = 12; s < l.len - 12; s += 38) { const i = Math.min(l.s.length - 1, Math.round((s / l.len) * (l.s.length - 1))); this.slots.push({ l, s, x: l.p[3 * i], y: l.p[3 * i + 1] }); }
  }
  private turn(a: Lane, b: Lane, id: number, round: boolean): Turn {
    const p = way(a.p, b.p, round), n = a.p.length - 6, ax = a.p[n + 3] - a.p[n], ay = a.p[n + 4] - a.p[n + 1], bx = b.p[3] - b.p[0], by = b.p[4] - b.p[1], d = Math.hypot(b.p[0] - a.p[n + 3], b.p[1] - a.p[n + 4]);
    const s = measure(p), bend = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)); return { a, b, p, s, len: s[s.length - 1], v: round ? 4 : bend < 0.35 ? 12 : Math.max(5, Math.min(12, Math.sqrt((2.4 * d) / Math.max(0.3, 2 * Math.sin(Math.min(1.57, bend) / 2))))), id, hit: new Set(), cars: [] };
  }
  private close(p: Float32Array, q: Float32Array, m = 3.4) { for (let i = 0; i < p.length; i += 3) for (let j = 0; j < q.length; j += 3) if (Math.hypot(p[i] - q[j], p[i + 1] - q[j + 1]) < m) return true; return false; }
  private rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  private place(c: Car) {
    const { p, s, len } = c.on, n = s.length - 1; let i = Math.min(n - 1, Math.max(0, Math.floor((c.s / len) * n))); while (i > 0 && s[i] > c.s) i--; while (i < n - 1 && s[i + 1] < c.s) i++; const t = Math.min(1, Math.max(0, (c.s - s[i]) / (s[i + 1] - s[i] || 1))), a = 3 * i;
    c.x = p[a] + (p[a + 3] - p[a]) * t; c.y = p[a + 1] + (p[a + 4] - p[a + 1]) * t; c.h = p[a + 2] + (p[a + 5] - p[a + 2]) * t; let dx = p[a + 3] - p[a], dy = p[a + 4] - p[a + 1], dh = p[a + 5] - p[a + 2];
    if (i < n - 1) { const f = t, l = s[i + 1] - s[i] || 1, m = s[i + 2] - s[i + 1] || 1; dx = (dx / l) * (1 - f / 2) + ((p[a + 6] - p[a + 3]) / m) * (f / 2); dy = (dy / l) * (1 - f / 2) + ((p[a + 7] - p[a + 4]) / m) * (f / 2); dh = (dh / l) * (1 - f / 2) + ((p[a + 8] - p[a + 5]) / m) * (f / 2); } const m = Math.hypot(dx, dy, dh) || 1; c.dx = dx / m; c.dy = dy / m; c.dh = dh / m;
  }
  private choose(l: Lane): Turn | null { return l.out.length ? l.out[Math.floor(this.rnd() * l.out.length)] : null; }
  private put(l: Lane, s: number): boolean { const i = l.cars.findIndex((c) => c.s > s), a = i < 0 ? l.cars.length : i, f = l.cars[a], b = l.cars[a - 1]; if ((f && f.s - s < 26) || (b && s - b.s < 34)) return false; const c: Car = { x: 0, y: 0, h: 0, dx: 0, dy: 1, dh: 0, v: l.v * 0.8, s, on: l, next: this.choose(l), look: this.rnd(), idle: 0 }; l.cars.splice(a, 0, c); this.list.push(c); this.place(c); return true; }
  private drop(i: number) { const c = this.list[i], l = c.on.cars; l.splice(l.indexOf(c), 1); if (isTurn(c.on)) { const J = this.junctions.get(c.on.a.to)!; J.inside.splice(J.inside.indexOf(c), 1); } this.list[i] = this.list[this.list.length - 1]; this.list.pop(); }

  /** Keeps up the number of cars round a place, with new ones coming in at the far edge. `all` fills the roads close by as well. */
  private fill(x: number, y: number, all: boolean) {
    if (all || Math.hypot(x - this.cx, y - this.cy) > 120) { this.cx = x; this.cy = y; this.near = this.slots.filter((q) => Math.hypot(q.x - x, q.y - y) < this.reach); }
    for (let i = this.list.length - 1; i >= 0; i--) { const c = this.list[i]; if (Math.hypot(c.x - x, c.y - y) > this.reach + 200) this.drop(i); }
    const goal = Math.min(this.want, Math.round(this.near.length * 0.28)); for (let k = 0; k < (all ? goal * 6 : 12) && this.list.length < goal; k++) { const q = this.near[Math.floor(this.rnd() * this.near.length)]; if (!q || (!all && Math.hypot(q.x - x, q.y - y) < this.reach * 0.72)) continue; this.put(q.l, q.s); }
  }

  /** Whether a car may set off across. */
  private may(c: Car, t: Turn, J: Junction, shut: (gate: number) => boolean): boolean {
    if (t.b.gate >= 0 && !shut(t.b.gate)) return false; if (J.arms.length > 2) { const mine = J.arms[J.green % J.arms.length]; if (mine !== t.a.road) for (const l of J.into) if (this.lanes[l].road === mine) { const f = this.lanes[l].cars[this.lanes[l].cars.length - 1]; if (f?.next && this.lanes[l].len - f.s < 34 && (f.next.b === t.b || t.hit.has(f.next.id))) return false; } }
    for (const o of J.inside) { const u = o.on as Turn; if (u === t || t.hit.has(u.id)) { if (u !== t || o.s < SPACE + 1) return false; } else if (u.a === t.a && o.s < SPACE + 3) return false; }
    // Room for it on the other side, past everybody already on the way there. Nobody stops on an opening span, so there the room has to be beyond it.
    const room = (l: Lane): boolean => { const last = l.cars[0]; let n = 1; for (const o of J.inside) if ((o.on as Turn).b === l) n++; return !last || last.s > n * SPACE + 2 || (last.s > SPACE + 2 && last.v > 3 && n === 1); }; if (!room(t.b)) return false;
    if (t.b.gate >= 0) { const u = t.b.out[0], f = u?.b, n = t.b.cars.length + J.inside.length + (u?.cars.length ?? 0) + 1; if (f && (f.cars.length ? f.cars[0].s : f.len) < n * SPACE + 8 && (n > 1 || f.cars.length)) return false; }
    // Whoever has waited longest goes first, if there is anywhere for them to go.
    for (const k of J.into) { const l = this.lanes[k], o = l.cars[l.cars.length - 1]; if (l === t.a || !o?.next || o.idle < c.idle + 2 || l.len - o.s > 3 || !(o.next.b === t.b || t.hit.has(o.next.id))) continue; if (room(o.next.b) && (o.next.b.gate < 0 || shut(o.next.b.gate)) && (J.arms.length < 3 || l.road === t.a.road || J.arms[J.green % J.arms.length] === l.road)) return false; }
    return true;
  }

  /** `shut` tells whether an opening span is down and clear to drive on. Returns how hard the thing in the road ran into anybody, in m/s. */
  step(dt: number, x: number, y: number, shut: (gate: number) => boolean): number {
    this.bx = x; this.by = y; if (!this.slots.length || !(dt > 0)) return 0; if (Math.hypot(x - this.cx, y - this.cy) > this.reach * 0.6) this.fill(x, y, true); else if ((this.wait -= dt) <= 0) { this.wait = 0.4; this.fill(x, y, false); }
    const n = Math.min(4, Math.ceil(dt / 0.05)), d = Math.min(dt, 0.4) / n; let hard = 0; for (let k = 0; k < n; k++) { this.move(d, shut); if (this.block || this.others.length || this.loose.length) hard = Math.max(hard, this.shove(d)); } return hard;
  }
  private busy = new Set<Junction>();
  private move(dt: number, shut: (gate: number) => boolean) {
    this.busy.clear(); for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i], o = c.on, turning = isTurn(o), at = o.cars.indexOf(c), lead = o.cars[at + 1]; let gap = 1e9, lv = 0, top = o.v * (0.86 + 0.24 * c.look), hold = 1e9; const wall = this.ahead(c);
      if (lead) { gap = lead.s - c.s; lv = lead.v; } const left = o.len - c.s;
      if (turning) { if (!lead) { const f = o.b.cars[0]; if (f) { gap = left + f.s; lv = f.v; } } }
      else if (!lead) {
        const t = c.next; if (t) { if (left < 45) { const J = this.junctions.get(o.to)!; this.busy.add(J); top = Math.min(top, Math.sqrt(t.v * t.v + 4 * left)); const ok = this.may(c, t, J, shut); if (!ok) hold = left; else { const f = t.cars[0] ?? t.b.cars[0]; if (f) { gap = left + f.s + (t.cars.length ? 0 : t.len); lv = f.v; } } } }
        else if (o.edge && left < 4) { this.drop(i); continue; } else if (!o.edge) hold = left;
      } else if (c.next && left < 60) top = Math.min(top, Math.sqrt(c.next.v * c.next.v + 4 * left));
      // Keeps a time behind the car ahead, and eases up to a stop line.
      const near = (g: number, v: number, s0: number) => { const s = s0 + Math.max(0, c.v * 1.1 + (c.v * (c.v - v)) / 4.2); return (s / Math.max(0.3, g)) ** 2; }; let acc = ((turning ? o.b.gate : o.gate) >= 0 ? 2.6 : 1.7) * (1 - (c.v / top) ** 4 - Math.max(gap < 1e8 ? near(gap - 2 * HALF, lv, 2.2) : 0, wall < 1e8 ? near(wall - HALF, 0, 2.5) : 0, hold < 1e8 ? near(hold + 1.2, 0, 1.4) : 0)); acc = Math.max(-7, acc);
      let go = Math.max(0, c.v * dt + (acc * dt * dt) / 2); c.v = Math.max(0, c.v + acc * dt); const free = Math.min(gap - SPACE, hold, wall < 1e8 ? wall - HALF - 0.6 : 1e9); if (go > free) { go = Math.max(0, free); c.v = Math.min(c.v, go / dt); } c.s += go; c.idle = c.v < 0.2 ? c.idle + dt : 0;
      // Enter only after travelling to the end of the lane. Keeping the remainder
      // prevents a pause followed by a jump and keeps the lane coordinates in range.
      if (!turning && !lead && c.next && hold > left && c.s >= o.len) {
        const J = this.junctions.get(o.to)!;
        if (J.arms.length === 1 && Math.hypot(c.x - this.bx, c.y - this.by) > 600) { this.drop(i); continue; }
        o.cars.splice(at, 1);
        c.s -= o.len;
        c.on = c.next;
        c.on.cars.unshift(c);
        J.inside.push(c);
      }
      if (turning && c.s >= o.len) { const J = this.junctions.get(o.a.to)!; o.cars.splice(at, 1); J.inside.splice(J.inside.indexOf(c), 1); c.s -= o.len; c.on = o.b; o.b.cars.unshift(c); c.next = this.choose(o.b); } this.place(c);
    }
    // One road at a time has its turn, and hands over early when nobody on it is waiting.
    for (const J of this.busy) { if (J.arms.length < 3) continue; J.t += dt; const mine = J.arms[J.green % J.arms.length], here = J.into.some((k) => { const l = this.lanes[k]; return l.road === mine && l.cars.length && l.len - l.cars[l.cars.length - 1].s < 30; }); if (J.t > 18 || (!here && J.t > 1)) { J.green = (J.green + 1) % J.arms.length; J.t = 0; } }
  }
}
