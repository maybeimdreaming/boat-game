// Drawing land and water: curves, noise, and a canvas that turns shapes into a height grid.
// Coordinates are game metres: x east, y north, origin in the middle of the place.

export type Pt = [number, number];
/** What a shore is like where the land meets the water. */
export type Shore = 'wall' | 'beach' | 'marsh' | 'rock';
const SHORES: Shore[] = ['wall', 'beach', 'marsh', 'rock'];
/** Rise per metre inland, the most the first strip rises, and fall per metre out into the water. */
const PROFILE: Record<Shore, { up: number; top: number; down: number }> = { wall: { up: 0.17, top: 1.7, down: 0.30 }, beach: { up: 0.045, top: 2.4, down: 0.022 }, marsh: { up: 0.02, top: 0.7, down: 0.012 }, rock: { up: 0.22, top: 2.4, down: 0.12 } };
/** Metres in from the shore before a hill stands at its full height. */
const CLIFF: Record<Shore, number> = { wall: 260, beach: 190, marsh: 420, rock: 95 };
export const CELL = 10;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rng = (a: number) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hash = (x: number, y: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Smooth noise, -1 to 1, with features about `size` metres across and `oct` finer layers. */
export function noise(x: number, y: number, size: number, seed = 1, oct = 3): number {
  let s = 0, a = 1, n = 0, f = 1 / size;
  for (let o = 0; o < oct; o++, a *= 0.5, f *= 2.03) {
    const X = x * f, Y = y * f, i = Math.floor(X), j = Math.floor(Y), u = X - i, v = Y - j, U = u * u * (3 - 2 * u), V = v * v * (3 - 2 * v), q = seed + o * 17;
    s += a * ((hash(i, j, q) * (1 - U) + hash(i + 1, j, q) * U) * (1 - V) + (hash(i, j + 1, q) * (1 - U) + hash(i + 1, j + 1, q) * U) * V); n += a;
  }
  return (s / n) * 2 - 1;
}

/** A smooth line through the points, with a point about every `step` metres. */
export function curve(p: readonly Pt[], closed = false, step = 18): Pt[] {
  const n = p.length, at = (i: number): Pt => (closed ? p[((i % n) + n) % n] : i < 0 ? [2 * p[0][0] - p[1][0], 2 * p[0][1] - p[1][1]] : i >= n ? [2 * p[n - 1][0] - p[n - 2][0], 2 * p[n - 1][1] - p[n - 2][1]] : p[i]), out: Pt[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], T = (u: Pt, v: Pt) => Math.sqrt(Math.max(1e-3, Math.hypot(v[0] - u[0], v[1] - u[1]))), t1 = T(a, b), t2 = t1 + T(b, c), t3 = t2 + T(c, d), m = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < m; k++) {
      const t = t1 + ((t2 - t1) * k) / m, L = (u: Pt, v: Pt, s: number, e: number): Pt => { const w = (t - s) / (e - s); return [u[0] + (v[0] - u[0]) * w, u[1] + (v[1] - u[1]) * w]; };
      const A = L(a, b, 0, t1), B = L(b, c, t1, t2), C = L(c, d, t2, t3); out.push(L(L(A, B, 0, t2), L(B, C, t1, t3), t1, t2));
    }
  }
  if (!closed) out.push([...p[n - 1]]); return out;
}
/** Points every `step` metres along a line, with the direction there. */
export function along(p: readonly Pt[], step: number, closed = false, from = step / 2): { x: number; y: number; tx: number; ty: number; s: number }[] {
  const out: { x: number; y: number; tx: number; ty: number; s: number }[] = []; let s = 0, next = from;
  for (let i = 0; i < (closed ? p.length : p.length - 1); i++) { const a = p[i], b = p[(i + 1) % p.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!l) continue; const tx = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l; for (; next < s + l; next += step) out.push({ x: a[0] + tx * (next - s), y: a[1] + ty * (next - s), tx, ty, s: next }); s += l; }
  return out;
}
export const lengthOf = (p: readonly Pt[]) => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return s; };
/** A rectangle: middle, half sizes, and how far it is turned (radians, anticlockwise). */
export const rect = (x: number, y: number, hw: number, hl: number, a = 0): Pt[] => { const c = Math.cos(a), s = Math.sin(a); return ([[-hw, -hl], [hw, -hl], [hw, hl], [-hw, hl]] as Pt[]).map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]); };
/** An island outline: an ellipse with rounded, slightly uneven sides. `sq` 0 is an ellipse, 1 nearly a rectangle. */
export function island(x: number, y: number, hw: number, hl: number, a = 0, sq = 0.4, wobble = 0, seed = 1): Pt[] {
  const c = Math.cos(a), s = Math.sin(a), n = Math.max(20, Math.round((hw + hl) / 9)), e = 1 - 0.72 * sq; return Array.from({ length: n }, (_, i): Pt => { const t = (i / n) * 2 * Math.PI, p = Math.cos(t), q = Math.sin(t), k = 1 + wobble * noise(p * 100 + 500, q * 100, 60, seed, 2), u = Math.sign(p) * Math.abs(p) ** e * hw * k, v = Math.sign(q) * Math.abs(q) ** e * hl * k; return [x + u * c - v * s, y + u * s + v * c]; });
}
export function inside(p: readonly Pt[], x: number, y: number): boolean { let o = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) o = !o; return o; }

interface Region { c0: number; r0: number; w: number; h: number; d: Float32Array }
export class Canvas {
  readonly w: number; readonly h: number; readonly halfX: number; readonly halfY: number;
  /** Metres to the shoreline: positive on land, negative on water. */
  readonly sd: Float32Array;
  /** How deep the water is away from the shore, and how deep it has been dredged. */
  readonly bed: Float32Array; readonly dug: Float32Array; private readonly bar: Float32Array;
  private readonly shore: Uint8Array; private readonly up: Float32Array;
  /** Hills, metres above the flat. Made when the first one is raised. */
  private high: Float32Array | null = null; get hilly() { return !!this.high; }

  /** Sides are in cells of 10 m. Multiples of 64 keep places on the same tiles, should they ever be joined. */
  constructor(w: number, h: number, bed: (x: number, y: number) => number) {
    if (w % 64 || h % 64) throw new Error('sides must be multiples of 64 cells');
    this.w = w; this.h = h; this.halfX = (w * CELL) / 2; this.halfY = (h * CELL) / 2; const n = w * h; this.sd = new Float32Array(n).fill(-1e5); this.bed = new Float32Array(n); this.dug = new Float32Array(n); this.bar = new Float32Array(n).fill(1e5); this.shore = new Uint8Array(n); this.up = new Float32Array(n);
    for (let r = 0, i = 0; r < h; r++) for (let c = 0; c < w; c++, i++) this.bed[i] = bed(this.x(c), this.y(r));
  }
  x(c: number) { return (c + 0.5) * CELL - this.halfX; }
  y(r: number) { return this.halfY - (r + 0.5) * CELL; }
  col(x: number) { return Math.floor((x + this.halfX) / CELL); }
  row(y: number) { return Math.floor((this.halfY - y) / CELL); }
  private cellAt(x: number, y: number) { return clamp(this.row(y), 0, this.h - 1) * this.w + clamp(this.col(x), 0, this.w - 1); }
  /** Metres to the shoreline at any point, between cells too. */
  shoreDist(x: number, y: number): number {
    const fx = clamp((x + this.halfX) / CELL - 0.5, 0, this.w - 1.001), fy = clamp((this.halfY - y) / CELL - 0.5, 0, this.h - 1.001), c = fx | 0, r = fy | 0, u = fx - c, v = fy - r, i = r * this.w + c, s = this.sd;
    return (s[i] * (1 - u) + s[i + 1] * u) * (1 - v) + (s[i + this.w] * (1 - u) + s[i + this.w + 1] * u) * v;
  }
  /** The way to deeper water: a unit vector pointing off the land. */
  seaward(x: number, y: number, e = 15): Pt { const a = this.shoreDist(x - e, y) - this.shoreDist(x + e, y), b = this.shoreDist(x, y - e) - this.shoreDist(x, y + e), l = Math.hypot(a, b) || 1; return [a / l, b / l]; }

  /** Distance from every cell near a line to it, out to `reach` metres. */
  private near(lines: readonly (readonly Pt[])[], closed: boolean, reach: number): Region {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of lines) for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const c0 = clamp(this.col(x0 - reach), 0, this.w - 1), c1 = clamp(this.col(x1 + reach), 0, this.w - 1), r0 = clamp(this.row(y1 + reach), 0, this.h - 1), r1 = clamp(this.row(y0 - reach), 0, this.h - 1), w = c1 - c0 + 1, h = r1 - r0 + 1, n = w * h, d = new Float32Array(n).fill(1e9), px = new Float32Array(n), py = new Float32Array(n);
    const put = (i: number, X: number, Y: number, qx: number, qy: number) => { const D = (X - qx) ** 2 + (Y - qy) ** 2; if (D < d[i]) { d[i] = D; px[i] = qx; py[i] = qy; } };
    for (const p of lines) for (let k = 0; k < (closed ? p.length : p.length - 1); k++) {
      const [ax, ay] = p[k], [bx, by] = p[(k + 1) % p.length], ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey, m = 25;
      const u0 = Math.max(c0, this.col(Math.min(ax, bx) - m)), u1 = Math.min(c1, this.col(Math.max(ax, bx) + m)), v0 = Math.max(r0, this.row(Math.max(ay, by) + m)), v1 = Math.min(r1, this.row(Math.min(ay, by) - m));
      for (let r = v0; r <= v1; r++) for (let c = u0; c <= u1; c++) { const X = this.x(c), Y = this.y(r), t = l2 ? clamp(((X - ax) * ex + (Y - ay) * ey) / l2, 0, 1) : 0; put((r - r0) * w + c - c0, X, Y, ax + ex * t, ay + ey * t); }
    }
    // Hand each cell's nearest point on to its neighbours, down and back up.
    const pass = (r: number, c: number, o: readonly (readonly [number, number])[]) => { const i = r * w + c, X = this.x(c + c0), Y = this.y(r + r0); for (const [a, b] of o) { const C = c + a, R = r + b; if (C < 0 || R < 0 || C >= w || R >= h) continue; const j = R * w + C; if (d[j] < 1e9) put(i, X, Y, px[j], py[j]); } };
    const A = [[-1, 0], [0, -1], [-1, -1], [1, -1]] as const, B = [[1, 0]] as const, C = [[1, 0], [0, 1], [1, 1], [-1, 1]] as const, D = [[-1, 0]] as const;
    for (let r = 0; r < h; r++) { for (let c = 0; c < w; c++) pass(r, c, A); for (let c = w - 1; c >= 0; c--) pass(r, c, B); }
    for (let r = h - 1; r >= 0; r--) { for (let c = w - 1; c >= 0; c--) pass(r, c, C); for (let c = 0; c < w; c++) pass(r, c, D); }
    for (let i = 0; i < n; i++) d[i] = Math.sqrt(d[i]); return { c0, r0, w, h, d };
  }
  /** Signed distance to an outline, positive inside. */
  private solid(p: readonly Pt[], reach: number): Region {
    const g = this.near([p], true, reach);
    for (let r = 0; r < g.h; r++) { const y = this.y(r + g.r0), xs: number[] = []; for (let i = 0; i < p.length; i++) { const [ax, ay] = p[i], [bx, by] = p[(i + 1) % p.length]; if (ay <= y !== by <= y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax)); } xs.sort((a, b) => a - b); let k = 0; for (let c = 0; c < g.w; c++) { const x = this.x(c + g.c0); while (k < xs.length && xs[k] < x) k++; if (!(k & 1)) g.d[r * g.w + c] *= -1; } }
    return g;
  }
  private each(g: Region, f: (i: number, d: number, x: number, y: number) => void) { for (let r = 0; r < g.h; r++) for (let c = 0; c < g.w; c++) f((r + g.r0) * this.w + c + g.c0, g.d[r * g.w + c], this.x(c + g.c0), this.y(r + g.r0)); }

  /** Adds land. `rough` metres of wander in the shoreline makes it look natural; `rise` is how much higher it gets well inland. */
  land(p: readonly Pt[], o: { shore?: Shore; rough?: number; rise?: number; reach?: number } = {}): this {
    const s = SHORES.indexOf(o.shore ?? 'wall'), k = o.rough ?? 0; this.each(this.solid(p, o.reach ?? Math.max(600, 16 / PROFILE[SHORES[s]].down)), (i, d, x, y) => { if (k) d += k * noise(x, y, k * 9, 31) + k * 0.4 * noise(x, y, k * 2.6, 57, 2); if (d > this.sd[i]) { this.sd[i] = d; this.shore[i] = s; } if (d > 0 && o.rise) this.up[i] = Math.max(this.up[i], o.rise * smooth(20, 500, d)); }); return this;
  }
  /** Raises a range of hills along a line: `half` metres to its foot on either side and about `height` metres at the crest, cut by gullies. Only land rises, steeply behind a rocky shore and gently behind the rest. */
  ridge(p: readonly Pt[], half: number, height: number, o: { seed?: number; gully?: number; uneven?: number } = {}): this {
    const H = (this.high ??= new Float32Array(this.w * this.h)), q = o.seed ?? 1, g = o.gully ?? 0.55, e = o.uneven ?? 0.5; this.each(this.near([p.length > 1 ? p : [p[0], [p[0][0] + 1, p[0][1]]]], false, half * 1.15), (i, d, x, y) => {
      const t = clamp(1 - (d + half * 0.14 * noise(x, y, half * 0.7, 200 + q, 3)) / half, 0, 1); if (!t) return; const s = t * t * (3 - 2 * t), v = 1 - Math.abs(noise(x, y, half * 0.55, 300 + q, 3)), h = height * s * (1 - e * 0.5 * (1 + noise(x, y, half * 0.95, 400 + q, 2)) * 0.8) * (1 - g * (1 - s * 0.8) * v ** 4) + Math.min(6, height * 0.04) * s * noise(x, y, 90, 500 + q, 2); const a = H[i]; H[i] = Math.max(a, h) + 0.22 * Math.min(a, h); }); return this;
  }
  /** Cuts water out of the land: an outline, dug to `depth`. */
  cut(p: readonly Pt[], depth: number, o: { shore?: Shore; rough?: number } = {}): this {
    const s = SHORES.indexOf(o.shore ?? 'wall'), k = o.rough ?? 0; this.each(this.solid(p, 600), (i, d, x, y) => { if (k) d += k * noise(x, y, k * 9, 77); if (-d < this.sd[i]) { this.sd[i] = -d; if (d > -260) this.shore[i] = s; } if (d > -30) this.dug[i] = Math.max(this.dug[i], depth); }); return this;
  }
  /** Cuts a canal or river: a line and half its width. */
  canal(p: readonly Pt[], half: number, depth: number, o: { shore?: Shore; rough?: number } = {}): this {
    const s = SHORES.indexOf(o.shore ?? 'wall'), k = o.rough ?? 0; this.each(this.near([p], false, half + 600), (i, d, x, y) => { d -= half; if (k) d += k * noise(x, y, k * 9, 91); if (d < this.sd[i]) { this.sd[i] = d; if (d < 260) this.shore[i] = s; } if (d < 30) this.dug[i] = Math.max(this.dug[i], depth); }); return this;
  }
  /** Dredges a channel through open water. It keeps its depth close to the shore, where the bottom would otherwise shelve. */
  dredge(p: readonly Pt[], half: number, depth: number, edge = 50): this { this.each(this.near([p], false, half + edge), (i, d) => { this.dug[i] = Math.max(this.dug[i], depth * (1 - smooth(half, half + edge, d))); }); return this; }
  /** Raises the bottom to `depth` inside an outline, easing out over `edge` metres. Dredged channels stay open. */
  shoal(p: readonly Pt[], depth: number, edge = 120, rough = 0): this { this.each(this.solid(p, edge + rough * 2), (i, d, x, y) => { if (rough) d += rough * noise(x, y, rough * 6, 13); if (d < -edge) return; const t = smooth(-edge, 0, d); this.bar[i] = Math.min(this.bar[i], depth + (1 - t) * 14); }); return this; }
  /** Makes every shore inside an outline this kind, whichever land it belongs to. */
  shoresIn(p: readonly Pt[], shore: Shore): this { const s = SHORES.indexOf(shore); this.each(this.solid(p, 0), (i, d) => { if (d > 0) this.shore[i] = s; }); return this; }
  shoreAt(x: number, y: number): Shore { return SHORES[this.shore[this.cellAt(x, y)]]; }

  /** The finished ground, in tenths of a metre above the water, row 0 in the north. */
  heights(): Int16Array {
    const z = new Int16Array(this.w * this.h), P0 = SHORES.map((s) => PROFILE[s]); let fall: Float32Array | null = null, top: Float32Array | null = null;
    if (this.high) { // where one kind of shore gives way to another, the slope under water and the lie of the land change over a few hundred metres
      const soft = (f: (s: number) => number) => { let a = Float32Array.from(this.shore, f), o = new Float32Array(a.length); const { w, h } = this, R = 13, N = 2 * R + 1; for (let k = 0; k < 2; k++) { for (let r = 0; r < h; r++) { let s = 0; const at = (c: number) => a[r * w + clamp(c, 0, w - 1)]; for (let c = -R; c <= R; c++) s += at(c); for (let c = 0; c < w; c++) { o[r * w + c] = s / N; s += at(c + R + 1) - at(c - R); } } [a, o] = [o, a]; for (let c = 0; c < w; c++) { let s = 0; const at = (r: number) => a[clamp(r, 0, h - 1) * w + c]; for (let r = -R; r <= R; r++) s += at(r); for (let r = 0; r < h; r++) { o[r * w + c] = s / N; s += at(r + R + 1) - at(r - R); } } [a, o] = [o, a]; } return a; };
      fall = soft((s) => Math.log(P0[s].down)); top = soft((s) => P0[s].top);
    }
    for (let r = 0, i = 0; r < this.h; r++) for (let c = 0; c < this.w; c++, i++) {
      const s = this.sd[i], P = PROFILE[SHORES[this.shore[i]]], x = this.x(c), y = this.y(r); let v: number;
      if (s > 0) v = Math.min(top ? top[i] : P.top, s * P.up) + this.up[i] + Math.min(1, s / 200) * 0.35 * (1 + noise(x, y, 340, 5)); else v = -Math.max(Math.min(this.bed[i], this.bar[i], -s * (fall ? Math.exp(fall[i]) : P.down) + (s < -3 ? 0.15 : 0)), Math.min(this.dug[i], -s * 0.30));
      if (s > 0 && this.high) v += this.high[i] * smooth(3, CLIFF[SHORES[this.shore[i]]], s);
      if (s > 0) v = Math.max(0.1, v); else v = Math.min(-0.1, v); z[i] = Math.abs(v) < 12 ? Math.round(v * 10) : Math.round(v * 2) * 5;
    }
    return z;
  }
}
