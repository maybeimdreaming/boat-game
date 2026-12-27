// Joins the roads of a place into one network, once its towns and bridges are drawn: bridges to roads, roads to each other, and all of it to the ground.
import type { Road } from '../../src/sim/world.ts';
import type { Builder } from './build.ts';
import { along, clamp, smooth } from './shape.ts';
import type { Canvas, Pt } from './shape.ts';

const r1 = (v: number) => Math.round(v * 10) / 10, dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
interface Piece { n: string; half: number; lanes: number[]; p: Pt[]; h: number[]; /** Height fixed, on a bridge. */ deck: boolean; gate?: number; own?: boolean; a: number; b: number; link?: boolean }
interface Node { x: number; y: number; h: number | null }
/** How the ground is cut and filled along a road: cells to change, with the height wanted and how much it counts. */
export type Grade = Map<number, [number, number]>;
/** What it adds to a road to run right beside another, or not far off. */
const BESIDE = [0, 5, 0.8];
const STEEP = 0.085, CELL = 30, FAR = 9000;

/** Nearest place on a line: the segment, how far along it, and the distance. */
function onto(p: readonly Pt[], x: number, y: number): { i: number; t: number; d: number; q: Pt } {
  let best = { i: 0, t: 0, d: 1e9, q: p[0] as Pt }; for (let i = 0; i + 1 < p.length; i++) { const [ax, ay] = p[i], ex = p[i + 1][0] - ax, ey = p[i + 1][1] - ay, l = ex * ex + ey * ey, t = l ? clamp(((x - ax) * ex + (y - ay) * ey) / l, 0, 1) : 0, X = ax + ex * t, Y = ay + ey * t, d = Math.hypot(X - x, Y - y); if (d < best.d) best = { i, t, d, q: [X, Y] }; } return best;
}
/** Rounds the corners of a line. */
export function bends(q: readonly Pt[], most = 130): Pt[] {
  const out: Pt[] = [q[0]]; for (let i = 1; i + 1 < q.length; i++) { const [a, b, c] = [q[i - 1], q[i], q[i + 1]], u = dist(a, b), v = dist(b, c), t = Math.min(most, u * (i === 1 ? 0.8 : 0.48), v * (i === q.length - 2 ? 0.8 : 0.48)), A: Pt = [b[0] + ((a[0] - b[0]) * t) / u, b[1] + ((a[1] - b[1]) * t) / u], C: Pt = [b[0] + ((c[0] - b[0]) * t) / v, b[1] + ((c[1] - b[1]) * t) / v], turn = Math.hypot((b[0] - a[0]) / u - (c[0] - b[0]) / v, (b[1] - a[1]) / u - (c[1] - b[1]) / v); if (turn < 0.02) { out.push(b); continue; } const m = Math.max(3, Math.ceil(turn * 9)); for (let k = 0; k <= m; k++) { const s = k / m, o = 1 - s; out.push([o * o * A[0] + 2 * o * s * b[0] + s * s * C[0], o * o * A[1] + 2 * o * s * b[1] + s * s * C[1]]); } }
  out.push(q[q.length - 1]); return out;
}
const length = (p: readonly Pt[]) => p.reduce((s, q, i) => (i ? s + dist(q, p[i - 1]) : 0), 0);

export class Net {
  readonly pieces: Piece[] = []; readonly nodes: Node[] = []; private b: Builder; private c: Canvas; /** What could not be joined, for the baker to say. */ readonly loose: string[] = [];
  constructor(b: Builder) { this.b = b; this.c = b.c; }

  private node(x: number, y: number, h: number | null = null): number { for (let i = 0; i < this.nodes.length; i++) { const n = this.nodes[i]; if (Math.hypot(n.x - x, n.y - y) < 14) { if (n.h === null) n.h = h; return i; } } this.nodes.push({ x, y, h }); return this.nodes.length - 1; }
  private add(r: Omit<Piece, 'a' | 'b'>): Piece | null { if (r.p.length < 2 || length(r.p) < 1) return null; const z = r.p.length - 1, q: Piece = { ...r, a: this.node(...r.p[0], r.deck ? r.h[0] : null), b: this.node(...r.p[z], r.deck ? r.h[z] : null) }; if (q.a === q.b) return null; for (const [i, n] of [[0, q.a], [z, q.b]] as const) q.p[i] = [this.nodes[n].x, this.nodes[n].y]; this.pieces.push(q); return q; }
  /** Cuts a piece in two at a point on it. Close to an end, that end will do. */
  private split(q: Piece, x: number, y: number): number {
    const o = onto(q.p, x, y); if (dist(o.q, q.p[0]) < 26) return q.a; if (dist(o.q, q.p[q.p.length - 1]) < 26) return q.b; const h = q.deck ? q.h[o.i] + (q.h[o.i + 1] - q.h[o.i]) * o.t : null, n = this.node(o.q[0], o.q[1], h), at: Pt = [this.nodes[n].x, this.nodes[n].y];
    const tail: Piece = { ...q, p: [at, ...q.p.slice(o.i + 1)], h: q.deck ? [h!, ...q.h.slice(o.i + 1)] : [], a: n, b: q.b }; q.p = [...q.p.slice(0, o.i + 1), at]; q.h = q.deck ? [...q.h.slice(0, o.i + 1), h!] : []; q.b = n; this.pieces.push(tail); return n;
  }
  private degree(n: number) { return this.pieces.reduce((s, q) => s + (q.a === n ? 1 : 0) + (q.b === n ? 1 : 0), 0); }
  private group(): Int32Array { const g = new Int32Array(this.nodes.length).map((_, i) => i), top = (i: number): number => { while (g[i] !== i) i = g[i] = g[g[i]]; return i; }; for (const q of this.pieces) g[top(q.a)] = top(q.b); return g.map((_, i) => top(i)); }

  /** Roads on the ground and roads in the air, as the builder has them, with bridges put in where the ground runs out. */
  private gather() {
    const b = this.b, c = this.c, all = b.roads.splice(0), pts = (r: Road): Pt[] => Array.from({ length: r.p.length / 2 }, (_, i) => [r.p[2 * i], r.p[2 * i + 1]]), put = (r: Road) => this.add({ n: r.n, half: r.half, lanes: r.lanes, p: pts(r), h: r.h ? [...r.h] : [], deck: !!r.h, gate: r.gate, own: r.own });
    for (const r of all) if (r.h) put(r);
    for (const [x, y] of b.forks) for (const q of [...this.pieces]) if (q.deck && ![q.a, q.b].some((n) => Math.hypot(this.nodes[n].x - x, this.nodes[n].y - y) < 14) && onto(q.p, x, y).d < 3) this.split(q, x, y);
    for (const r of all) {
      if (r.h) continue; const v = along(pts(r), 10, false, 0), wet = v.map((q) => c.shoreDist(q.x, q.y) < 9); v.push({ ...v[v.length - 1], x: r.p[r.p.length - 2], y: r.p[r.p.length - 1] }); wet.push(wet[wet.length - 1]);
      let i = 0; const line = (a: number, z: number): Pt[] => v.slice(a, z + 1).map((q) => [q.x, q.y]); let first = 0; while (first < v.length && wet[first]) first++; let last = v.length - 1; while (last > first && wet[last]) last--; i = first; // an end that hangs out over the water is no use to anybody
      for (let k = first; k <= last; k++) {
        if (!wet[k]) continue; let e = k; while (e < last && wet[e + 1]) e++; const from = Math.max(i, k - 2), to = Math.min(last, e + 2), mark = b.roads.length; b.causeway(r.n, line(from, to), { w: 2 * r.half + 2, half: r.half, lanes: r.lanes, low: 3.9, every: 26 });
        const made = b.roads.splice(mark), A = made[0], Z = made[made.length - 1], a: Pt = [A.p[0], A.p[1]], z: Pt = [Z.p[Z.p.length - 2], Z.p[Z.p.length - 1]]; for (const m of made) put(m);
        let s = from; while (s > i && dist([v[s].x, v[s].y], [v[from].x, v[from].y]) < dist(a, [v[from].x, v[from].y]) + 6) s--; if (s > i) this.add({ n: r.n, half: r.half, lanes: r.lanes, p: [...line(i, s), a], h: [], deck: false }); let u = to; while (u < last && dist([v[u].x, v[u].y], [v[to].x, v[to].y]) < dist(z, [v[to].x, v[to].y]) + 6) u++; v[u - 1] = { ...v[u - 1], x: z[0], y: z[1] }; i = u - 1; wet[i] = false; k = Math.max(k, i);
      }
      if (last > i) this.add({ n: r.n, half: r.half, lanes: r.lanes, p: line(i, last), h: [], deck: false });
    }
  }
  /** Where two roads cross on the level they get a junction. */
  private cross() {
    const box = (q: Piece) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of q.p) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; }, boxes = new Map<Pt[], number[]>(), of = (q: Piece) => { let v = boxes.get(q.p); if (!v) boxes.set(q.p, (v = box(q))); return v; };
    for (let i = 0; i < this.pieces.length; i++) for (let j = i + 1; j < this.pieces.length; j++) {
      const A = this.pieces[i], B = this.pieces[j]; if (A.deck || B.deck) continue; const u = of(A), v = of(B); if (u[0] > v[2] || v[0] > u[2] || u[1] > v[3] || v[1] > u[3]) continue; let hit: Pt | null = null;
      for (let k = 1; k < A.p.length && !hit; k++) { const [ax, ay] = A.p[k - 1], [bx, by] = A.p[k]; for (let m = 1; m < B.p.length; m++) { const [cx, cy] = B.p[m - 1], [dx, dy] = B.p[m]; if (Math.max(cx, dx) < Math.min(ax, bx) || Math.min(cx, dx) > Math.max(ax, bx) || Math.max(cy, dy) < Math.min(ay, by) || Math.min(cy, dy) > Math.max(ay, by)) continue; const D = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx); if (!D) continue; const t = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / D, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / D; if (t < 0 || t > 1 || u < 0 || u > 1) continue; const x: Pt = [ax + (bx - ax) * t, ay + (by - ay) * t]; if ([A.a, A.b].some((n) => (n === B.a || n === B.b) && dist([this.nodes[n].x, this.nodes[n].y], x) < 30)) continue; hit = x; break; } }
      if (!hit) continue; const n = this.split(A, ...hit), was = this.pieces.length, m = this.split(B, ...hit); if (m !== n) { if (process.env.ROADS) console.log('uneven crossing', A.n, B.n, hit); const [from, to] = [m, n]; for (const q of this.pieces) { if (q.a === from) { q.a = to; q.p[0] = [this.nodes[to].x, this.nodes[to].y]; } if (q.b === from) { q.b = to; q.p[q.p.length - 1] = [this.nodes[to].x, this.nodes[to].y]; } } } void was; j = i; // both may have been cut: look at this one again
    }
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const q = this.pieces[i]; if (q.a === q.b || length(q.p) < 2) { this.pieces.splice(i, 1); continue; }
      // Two roads side by side from one junction to the next: one is enough.
      if (!q.deck && q.link && this.pieces.some((o) => o !== q && !o.deck && ((o.a === q.a && o.b === q.b) || (o.a === q.b && o.b === q.a)) && along(q.p, 15, false, 0).every((v) => onto(o.p, v.x, v.y).d < 60))) this.pieces.splice(i, 1);
    }
  }

  // ---- links ----
  private W = 0; private H = 0; private cost!: Float32Array; private hz!: Float32Array; private road!: Int32Array; /** Which way the road runs there. */ private runs!: Float32Array; /** Next to a road, where another alongside would look odd. */ private beside!: Uint8Array;
  private cx(x: number) { return clamp(Math.floor((x + this.c.halfX) / CELL), 0, this.W - 1); } private cy(y: number) { return clamp(Math.floor((this.c.halfY - y) / CELL), 0, this.H - 1); } private mid(i: number): Pt { return [((i % this.W) + 0.5) * CELL - this.c.halfX, this.c.halfY - (Math.floor(i / this.W) + 0.5) * CELL]; }
  /** What it costs to lay a road over each patch of ground: nothing over water, dearly through houses. */
  private survey() {
    const c = this.c, W = (this.W = Math.ceil((2 * c.halfX) / CELL)), H = (this.H = Math.ceil((2 * c.halfY) / CELL)); this.cost = new Float32Array(W * H); this.hz = new Float32Array(W * H); this.road = new Int32Array(W * H).fill(-1); this.runs = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) { const [x, y] = this.mid(i), d = c.shoreDist(x, y); this.cost[i] = d < 26 || Math.abs(x) > c.halfX - 90 || Math.abs(y) > c.halfY - 90 ? 0 : d < 60 ? 1.8 : 1; this.hz[i] = this.b.lie(x, y); }
    for (const q of this.b.buildings) { const i = this.cy(q.y) * W + this.cx(q.x); if (this.cost[i]) this.cost[i] += Math.min(9, 0.9 + (q.w * q.l * (q.h > 30 ? 3 : 1)) / 260); if (q.w > 40 || q.l > 40) for (const [u, v] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const j = this.cy(q.y + (Math.sin(q.a) * q.w * u + Math.cos(q.a) * q.l * v) / 2.4) * W + this.cx(q.x + (Math.cos(q.a) * q.w * u - Math.sin(q.a) * q.l * v) / 2.4); if (this.cost[j]) this.cost[j] += 4; } }
    for (const s of this.b.sights) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) this.cost[this.cy(s.y + v * CELL) * W + this.cx(s.x + u * CELL)] = 0;
    for (const s of this.b.spans) for (let k = 0; k + 5 < s.p.length; k += 3) for (let t = 0; t < 1; t += 0.5) { const x = s.p[k] + (s.p[k + 3] - s.p[k]) * t, y = s.p[k + 1] + (s.p[k + 4] - s.p[k + 1]) * t; if (s.p[k + 2] - this.b.lie(x, y) < 7) this.cost[this.cy(y) * W + this.cx(x)] = 0; }
  }
  private paint() { this.road.fill(-1); this.pieces.forEach((q, n) => { if (q.deck) return; for (const v of along(q.p, CELL * 0.4, false, 0)) { const i = this.cy(v.y) * this.W + this.cx(v.x); this.road[i] = n; this.runs[i] = Math.atan2(v.ty, v.tx); } }); const { W, H, road } = this; this.beside = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) if (road[i] >= 0) for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const c = (i % W) + u, r = Math.floor(i / W) + v; if (c >= 0 && r >= 0 && c < W && r < H) this.beside[r * W + c] = 1; }
    for (let i = 0; i < W * H; i++) if (road[i] >= 0) for (let v = -5; v <= 5; v++) for (let u = -5; u <= 5; u++) { const c = (i % W) + u, r = Math.floor(i / W) + v; if (c >= 0 && r >= 0 && c < W && r < H && !this.beside[r * W + c]) this.beside[r * W + c] = 2; } }
  /** How far it is by road from a junction to the nearer end of a road. A new road is no use if that is no distance. */
  private round(n: number, to: Piece): number { const D = new Map<number, number>([[n, 0]]), go = new Set([n]); while (go.size) { let i = -1; for (const k of go) if (i < 0 || D.get(k)! < D.get(i)!) i = k; go.delete(i); const d = D.get(i)!; if (i === to.a || i === to.b) return d; if (d > 6000) break; for (const q of this.pieces) if (q.a === i || q.b === i) { const j = q.a === i ? q.b : q.a, e = d + length(q.p); if (e < (D.get(j) ?? 1e9)) { D.set(j, e); go.add(j); } } } return Infinity; }
  /** Which piece of land each patch belongs to, counting from 1. */
  private land(): Int32Array { const { W, H, cost } = this, out = new Int32Array(W * H); let n = 0; for (let s = 0; s < W * H; s++) { if (!cost[s] || out[s]) continue; const go = [s]; out[s] = ++n; while (go.length) { const i = go.pop()!, c = i % W; for (const j of [c ? i - 1 : -1, c < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && cost[j] && !out[j]) { out[j] = n; go.push(j); } } } return out; }
  private rim(i: number) { const { W, H } = this, C = i % W, R = (i - C) / W; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const c = C + u, r = R + v; if (c >= 0 && r >= 0 && c < W && r < H && this.road[r * W + c] < 0 && this.cost[r * W + c]) return true; } return false; }
  /** The cheapest way over the ground from a loose end to a road it is not yet joined to. */
  private find(n: number, g: Int32Array, want: (q: Piece) => boolean, far = FAR, wide = false): { path: Pt[]; to: Piece; /** The road it sets out from, if not the loose end. */ from?: Piece } | null {
    const { W, H, cost, hz, road } = this, N = this.nodes[n], own = this.pieces.find((q) => q.a === n || q.b === n)!, back = own.a === n ? own.p[1] : own.p[own.p.length - 2], l = dist(back, [N.x, N.y]) || 1, tx = (N.x - back[0]) / l, ty = (N.y - back[1]) / l;
    let s: Pt = [N.x + tx * 45, N.y + ty * 45]; const good = (p: Pt) => cost[this.cy(p[1]) * W + this.cx(p[0])] > 0; if (!good(s)) { let m = 1e9; const o = s; for (let a = 0; a < 6.28; a += 0.4) for (const r of [45, 75, 105]) { const q: Pt = [N.x + Math.cos(a) * r, N.y + Math.sin(a) * r]; if (good(q) && (q[0] - N.x) * tx + (q[1] - N.y) * ty > -0.2 * r && dist(q, o) < m) { m = dist(q, o); s = q; } } if (m > 1e8) return null; }
    const start = this.cy(s[1]) * W + this.cx(s[0]), D = new Float64Array(W * H).fill(1e9), P = new Int32Array(W * H).fill(-1), heap: [number, number][] = [[0, start]], also = new Uint8Array(W * H), pop = () => { const t = heap[0], z = heap.pop()!; if (heap.length) { let i = 0; heap[0] = z; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return t; }, push = (e: [number, number]) => { let i = heap.push(e) - 1; while (i) { const u = (i - 1) >> 1; if (heap[u][0] <= heap[i][0]) break; [heap[i], heap[u]] = [heap[u], heap[i]]; i = u; } };
    D[start] = 0;
    // It may as well set out from any road that this end already leads to, if that saves a road running beside another.
    if (wide) for (let i = 0; i < road.length; i++) if (road[i] >= 0 && i !== start && g[this.pieces[road[i]].a] === g[n] && !this.pieces[road[i]].deck && cost[i]) { also[i] = 1; D[i] = 260; if (this.rim(i)) push([260, i]); }
    /** What it adds to come in along a road instead of square to it: two roads side by side at different heights make a cliff. */
    const skew = (i: number, u: number, v: number) => { const c = Math.abs(Math.cos(this.runs[i]) * u + Math.sin(this.runs[i]) * v) / Math.hypot(u, v); return c > 0.8 ? 450 : c > 0.6 ? 120 : 0; };
    while (heap.length) {
      const [d, i] = pop(); if (d > D[i]) continue; if (d > far) return null; const r = road[i]; if (r >= 0 && i !== start) { const q = this.pieces[r]; if (g[q.a] !== g[n] ? want(q) : false) { const path: Pt[] = []; let z = i; for (let k = i; k >= 0; k = P[k]) { path.push(this.mid(k)); z = k; } if (z === start || !also[z]) path.push([N.x, N.y]); return { path: path.reverse(), to: q, from: z !== start && also[z] ? this.pieces[road[z]] : undefined }; } if (dist(this.mid(i), [N.x, N.y]) > 100 && !(also[i] && P[i] < 0)) continue; }
      const C = i % W, R = (i - C) / W; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { if (!(u || v)) continue; const cc = C + u, rr = R + v; if (cc < 0 || rr < 0 || cc >= W || rr >= H) continue; const j = rr * W + cc; if (!cost[j]) continue; if (u && v && (!cost[R * W + cc] || !cost[rr * W + C])) continue; const L = CELL * Math.hypot(u, v), [mx, my] = this.mid(j), ahead = (mx - N.x) * tx + (my - N.y) * ty, aside = Math.abs((mx - N.x) * ty - (my - N.y) * tx), shy = (ahead < 20 && ahead > -260 && aside < 75 ? 14 : 0) + (road[j] < 0 && this.beside[j] && Math.hypot(ahead, aside) > 90 ? BESIDE[this.beside[j]] : 0), k = Math.abs(hz[j] - hz[i]) / L, e = d + (road[j] >= 0 ? skew(j, u, -v) : 0) + L * (cost[j] + shy + 22 * Math.max(0, k - 0.05) + (k > 0.3 ? 12 : 0)); if (e < D[j] && e <= far) { D[j] = e; P[j] = i; push([e, j]); } }
    } return null;
  }
  /** What it costs to go straight from one spot to another, as `find` counts it. Infinite over water. */
  private straight(a: Pt, b: Pt): number { const L = dist(a, b), n = Math.max(1, Math.round(L / CELL)); let v = 0, h = this.hz[this.cy(a[1]) * this.W + this.cx(a[0])]; for (let i = 1; i <= n; i++) { const j = this.cy(a[1] + ((b[1] - a[1]) * i) / n) * this.W + this.cx(a[0] + ((b[0] - a[0]) * i) / n); if (!this.cost[j] && i < n) return Infinity; const k = Math.abs(this.hz[j] - h) / (L / n || 1); h = this.hz[j]; v += (L / n) * ((this.cost[j] || 1) + (this.road[j] < 0 && this.beside[j] ? BESIDE[this.beside[j]] : 0) + 22 * Math.max(0, k - 0.05) + (k > 0.3 ? 12 : 0)); } return v; }
  /** Pulls a way found from square to square into a few straight stretches with wide bends between them. The first stretch stays as it is, so that a road leaves a bridge straight ahead. */
  private ease(p: Pt[]): Pt[] {
    const n = p.length, best = new Float64Array(n).fill(Infinity), from = new Int32Array(n); if (n < 3) return p; best[1] = 0; for (let j = 2; j < n; j++) for (let i = Math.max(1, j - 90); i < j; i++) { const c = best[i] + (j - i === 1 ? Math.min(1e6, this.straight(p[i], p[j])) : this.straight(p[i], p[j])) + 90; if (c < best[j]) { best[j] = c; from[j] = i; } } const q: Pt[] = [p[n - 1]]; for (let i = n - 1; i > 1; ) q.push(p[(i = from[i])]); q.push(p[0]); q.reverse();
    return bends(q);
  }
  private link(n: number, f: { path: Pt[]; to: Piece; from?: Piece }) {
    if (f.from) { const q = onto(f.from.p, ...f.path[0]).q; n = this.split(f.from, ...q); if (!this.pieces.includes(f.to)) return; }
    const N = this.nodes[n], own = this.pieces.find((q) => q.a === n || q.b === n)!, last = f.path[f.path.length - 1], o = onto(f.to.p, ...last), ends = [f.to.a, f.to.b].map((i) => this.nodes[i]), near = ends.findIndex((e) => Math.hypot(e.x - o.q[0], e.y - o.q[1]) < 60); let m: number; if (near >= 0) m = near ? f.to.b : f.to.a; else m = this.split(f.to, ...o.q);
    const to = this.nodes[m], path = f.path.slice(0, -1).filter((q) => dist(q, [to.x, to.y]) > 55); if (!path.length) path.push([N.x, N.y]); path[0] = [N.x, N.y]; const wide = Math.min(own.lanes.length, f.to.lanes.length) > 2 && length(f.path) < 900; this.add({ n: own.n, half: wide ? own.half : 7, lanes: wide ? own.lanes : [2.4, -2.4], p: this.ease([...path, [to.x, to.y]]), h: [], deck: false, link: true });
  }
  private join() {
    this.survey(); const loose = () => this.nodes.map((_, i) => i).filter((i) => this.degree(i) === 1);
    // A road that runs on past the end of a bridge on the same line stops there, rather than doubling back to it.
    for (const n of loose()) { const N = this.nodes[n]; if (!this.pieces.some((q) => q.deck && (q.a === n || q.b === n))) continue; let best: { q: Piece; o: ReturnType<typeof onto>; z: boolean } | null = null; for (const q of this.pieces) { if (q.deck || q.a === n || q.b === n) continue; const o = onto(q.p, N.x, N.y); if (o.d > 26 || (best && best.o.d <= o.d)) continue; for (const z of [false, true]) { const e = z ? q.b : q.a; if (this.degree(e) !== 1) continue; const run = z ? length([o.q, ...q.p.slice(o.i + 1)]) : length([...q.p.slice(0, o.i + 1), o.q]); if (run < 150 && length(q.p) - run > 40) best = { q, o, z }; } } if (!best) continue; const { q, o, z } = best, at: Pt = [N.x, N.y], far = (p: Pt) => dist(p, at) > 30; if (z) { q.p = [...q.p.slice(0, o.i + 1).filter((p, i) => !i || far(p)), at]; q.b = n; } else { const t = q.p.slice(o.i + 1); q.p = [at, ...t.filter((p, i) => i === t.length - 1 || far(p))]; q.a = n; } }
    // Two loose ends face to face, as where a road runs up to a bridge, are simply joined.
    for (;;) { const l = loose(), g = this.group(); let best: [number, number] | null = null, m = 130; for (const i of l) for (const j of l) { if (j <= i || g[i] === g[j]) continue; const A = this.nodes[i], B = this.nodes[j], d = Math.hypot(A.x - B.x, A.y - B.y); if (d < m && [0.25, 0.5, 0.75].every((t) => this.c.shoreDist(A.x + (B.x - A.x) * t, A.y + (B.y - A.y) * t) > 8)) { m = d; best = [i, j]; } } if (!best) break; const [A, B] = best.map((i) => this.nodes[i]), own = this.pieces.filter((q) => best!.some((i) => q.a === i || q.b === i)).sort((a, b) => Number(a.deck) - Number(b.deck))[0]; if (!this.add({ n: own.n, half: own.half, lanes: own.lanes, p: [[A.x, A.y], [B.x, B.y]], h: [], deck: false, link: true })) break; }
    // Bridges first, since they have the most to gain, then whatever else is on its own.
    const order = (l: number[]) => { const deck = (i: number) => this.pieces.some((q) => q.deck && (q.a === i || q.b === i)); return l.sort((a, b) => Number(deck(b)) - Number(deck(a))); };
    const land = this.land(), done = new Set<string>(), isles = (q: Piece) => new Set(q.p.map(([x, y]) => land[this.cy(y) * this.W + this.cx(x)]).filter((l) => l));
    for (let round = 0; round < 3; round++) for (const n of order(loose())) {
      if (this.degree(n) !== 1) continue; const g = this.group(), mine = this.pieces.filter((q) => g[q.a] === g[n]), id = `${round ? 1 : 0} ${mine.length} ${this.pieces.length} ${g[n]}`; if (done.has(id)) continue; const on = new Set(mine.flatMap((q) => [...isles(q)])); for (const e of [-1, 0, 1]) for (const f of [-1, 0, 1]) on.add(land[this.cy(this.nodes[n].y + e * 60) * this.W + this.cx(this.nodes[n].x + f * 60)]); on.delete(0); if (!this.pieces.some((q) => !q.deck && g[q.a] !== g[n] && [...isles(q)].some((l) => on.has(l)))) continue; // all that this land holds is joined up already
      this.paint(); const f = this.find(n, g, () => true, round ? FAR * 4 : FAR, true); if (f) this.link(n, f); else done.add(id);
    }
    // Then short ends inside the network reach for the next road, so that there is a way round.
    for (const n of order(loose())) { if (this.degree(n) !== 1) continue; const own = this.pieces.find((q) => q.a === n || q.b === n)!, out = this.ahead(n); if (!own.deck && out && (out.onto || out.edge)) continue; this.paint(); const fake = new Int32Array(this.nodes.length); for (const q of this.pieces) if (q !== own && q.a !== own.a && q.b !== own.a && q.a !== own.b && q.b !== own.b) { fake[q.a] = fake[q.b] = 1; } fake[own.a] = fake[own.b] = 0; const f = this.find(n, fake, () => true, own.deck ? 14_000 : 5000); if (!f || (!own.deck && length(f.path) > 2200)) continue; const side = f.path.filter((q) => dist(q, [this.nodes[n].x, this.nodes[n].y]) > 80 && onto(own.p, q[0], q[1]).d < 80).length; if (!own.deck && (side > 1 || length(f.path) < 90 || (length(f.path) > 600 && f.path.filter((q) => onto(own.p, ...q).d < 260).length > f.path.length * 0.6))) continue; if (!own.deck && this.round(n, f.to) < Math.min(4000, 3.2 * length(f.path))) continue; this.link(n, f); }
    this.finish();
    // A bridge that comes down somewhere with no other road at all still gets one leading away from it.
    for (const n of loose()) { const own = this.pieces.find((q) => q.a === n || q.b === n)!; if (!own.deck) continue; { this.paint(); const g = new Int32Array(this.nodes.length).fill(1); g[n] = g[own.a] = g[own.b] = 0; const f = this.find(n, g, () => true, 9000); if (f) { this.link(n, f); continue; } } const N = this.nodes[n], back = own.a === n ? own.p[1] : own.p[own.p.length - 2], l = dist(back, [N.x, N.y]) || 1, tx = (N.x - back[0]) / l, ty = (N.y - back[1]) / l; let best: Pt | null = null, m = -1e9; for (let a = -1.4; a <= 1.4; a += 0.1) for (const r of [120, 200, 300]) { const x = N.x + (tx * Math.cos(a) - ty * Math.sin(a)) * r, y = N.y + (ty * Math.cos(a) + tx * Math.sin(a)) * r; let ok = true; for (let s = 0.2; s <= 1; s += 0.1) if (this.c.shoreDist(N.x + (x - N.x) * s, N.y + (y - N.y) * s) < 22) ok = false; const k = r - 60 * Math.abs(a) - 14 * Math.abs(this.b.lie(x, y) - this.b.lie(N.x, N.y)); if (ok && k > m) { m = k; best = [x, y]; } } if (best) this.add({ n: own.n, half: 7, lanes: [2.4, -2.4], p: [[N.x, N.y], best], h: [], deck: false, link: true }); else this.loose.push(`${own.n}: nowhere for the road to go at ${Math.round(N.x)}, ${Math.round(N.y)}`); }
  }

  /** Where a loose end would come out if it ran on a little: the next road or street across its way, or the edge of the map. */
  private ahead(n: number): { at: Pt; onto?: Piece; edge?: boolean } | null {
    const N = this.nodes[n], own = this.pieces.find((q) => q.a === n || q.b === n)!, line = own.a === n ? own.p : [...own.p].reverse(); let b = line[1]; for (const q of line) { b = q; if (dist(q, line[0]) > 40) break; } const l = dist(b, [N.x, N.y]) || 1, tx = (N.x - b[0]) / l, ty = (N.y - b[1]) / l, c = this.c, dry = (z: Pt) => { const L = dist(z, [N.x, N.y]), m = Math.ceil(L / 15); let h = this.b.lie(N.x, N.y); for (let i = 1; i <= m; i++) { const x = N.x + ((z[0] - N.x) * i) / m, y = N.y + ((z[1] - N.y) * i) / m, g = this.b.lie(x, y); if (c.shoreDist(x, y) < 14 || Math.abs(g - h) > (L / m) * 0.16 || this.b.sights.some((s) => Math.hypot(s.x - x, s.y - y) < 45)) return false; h = g; } return true; };
    let best: { d: number; at: Pt; onto?: Piece } | null = null; for (const q of this.pieces) { if (q === own || q.deck) continue; const o = onto(q.p, N.x, N.y); if (o.d < 170 && (!best || o.d < best.d) && ((o.q[0] - N.x) * tx + (o.q[1] - N.y) * ty > o.d * 0.2 || o.d < 45) && dry(o.q)) best = { d: o.d, at: o.q, onto: q }; } if (best) return best;
    const edge = Math.min(tx > 0 ? (c.halfX - N.x) / tx : tx < 0 ? (-c.halfX - N.x) / tx : 1e9, ty > 0 ? (c.halfY - N.y) / ty : ty < 0 ? (-c.halfY - N.y) / ty : 1e9) - 70, far: Pt = [N.x + tx * edge, N.y + ty * edge]; if (edge < 20) return { at: [N.x, N.y], edge: true }; if (edge < 2600 && dry(far)) return { at: far, edge: true };
    for (const q of this.b.lanes) { if (q.half < 3) continue; for (let i = 1; i < q.p.length; i++) { const [cx, cy] = q.p[i - 1], fx = q.p[i][0] - cx, fy = q.p[i][1] - cy, D = tx * fy - ty * fx, L = Math.hypot(fx, fy); if (Math.abs(D) < 0.35 * L || Math.abs(cx - N.x) > 1500 || Math.abs(cy - N.y) > 1500) continue; const t = ((cx - N.x) * fy - (cy - N.y) * fx) / D, u = ((cx - N.x) * ty - (cy - N.y) * tx) / D; if (u < 0 || u > 1 || t < -12 || t > 190 || (best && t >= best.d)) continue; const at: Pt = [N.x + tx * t, N.y + ty * t]; if (t < 12 || dry([at[0] + tx * 12, at[1] + ty * 12])) best = { d: t, at }; } } return best;
  }
  /** No road stops short: every loose end is taken on to the next road, street or the edge of the map, if there is one ahead. */
  private finish() {
    // An end that hangs over the edge of the land comes back a little, and a few metres past the last junction are no road.
    for (let n = 0; n < this.nodes.length; n++) { if (this.degree(n) !== 1) continue; const own = this.pieces.find((q) => q.a === n || q.b === n)!; if (own.deck) continue; const other = own.a === n ? own.b : own.a; if (length(own.p) < 90 && this.degree(other) > 1 && !this.pieces.some((q) => q.deck && (q.a === other || q.b === other) && this.degree(other) < 3)) { this.pieces.splice(this.pieces.indexOf(own), 1); continue; }
      const p = own.a === n ? [...own.p].reverse() : own.p; let cut = 0; while (p.length > 2 && cut < 80 && (this.c.shoreDist(...p[p.length - 1]) < 20 || this.b.lie(...p[p.length - 1]) < 1.4)) { const z = p[p.length - 1], y = p[p.length - 2], l = dist(z, y); if (l > 24) p[p.length - 1] = [z[0] + ((y[0] - z[0]) * 12) / l, z[1] + ((y[1] - z[1]) * 12) / l]; else p.pop(); cut += Math.min(12, l); } own.p = own.a === n ? p.reverse() : p; const z = own.a === n ? own.p[0] : own.p[own.p.length - 1]; this.nodes[n].x = z[0]; this.nodes[n].y = z[1]; }
    for (let n = 0; n < this.nodes.length; n++) {
      if (this.degree(n) !== 1) continue; const own = this.pieces.find((q) => q.a === n || q.b === n)!, f = this.ahead(n), N = this.nodes[n]; if (!f) { if (process.env.ROADS) console.log('stops short', own.n, Math.round(N.x), Math.round(N.y)); continue; } const d = dist(f.at, [N.x, N.y]);
      if (f.onto) { const m = this.split(f.onto, ...f.at), M = this.nodes[m]; this.add({ n: own.n, half: own.deck ? 7 : own.half, lanes: own.deck ? [2.4, -2.4] : own.lanes, p: [[N.x, N.y], [M.x, M.y]], h: [], deck: false, link: true }); continue; }
      if (d < 3 || (own.deck && !f.edge)) continue; /* a bridge wants a proper road, see run() */ if (own.deck) { this.add({ n: own.n, half: own.half, lanes: own.lanes, p: [[N.x, N.y], f.at], h: [], deck: false, link: true }); continue; } this.b.pic.line([[N.x, N.y], f.at], own.half, [112, 111, 110]); N.x = f.at[0]; N.y = f.at[1]; if (own.a === n) own.p = [f.at, ...own.p]; else own.p = [...own.p, f.at];
    }
  }

  // ---- heights ----
  /** Gives every stretch on the ground a steady climb between its ends. */
  private level() {
    const b = this.b, g = (x: number, y: number) => Math.max(1.5, b.lie(x, y)); for (const q of this.pieces) if (!q.deck) { const v = along(q.p, 12, false, 0).map((e): Pt => [e.x, e.y]), z = q.p[q.p.length - 1]; if (dist(v[v.length - 1], z) < 5 && v.length > 1) v.pop(); q.p = [...v, z]; }
    for (const n of this.nodes) if (n.h === null) { let s = 0, k = 0; for (let a = 0; a < 6.28; a += 0.785) for (const r of [0, 14, 28]) { s += g(n.x + Math.cos(a) * r, n.y + Math.sin(a) * r); k++; } n.h = s / k + 0.25; }
    // Neighbouring junctions must be within reach of each other on wheels.
    for (let t = 0; t < 60; t++) for (const q of this.pieces) { if (q.deck) continue; const A = this.nodes[q.a], B = this.nodes[q.b], L = Math.max(1, length(q.p) - 24), d = B.h! - A.h!, over = Math.abs(d) - L * STEEP * 0.95; if (over <= 0) continue; const fixed = (i: number) => this.pieces.some((r) => r.deck && (r.a === i || r.b === i)), fa = fixed(q.a), fb = fixed(q.b), s = Math.sign(d) * over; if (fa && fb) continue; if (!fb) B.h! -= s * (fa ? 1 : 0.5); if (!fa) A.h! += s * (fb ? 1 : 0.5); }
    for (const q of this.pieces) {
      if (q.deck) continue; const n = q.p.length, S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + dist(q.p[i], q.p[i - 1])); const L = S[n - 1], raw = q.p.map(([x, y], i) => { const [ax, ay] = q.p[Math.max(0, i - 1)], [bx, by] = q.p[Math.min(n - 1, i + 1)], l = Math.hypot(bx - ax, by - ay) || 1, ux = -(by - ay) / l, uy = (bx - ax) / l; return (g(x, y) * 2 + g(x + ux * q.half, y + uy * q.half) + g(x - ux * q.half, y - uy * q.half)) / 4 + 0.25; });
      const env = (f: 1 | -1) => { const v = raw.map((e) => e * f); for (let i = 1; i < n; i++) v[i] = Math.min(v[i], v[i - 1] + (S[i] - S[i - 1]) * STEEP); for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], v[i + 1] + (S[i + 1] - S[i]) * STEEP); return v.map((e) => e * f); }, lo = env(1), hi = env(-1), A = this.nodes[q.a].h!, B = this.nodes[q.b].h!, k = Math.max(STEEP, Math.abs(B - A) / Math.max(1, L - 24)), flat = Math.min(12, L / 4);
      const lift = (i: number) => { const a = Math.max(0, S[i] - flat) * k, z = Math.max(0, L - S[i] - flat) * k; return clamp((lo[i] + hi[i]) / 2, Math.max(A - a, B - z), Math.min(A + a, B + z)); }; let v = raw.map((_, i) => lift(i)); for (let t = 0; t < 3; t++) v = v.map((e, i) => (i && i < n - 1 ? (v[i - 1] + 2 * e + v[i + 1]) / 4 : e)); v[0] = A; v[n - 1] = B; q.h = v.map((e, i) => (i && i < n - 1 ? Math.max(e, 1.5) : e));
    }
    // A road that comes in alongside another keeps level with it until there is room between them for a slope.
    for (const q of this.pieces) for (const z of [false, true]) {
      if (q.deck || !q.link) continue; const n = q.p.length, me = z ? q.b : q.a, by = this.pieces.filter((o) => o !== q && !o.deck && (o.a === me || o.b === me)), at = (k: number) => (z ? n - 1 - k : k); let k = 0, S = 0;
      for (let i = 1; i < n - 1; i++) { const [x, y] = q.p[at(i)]; let best: { d: number; h: number } | null = null; for (const o of by) { const f = onto(o.p, x, y), gap = f.d - q.half - o.half; if (gap < 12 && (!best || gap < best.d)) best = { d: gap, h: o.h[f.i] + (o.h[f.i + 1] - o.h[f.i]) * f.t }; } if (!best) break; q.h[at(i)] = best.h; k = i; }
      if (k > 1) for (let i = k + 1; i < n - 1; i++) { S += dist(q.p[at(i)], q.p[at(i - 1)]); const h = q.h[at(k)], r = S * STEEP * 1.15; if (Math.abs(q.h[at(i)] - h) <= r) break; q.h[at(i)] = clamp(q.h[at(i)], h - r, h + r); }
    }
  }
  /** The ground follows the road: cut where it is too high, banked up where it is too low. */
  grade(z: Int16Array) {
    const c = this.c, want = new Map<number, [number, number]>(), put = (x: number, y: number, h: number, half: number, slope: number) => { const R = half + 40, c0 = Math.max(0, c.col(x - R)), c1 = Math.min(c.w - 1, c.col(x + R)), r0 = Math.max(0, c.row(y + R)), r1 = Math.min(c.h - 1, c.row(y - R)); for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) { const d = Math.hypot(c.x(q) - x, c.y(r) - y), i = r * c.w + q, had = want.get(i); if (d < (had ? had[1] : 1e9)) want.set(i, [h, d - half]); void slope; } };
    for (const q of this.pieces) { if (q.deck) continue; for (let i = 0; i < q.p.length; i++) { const e = i + 1 < q.p.length ? [0, 0.5] : [0]; for (const t of e) { const u = Math.min(q.p.length - 1, i + 1), x = q.p[i][0] + (q.p[u][0] - q.p[i][0]) * t, y = q.p[i][1] + (q.p[u][1] - q.p[i][1]) * t; put(x, y, q.h[i] + (q.h[u] - q.h[i]) * t, q.half, 0); } } }
    for (const [i, [h, d]] of want) { const x = c.x(i % c.w), y = c.y(Math.floor(i / c.w)), s = c.shoreDist(x, y); if (z[i] <= 2 || s < 7) continue; const to = (h - 0.35) * 10, k = 1 - smooth(6, 38, d), v = z[i] + (to - z[i]) * k; z[i] = Math.round(s < 22 && v > z[i] && h < 3.2 ? Math.max(z[i], Math.min(v, 18)) /* no higher than the quay beside it */ : Math.max(z[i] < 6 ? z[i] : 6, s < 16 && v < z[i] ? Math.min(z[i], Math.max(v, 12)) : v)); }
    // Whatever would still show through the tarmac comes down, under a bridge as well.
    for (const q of this.pieces) for (let i = 0; i + 1 < q.p.length; i++) { const l = dist(q.p[i], q.p[i + 1]), m = Math.max(1, Math.ceil(l / 8)); for (let k = 0; k <= m; k++) { const t = k / m, x = q.p[i][0] + (q.p[i + 1][0] - q.p[i][0]) * t, y = q.p[i][1] + (q.p[i + 1][1] - q.p[i][1]) * t, h = q.h[i] + (q.h[i + 1] - q.h[i]) * t, R = q.half + (q.deck ? 14 : 9); for (let r = Math.max(0, c.row(y + R)); r <= Math.min(c.h - 1, c.row(y - R)); r++) for (let u = Math.max(0, c.col(x - R)); u <= Math.min(c.w - 1, c.col(x + R)); u++) { const d = Math.hypot(c.x(u) - x, c.y(r) - y) - q.half, top = Math.max(12, (h - 0.45 + Math.max(0, d - 4) * (q.deck ? 0.5 : 1.6)) * 10), j = r * c.w + u; if (z[j] > 12 && z[j] > top) z[j] = Math.round(top); } } }
    // On a steep hillside the ground between two cells can still lie over the edge of the road: bring down the cells it hangs from.
    for (let round = 0; round < 4; round++) for (const q of this.pieces) { if (q.deck) continue; for (let i = 0; i + 1 < q.p.length; i++) { const [ax, ay] = q.p[i], [bx, by] = q.p[i + 1], l = dist(q.p[i], q.p[i + 1]) || 1, m = Math.ceil(l / 4); for (let k = 0; k <= m; k++) { const t = k / m, h = q.h[i] + (q.h[i + 1] - q.h[i]) * t; for (const side of [-1, -0.7, 0.7, 1]) {
      const x = ax + (bx - ax) * t + ((by - ay) / l) * q.half * side, y = ay + (by - ay) * t - ((bx - ax) / l) * q.half * side, r0 = c.row(y), u0 = c.col(x), u = x < c.x(u0) ? u0 - 1 : u0, r = y > c.y(r0) ? r0 - 1 : r0; if (u < 0 || r < 0 || u + 1 >= c.w || r + 1 >= c.h) continue;
      const fx = (x - c.x(u)) / (c.x(u + 1) - c.x(u)), fy = (y - c.y(r)) / (c.y(r + 1) - c.y(r)), J = [r * c.w + u, r * c.w + u + 1, (r + 1) * c.w + u, (r + 1) * c.w + u + 1], W = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy], over = J.reduce((a, j, n) => a + z[j] * W[n], 0) - h * 10; if (over <= 0) continue;
      const up = J.map((j) => Math.max(0, z[j] - Math.max(12, h * 10 - 4))), sum = up.reduce((a, v, n) => a + v * W[n], 0); if (sum <= 0) continue; const f = Math.min(1, (over + 1) / sum); J.forEach((j, n) => { if (up[n] > 0) z[j] = Math.round(z[j] - up[n] * f); }); } } } }
  }

  run() {
    this.gather(); this.cross(); this.join(); this.cross(); this.level(); const b = this.b;
    // Whatever was built where a road now runs has to go.
    const cell = 60, book = new Map<number, [number, number, number, number, boolean][]>(), key = (x: number, y: number) => Math.floor((x + this.c.halfX) / cell) * 10_000 + Math.floor((y + this.c.halfY) / cell); for (const q of this.pieces) { if (q.gate !== undefined) continue; const S = q.p; for (let i = 0; i + 1 < S.length; i++) { const l = dist(S[i], S[i + 1]), m = Math.max(1, Math.ceil(l / 6)); for (let k = 0; k <= m; k++) { const t = k / m, x = S[i][0] + (S[i + 1][0] - S[i][0]) * t, y = S[i][1] + (S[i + 1][1] - S[i][1]) * t, e = key(x, y), a = book.get(e); const v: [number, number, number, number, boolean] = [x, y, q.half + (q.deck ? 3 : 2), q.deck ? q.h[i] + (q.h[i + 1] - q.h[i]) * t : 0, q.deck]; if (a) a.push(v); else book.set(e, [v]); } } }
    const kept = b.buildings.filter((q) => { const R = Math.hypot(q.w, q.l) / 2 + 18, C = Math.cos(q.a), S = Math.sin(q.a), n = Math.ceil(R / cell); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const [x, y, w, h, deck] of book.get(key(q.x + i * cell, q.y + j * cell)) ?? []) { const dx = x - q.x, dy = y - q.y, u = Math.max(0, Math.abs(dx * C + dy * S) - q.w / 2), v = Math.max(0, Math.abs(dy * C - dx * S) - q.l / 2); if (Math.hypot(u, v) < w && (!deck || h - 4 < b.lie(q.x, q.y) + q.h)) return false; } return true; }), gone = b.buildings.length - kept.length; b.buildings.length = 0; for (const q of kept) b.buildings.push(q); if (gone) console.log(`${gone} buildings made way for roads`);
    for (const q of this.pieces) if (q.link) b.pic.line(q.p, q.half, [112, 111, 110]);
    b.roads.length = 0; for (const q of this.pieces) { const s = thin3(q.p, q.h, q.deck ? 0.05 : 0.12); b.roads.push({ n: q.n, half: q.half, lanes: q.lanes, p: s.flatMap((i) => [r1(q.p[i][0]), r1(q.p[i][1])]), h: s.map((i) => Math.round(q.h[i] * 100) / 100), e: [q.a, q.b], ...(q.gate !== undefined && { gate: q.gate }), ...(q.own && { own: true }) }); }
    // A great bridge does not put its columns down in the lanes of a road below: that span is simply longer.
    b.structures.splice(0, b.structures.length, ...b.structures.filter((q) => {
      if (q.k !== 'pylon') return true; const m = q.p.length / 2; let x = 0, y = 0, size = 0; for (let i = 0; i < m; i++) { x += q.p[2 * i] / m; y += q.p[2 * i + 1] / m; } for (let i = 0; i < m; i++) size = Math.max(size, Math.hypot(q.p[2 * i] - x, q.p[2 * i + 1] - y)); if (size > 3.5) return true; // the towers stay
      return !b.roads.some((r) => r.h!.some((h, k) => { if (!k) return false; const ax = r.p[2 * k - 2], ay = r.p[2 * k - 1], dx = r.p[2 * k] - ax, dy = r.p[2 * k + 1] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1); return Math.hypot(ax + dx * t - x, ay + dy * t - y) < r.half + 0.6 && r.h![k - 1] + (h - r.h![k - 1]) * t + 1 < q.h; }));
    }));
    return this;
  }
}
/** Which points of a line in space matter, to within `e` metres. */
function thin3(p: readonly Pt[], h: readonly number[], e: number): number[] {
  const out: number[] = [0], go = (a: number, z: number) => { let m = 0, k = -1; const ex = p[z][0] - p[a][0], ey = p[z][1] - p[a][1], l = ex * ex + ey * ey; for (let i = a + 1; i < z; i++) { const t = l ? clamp(((p[i][0] - p[a][0]) * ex + (p[i][1] - p[a][1]) * ey) / l, 0, 1) : 0, d = Math.hypot(p[a][0] + ex * t - p[i][0], p[a][1] + ey * t - p[i][1], (h[a] + (h[z] - h[a]) * t - h[i]) * 1.5); if (d > m) { m = d; k = i; } } if (k > 0 && (m > e || l > 200 * 200)) { go(a, k); go(k, z); } else out.push(z); }; go(0, p.length - 1); return out;
}
