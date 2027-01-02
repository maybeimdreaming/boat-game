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

const DC = [1, -1, 0, 0, 1, -1, 1, -1];
const DR = [0, 0, 1, -1, 1, 1, -1, -1];
const STEP_L = [1, 1, 1, 1, 1.4142, 1.4142, 1.4142, 1.4142];

export class Planner {
  readonly g: Grid;
  private cost = new Float32Array(0); private from = new Int8Array(0); /** What a cell is in this search. Small numbers, so that it takes a byte a cell; wiped now and then. */ private mark = new Uint8Array(0); private stamp = 1;
  private pen = new Float32Array(256);
  private heapI = new Int32Array(0); private heapF = new Float32Array(0); private n = 0;
  expanded = 0;

  constructor(g: Grid) {
    this.g = g;
  }
  /** Room to search in, six bytes a cell, taken the first time a route is asked for and not while the game loads. */
  private room() { const n = this.g.w * this.g.h; if (this.cost.length === n) return; this.cost = new Float32Array(n); this.from = new Int8Array(n); this.mark = new Uint8Array(n); this.heapI = new Int32Array(1 << 16); this.heapF = new Float32Array(1 << 16); }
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
    this.room(); if (this.stamp >= 254) { this.mark.fill(0); this.stamp = 1; }
    const open = this.stamp, closed = open + 1; this.stamp += 2;
    this.n = 0; this.expanded = 0;
    const gr = (G / w) | 0, gc = G - gr * w;
    const sr = (S / w) | 0, sc = S - sr * w;
    const cost = this.cost, mark = this.mark, from = this.from, pen = this.pen;
    for (let c = 0; c < 256; c++) pen[c] = 1 + penalty(c, comfort);
    const D = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1];
    cost[S] = 0; mark[S] = open; from[S] = -1;
    const sa = sc > gc ? sc - gc : gc - sc, sb = sr > gr ? sr - gr : gr - sr;
    this.push(S, (sa > sb ? sa + 0.4142 * sb : sb + 0.4142 * sa) * W);
    let found = false;
    while (this.n) {
      const i = this.pop(); if (mark[i] === closed) continue;
      mark[i] = closed; this.expanded++;
      if (i === G) { found = true; break; }
      const c0 = cost[i], ir = (i / w) | 0, ic = i - ir * w;
      for (let k = 0; k < 8; k++) {
        const jc = ic + DC[k], jr = ir + DR[k];
        if (jc < 0 || jc >= w || jr < 0 || jr >= h) continue;
        const j = i + D[k], m = mark[j]; if (m === closed || clear[j] < minC) continue;
        let c = c0 + STEP_L[k] * pen[clear[j]]; if (toll) c += toll[j];
        if (m < open || c < cost[j]) {
          cost[j] = c; mark[j] = open; from[j] = k;
          const a = jc > gc ? jc - gc : gc - jc, b = jr > gr ? jr - gr : gr - jr;
          this.push(j, c + (a > b ? a + 0.4142 * b : b + 0.4142 * a) * W);
        }
      }
    }
    if (!found) return null;
    const cells: number[] = []; for (let i = G; ; i -= D[from[i]]) { cells.push(i); if (i === S) break; }
    const count = cells.length, pts = new Float64Array(count * 2);
    for (let k = 0; k < count; k++) {
      const idx = cells[count - 1 - k], r = (idx / w) | 0, c = idx - r * w;
      pts[2 * k] = (c + 0.5) * dx - hx; pts[2 * k + 1] = hy - (r + 0.5) * dy;
    }
    if (this.at(sx, sy) >= minC) { pts[0] = sx; pts[1] = sy; }
    if (this.at(gx, gy) >= minC) { pts[2 * count - 2] = gx; pts[2 * count - 1] = gy; }
    return this.smooth(this.shortcut(pts, count, minC, comfort), minC);
  }

  private lineCost(ax: number, ay: number, bx: number, by: number, minC: number, comfort: number) {
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), n = Math.max(1, Math.ceil(L / 6)); let s = 0;
    const hasToll = !!this.g.toll;
    for (let k = 1; k <= n; k++) {
      const x = ax + (dx * k) / n, y = ay + (dy * k) / n, c = this.at(x, y);
      if (c < minC) return Infinity; s += 1 + penalty(c, comfort) + (hasToll ? this.tollAt(x, y) : 0);
    }
    return (s * L) / n;
  }

  private shortcut(p: Float64Array, count: number, minC: number, comfort: number): number[] {
    const cum = new Float64Array(count);
    for (let i = 1; i < count; i++) cum[i] = cum[i - 1] + this.lineCost(p[2 * i - 2], p[2 * i - 1], p[2 * i], p[2 * i + 1], 0, comfort);
    const out: number[] = [p[0], p[1]]; let i = 0;
    while (i < count - 1) {
      let best = i + 1;
      for (let step = 1, j = i + 1; j < count; step = Math.min(step * 2, 64), j = Math.min(count - 1, j + step)) {
        if (this.lineCost(p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1], minC, comfort) <= (cum[j] - cum[i]) * 1.01 + 1) best = j; else if (j - best > 200) break;
        if (j === count - 1) break;
      }
      out.push(p[2 * best], p[2 * best + 1]); i = best;
    }
    return out;
  }

  private smooth(p: number[], minC: number): number[] {
    const out: number[] = [p[0], p[1]];
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2], ay = p[i - 1], dx = p[i] - ax, dy = p[i + 1] - ay;
      const n = Math.max(1, Math.round(Math.hypot(dx, dy) / 10));
      for (let k = 1; k <= n; k++) out.push(ax + (dx * k) / n, ay + (dy * k) / n);
    }
    const m = out.length >> 1, floor = new Float32Array(m);
    for (let i = 0; i < m; i++) floor[i] = Math.max(minC, Math.min(this.at(out[2 * i], out[2 * i + 1]), 45));
    const { w, h, dx, dy, clear } = this.g, hx = (w * dx) / 2, hy = (h * dy) / 2;
    for (let it = 0; it < 90; it++) {
      for (let i = 1; i < m - 1; i++) {
        const idx = 2 * i;
        const x = out[idx] * 0.4 + (out[idx - 2] + out[idx + 2]) * 0.3;
        const y = out[idx + 1] * 0.4 + (out[idx - 1] + out[idx + 3]) * 0.3;
        const c = Math.floor((x + hx) / dx), r = Math.floor((hy - y) / dy);
        if (c >= 0 && r >= 0 && c < w && r < h && clear[r * w + c] >= floor[i]) {
          out[idx] = x; out[idx + 1] = y;
        }
      }
    }
    return out;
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
