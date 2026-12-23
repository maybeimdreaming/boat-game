// Global route planner: A* over the clearance grid, then shortcutting and smoothing.
import { MAX_CLEAR, segDist } from './world.ts';
import type { World } from './world.ts';

export interface Grid { w: number; h: number; dx: number; dy: number; clear: Uint8Array; /** What it costs to pass through a cell on top of the distance, in cells: the wait at a drawbridge. */ toll?: Uint8Array }
export interface PlanOpts { minClear?: number; comfort?: number; weight?: number }

/** Makes a drawbridge worth about 500 m of going round. Null where there are none. */
export function tolls(w: World): Uint8Array | undefined {
  if (!w.gates.length) return undefined; const t = new Uint8Array(w.w * w.h);
  for (const { g } of w.gates) for (let r = w.row(Math.max(g.ay, g.by) + 9); r <= w.row(Math.min(g.ay, g.by) - 9); r++) for (let c = w.col(Math.min(g.ax, g.bx) - 9); c <= w.col(Math.max(g.ax, g.bx) + 9); c++) if (c >= 0 && r >= 0 && c < w.w && r < w.h && segDist(w.cx(c), w.cy(r), g.ax, g.ay, g.bx, g.by) < 9) t[r * w.w + c] = 25;
  return t;
}

const penalty = (c: number, comfort: number) => { const t = c >= comfort ? 0 : 1 - c / comfort; return t * t * 7; };

export class Planner {
  readonly g: Grid;
  private cost: Float32Array; private from: Int8Array; private done: Uint8Array;
  private heapI: Int32Array; private heapF: Float32Array; private n = 0;
  expanded = 0;

  constructor(g: Grid) {
    const n = g.w * g.h; this.g = g;
    this.cost = new Float32Array(n); this.from = new Int8Array(n); this.done = new Uint8Array(n);
    this.heapI = new Int32Array(1 << 20); this.heapF = new Float32Array(1 << 20);
  }
  private push(i: number, f: number) {
    if (this.n >= this.heapI.length) {
      const a = new Int32Array(this.n * 2), b = new Float32Array(this.n * 2);
      a.set(this.heapI); b.set(this.heapF); this.heapI = a; this.heapF = b;
    }
    const I = this.heapI, F = this.heapF; let k = this.n++;
    while (k) { const p = (k - 1) >> 1; if (F[p] <= f) break; F[k] = F[p]; I[k] = I[p]; k = p; }
    F[k] = f; I[k] = i;
  }
  private pop(): number {
    const I = this.heapI, F = this.heapF, top = I[0], n = --this.n, f = F[n], i = I[n]; let k = 0;
    for (;;) { let c = 2 * k + 1; if (c >= n) break; if (c + 1 < n && F[c + 1] < F[c]) c++; if (F[c] >= f) break; F[k] = F[c]; I[k] = I[c]; k = c; }
    F[k] = f; I[k] = i; return top;
  }

  private at(x: number, y: number) {
    const { w, h, dx, dy, clear } = this.g, c = Math.floor((x + (w * dx) / 2) / dx), r = Math.floor(((h * dy) / 2 - y) / dy);
    return c < 0 || r < 0 || c >= w || r >= h ? 0 : clear[r * w + c];
  }

  private tollAt(x: number, y: number) { const { w, h, dx, dy, toll } = this.g, c = Math.floor((x + (w * dx) / 2) / dx), r = Math.floor(((h * dy) / 2 - y) / dy); return c < 0 || r < 0 || c >= w || r >= h ? 0 : toll![r * w + c]; }

  /** Returns a flat [x,y,...] path at ~10 m spacing, or null when there is no way through. */
  plan(sx: number, sy: number, gx: number, gy: number, o: PlanOpts = {}): number[] | null {
    const { w, h, dx, dy, clear, toll } = this.g, minC = o.minClear ?? 10, comfort = Math.min(MAX_CLEAR, o.comfort ?? 130), W = o.weight ?? 1.05;
    const hx = (w * dx) / 2, hy = (h * dy) / 2;
    const snap = (x: number, y: number) => {
      const c = Math.floor((x + hx) / dx), r = Math.floor((hy - y) / dy);
      for (let R = 0; R < 30; R++) {
        let best = -1, bd = 1e9;
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== R) continue;
          const C = c + i, Q = r + j; if (C < 1 || Q < 1 || C >= w - 1 || Q >= h - 1 || clear[Q * w + C] < minC) continue;
          const d = i * i + j * j; if (d < bd) { bd = d; best = Q * w + C; }
        }
        if (best >= 0) return best;
      }
      return -1;
    };
    const S = snap(sx, sy), G = snap(gx, gy);
    if (S < 0 || G < 0) return null;
    this.cost.fill(Infinity); this.done.fill(0); this.n = 0; this.expanded = 0;
    const gc = G % w, gr = (G / w) | 0;
    const heur = (i: number) => { const a = Math.abs((i % w) - gc), b = Math.abs(((i / w) | 0) - gr); return (Math.max(a, b) + 0.4142 * Math.min(a, b)) * W; };
    const pen = new Float32Array(256); for (let c = 0; c < 256; c++) pen[c] = 1 + penalty(c, comfort);
    const D = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1], L = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];
    this.cost[S] = 0; this.from[S] = -1; this.push(S, heur(S));
    let found = false;
    while (this.n) {
      const i = this.pop(); if (this.done[i]) continue;
      this.done[i] = 1; this.expanded++;
      if (i === G) { found = true; break; }
      const c0 = this.cost[i];
      for (let k = 0; k < 8; k++) {
        const j = i + D[k]; if (this.done[j] || clear[j] < minC) continue;
        let c = c0 + L[k] * pen[clear[j]]; if (toll) c += toll[j];
        if (c < this.cost[j]) { this.cost[j] = c; this.from[j] = k; this.push(j, c + heur(j)); }
      }
    }
    if (!found) return null;
    const cells: number[] = []; for (let i = G; ; i -= D[this.from[i]]) { cells.push(i); if (i === S) break; }
    cells.reverse();
    const pts = cells.map((i) => [((i % w) + 0.5) * dx - hx, hy - (((i / w) | 0) + 0.5) * dy]);
    if (this.at(sx, sy) >= minC) pts[0] = [sx, sy];
    if (this.at(gx, gy) >= minC) pts[pts.length - 1] = [gx, gy];
    return this.smooth(this.shortcut(pts, minC, comfort), minC);
  }

  private lineCost(a: number[], b: number[], minC: number, comfort: number) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 6)); let s = 0;
    for (let k = 1; k <= n; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n, c = this.at(x, y);
      if (c < minC) return Infinity; s += 1 + penalty(c, comfort) + (this.g.toll ? this.tollAt(x, y) : 0);
    }
    return (s * L) / n;
  }

  private shortcut(p: number[][], minC: number, comfort: number): number[][] {
    const cum = [0]; for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + this.lineCost(p[i - 1], p[i], 0, comfort));
    const out = [p[0]]; let i = 0;
    while (i < p.length - 1) {
      let best = i + 1;
      for (let step = 1, j = i + 1; j < p.length; step = Math.min(step * 2, 64), j = Math.min(p.length - 1, j + step)) {
        if (this.lineCost(p[i], p[j], minC, comfort) <= (cum[j] - cum[i]) * 1.01 + 1) best = j; else if (j - best > 200) break;
        if (j === p.length - 1) break;
      }
      out.push(p[best]); i = best;
    }
    return out;
  }

  private smooth(p: number[][], minC: number): number[] {
    let q: number[][] = [p[0]];
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
      for (let k = 1; k <= n; k++) q.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    const floor = q.map(([x, y]) => Math.min(this.at(x, y), 45));
    for (let it = 0; it < 90; it++) for (let i = 1; i < q.length - 1; i++) {
      const x = q[i][0] * 0.4 + (q[i - 1][0] + q[i + 1][0]) * 0.3, y = q[i][1] * 0.4 + (q[i - 1][1] + q[i + 1][1]) * 0.3;
      if (this.at(x, y) >= Math.max(minC, floor[i])) { q[i][0] = x; q[i][1] = y; }
    }
    return q.flat();
  }
}

/** Arc-length parameterised polyline. */
export class Path {
  readonly p: number[]; readonly s: Float64Array; readonly n: number; readonly length: number;
  constructor(p: number[]) {
    // Drop repeated points so tangents are always defined.
    const q = [p[0], p[1]];
    for (let i = 2; i < p.length; i += 2) if (Math.hypot(p[i] - q[q.length - 2], p[i + 1] - q[q.length - 1]) > 0.05) q.push(p[i], p[i + 1]);
    if (q.length < 4) q.push(q[0] + 0.1, q[1]);
    this.p = q; this.n = q.length / 2; this.s = new Float64Array(this.n);
    for (let i = 1; i < this.n; i++) this.s[i] = this.s[i - 1] + Math.hypot(q[2 * i] - q[2 * i - 2], q[2 * i + 1] - q[2 * i - 1]);
    this.length = this.s[this.n - 1];
  }
  private idx(s: number) { let a = 0, b = this.n - 2; while (a < b) { const m = (a + b + 1) >> 1; if (this.s[m] <= s) a = m; else b = m - 1; } return a; }
  /** [x, y, tx, ty] at arc length s; extrapolates past the ends along the tangent. */
  at(s: number): [number, number, number, number] {
    const i = this.idx(s), p = this.p, L = this.s[i + 1] - this.s[i], tx = (p[2 * i + 2] - p[2 * i]) / L, ty = (p[2 * i + 3] - p[2 * i + 1]) / L, d = s - this.s[i];
    return [p[2 * i] + tx * d, p[2 * i + 1] + ty * d, tx, ty];
  }
  /** Projects a point; returns [arc length, offset to starboard]. `hint` keeps the search
   *  within a boat's reach along the route, so it cannot jump to a stretch on the far side of a wall. */
  project(x: number, y: number, hint?: number): [number, number] {
    let bs = 0, bd = Infinity, sg = 0; const p = this.p;
    const i0 = hint === undefined ? 0 : this.idx(Math.max(0, hint - 25)), i1 = hint === undefined ? this.n - 2 : this.idx(Math.min(this.length, hint + 35));
    for (let i = i0; i <= i1; i++) {
      const ax = p[2 * i], ay = p[2 * i + 1], L = this.s[i + 1] - this.s[i], tx = (p[2 * i + 2] - ax) / L, ty = (p[2 * i + 3] - ay) / L;
      const t = Math.max(0, Math.min(L, (x - ax) * tx + (y - ay) * ty)), ex = x - ax - tx * t, ey = y - ay - ty * t, d = ex * ex + ey * ey;
      if (d < bd) { bd = d; bs = this.s[i] + t; sg = ex * ty - ey * tx; }
    }
    return [bs, Math.sqrt(bd) * Math.sign(sg)];
  }
  /** Turn rate of the path, radians per metre, over a ~30 m window. */
  curvature(s: number): number {
    const a = this.at(s - 15), b = this.at(s + 15);
    return Math.abs(Math.atan2(a[2] * b[3] - a[3] * b[2], a[2] * b[2] + a[3] * b[3])) / 30;
  }
}
