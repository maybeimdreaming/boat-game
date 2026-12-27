// What stands on the canvas: piers, jetties, bridges, streets, buildings, and the picture of the ground seen from above.
import type { Bridge, Drawbridge, Hazard, Navaid, Road, Sight, Span, Structure } from '../../src/sim/world.ts';
import { CELL, Canvas, along, clamp, inside, lengthOf, noise, rng, smooth } from './shape.ts';
import type { Pt } from './shape.ts';

const r1 = (v: number) => Math.round(v * 10) / 10;
/** Steepest a road climbs onto a bridge, and how far the tarmac of a great bridge lies above the line its deck is drawn along. */
const RAMP = 0.055, GRAND = 0.35;
export interface Building { x: number; y: number; w: number; l: number; a: number; h: number; /** A true outline, for the tall and the odd-shaped. */ p?: Pt[] | null }
export type RGB = readonly [number, number, number];
/** A square picture of the whole place from above. */
export class Picture {
  /** Width and height in dots. */ readonly s: number; readonly t: number; readonly rgb: Uint8Array; private kx: number; private ky: number; private c: Canvas;
  constructor(c: Canvas, s: number) { this.c = c; this.s = s; this.t = Math.round((s * c.h) / c.w / 4) * 4; this.rgb = new Uint8Array(s * this.t * 3); this.kx = s / (2 * c.halfX); this.ky = this.t / (2 * c.halfY); }
  px(x: number) { return (x + this.c.halfX) * this.kx; }
  py(y: number) { return (this.c.halfY - y) * this.ky; }
  dot(i: number, j: number, [r, g, b]: RGB, a = 1) { if (i < 0 || j < 0 || i >= this.s || j >= this.t) return; const o = (j * this.s + i) * 3, q = this.rgb; q[o] += (r - q[o]) * a; q[o + 1] += (g - q[o + 1]) * a; q[o + 2] += (b - q[o + 2]) * a; }
  /** Fills a convex or concave outline, with soft edges. */
  fill(p: readonly Pt[], col: RGB, a = 1) {
    const q = p.map(([x, y]): Pt => [this.px(x), this.py(y)]); let y0 = 1e9, y1 = -1e9, x0 = 1e9, x1 = -1e9; for (const [x, y] of q) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (let j = Math.max(0, Math.floor(y0)); j <= Math.min(this.t - 1, y1); j++) for (let i = Math.max(0, Math.floor(x0)); i <= Math.min(this.s - 1, x1); i++) { let n = 0; for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) if (inside(q, i + u, j + v)) n++; if (n) this.dot(i, j, col, (a * n) / 4); }
  }
  line(p: readonly Pt[], half: number, col: RGB, a = 1) { for (let k = 1; k < p.length; k++) { const [ax, ay] = p[k - 1], [bx, by] = p[k], l = Math.hypot(bx - ax, by - ay) || 1, nx = (-(by - ay) / l) * half, ny = ((bx - ax) / l) * half, ex = ((bx - ax) / l) * half * 0.4, ey = ((by - ay) / l) * half * 0.4; this.fill([[ax + nx - ex, ay + ny - ey], [bx + nx + ex, by + ny + ey], [bx - nx + ex, by - ny + ey], [ax - nx - ex, ay - ny - ey]], col, a); } }
}

/** Buildings to put along a street grid. Sizes in metres; each choice has a weight. */
export interface Kind { n: number; w: [number, number]; l: [number, number]; h: [number, number]; /** Share of its plot left as garden with trees. */ green?: number; pool?: number; tower?: boolean; roof?: RGB[] }
export interface District {
  area: Pt[]; /** Which way the streets run, radians. */ turn?: number; /** Street spacing: across and along, with the width of the streets. */ block: [number, number]; street?: number; kinds: Kind[]; /** Share of plots built on. */ fill?: number;
  /** Changes with the distance from the water: multiplies heights near it. */ front?: { within: number; tall: number }; /** Keep this far back from the water. */ back?: number; ground?: 'town' | 'garden'; seed?: number;
  /** Metres the streets wander off a straight grid. */ bend?: number; /** Leaves out any spot it says no to. */ only?: (x: number, y: number) => boolean; /** Colour of the ground, and of the low roofs. */ tint?: RGB; roofs?: RGB[];
}
const WHITE: RGB[] = [[214, 210, 200], [196, 190, 180], [178, 172, 164], [222, 214, 198], [160, 158, 156]], TILE: RGB[] = [[176, 116, 88], [160, 104, 80], [200, 190, 172], [186, 176, 160], [140, 134, 128], [208, 204, 196]];

const onLine = (p: number[], x: number, y: number) => { for (let i = 0; i + 5 < p.length; i += 3) { const dx = p[i + 3] - p[i], dy = p[i + 4] - p[i + 1], t = clamp(((x - p[i]) * dx + (y - p[i + 1]) * dy) / (dx * dx + dy * dy || 1), 0, 1); if (Math.hypot(p[i] + dx * t - x, p[i + 1] + dy * t - y) < 3) return true; } return false; };

export class Builder {
  readonly c: Canvas; readonly structures: Structure[] = []; readonly navaids: Navaid[] = []; readonly hazards: Hazard[] = []; readonly spans: Span[] = []; readonly drawbridges: Drawbridge[] = []; readonly bridges: Bridge[] = []; readonly roads: Road[] = []; readonly sights: Sight[] = []; readonly buildings: Building[] = []; /** Small streets as they were laid, for lanes.ts to tidy up. */ readonly lanes: { p: Pt[]; half: number }[] = [];
  readonly pic: Picture; /** 0 other, 1 built-up, 2 forest, 3 shrub, 4 grass, 5 open developed, 6 wooded, on 20 m cells. */ readonly cover: Uint8Array; readonly cw: number; readonly ch: number; private ground_: Int16Array | null = null; private taken: Uint8Array; private tw: number;
  /** The finished ground, for a place with hills: nothing is built on a steep slope. */ private readonly z: Int16Array | null; private readonly dry: boolean;
  /** Height of the ground in metres, and how steep it is: 1 is 45 degrees. */
  height(x: number, y: number) { const c = this.c, z = this.z; return z ? z[clamp(c.row(y), 0, c.h - 1) * c.w + clamp(c.col(x), 0, c.w - 1)] / 10 : 2; }
  slope(x: number, y: number) { return this.z ? Math.hypot(this.height(x + 15, y) - this.height(x - 15, y), this.height(x, y + 15) - this.height(x, y - 15)) / 30 : 0; }
  /** `dry` paints open country as a dry coast has it: straw-coloured hills with dark woods on their shady sides. */
  constructor(c: Canvas, picture = 4096, o: { dry?: boolean } = {}) { this.c = c; this.dry = o.dry ?? false; this.z = c.hilly ? c.heights() : null; this.ground_ = this.z; this.pic = new Picture(c, picture); this.cw = c.w / 2; this.ch = c.h / 2; this.cover = new Uint8Array(this.cw * this.ch); this.tw = c.w * 2; this.taken = new Uint8Array(this.tw * c.h * 2); this.ground(); }

  // ---- ground ----
  private ground() {
    const { c, pic } = this, S = pic.s, N = pic.t; // sand by the water, then grass, seen through a little noise
    for (let j = 0; j < N; j++) for (let i = 0; i < S; i++) {
      const x = ((i + 0.5) / S) * 2 * c.halfX - c.halfX, y = c.halfY - ((j + 0.5) / N) * 2 * c.halfY, o = (j * S + i) * 3, d = c.shoreDist(x, y); if (d < -60) { pic.rgb[o] = 58; pic.rgb[o + 1] = 104; pic.rgb[o + 2] = 108; continue; }
      const k = c.shoreAt(x, y), n = noise(x, y, 120, 3), m = noise(x, y, 21, 9, 2); let q: RGB = [96 + 16 * n + 14 * m, 116 + 14 * n + 14 * m, 66 + 10 * n + 10 * m]; const edge = k === 'beach' ? 46 : k === 'rock' ? 14 : k === 'wall' ? 7 : 0;
      if (this.dry) { const g = k === 'marsh' ? smooth(420, 160, d + 220 * n) : 0, u = this.hillside(x, y, n, m), v = [112 + 22 * n + 14 * m, 112 + 18 * n + 14 * m, 68 + 10 * m]; q = [0, 1, 2].map((i) => u[i] + (v[i] - u[i]) * g) as unknown as RGB; } else if (k === 'marsh') q = [54 + 12 * n + 10 * m, 76 + 12 * n + 12 * m, 42 + 8 * m]; if (d < edge + 14 * (n + 0.3)) q = k === 'wall' ? [176 + 14 * m, 170 + 14 * m, 156 + 12 * m] : [226 + 12 * m, 212 + 12 * m, 178 + 12 * m]; pic.rgb[o] = q[0]; pic.rgb[o + 1] = q[1]; pic.rgb[o + 2] = q[2];
    }
    for (let r = 0; r < this.ch; r++) for (let q = 0; q < this.cw; q++) { const x = (q + 0.5) * 20 - c.halfX, y = c.halfY - (r + 0.5) * 20, d = c.shoreDist(x, y); if (d > 4) { const k = c.shoreAt(x, y); this.cover[r * this.cw + q] = this.dry ? (k === 'marsh' && d < 260 ? 3 : d < 30 ? 0 : this.wooded(x, y) > 0 ? 2 : this.wooded(x, y) > -0.16 ? 3 : 4) : k === 'marsh' ? 2 : d < 30 ? 0 : 4; } }
  }
  /** Above 0 where trees have taken hold: slopes that face away from the sun, and hollows. */
  private wooded(x: number, y: number) { const s = this.z ? (this.height(x, y - 40) - this.height(x, y + 40)) / 80 : 0; return clamp(s, -0.5, 0.5) * 0.9 + 0.55 * noise(x, y, 900, 31, 3) + (this.height(x, y) > 14 ? -0.17 : -0.34); }
  private hillside(x: number, y: number, n: number, m: number): RGB {
    const w = this.wooded(x, y), t = smooth(-0.16, 0.05, w), st = smooth(0.42, 0.75, this.slope(x, y)), G: RGB = [158 + 16 * n + 16 * m, 142 + 14 * n + 14 * m, 92 + 10 * n + 12 * m], W: RGB = [62 + 14 * m, 80 + 14 * m, 48 + 10 * m], R: RGB = [126 + 26 * m, 114 + 22 * m, 96 + 18 * m]; return [0, 1, 2].map((i) => { const v = G[i] + (W[i] - G[i]) * t; return v + (R[i] - v) * st; }) as unknown as RGB;
  }
  /** Sets the land cover inside an outline, and tints the picture to suit. */
  plant(p: readonly Pt[], k: 'forest' | 'park' | 'grass' | 'scrub' | 'paved' | 'sand', a = 0.8) {
    const v = { forest: 2, park: 6, grass: 4, scrub: 3, paved: 1, sand: 0 }[k], col: RGB = ({ forest: [52, 78, 44], park: [84, 112, 60], grass: [120, 146, 78], scrub: [112, 118, 74], paved: [150, 147, 141], sand: [226, 212, 178] } as const)[k]; this.cells(p, (i, x, y) => { if (this.c.shoreDist(x, y) > 6) this.cover[i] = v; }); this.paintIn(p, col, a);
  }
  private cells(p: readonly Pt[], f: (i: number, x: number, y: number) => void) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const c = this.c; for (let r = Math.max(0, Math.floor((c.halfY - y1) / 20)); r <= Math.min(this.ch - 1, (c.halfY - y0) / 20); r++) for (let q = Math.max(0, Math.floor((x0 + c.halfX) / 20)); q <= Math.min(this.cw - 1, (x1 + c.halfX) / 20); q++) { const x = (q + 0.5) * 20 - c.halfX, y = c.halfY - (r + 0.5) * 20; if (inside(p, x, y)) f(r * this.cw + q, x, y); } }
  private paintIn(p: readonly Pt[], col: RGB, a: number, only?: (x: number, y: number) => boolean) { const { pic, c } = this, S = pic.s, N = pic.t; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } for (let j = Math.max(0, Math.floor(pic.py(y1))); j <= Math.min(N - 1, pic.py(y0)); j++) for (let i = Math.max(0, Math.floor(pic.px(x0))); i <= Math.min(S - 1, pic.px(x1)); i++) { const x = ((i + 0.5) / S) * 2 * c.halfX - c.halfX, y = c.halfY - ((j + 0.5) / N) * 2 * c.halfY, d = c.shoreDist(x, y); if (d < 8 || !inside(p, x, y) || (only && !only(x, y))) continue; const m = 14 * noise(x, y, 30, 21, 2); pic.dot(i, j, [col[0] + m, col[1] + m, col[2] + m], a * smooth(8, 24, d)); } }

  // ---- what is where, on a 5 m grid ----
  private spot(x: number, y: number) { const i = Math.floor((x + this.c.halfX) / 5), j = Math.floor((this.c.halfY - y) / 5); return i < 0 || j < 0 || i >= this.tw || j >= this.c.h * 2 ? -1 : j * this.tw + i; }
  private mid(x: number, y: number): Pt { return [(Math.floor((x + this.c.halfX) / 5) + 0.5) * 5 - this.c.halfX, this.c.halfY - (Math.floor((this.c.halfY - y) / 5) + 0.5) * 5]; }
  private mark(p: readonly Pt[], half: number) { for (const q of along(p, 4, false, 0)) for (let o = -half; o <= half; o += 4) { const X = q.x - q.ty * o, Y = q.y + q.tx * o, k = this.spot(X, Y), [mx, my] = this.mid(X, Y); if (k >= 0 && Math.abs((my - q.y) * q.tx - (mx - q.x) * q.ty) <= half) this.taken[k] = 1; } }
  /** Keeps buildings out of an outline. */
  reserve(p: readonly Pt[]) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } [x0, y1] = this.mid(x0, y1); for (let y = y1; y >= y0; y -= 5) for (let x = x0; x <= x1; x += 5) if (inside(p, x, y)) { const k = this.spot(x, y); if (k >= 0) this.taken[k] = 1; } }
  private clear(x: number, y: number, w: number, l: number, a: number, back: number): boolean { const c = Math.cos(a), s = Math.sin(a), nu = Math.ceil(w / 8), nv = Math.ceil(l / 8); for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = (i / nu - 0.5) * w, v = (j / nv - 0.5) * l, X = x + u * c - v * s, Y = y + u * s + v * c, K = 1 - 5 / Math.max(w, l, 10), k = this.spot(x + (X - x) * K, y + (Y - y) * K); if (k < 0 || this.taken[k] || this.c.shoreDist(X, Y) < back) return false; } if (this.z && this.slope(x, y) > 0.3) return false; return Math.abs(x) < this.c.halfX - 40 && Math.abs(y) < this.c.halfY - 40; }

  // ---- buildings ----
  /** Puts up one building if there is room. `w` runs across, `l` along the direction `a`. */
  house(x: number, y: number, w: number, l: number, a: number, h: number, o: { roof?: RGB; back?: number; force?: boolean; tower?: boolean } = {}): boolean {
    if (!o.force && !this.clear(x, y, w, l, a, o.back ?? 9)) return false; const c = Math.cos(a), s = Math.sin(a), P = (u: number, v: number): Pt => [x + u * c - v * s, y + u * s + v * c], box: Pt[] = [P(-w / 2, -l / 2), P(w / 2, -l / 2), P(w / 2, l / 2), P(-w / 2, l / 2)], q = w * 0.16;
    this.buildings.push({ x, y, w, l, a, h, p: h > 100 || w > 120 || l > 120 ? (o.tower ? [P(-w / 2 + q, -l / 2), P(w / 2 - q, -l / 2), P(w / 2, -l / 2 + q), P(w / 2, l / 2 - q), P(w / 2 - q, l / 2), P(-w / 2 + q, l / 2), P(-w / 2, l / 2 - q), P(-w / 2, -l / 2 + q)] : box) : null });
    if (h > 14) { const k = Math.min(26, h * 0.28); this.pic.fill(box.map(([X, Y]): Pt => [X - k * 0.7, Y + k * 0.7]), [44, 50, 52], 0.42); } this.pic.fill(box, o.roof ?? [200, 194, 184]); this.reserve(box); return true;
  }
  /** Lays out streets over an outline and builds along them. */
  district(d: District) {
    const R = rng(d.seed ?? 1), a = d.turn ?? 0, c = Math.cos(a), s = Math.sin(a), st = d.street ?? 11, [bu, bv] = d.block; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [x, y] of d.area) { const u = x * c + y * s, v = y * c - x * s; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const B = d.bend ?? 0, sd = (d.seed ?? 1) % 997, only = this.z ? (x: number, y: number) => this.slope(x, y) < 0.34 && (!d.only || d.only(x, y)) : d.only, at = (U: number, V: number): Pt => { const u = B ? U + B * noise(U, V, 420, sd + 3, 2) : U, v = B ? V + B * noise(U + 7000, V, 420, sd + 4, 2) : V; return [u * c - v * s, u * s + v * c]; }, ok = (x: number, y: number, m = 8) => this.c.shoreDist(x, y) > m && inside(d.area, x, y) && (!only || only(x, y)), face = (U: number, V: number) => { if (!B) return a; const p = at(U, V - 7), q = at(U, V + 7); return Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.PI / 2; };
    this.cells(d.area, (i, x, y) => { if (this.c.shoreDist(x, y) > 10 && (!only || only(x, y))) this.cover[i] = d.ground === 'garden' ? 5 : 1; }); this.paintIn(d.area, d.tint ?? (d.ground === 'garden' ? [104, 126, 72] : [158, 154, 146]), d.ground === 'garden' ? 0.6 : 0.82, only);
    const street = (p: Pt, q: Pt) => { const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 14); this.lane(Array.from({ length: n + 1 }, (_, k) => at(p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n)), st / 2, (x, y) => ok(x, y, 14)); };
    const us: number[] = [], vs: number[] = []; for (let u = u0 + bu * 0.4; u < u1 + bu; u += bu) us.push(u); for (let v = v0 + bv * 0.4; v < v1 + bv; v += bv) vs.push(v); for (const u of us) street([u, v0 - B], [u, v1 + B]); for (const v of vs) street([u0 - B, v], [u1 + B, v]);
    const sum = d.kinds.reduce((t, k) => t + k.n, 0), pick = () => { let r = R() * sum; for (const k of d.kinds) if ((r -= k.n) < 0) return k; return d.kinds[0]; }, near = (r: [number, number]) => r[0] + (r[1] - r[0]) * R() * (0.4 + 0.6 * R());
    // Two rows of plots back to back in every block.
    for (const u of [us[0] - bu, ...us]) for (const v of [vs[0] - bv, ...vs]) for (const side of [0, 1]) {
      const deep = (bu - st) / 2; for (let t = st / 2 + 2; t < bv - st / 2 - 6; ) {
        const k = pick(), w = Math.min(near(k.w), deep - 3), l = Math.min(near(k.l), bv - st / 2 - t - 2), gap = 2 + R() * 3 + (k.green ?? 0) * l; if (l < k.l[0] * 0.6 || l < 5) break; const U = side ? u + bu - st / 2 - 3 - w / 2 : u + st / 2 + 3 + w / 2, V = v + t + l / 2, [x, y] = at(U, V); t += l + gap;
        if (R() > (d.fill ?? 0.9) || !ok(x, y, 12)) continue; let h = near(k.h); const f = this.c.shoreDist(x, y); if (d.front && f < d.front.within) h *= 1 + (d.front.tall - 1) * smooth(d.front.within, d.front.within * 0.35, f); const roofs = k.roof ?? (h > 12 ? WHITE : d.roofs ?? TILE);
        if (this.house(x, y, w, l, face(U, V), h, { roof: roofs[(R() * roofs.length) | 0], back: d.back ?? 10, tower: k.tower })) {
          const gu = side ? U - w / 2 - 5 : U + w / 2 + 5, g = at(gu, V); if (k.pool && R() < k.pool && ok(...g, 8)) this.pic.fill([at(gu - 2.4, V - 4), at(gu + 2.4, V - 4), at(gu + 2.4, V + 4), at(gu - 2.4, V + 4)], [70, 186, 206]); if (k.green) for (let i = 0; i < 3; i++) { const [X, Y] = at(U + (R() - 0.5) * (w + 12), V + l / 2 + gap * R()); if (ok(X, Y, 5)) this.pic.dot(Math.round(this.pic.px(X)), Math.round(this.pic.py(Y)), [58, 86, 46], 0.85); } }
      }
    }
  }

  /** Colours the ground of a garden suburb without laying anything out on it. */
  ground2(p: readonly Pt[], tint: RGB, only?: (x: number, y: number) => boolean) { this.cells(p, (i, x, y) => { if (this.c.shoreDist(x, y) > 10 && (!only || only(x, y))) this.cover[i] = 5; }); this.paintIn(p, tint, 0.6, only); }
  /** A small street: painted and kept clear, wherever it is on dry land and `only` agrees. */
  lane(p: readonly Pt[], half: number, only?: (x: number, y: number) => boolean) {
    let run: Pt[] = []; const end = () => { if (run.length > 1) { this.pic.line(run, half, [122, 120, 118], 0.9); this.mark(run, half + 1); this.lanes.push({ p: run, half }); } run = []; }; for (const q of along(p, 14, false, 0)) if (this.c.shoreDist(q.x, q.y) > 13 && (!only || only(q.x, q.y))) run.push([q.x, q.y]); else end(); if (run.length && p.length) { const z = p[p.length - 1]; if (this.c.shoreDist(...z) > 13 && (!only || only(...z))) run.push(z); } end();
  }
  /** A painted line on the ground that nothing has to keep clear of. */
  stripe(p: readonly Pt[], half: number, col: RGB, only?: (x: number, y: number) => boolean) { let run: Pt[] = []; const end = () => { if (run.length > 1) this.pic.line(run, half, col, 0.7); run = []; }; for (const q of along(p, 22, false, 0)) if (this.c.shoreDist(q.x, q.y) > 13 && (!only || only(q.x, q.y))) run.push([q.x, q.y]); else end(); end(); }
  /** One house in its garden. */
  home(x: number, y: number, w: number, l: number, a: number, h: number, roof: RGB, k: Kind, back: number, R: () => number) {
    if (!this.house(x, y, w, l, a, h, { roof, back })) return; const c = Math.cos(a), s = Math.sin(a), at = (u: number, v: number): Pt => [x + u * c - v * s, y + u * s + v * c]; if (k.pool && R() < k.pool * 0.7) { const u = w / 2 + 6; if (this.c.shoreDist(...at(u, 0)) > 8) this.pic.fill([at(u - 2.4, -4), at(u + 2.4, -4), at(u + 2.4, 4), at(u - 2.4, 4)], [70, 186, 206]); } if (k.green) for (let i = 0; i < 2; i++) { const [X, Y] = at((R() - 0.5) * (w + 16), l / 2 + 7 * R()); if (this.c.shoreDist(X, Y) > 5) this.pic.dot(Math.round(this.pic.px(X)), Math.round(this.pic.py(Y)), [58, 86, 46], 0.85); }
  }

  // ---- roads and bridges ----
  /** Height of the finished ground between cells, in metres, on flat land too. Below the water it is negative. */
  lie(x: number, y: number) { const c = this.c, z = (this.ground_ ??= c.heights()), u = clamp((x + c.halfX) / CELL - 0.5, 0, c.w - 1.001), v = clamp((c.halfY - y) / CELL - 0.5, 0, c.h - 1.001), a = u | 0, b = v | 0, i = b * c.w + a, U = u - a, V = v - b; return ((z[i] * (1 - U) + z[i + 1] * U) * (1 - V) + (z[i + c.w] * (1 - U) + z[i + c.w + 1] * U) * V) / 10; }
  /** A main road. Cars drive on it, and buildings keep off it. */
  road(n: string, p: Pt[], half = 10, lanes = [2.6, 6, -2.6, -6]) { this.mark(p, half + 3); this.pic.line(p, half, [112, 111, 110]); this.roads.push({ n, half, lanes, p: p.flat().map(r1) }); }
  /** Where a bridge comes down. Walks from `from` metres along a line towards an end, at `dir`, while the deck comes down no steeper than a car park ramp, to where it meets dry ground. With `set` it has to keep to the heights given. */
  private landing(at: (s: number) => { x: number; y: number }, deck: (s: number) => number, from: number, dir: 1 | -1, far: number, set = false): { s: number; h: number } | null {
    let y = deck(from), dry = 0; for (let s = from; Math.abs(s - from) <= far; s += 4 * dir) {
      const q = at(s), g = this.lie(q.x, q.y), sd = this.c.shoreDist(q.x, q.y); if (Math.abs(q.x) > this.c.halfX - 20 || Math.abs(q.y) > this.c.halfY - 20) return null;
      if (set) y = Math.max(deck(s), 2); else if (sd > 4) y -= 4 * RAMP; dry = sd > 12 ? dry + 4 : 0; if (dry && y <= g + 0.4) return { s, h: Math.max(1.6, Math.min(y, g + 0.3)) };
    } return null;
  }
  /** The line of a bridge with room to run on past both ends: straight ahead at first, then round towards the middle of the land. */
  private runOn(p: readonly Pt[], more: number): { p: Pt[]; before: number } {
    const on = (a: Pt, b: Pt): Pt[] => { let [x, y] = b, tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1, out: Pt[] = []; tx /= l; ty /= l; for (let s = 0; s < more; s += 10) { const sd = this.c.shoreDist(x, y); if (s >= 40 && sd < 60) { const [sx, sy] = this.c.seaward(x, y, 30), k = sd < 12 ? 0.22 : 0.05; tx -= sx * k; ty -= sy * k; const m = Math.hypot(tx, ty) || 1; tx /= m; ty /= m; } x += tx * 10; y += ty * 10; out.push([x, y]); } return out; };
    const a = on(p[1], p[0]).reverse(), z = on(p[p.length - 2], p[p.length - 1]); return { p: [...a, ...p, ...z], before: lengthOf([...a, p[0]]) };
  }
  /** Lines and heights of the bridges so far, for one that branches off another. */
  private readonly decks: { P: ReturnType<typeof along>; h: (s: number) => number; w: number; n: string }[] = []; /** Where one bridge forks off another. */ readonly forks: Pt[] = [];
  private branch(x: number, y: number) { let m = 30, f: { x: number; y: number; h: number; w: number; n: string } | null = null; for (const d of this.decks) for (const q of d.P) { const l = Math.hypot(q.x - x, q.y - y); if (l < m) { m = l; f = { x: r1(q.x), y: r1(q.y), h: d.h(q.s), w: d.w, n: d.n }; } } return f; }
  /** A road over water: a deck on columns, climbing to `high` metres at its middle part, broken by a drawbridge where one is given. `p` runs from shore to shore. Each end is carried on, or cut short, to where it meets the ground. */
  causeway(n: string, p: Pt[], o: { w?: number; low?: number; /** Where it climbs: metres along, and the height of the deck there. */ humps?: { s: number; h: number; flat: number; slope?: number; /** Metres between the columns either side of the top, for boats to pass. */ gap?: number }[]; draws?: { s: number; gap: number; h: number; k?: Drawbridge['k']; n?: string; every?: number; phase?: number }[]; every?: number; half?: number; lanes?: number[] } = {}) {
    const w = o.w ?? 18, low = o.low ?? 5, THICK = 1.6, ends = [p[0], p[p.length - 1]].map(([x, y]) => this.branch(x, y)); p = p.map((q, i): Pt => { const f = i ? (i === p.length - 1 ? ends[1] : null) : ends[0]; return f ? [f.x, f.y] : q; }); const L0 = lengthOf(p), ext = this.runOn(p, 420), off = ext.before, P = along(ext.p, 8, false, 0), humps = (o.humps ?? []).map((q) => ({ ...q, s: q.s + off })), draws = (o.draws ?? []).map((q) => ({ ...q, s: q.s + off })).sort((a, b) => a.s - b.s);
    const point = (s: number) => { let i = clamp(Math.floor(s / 8) - 1, 0, P.length - 2); while (i > 0 && P[i].s > s) i--; while (i < P.length - 2 && P[i + 1].s < s) i++; const q = P[i], d = s - q.s; return { x: q.x + q.tx * d, y: q.y + q.ty * d, tx: q.tx, ty: q.ty }; };
    const nominal = (s: number) => { let h = low; for (const q of humps) h = Math.max(h, q.h - Math.max(0, Math.abs(s - q.s) - q.flat) * (q.slope ?? 0.05)); for (const q of draws) h = Math.max(h, q.h + THICK - Math.max(0, Math.abs(s - q.s) - q.gap / 2 - 12) * 0.045); return h; };
    // The parts that have to be there: over water, and round every opening span.
    let s0 = off + L0 / 2, s1 = s0; for (let s = off; s <= off + L0; s += 4) { const q = point(s); if (this.c.shoreDist(q.x, q.y) < 6 || draws.some((d) => Math.abs(d.s - s) < d.gap / 2 + 16)) { s0 = Math.min(s0, s); s1 = Math.max(s1, s); } }
    const end = (from: number, dir: 1 | -1, i: 0 | 1) => { if (ends[i]) return { s: i ? off + L0 : off, h: ends[i]!.h }; const far = i ? P[P.length - 1].s - from : from, q = this.landing(point, nominal, from, dir, far); if (!q) throw new Error(`${n}: the bridge finds no ground at ${Math.round(point(from).x)}, ${Math.round(point(from).y)}`); return q; };
    const A = end(s0, -1, 0), Z = end(s1, 1, 1), up = [0, 1].map((i) => Math.max(RAMP, ...draws.map((d) => (d.h + THICK - (i ? Z.h : A.h)) / Math.max(20, (i ? Z.s - d.s : d.s - A.s) - d.gap / 2)))) /* steep enough to reach an opening span close to the shore */, deck = (s: number) => Math.min(Math.max(nominal(s), 2), A.h + Math.max(0, s - A.s) * up[0], Z.h + Math.max(0, Z.s - s) * up[1], ...draws.map((d) => d.h + THICK + Math.max(0, Math.abs(s - d.s) - d.gap / 2) * RAMP));
    const block = (s: number, across: number, hw: number, hl: number, k: Structure['k'] = 'pylon') => { const q = point(s), X = q.x - q.ty * across, Y = q.y + q.tx * across, c: Pt[] = ([[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]] as Pt[]).map(([u, v]) => [X + q.tx * u - q.ty * v, Y + q.ty * u + q.tx * v]); this.structures.push({ k, r: 0.8, h: Math.max(1.6, deck(s) - THICK), c: 1, p: c.flat().map(r1) }); };
    const line = P.filter((q) => q.s > A.s && q.s < Z.s).map((q): Pt => [q.x, q.y]), lanes = o.lanes ?? (w > 15 ? [2.6, 6, -2.6, -6] : [2.4, -2.4]), half = o.half ?? w / 2 - 1;
    let from = A.s; const stretch = (a: number, b: number) => {
      if (b - a < 4) return; const m = Math.max(2, Math.ceil((b - a) / 16)), q = Array.from({ length: m + 1 }, (_, i) => { const s = a + ((b - a) * i) / m, t = point(s); return [r1(t.x), r1(t.y), r1(deck(s))]; }); { const u = a === A.s && ends[0] ? ends[0].w / 2 : 0, v = b === Z.s && ends[1] ? ends[1].w / 2 : 0, e = Array.from({ length: m + 1 }, (_, i) => { const s = a + u + ((b - a - u - v) * i) / m, t = point(s); return [r1(t.x), r1(t.y), r1(deck(s))]; }); this.spans.push({ n, w, p: e.flat() }); } this.roads.push({ n, half, lanes, p: q.flatMap((v) => [v[0], v[1]]), h: q.map((v) => v[2]) });
      const every = o.every ?? 32; for (let s = a + every * 0.6; s < b - 8; s += every) { const t = point(s); if (humps.some((q) => q.gap && Math.abs(s - q.s) < q.gap / 2)) continue; if (this.c.shoreDist(t.x, t.y) < 2 || deck(s) - THICK > this.lie(t.x, t.y) + 0.8) for (const e of [-0.3, 0.3]) block(s, e * w, 0.9, 0.9); }
    };
    for (const d of draws) {
      const a = d.s - d.gap / 2, b = d.s + d.gap / 2, S = point(a), T = point(b); stretch(from, a); from = b; for (const s of [a - 5, b + 5]) block(s, 0, w / 2 + 1, 5);
      const top = r1(d.h + THICK), ab: [Pt, Pt] = [[r1(S.x), r1(S.y)], [r1(T.x), r1(T.y)]]; this.roads.push({ n: d.n ?? n, half, lanes, p: ab.flat(), h: [top, top], gate: this.drawbridges.length });
      this.drawbridges.push({ n: d.n ?? n, k: d.k ?? 'double', a: ab[0], b: ab[1], w, clear: d.h, ...(d.every && { every: d.every, phase: d.phase ?? 0 }) });
      // Timber fenders lead boats into the gap.
      for (const [s, e] of [[a - 0.5, -1], [b + 0.5, 1]] as const) for (const side of [1, -1]) { const q = point(s), o0 = side * (w / 2 + 2), X = (o2: number, f: number): Pt => [q.x - q.ty * o2 + q.tx * f * e, q.y + q.tx * o2 + q.ty * f * e]; this.structures.push({ k: 'wall', r: 0.7, h: 2.2, c: 0, p: [...X(o0, 0), ...X(o0 + side * 26, 7)].map(r1) }); }
    }
    stretch(from, Z.s); this.decks.push({ P: P.filter((q) => q.s >= A.s && q.s <= Z.s), h: deck, w, n });
    // Where it forks off another, that one's railing has to open.
    ends.forEach((f, i) => { if (!f) return; const q = point(i ? Z.s : A.s), k = i ? -1 : 1; this.forks.push([f.x, f.y]); for (const s of this.spans) if (s.n === f.n && onLine(s.p, f.x, f.y)) (s.cut ??= []).push(f.x, f.y, r1(q.tx * k * 100) / 100, r1(q.ty * k * 100) / 100, w / 2 + 1.5); }); this.mark(line, w / 2 + 3); this.pic.line(line, w / 2, [150, 148, 144]);
  }

  /** A great bridge: a deck through points with heights, hung from towers. Piers hold up the parts away from the towers, `every` metres. Where an end is still in the air, a viaduct carries the road down to the ground. */
  grand(n: string, p: [number, number, number][], towers: [number, number, number][], o: { w?: number; every?: number; k?: Bridge['k']; tint?: number; /** Metres either side of a tower with no piers. */ hang?: number } = {}) {
    const w = o.w ?? 24, box = (x: number, y: number, tx: number, ty: number, hl: number, hw: number, top: number) => this.structures.push({ k: 'pylon', r: 0.8, h: r1(top), c: 1, p: ([[-hl, -hw], [hl, -hw], [hl, hw], [-hl, hw]] as Pt[]).flatMap(([u, v]) => [r1(x + tx * u - ty * v), r1(y + ty * u + tx * v)]) }), lanes = [3.2, 6.8, -3.2, -6.8], half = Math.min(w / 2 - 1.5, 10);
    p = p.map((q): [number, number, number] => [...q]); const ways: Pt[] = [];
    for (const i of [1, 0] as const) { // the far end first, so that cutting the near one short moves nothing
      const flat = p.map(([x, y]): Pt => [x, y]), L = lengthOf(flat), ext = this.runOn(flat, 1700), P = along(ext.p, 8, false, 0), off = ext.before, point = (s: number) => { let k = clamp(Math.floor(s / 8) - 1, 0, P.length - 2); while (k > 0 && P[k].s > s) k--; while (k < P.length - 2 && P[k + 1].s < s) k++; const q = P[k], d = s - q.s; return { x: q.x + q.tx * d, y: q.y + q.ty * d, tx: q.tx, ty: q.ty }; };
      const S: number[] = [0]; for (let k = 1; k < p.length; k++) S.push(S[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1])); const deck = (s: number) => { const u = clamp(s - off, 0, L), k = Math.min(p.length - 2, Math.max(0, S.findIndex((v) => v > u) - 1)), t = (u - S[k]) / (S[k + 1] - S[k]); return (u >= L ? p[p.length - 1][2] : p[k][2] + (p[k + 1][2] - p[k][2]) * t) - Math.max(0, off - s, s - off - L) * RAMP; };
      let from = off + (i ? 0 : L); for (let s = off; s <= off + L; s += 4) { const q = point(s); if (this.c.shoreDist(q.x, q.y) < 6 || towers.some(([x, y]) => Math.hypot(x - q.x, y - q.y) < 20)) from = i ? s : Math.min(from, s); }
      const q = this.landing(point, deck, from, i ? 1 : -1, i ? P[P.length - 1].s - from : from, true); if (!q) throw new Error(`${n}: the bridge finds no ground`); const u = q.s - off, inside_ = u > 0 && u < L;
      if (inside_) { const t = point(q.s), z: [number, number, number] = [r1(t.x), r1(t.y), r1(q.h)]; p = i ? [...p.filter((_, k) => S[k] < u - 1), z] : [z, ...p.filter((_, k) => S[k] > u + 1)]; }
      else if (Math.abs(i ? u - L : u) > 4) {
        const a = i ? off + L : q.s, b = i ? q.s : off, m = Math.max(2, Math.ceil((b - a) / 20)), v = Array.from({ length: m + 1 }, (_, k) => { const s = a + ((b - a) * k) / m, t = point(s), out = i ? s - a : b - s, long = b - a, h0 = p[i ? p.length - 1 : 0][2] + GRAND; return [r1(t.x), r1(t.y), r1(h0 + (q.h - h0) * (out / long))]; });
        this.spans.push({ n, w: half * 2 + 2, p: v.flat() }); this.roads.push({ n, half, lanes, p: v.flatMap((e) => [e[0], e[1]]), h: v.map((e) => e[2]) }); const way = v.map((e): Pt => [e[0], e[1]]); ways.push(...way); this.mark(way, half + 4); this.pic.line(way, half + 1, [150, 148, 144]);
        for (let s = a + 22; s < b - 12; s += 44) { const t = point(s), h0 = p[i ? p.length - 1 : 0][2], top = h0 + (q.h - h0) * ((i ? s - a : b - s) / (b - a)) - 1.6; if (top - Math.max(0, this.lie(t.x, t.y)) > 3) for (const e of [-0.6, 0.6]) box(t.x - t.ty * e * half, t.y + t.tx * e * half, t.tx, t.ty, 1.3, 1.3, top); }
      }
    }
    const line = p.map(([x, y]): Pt => [x, y]), h = (x: number, y: number) => { let b = 0, m = 1e9; for (let i = 1; i < p.length; i++) for (let k = 0; k <= 20; k++) { const u = k / 20, X = p[i - 1][0] + (p[i][0] - p[i - 1][0]) * u, Y = p[i - 1][1] + (p[i][1] - p[i - 1][1]) * u, D = Math.hypot(X - x, Y - y); if (D < m) { m = D; b = p[i - 1][2] + (p[i][2] - p[i - 1][2]) * u; } } return b; };
    this.bridges.push({ n, w, deck: p, towers, k: o.k ?? 'cable', ...(o.tint !== undefined && { tint: o.tint }) }); this.roads.push({ n, half, lanes, p: p.flatMap(([x, y]) => [x, y]), h: p.map((q) => q[2] + GRAND), own: true });
    const P = along(line, 4, false, 0), near = (x: number, y: number) => P.reduce((m, q) => (Math.hypot(q.x - x, q.y - y) < Math.hypot(m.x - x, m.y - y) ? q : m)); for (const [x, y] of towers) { const q = near(x, y); if (this.c.shoreDist(x, y) < 4) box(x, y, q.tx, q.ty, 13, w / 2 + 12, 7); }
    const every = o.every ?? 96, hang = o.hang ?? 420; for (const q of along(line, every, false, every / 2)) { if (towers.some(([x, y]) => Math.hypot(x - q.x, y - q.y) < hang)) continue; if (o.k !== 'harp' && towers.length > 1 && q.s > near(towers[0][0], towers[0][1]).s && q.s < near(towers.at(-1)![0], towers.at(-1)![1]).s) continue; const top = h(q.x, q.y) - 3.5; if (top - Math.max(0, this.height(q.x, q.y)) < 5) continue; for (const e of [-0.3, 0.3]) box(q.x - q.ty * e * w, q.y + q.tx * e * w, q.tx, q.ty, 2.2, 1.9, top); }
    this.mark(line, w / 2 + 3); this.pic.line(line, w / 2, [150, 148, 144]);
  }

  // ---- the waterfront ----
  pier(p: Pt[], r = 1.5) { this.structures.push({ k: 'pier', r, h: 2.2, c: 0, p: p.flat().map(r1) }); }
  jetty(p: Pt[], r = 5) { this.structures.push({ k: 'wall', r, h: 2.4, c: 0, p: p.flat().map(r1) }); this.pic.line(p, r, [120, 116, 106]); }
  /** A solid quay or platform on piles. */
  platform(p: Pt[], h = 2.2) { this.structures.push({ k: 'pier', r: 0.6, h, c: 1, p: p.flat().map(r1) }); this.pic.fill(p, [178, 168, 148]); }
  /** A marina: a main dock running out from (x, y) in direction `a` (radians, anticlockwise from east) with finger docks both sides. */
  marina(x: number, y: number, a: number, long: number, o: { fingers?: number; every?: number; sides?: (1 | -1)[] } = {}) { const c = Math.cos(a), s = Math.sin(a), f = o.fingers ?? 17, e = o.every ?? 24, P = (u: number, v: number): Pt => [x + u * c - v * s, y + u * s + v * c]; this.pier([P(-6, 0), P(long, 0)], 1.8); for (let u = 26; u <= long; u += e) for (const q of o.sides ?? [1, -1]) this.pier([P(u, 0), P(u, q * f)], 1.1); if (o.fingers !== 0) this.pier([P(long, -f), P(long, f)], 1.5); }
  /** Private docks along a waterfront: short stages wherever there is depth and room for boats to pass. */
  /** Private docks stay out of these circles: x, y and radius. For the way in to a harbour. */
  readonly fairways: [number, number, number][] = [];
  docks(line: readonly Pt[], o: { every?: number; long?: number; closed?: boolean; chance?: number; seed?: number; room?: number } = {}): number {
    const R = rng(o.seed ?? 7), c = this.c, L = o.long ?? 13, z = this.ground_ ?? (this.ground_ = c.heights()), deep = (x: number, y: number) => -z[clamp(c.row(y), 0, c.h - 1) * c.w + clamp(c.col(x), 0, c.w - 1)] / 10; let n = 0;
    for (const q of along(line, o.every ?? 52, o.closed ?? true, 20)) { if (R() > (o.chance ?? 0.75)) continue; const d = c.shoreDist(q.x, q.y); if (Math.abs(d) > 9) continue; const [sx, sy] = c.seaward(q.x, q.y), x = q.x + sx * d, y = q.y + sy * d, far = o.room ?? 62; if (deep(x + sx * (L + 4), y + sy * (L + 4)) < 1.2 || c.shoreDist(x + sx * far, y + sy * far) > -18 || c.shoreDist(x + sx * (L + 14), y + sy * (L + 14)) > -L) continue;
      const E: Pt = [x + sx * L, y + sy * L]; if (this.fairways.some(([a, d, r]) => Math.hypot(a - E[0], d - E[1]) < r) || this.structures.some((s) => Math.hypot(s.p[0] - E[0], s.p[1] - E[1]) < 34)) continue; this.pier([[x - sx * 4, y - sy * 4], E], 1.1); if (R() < 0.6) this.pier([[E[0] - sy * 7, E[1] + sx * 7], [E[0] + sy * 7, E[1] - sx * 7]], 1.1); n++; } return n;
  }

  // ---- marks ----
  /** Red and green marks in pairs along a channel, red to starboard coming in from the first point. */
  buoys(p: readonly Pt[], half: number, every: number, o: { beacons?: boolean; from?: number; name?: string } = {}) { let i = 1; for (const q of along(p, every, false, o.from ?? every / 2)) { for (const [side, k] of [[-1, 'red'], [1, 'green']] as const) { const x = q.x - q.ty * half * side, y = q.y + q.tx * half * side; if (this.c.shoreDist(x, y) > -14) continue; this.navaids.push({ k, b: o.beacons ? 0 : 1, x: r1(x), y: r1(y), n: `${o.name ?? 'Channel'} ${k === 'red' ? i * 2 : i * 2 - 1}` }); } i++; } }
  /** A landmark with a model of its own, and the ground it stands on kept clear. */
  sight(k: Sight['k'], x: number, y: number, a = 0, dock?: string) { this.sights.push({ k, x: r1(x), y: r1(y), a: Math.round(a * 1000) / 1000, ...(dock && { dock }) }); }
  mark1(k: Navaid['k'], x: number, y: number, n: string, buoy = false) { this.navaids.push({ k, b: buoy ? 1 : 0, x: r1(x), y: r1(y), n }); }
  rock(x: number, y: number, r = 5, awash = false, k: Hazard['k'] = 'rock') { this.hazards.push({ k, x: r1(x), y: r1(y), r, awash: awash ? 1 : 0 }); }
}
export { CELL };
