// The main roads and the small streets of a place as one network: where they meet, and which way leads where. The map kit uses it to see
// that every street leads somewhere, and the self-driving to find its way. No page and no drawing here.
import type { Road } from './world.ts';

/** A road or a street. Its points are x and y by turns, and `s` is how far along it each one is. */
export interface Line { road: number; street: number; half: number; p: ArrayLike<number>; s: Float32Array; len: number; /** Where others join it, in order along it. */ stops: Stop[] }
export interface Stop { s: number; node: number }
export interface Junct { x: number; y: number; at: { line: number; stop: number }[]; /** Everything with the same number can be driven to from here. */ part: number }
export interface Lane { p: ArrayLike<number>; half: number; street: number }
interface Joint { a: number; sa: number; b: number; sb: number }

const CELL = 60, key = (i: number, j: number) => (i + 5000) * 10000 + j + 5000;
/** Joints on one road this close together are one junction. */
const SAME = 11;
/** How far past the edge of a road the end of a street may be and still join it. */
export const TOUCH = 3.5;

/** Both ends of the short approach must reach the deck. Checking only the street
 * end would let a road on a hillside turn onto the bridge above a cut. */
export function joinsDeck(road: Road, segment: number, t: number, groundAtEnd: number, groundAtRoad: number) {
  if (road.gate !== undefined || !road.h) return false;
  const h = road.h[segment] + t * (road.h[segment + 1] - road.h[segment]);
  return Math.max(Math.abs(h - groundAtEnd), Math.abs(h - groundAtRoad)) < 1.6;
}

export class Net {
  /** Whether a line lies on the ground at a spot, so that a street can join it there. */ readonly level: (l: Line, s: number, x: number, y: number) => boolean;
  readonly lines: Line[] = []; readonly nodes: Junct[] = []; private cells = new Map<number, number[]>(); /** Line and segment by turns. */ private segs: number[] = [];
  /** `flat` says whether a main road lies on the ground at a spot, and not on a bridge over it. */
  constructor(roads: readonly Road[], lanes: readonly Lane[], ground: (x: number, y: number) => number) {
    for (const [i, r] of roads.entries()) this.line(r.p, r.half, i, -1); for (const l of lanes) this.line(l.p, l.half, -1, l.street);
    this.lines.forEach((l, n) => { for (let i = 0; i + 3 < l.p.length; i += 2) { const id = this.segs.push(n, i / 2) / 2 - 1; this.walk(l.p[i], l.p[i + 1], l.p[i + 2], l.p[i + 3], (k) => { const c = this.cells.get(k); if (c) c.push(id); else this.cells.set(k, [id]); }); } });
    const level = this.level = (l: Line, s: number, x: number, y: number) => { if (l.road < 0) return true; const r = roads[l.road]; if (r.gate !== undefined || !r.h) return false; const [i, t] = this.where(l, s); return Math.abs(r.h[i] + (r.h[i + 1] - r.h[i]) * t - ground(x, y)) < 1.6; };
    const J: Joint[] = [], done = new Set<number>();
    // Where two of them cross.
    for (const c of this.cells.values()) for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
      const u = c[i], v = c[j], a = this.segs[2 * u], b = this.segs[2 * v]; if (a === b) continue; const A = this.lines[a], B = this.lines[b]; if (A.road >= 0 && B.road >= 0) continue; // main roads know their own junctions
      const m = 2 * this.segs[2 * u + 1], n = 2 * this.segs[2 * v + 1], ax = A.p[m], ay = A.p[m + 1], ex = A.p[m + 2] - ax, ey = A.p[m + 3] - ay, cx = B.p[n], cy = B.p[n + 1], fx = B.p[n + 2] - cx, fy = B.p[n + 3] - cy, D = ex * fy - ey * fx; if (Math.abs(D) < 1e-6) continue;
      const t = ((cx - ax) * fy - (cy - ay) * fx) / D, q = ((cx - ax) * ey - (cy - ay) * ex) / D; if (t < 0 || t > 1 || q < 0 || q > 1) continue; const id = u < v ? u * 4194304 + v : v * 4194304 + u; if (done.has(id)) continue; done.add(id);
      const sa = A.s[m / 2] + t * Math.hypot(ex, ey), sb = B.s[n / 2] + q * Math.hypot(fx, fy), x = ax + ex * t, y = ay + ey * t; if (level(A, sa, x, y) && level(B, sb, x, y)) J.push({ a, sa, b, sb });
    }
    // Where one ends at another.
    this.lines.forEach((l, a) => {
      if (l.road >= 0) return;
      for (const sa of [0, l.len]) {
        const [x, y] = this.at(l, sa);
        for (const q of this.near(x, y, 24)) {
          const target = this.lines[q.line];
          if (q.line === a || q.d >= target.half + TOUCH) continue;
          if (target.road >= 0) {
            const [i, t] = this.where(target, q.s);
            if (!joinsDeck(roads[target.road], i, t, ground(x, y), ground(q.x, q.y))) continue;
          }
          J.push({ a, sa, b: q.line, sb: q.s });
        }
      }
    });
    // Joints close together on one line are one junction.
    const top = J.map((_, i) => i), find = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; }, on = this.lines.map((): [number, number][] => []); J.forEach((j, i) => { on[j.a].push([j.sa, i]); on[j.b].push([j.sb, i]); });
    const ends = new Map<number, number>(); roads.forEach((r, n) => { if (!r.e) return; for (const [e, s] of [[r.e[0], 0], [r.e[1], this.lines[n].len]]) { let i = ends.get(e); if (i === undefined) { i = top.length; top.push(i); ends.set(e, i); } on[n].push([s, i]); } });
    for (const l of on) { l.sort((a, b) => a[0] - b[0]); for (let i = 1; i < l.length; i++) if (l[i][0] - l[i - 1][0] < SAME) top[find(l[i][1])] = find(l[i - 1][1]); }
    const node = new Map<number, number>(), count: number[] = []; on.forEach((l, n) => { const L = this.lines[n]; let i = 0; while (i < l.length) { let k = i; while (k + 1 < l.length && l[k + 1][0] - l[k][0] < SAME) k++; const end = l[i][0] < 0.01 ? 0 : l[k][0] > L.len - 0.01 ? L.len : l.slice(i, k + 1).reduce((s, q) => s + q[0], 0) / (k - i + 1), r = find(l[i][1]); let id = node.get(r); if (id === undefined) { id = this.nodes.length; node.set(r, id); this.nodes.push({ x: 0, y: 0, at: [], part: -1 }); count.push(0); } const [x, y] = this.at(L, end), N = this.nodes[id]; N.x += x; N.y += y; count[id]++; N.at.push({ line: n, stop: L.stops.length }); L.stops.push({ s: end, node: id }); i = k + 1; } });
    this.nodes.forEach((n, i) => { n.x /= count[i]; n.y /= count[i]; });
    // What hangs together.
    let part = 0; this.nodes.forEach((_, i) => { if (this.nodes[i].part >= 0) return; const todo = [i]; this.nodes[i].part = part; while (todo.length) for (const { line, stop } of this.nodes[todo.pop()!].at) for (const d of [-1, 1]) { const q = this.lines[line].stops[stop + d]; if (q && this.nodes[q.node].part < 0) { this.nodes[q.node].part = part; todo.push(q.node); } } part++; });
  }
  private line(p: ArrayLike<number>, half: number, road: number, street: number) { const n = p.length / 2, s = new Float32Array(n); for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]); this.lines.push({ road, street, half, p, s, len: s[n - 1], stops: [] }); }
  private walk(ax: number, ay: number, bx: number, by: number, f: (k: number) => void) { const L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 15)); let a = NaN, b = NaN; for (let i = 0; i <= n; i++) { const c = Math.floor((ax + ((bx - ax) * i) / n) / CELL), d = Math.floor((ay + ((by - ay) * i) / n) / CELL); if (c === a && d === b) continue; if (c !== a && d !== b && a === a) { f(key(a, d)); f(key(c, b)); } a = c; b = d; f(key(c, d)); } }
  /** Which piece of a line a distance along it falls on, and how far along that piece, 0 to 1. */
  where(l: Line, s: number): [number, number] { let a = 0, b = l.s.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (l.s[m] <= s) a = m; else b = m; } return [a, Math.max(0, Math.min(1, (s - l.s[a]) / (l.s[b] - l.s[a] || 1)))]; }
  at(l: Line, s: number): [number, number] { const [i, t] = this.where(l, s), p = l.p; return [p[2 * i] + (p[2 * i + 2] - p[2 * i]) * t, p[2 * i + 1] + (p[2 * i + 3] - p[2 * i + 1]) * t]; }
  /** The nearest spot on every line that comes within `r` of a point. */
  near(x: number, y: number, r: number): { line: number; s: number; x: number; y: number; d: number }[] {
    const best = new Map<number, { line: number; s: number; x: number; y: number; d: number }>(); for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++) for (const id of this.cells.get(key(i, j)) ?? []) {
      const n = this.segs[2 * id], m = this.segs[2 * id + 1], l = this.lines[n], ax = l.p[2 * m], ay = l.p[2 * m + 1], dx = l.p[2 * m + 2] - ax, dy = l.p[2 * m + 3] - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), X = ax + dx * t, Y = ay + dy * t, d = Math.hypot(X - x, Y - y); if (d > r) continue; const had = best.get(n); if (!had || d < had.d) best.set(n, { line: n, s: l.s[m] + t * (l.s[m + 1] - l.s[m]), x: X, y: Y, d });
    } return [...best.values()].sort((a, b) => a.d - b.d);
  }
  /** Which part of the network a line belongs to, or -1 for one that nothing joins. */
  part(line: number) { const q = this.lines[line].stops[0]; return q ? this.nodes[q.node].part : -1; }
}
