// What people made of the lots where nobody built: a court, a pool, a playground, a square with trees, a kitchen garden, picnic tables,
// a timber yard, a house going up, a lunch wagon. Each stands a little behind the pavement where there is room for the whole of it, and no two
// alike stand side by side. All of it is made of the boxes of pieces.ts and the plants of hedges.ts. None of it is solid. Behind ?look=next, on Full.
import { whole } from '../chores.ts'; import type { Work } from '../chores.ts';
import { PATCH, chance } from '../../sim/city.ts';
import type { City } from '../../sim/city.ts';
import type { World } from '../../sim/world.ts';
import { drawnGround } from './city.ts';
import { STUFF } from './pieces.ts';
import type { Pieces, RGB } from './pieces.ts';
import { BLOOM, LEAF, manner, planted } from './yards.ts';
import type { Manner } from './yards.ts';

export const KINDS = ['court', 'pool', 'play', 'square', 'beds', 'picnic', 'timber', 'site', 'wagon', 'tennis'] as const;
export type LotKind = (typeof KINDS)[number];
/** What each manner of town puts on a big lot and on a small one. */
const BIG: Record<Manner, LotKind[]> = { metro: ['square', 'court', 'play', 'beds', 'site', 'square'], deco: ['pool', 'square', 'court', 'wagon', 'tennis', 'play', 'site', 'square'], timber: ['square', 'play', 'beds', 'court', 'site', 'picnic'], mill: ['square', 'court', 'timber', 'beds', 'play', 'site', 'picnic'] };
const SMALL: Record<Manner, LotKind[]> = { metro: ['beds', 'picnic', 'play'], deco: ['picnic', 'wagon', 'play'], timber: ['picnic', 'beds', 'play'], mill: ['picnic', 'beds', 'play'] };
/** Width along the street and depth of a big lot and a small one, in metres. */
const SIZES = [[18, 13], [12, 9]] as const;
/** Lots are looked for square by square, this many metres each. */
export const SQUARE = PATCH / Math.round(PATCH / 40);
/** How many squares ahead of her they are worked out. */
const AHEAD = 14;
/** From the pavement to the lot. */
const SET_BACK = 2;

/** One lot: the middle of its front edge, the way along the street and away from it, and its size. */
export interface Lot { kind: LotKind; x: number; y: number; tx: number; ty: number; nx: number; ny: number; /** Along the street. */ w: number; /** Away from it. */ d: number; /** Its middle. */ mx: number; my: number; r: number; rank: number; seed: number; lo: number; hi: number }

const S = STUFF, mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export class Lots {
  private w: World; private city: City; private best_ = new Map<number, Lot | null>(); private kept = new Map<number, Lot | null>(); readonly how: Manner; private tree: (x: number, y: number) => boolean = () => false;
  constructor(w: World, city: City) { this.w = w; this.city = city; this.how = manner(w.meta.id, w.meta.look === 'tropic'); }
  /** Tells where trees stand that no lot may be laid round. */
  avoid(tree: (x: number, y: number) => boolean) { this.tree = tree; this.now = null; this.best_.clear(); this.kept.clear(); }
  private fits(l: Lot): boolean {
    const { city, w } = this, K = city.kerbs; if (city.housed(l.mx, l.my, l.d * 0.45)) return false; let lo = 1e9, hi = -1e9;
    // The corners first, since those are what mostly stands in the way.
    for (let i = 0; i < 42; i++) {
      const t = (i * 35) % 41, k = i === 41 ? 41 : t, a = k % 7, b = Math.floor(k / 7), u = (a / 6 - 0.5) * (l.w + 1.6), v = (b / 5) * (l.d + 1.2) - 0.4, x = l.x + l.tx * u + l.nx * v, y = l.y + l.ty * u + l.ny * v; if (K.edge(x, y) - K.wide(x, y) < 1.1 || city.housed(x, y, 1.9) || this.tree(x, y)) return false; const z = drawnGround(w, x, y); if (z < 1) return false; if (z < lo) lo = z; if (z > hi) hi = z; if (hi - lo > 0.9) return false;
    }
    if (city.paved(l.mx, l.my) || w.structDist(l.mx, l.my, l.r + 5) < l.r + 4) return false; l.lo = lo; l.hi = hi; return true;
  }
  /** The best lot whose middle is in a square. Going through what could be there takes up to 20 ms, so it is done in steps. */
  private *best(i: number, j: number): Work<Lot | null> {
    const k = (i + 30000) * 60000 + j + 30000, had = this.best_.get(k); if (had !== undefined) return had; const x0 = i * SQUARE, y0 = j * SQUARE, all: Lot[] = [];
    for (const q of this.city.pieces(x0 + SQUARE / 2, y0 + SQUARE / 2, SQUARE)) {
      if (q.kind === 2 || q.lane < 0) continue; const L = Math.hypot(q.bx - q.ax, q.by - q.ay); if (L < 0.5) continue; const tx = (q.bx - q.ax) / L, ty = (q.by - q.ay) / L;
      for (let s = Math.min(L / 2, 3); s < L; s += 6) for (const side of [1, -1]) for (let z = 0; z < 2; z++) {
        const [w, d] = SIZES[z], nx = ty * side, ny = -tx * side, cx = q.ax + tx * s, cy = q.ay + ty * s, off = q.half + SET_BACK; let x = cx + nx * off, y = cy + ny * off; const a = Math.round(x * 2), b = Math.round(y * 2), pave = this.city.kerbs.wide(cx + nx * (q.half + 0.8), cy + ny * (q.half + 0.8)); x += nx * pave; y += ny * pave; const mx = x + (nx * d) / 2, my = y + (ny * d) / 2;
        if (mx < x0 || my < y0 || mx >= x0 + SQUARE || my >= y0 + SQUARE) continue; const list = (z ? SMALL : BIG)[this.how], seed = Math.floor(chance(a, b, 611) * 1e6); all.push({ kind: list[Math.floor(chance(a, b, 612) * list.length)], x, y, tx, ty, nx, ny, w, d, mx, my, r: Math.hypot(w, d) / 2, rank: chance(a, b, 613) + (z ? 0 : 1), seed, lo: 0, hi: 0 });
      }
    }
    all.sort((a, b) => b.rank - a.rank); let out: Lot | null = null; for (const [n, l] of all.entries()) { if (n % 4 === 3) yield; if (this.fits(l)) { out = l; break; } } trim(this.best_); this.best_.set(k, out); yield; return out;
  }
  /** The lot in a square, if it has one. It gives way to a better one next door, but only to one that is there in the end. */
  lot(i: number, j: number): Lot | null { const had = this.kept.get((i + 30000) * 60000 + j + 30000); return had !== undefined ? had : whole(this.settle(i, j)); }
  private *settle(i: number, j: number): Work<Lot | null> {
    const k = (i + 30000) * 60000 + j + 30000, had = this.kept.get(k); if (had !== undefined) return had; const own = yield* this.best(i, j); let out = own;
    if (own && chance(i, j, 614) < 0.12) out = null; // some stay lawn
    else if (own) { const over: Lot[] = []; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const o = a || b ? yield* this.best(i + a, j + b) : null; if (!o || o.rank <= own.rank) continue; const there = yield* this.settle(i + a, j + b); if (!there) continue; const far = Math.hypot(o.mx - own.mx, o.my - own.my); if (far < o.r + own.r + 5) { out = null; break; } over.push(there); }
      // Not the same again next door.
      if (out) { const list = (own.w > 15 ? BIG : SMALL)[this.how]; let n = list.indexOf(own.kind); for (let t = 0; t < list.length && over.some((o) => o.kind === list[n]); t++) n = (n + 1) % list.length; out = { ...own, kind: list[n] }; } }
    trim(this.kept); this.kept.set(k, out); return out;
  }
  private ahead: number[] = []; private now: Work<Lot | null> | null = null; private ai = NaN; private aj = NaN;
  /** Works out the squares she is coming to, a few a frame, so that none has to be worked out in a hurry. `ms`: how long it may take. */
  prepare(x: number, y: number, ms = 1) {
    const i = Math.floor(x / SQUARE), j = Math.floor(y / SQUARE), A = this.ahead; if (i !== this.ai || j !== this.aj) { this.ai = i; this.aj = j; A.length = 0; for (let r = AHEAD; r >= 0; r--) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.max(Math.abs(a), Math.abs(b)) === r && !this.kept.has((i + a + 30000) * 60000 + j + b + 30000)) A.push(i + a, j + b); }
    const end = performance.now() + ms; do { if (!this.now) { if (!A.length) return; const b = A.pop()!, a = A.pop()!; this.now = this.settle(a, b); } if (this.now.next().done) this.now = null; } while (performance.now() < end);
  }
  /** Those in a patch of the town. */
  of(i: number, j: number): Lot[] { const n = Math.round(PATCH / SQUARE), out: Lot[] = []; for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const l = this.lot(i * n + a, j * n + b); if (l) out.push(l); } return out; }
  /** Whether a lot is laid out within `r` metres of a spot. */
  taken(x: number, y: number, r = 0): boolean {
    const i = Math.floor(x / SQUARE), j = Math.floor(y / SQUARE); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.lot(i + a, j + b); if (!l) continue; const dx = x - l.x, dy = y - l.y, u = dx * l.tx + dy * l.ty, v = dx * l.nx + dy * l.ny; if (Math.abs(u) < l.w / 2 + r && v > -r && v < l.d + r) return true; } return false;
  }
  /** Whether grass is kept off a spot, because it is laid with something. */
  laid(x: number, y: number): boolean {
    const i = Math.floor(x / SQUARE), j = Math.floor(y / SQUARE); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.lot(i + a, j + b); if (!l) continue; const dx = x - l.x, dy = y - l.y, u = dx * l.tx + dy * l.ty, v = dx * l.nx + dy * l.ny; if (Math.abs(u) < l.w / 2 + 0.2 && v > -1.8 && v < l.d + 0.2) return paving(l).some(([pu, pv, pw, pd]) => Math.abs(u - pu) < pw / 2 + 0.06 && Math.abs(v - pv) < pd / 2 + 0.06); } return false;
  }
}
/** Forgets what was asked for longest ago. */
const trim = (m: Map<number, unknown>) => { if (m.size > 9000) for (const k of m.keys()) { m.delete(k); if (m.size <= 7000) break; } };
const known = new WeakMap<World, Lots>();
/** The lots of a map. */
export function lotsOf(w: World, city: City): Lots { let l = known.get(w); if (!l) known.set(w, (l = new Lots(w, city))); return l; }

/** What is paved of a lot: middle along and away from the street, width, depth. */
function paving(l: Lot): readonly (readonly [number, number, number, number])[] {
  const { w: W, d: D } = l, all = [[0, D / 2, W, D]] as const;
  if (l.kind === 'square') return [[0, D / 2 - 0.8, 1.9, D + 1.6], [0, D / 2, W, 1.9], [0, D / 2, 6.2, 6.2]]; if (l.kind === 'beds') return [[0, D / 2, W - 1, D - 1]]; if (l.kind === 'picnic') return [[-W * 0.28, D * 0.62, 2.9, 2.6], [W * 0.26, D * 0.66, 2.9, 2.6], [0, D * 0.3, 2.9, 2.6]]; if (l.kind === 'site') return [[-W * 0.14, D * 0.54, W * 0.6, D * 0.72], [W * 0.33, D * 0.5, W * 0.24, D * 0.8]]; if (l.kind === 'play') return [[0, D / 2, W - 2, D - 2]]; return all;
}

const WHITE: RGB = [0.78, 0.77, 0.73], IRON: RGB = [0.035, 0.038, 0.040], GALV: RGB = [0.36, 0.37, 0.37], TEAK: RGB = [0.27, 0.165, 0.09], PINE: RGB = [0.50, 0.36, 0.20], SLAB: RGB = [0.42, 0.405, 0.375], PAVER: RGB = [0.47, 0.38, 0.30], SOIL: RGB = [0.070, 0.046, 0.030];
const GAY: RGB[] = [[0.50, 0.045, 0.030], [0.60, 0.36, 0.025], [0.035, 0.16, 0.40], [0.03, 0.27, 0.24]], STRIPE: RGB[] = [[0.50, 0.07, 0.06], [0.03, 0.27, 0.29], [0.62, 0.36, 0.05], [0.07, 0.16, 0.34]];

/** Somebody putting things down on a lot: `u` along the street from its middle, `v` away from it, heights above the ground or, for `flat`, above the paving. */
class Hand {
  P: Pieces; l: Lot; how: Manner; w: World; top: number; private n = 0;
  constructor(P: Pieces, l: Lot, how: Manner, w: World) { this.P = P; this.l = l; this.how = how; this.w = w; this.top = l.hi + 0.05; }
  r(): number { return chance(this.l.seed, this.n++, 617); }
  at(u: number, v: number) { const l = this.l; return [l.x + l.tx * u + l.nx * v, l.y + l.ty * u + l.ny * v] as const; }
  z(u: number, v: number): number { const [x, y] = this.at(u, v); return drawnGround(this.w, x, y); }
  /** From `z0` to `z1` over sea level, `w` wide and `d` deep, turned by `a`. */
  box(seen: number, u: number, v: number, z0: number, z1: number, w: number, d: number, col: RGB, stuff: number, a = 0) { const l = this.l, [x, y] = this.at(u, v), c = Math.cos(a), s = Math.sin(a), ax = l.tx * c + l.nx * s, ay = l.ty * c + l.ny * s, bx = l.nx * c - l.tx * s, by = l.ny * c - l.ty * s; this.P.raw(seen, x, (z0 + z1) / 2, -y, [ax * w, 0, -ay * w], [0, z1 - z0, 0], [bx * d, 0, -by * d], col, stuff); }
  /** A beam from one point to another: `w` across it on the level, `h` the other way. */
  beam(seen: number, a: readonly [number, number, number], b: readonly [number, number, number], w: number, h: number, col: RGB, stuff: number) {
    const [x0, y0] = this.at(a[0], a[1]), [x1, y1] = this.at(b[0], b[1]), d = [x1 - x0, b[2] - a[2], y0 - y1], L = Math.hypot(d[0], d[1], d[2]) || 1, q = Math.hypot(d[0], d[2]), s = q > 1e-4 ? [d[2] / q, 0, -d[0] / q] : [this.l.tx, 0, -this.l.ty], t = [(d[1] * s[2] - d[2] * s[1]) / L, (d[2] * s[0] - d[0] * s[2]) / L, (d[0] * s[1] - d[1] * s[0]) / L];
    this.P.raw(seen, (x0 + x1) / 2, (a[2] + b[2]) / 2, -(y0 + y1) / 2, d, t.map((e) => e * h), s.map((e) => e * w), col, stuff);
  }
  /** Something round, of four boxes. */
  drum(seen: number, u: number, v: number, z0: number, z1: number, r: number, col: RGB, stuff: number) { for (let i = 0; i < 4; i++) this.box(seen, u, v, z0, z1, r * 2, r * 0.828, col, stuff, (i * Math.PI) / 4); }
  /** Laid level over the whole of it, down into the ground where that falls away. */
  slab(u: number, v: number, w: number, d: number, col: RGB, stuff: number = S.stone, up = 0) { this.box(2, u, v, this.l.lo - 0.35, this.top + up, w, d, col, stuff); }
  bush(u: number, v: number, s: number, h = s * 0.85, bloom = 0.15, z = this.z(u, v) - 0.05) { const [x, y] = this.at(u, v), b = BLOOM[this.how], g = LEAF[this.how]; planted(this.P, 0, x, y, z, this.r() * 6.28, s, h, s, this.r() < bloom ? b[Math.floor(this.r() * b.length)] : mul(g[Math.floor(this.r() * g.length)], 0.85 + 0.35 * this.r())); }
  tree(u: number, v: number, h: number, z = this.z(u, v) - 0.1) { const [x, y] = this.at(u, v), g = LEAF[this.how][Math.floor(this.r() * 3)]; planted(this.P, 2, x, y, z, this.r() * 6.28, h * (0.95 + 0.15 * this.r()), h, h, mul(g, 1.0 + 0.3 * this.r())); }
  bench(u: number, v: number, a: number, z = this.z(u, v)) { for (let i = 0; i < 3; i++) this.part(u, v, a, 0, 0.12 * i - 0.12, z + 0.42, z + 0.46, 1.7, 0.10, TEAK, S.wood); for (let i = 0; i < 2; i++) this.part(u, v, a, 0, 0.26 + 0.03 * i, z + 0.60 + 0.16 * i, z + 0.72 + 0.16 * i, 1.7, 0.035, TEAK, S.wood); for (const s of [-0.72, 0.72]) { this.part(u, v, a, s, 0, z, z + 0.42, 0.06, 0.40, IRON, S.iron, 0); this.part(u, v, a, s, 0.27, z + 0.3, z + 0.90, 0.06, 0.05, IRON, S.iron, 0); } }
  /** A part of something turned by `a`. */
  part(u: number, v: number, a: number, du: number, dv: number, z0: number, z1: number, w: number, d: number, col: RGB, stuff: number, seen = 1) { const c = Math.cos(a), s = Math.sin(a); this.box(seen, u + du * c - dv * s, v + du * s + dv * c, z0, z1, w, d, col, stuff, a); }
  bin(u: number, v: number, z = this.z(u, v)) { this.drum(1, u, v, z, z + 0.85, 0.26, [0.035, 0.085, 0.060], S.iron); this.drum(0, u, v, z + 0.85, z + 0.92, 0.29, IRON, S.iron); }
  /** A parasol over a spot. */
  shade(u: number, v: number, z: number, r: number, col: RGB) { this.box(1, u, v, z, z + 2.55, 0.05, 0.05, WHITE, S.iron); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); this.beam(1, [u + c * 0.04, v + s * 0.04, z + 2.52], [u + c * r, v + s * r, z + 2.06], r * 0.80, 0.025, i % 2 ? WHITE : col, S.stone); } }
  /** A run of fence from corner to corner. `mesh` is wire on posts, otherwise it is of pales. */
  fence(a: readonly [number, number], b: readonly [number, number], h: number, mesh: boolean, col: RGB) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 2.6)), t = Math.atan2(b[1] - a[1], b[0] - a[0]), p = (k: number) => { const u = a[0] + ((b[0] - a[0]) * k) / n, v = a[1] + ((b[1] - a[1]) * k) / n; return [u, v, this.z(u, v)] as const; };
    for (let k = 0; k <= n; k++) { const q = p(k); this.box(1, q[0], q[1], q[2] - 0.3, q[2] + h + 0.06, mesh ? 0.06 : 0.1, mesh ? 0.06 : 0.1, col, mesh ? S.iron : S.stone, t); if (k === n) break; const e = p(k + 1), rail = (seen: number, y: number, s: number) => this.beam(seen, [q[0], q[1], q[2] + y], [e[0], e[1], e[2] + y], s, s, col, mesh ? S.iron : S.stone);
      if (mesh) { rail(1, h, 0.045); rail(1, 0.12, 0.03); const m = Math.floor((h - 0.1) / 0.22); for (let i = 1; i < m; i++) rail(0, 0.12 + i * 0.22, 0.014); for (let i = 1; i < 12; i++) { const f = i / 12; this.box(0, q[0] + (e[0] - q[0]) * f, q[1] + (e[1] - q[1]) * f, q[2] + (e[2] - q[2]) * f + 0.1, q[2] + (e[2] - q[2]) * f + h, 0.014, 0.014, col, S.iron, t); } }
      else { rail(1, h * 0.78, 0.06); rail(1, 0.2, 0.06); for (let i = 0; i < 13; i++) { const f = (i + 0.5) / 13; this.box(0, q[0] + (e[0] - q[0]) * f, q[1] + (e[1] - q[1]) * f, q[2] + (e[2] - q[2]) * f + 0.06, q[2] + (e[2] - q[2]) * f + h, 0.09, 0.022, col, S.stone, t); } } }
  }
  lamp(u: number, v: number, h: number, z = this.z(u, v)) { this.box(1, u, v, z - 0.2, z + h, 0.10, 0.10, IRON, S.iron); this.drum(1, u, v, z + h, z + h + 0.34, 0.17, [1, 0.80, 0.54], S.lamp); this.drum(1, u, v, z + h + 0.34, z + h + 0.40, 0.24, IRON, S.iron); }
  table(u: number, v: number, a: number, z = this.z(u, v)) { for (let i = -2; i <= 2; i++) this.part(u, v, a, 0, i * 0.15, z + 0.72, z + 0.76, 1.85, 0.135, TEAK, S.wood); for (const s of [-1, 1]) { for (const i of [0, 1]) this.part(u, v, a, 0, s * (0.66 + i * 0.15), z + 0.42, z + 0.46, 1.85, 0.135, TEAK, S.wood); this.part(u, v, a, s * 0.62, 0, z + 0.36, z + 0.42, 0.07, 1.55, mul(TEAK, 0.8), S.wood, 0); this.part(u, v, a, s * 0.62, 0.34, z, z + 0.72, 0.07, 0.10, mul(TEAK, 0.8), S.wood, 0); this.part(u, v, a, s * 0.62, -0.34, z, z + 0.72, 0.07, 0.10, mul(TEAK, 0.8), S.wood, 0); } }
  /** Boards stacked with laths between. */
  stack(u: number, v: number, a: number, w: number, d: number, n: number, z: number, col: RGB = PINE) { for (let i = 0; i < n; i++) { for (const s of [-0.36, 0, 0.36]) this.part(u, v, a, s * w, 0, z + i * 0.28, z + i * 0.28 + 0.05, 0.06, d, mul(col, 0.6), S.wood, 0); this.part(u, v, a, 0, 0, z + i * 0.28 + 0.05, z + i * 0.28 + 0.28, w * (0.97 + 0.04 * this.r()), d * (0.96 + 0.05 * this.r()), mul(col, 0.86 + 0.28 * this.r()), S.wood); } }
}

/** Lays out a lot. */
export function layOut(P: Pieces, l: Lot, how: Manner, w: World) {
  const H = new Hand(P, l, how, w), W = l.w, D = l.d, hw = W / 2, T = H.top, line = (u: number, v: number, a: number, b: number, up = 0.012) => H.box(1, u, v, T - 0.02, T + up, a, b, WHITE, S.stone);
  if (l.kind === 'court') {
    const out: RGB = H.r() < 0.5 ? [0.045, 0.092, 0.060] : [0.135, 0.048, 0.034], key: RGB = H.r() < 0.5 ? [0.030, 0.060, 0.120] : [0.140, 0.056, 0.034], rim = D - 2.5; H.slab(0, D / 2, W, D, out, S.tar); H.box(2, 0, D - 3.8, T - 0.02, T + 0.006, 4.9, 5.8, key, S.tar);
    for (const s of [-1, 1]) { line(s * 2.45, D - 3.8, 0.06, 5.8); line(s * 7.6, D / 2, 0.06, D - 1.6); } line(0, D - 6.7, 4.9, 0.06); line(0, D - 0.85, 15.2, 0.06); line(0, 0.85, 15.2, 0.06); for (let i = 0; i < 22; i++) { const a = Math.PI + ((i + 0.5) * Math.PI) / 22, c = Math.cos(a) * 6.75, s = Math.sin(a) * 6.75; H.box(1, c, rim + s, T - 0.02, T + 0.012, 0.98, 0.06, WHITE, S.stone, a + Math.PI / 2); } for (let i = 0; i < 10; i++) { const a = Math.PI + ((i + 0.5) * Math.PI) / 10; H.box(1, Math.cos(a) * 1.8, D - 6.7 + Math.sin(a) * 1.8, T - 0.02, T + 0.012, 0.58, 0.06, WHITE, S.stone, a + Math.PI / 2); }
    H.box(1, 0, D - 0.9, T, T + 3.1, 0.14, 0.14, IRON, S.iron); H.beam(1, [0, D - 0.9, T + 3.05], [0, D - 2.0, T + 3.45], 0.10, 0.10, IRON, S.iron); H.box(1, 0, D - 2.05, T + 2.9, T + 3.95, 1.8, 0.05, WHITE, S.stone); H.box(1, 0, D - 2.08, T + 3.05, T + 3.50, 0.6, 0.02, [0.45, 0.05, 0.03], S.stone); H.box(1, 0, D - 2.083, T + 3.10, T + 3.45, 0.5, 0.02, WHITE, S.stone);
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; H.box(0, Math.cos(a) * 0.21, rim + Math.sin(a) * 0.21, T + 3.03, T + 3.06, 0.19, 0.025, [0.55, 0.12, 0.02], S.iron, a + Math.PI / 2); H.beam(0, [Math.cos(a) * 0.21, rim + Math.sin(a) * 0.21, T + 3.03], [Math.cos(a + 0.4) * 0.14, rim + Math.sin(a + 0.4) * 0.14, T + 2.62], 0.012, 0.012, WHITE, S.stone); }
    H.fence([-hw, D], [hw, D], 3, true, GALV); H.fence([-hw, D * 0.35], [-hw, D], 3, true, GALV); H.fence([hw, D * 0.35], [hw, D], 3, true, GALV); H.bench(-hw + 0.7, D * 0.24, Math.PI / 2, T); H.bin(hw - 0.6, 1.2, T); H.lamp(-hw + 0.3, D * 0.35, 5.2, T); H.lamp(hw - 0.3, D * 0.35, 5.2, T);
  } else if (l.kind === 'tennis') {
    const c: RGB = H.r() < 0.5 ? [0.032, 0.072, 0.125] : [0.165, 0.064, 0.040]; H.slab(0, D / 2, W, D, [0.045, 0.092, 0.060], S.tar); H.box(2, 0, D / 2, T - 0.02, T + 0.006, 15.6, 8.2, c, S.tar); for (const s of [-1, 1]) { line(0, D / 2 + s * 4.1, 15.6, 0.07); line(0, D / 2 + s * 3.1, 15.6, 0.06); line(s * 7.8, D / 2, 0.07, 8.2); line(s * 4.2, D / 2, 0.06, 6.2); H.box(1, 0, D / 2 + s * 4.7, T, T + 1.1, 0.09, 0.09, IRON, S.iron); } line(0, D / 2, 8.4, 0.06); H.box(1, 0, D / 2, T + 0.90, T + 0.97, 0.03, 9.4, WHITE, S.stone); for (let i = 0; i < 5; i++) H.box(0, 0, D / 2, T + 0.10 + i * 0.16, T + 0.112 + i * 0.16, 0.012, 9.4, IRON, S.iron); for (let i = 0; i < 46; i++) H.box(0, 0, D / 2 - 4.6 + i * 0.204, T + 0.05, T + 0.92, 0.010, 0.010, IRON, S.iron);
    H.fence([-hw, D], [hw, D], 2.8, true, GALV); H.fence([-hw, 0], [-hw, D], 2.8, true, GALV); H.fence([hw, 0], [hw, D], 2.8, true, GALV); H.bench(-3, D - 0.8, 0, T); H.bench(3, D - 0.8, 0, T);
  } else if (l.kind === 'pool') {
    // The water stands above the lawn, since nothing here can dig.
    const T = (H.top += 0.26), pw = 9.5, pd = 4.6, cv = D * 0.52, deck: RGB = [0.60, 0.545, 0.46]; H.box(1, 0, -0.2, l.lo - 0.3, T - 0.14, 2.2, 0.5, deck, S.pave); H.slab(-(pw / 2 + hw) / 2, D / 2, hw - pw / 2, D, deck, S.pave); H.slab((pw / 2 + hw) / 2, D / 2, hw - pw / 2, D, deck, S.pave); const f = cv - pd / 2, b = D - cv - pd / 2; H.slab(0, f / 2, pw, f, deck, S.pave); H.slab(0, D - b / 2, pw, b, deck, S.pave);
    H.box(2, 0, cv, l.lo - 0.4, T - 0.10, pw, pd, [0.018, 0.30, 0.36], S.water); for (const s of [-1, 1]) { H.box(1, 0, cv + s * (pd / 2 - 0.02), T - 0.3, T + 0.03, pw + 0.5, 0.28, WHITE, S.stone); H.box(1, s * (pw / 2 + 0.1), cv, T - 0.3, T + 0.03, 0.28, pd + 0.2, WHITE, S.stone); for (const q of [-0.22, 0.22]) { H.box(0, pw / 2 + 0.25, cv + 1.2 + q * 1, T, T + 0.75, 0.04, 0.04, GALV, S.iron); H.beam(0, [pw / 2 + 0.25, cv + 1.2 + q, T + 0.75], [pw / 2 - 0.3, cv + 1.2 + q, T + 0.55], 0.04, 0.04, GALV, S.iron); } }
    const col = STRIPE[Math.floor(H.r() * 4)]; for (let i = 0; i < 5; i++) { const u = -6.6 + i * 3.3 + (i % 2) * 0.3, v = D - 1.35; for (const s of [-0.28, 0.28]) H.box(0, u + s, v - 0.3, T + 0.2, T + 0.27, 0.05, 1.9, WHITE, S.stone); H.box(1, u, v - 0.55, T + 0.26, T + 0.36, 0.60, 1.30, i % 2 ? WHITE : mul(col, 1.1), S.stone); H.beam(1, [u, v + 0.08, T + 0.30], [u, v + 0.66, T + 0.78], 0.60, 0.10, i % 2 ? WHITE : mul(col, 1.1), S.stone); for (const s of [-1, 1]) for (const t of [-1.1, 0.5]) H.box(0, u + s * 0.26, v + t, T, T + 0.22, 0.05, 0.05, WHITE, S.stone); }
    H.shade(-5, D - 1.3, T, 1.5, col); H.shade(1.7, D - 1.3, T, 1.5, col); H.shade(6.6, 2.2, T, 1.4, col); H.fence([-hw, 0], [-1, 0], 1.1, false, WHITE); H.fence([1, 0], [hw, 0], 1.1, false, WHITE); H.fence([-hw, 0], [-hw, D], 1.1, false, WHITE); H.fence([hw, 0], [hw, D], 1.1, false, WHITE); H.tree(-hw + 0.9, 1.4, 7.5 + 2 * H.r()); H.tree(hw - 0.9, D - 0.8, 8 + 2 * H.r()); for (let i = 0; i < 7; i++) H.bush(-hw + 1.6 + i * 2.5, D + 0.5, 1.1 + 0.4 * H.r(), 1.2, 0.4);
  } else if (l.kind === 'play') {
    const w = W - 2, d = D - 2, c = D / 2; H.slab(0, c, w, d, [0.19, 0.115, 0.065], S.tar); for (const s of [-1, 1]) { H.box(1, 0, c + (s * d) / 2, l.lo - 0.3, T + 0.12, w + 0.2, 0.18, TEAK, S.wood); H.box(1, (s * w) / 2, c, l.lo - 0.3, T + 0.12, 0.18, d + 0.2, TEAK, S.wood); } const g = T, a = GAY[Math.floor(H.r() * 4)], b = GAY[Math.floor(H.r() * 2)], u = -w * 0.24, v = c + 0.4;
    for (const s of [-1, 1]) for (const t of [-1, 1]) H.beam(1, [u + s * 1.9, v, g + 2.35], [u + s * 2.15, v + t * 1.05, g], 0.09, 0.09, a, S.iron); H.box(1, u, v, g + 2.30, g + 2.40, 4.0, 0.10, a, S.iron); for (const q of [-0.95, 0.15, 1.05]) { const k = (H.r() - 0.5) * 0.5; for (const s of [-0.2, 0.2]) H.beam(0, [u + q + s, v, g + 2.3], [u + q + s, v + k, g + 0.55], 0.018, 0.018, GALV, S.iron); H.box(1, u + q, v + k, g + 0.50, g + 0.55, 0.48, 0.20, IRON, S.tar); }
    const x = w * 0.27, y = c + 0.3, e = 0.68; for (const s of [-1, 1]) for (const t of [-1, 1]) H.box(1, x + s * e, y + t * e, g, g + 2.75, 0.11, 0.11, b, S.iron); H.box(1, x, y, g + 1.25, g + 1.33, 1.5, 1.5, TEAK, S.wood); for (const s of [-1, 1]) { H.beam(1, [x + s * 0.95, y, g + 2.62], [x, y, g + 3.35], 1.75, 0.05, a, S.stone); H.box(1, x + s * e, y, g + 1.55, g + 2.02, 0.04, 1.3, GAY[2], S.stone); } H.beam(1, [x, y - 0.7, g + 1.32], [x, y - 2.9, g + 0.22], 0.56, 0.04, GAY[1], S.iron); for (const s of [-1, 1]) H.beam(1, [x + s * 0.29, y - 0.7, g + 1.44], [x + s * 0.29, y - 2.9, g + 0.34], 0.04, 0.26, GAY[1], S.iron); H.box(1, x, y - 3.05, g + 0.16, g + 0.22, 0.56, 0.5, GAY[1], S.iron); for (let i = 0; i < 4; i++) H.box(0, x, y + 0.78 + 0.08 * (3 - i), g + 0.25 + i * 0.28, g + 0.30 + i * 0.28, 0.9, 0.06, b, S.iron); for (const s of [-0.45, 0.45]) H.beam(1, [x + s, y + 1.15, g], [x + s, y + 0.72, g + 2.0], 0.05, 0.05, b, S.iron);
    H.bench(-1.6, 0.35, Math.PI); H.bench(1.6, 0.35, Math.PI); H.bin(hw - 0.5, 0.4); H.tree(-hw + 0.5, D - 0.3, 6 + 2 * H.r()); if (W > 15) H.tree(hw - 0.4, D - 0.2, 6.5 + 2 * H.r()); for (let i = 0; i < 4; i++) H.bush(-2 + i * 1.5, D - 0.3, 0.9 + 0.3 * H.r());
  } else if (l.kind === 'square') {
    const c = D / 2, pave = H.r() < 0.5 ? PAVER : SLAB, step = 1.5; for (let q = -0.75; q < D; q += step) { const z = H.z(0, q); H.box(1, 0, q, z - 0.5, z + 0.035, 1.9, step - 0.02, pave, S.pave); } for (let u = -hw + step / 2; u < hw; u += step) { if (Math.abs(u) < 1) continue; const z = H.z(u, c); H.box(1, u, c, z - 0.5, z + 0.03, step - 0.02, 1.9, pave, S.pave); }
    const z = Math.max(H.z(0, c), H.z(2, c), H.z(-2, c), H.z(0, c + 2), H.z(0, c - 2)); H.drum(2, 0, c, z - 0.6, z + 0.045, 3.1, mul(pave, 0.97), S.stone); H.drum(1, 0, c, z, z + 0.42, 1.35, mul(SLAB, 1.1), S.stone); H.drum(1, 0, c, z + 0.3, z + 0.435, 1.15, SOIL, S.tar); for (let i = 0; i < 6; i++) { const a = i * 1.047; H.bush(Math.cos(a) * 0.72, c + Math.sin(a) * 0.72, 0.72, 0.55, 0.7, z + 0.38); } H.bush(0, c, 1.0, 1.15, 0.1, z + 0.38);
    for (const [a, b] of [[-1, 0], [1, 0], [0, 1], [0, -1]] as const) { const u = a * 2.05 - b * 2.05, v = a * 2.05 + b * 2.05; H.bench(u * 1.18, c + v * 1.18, Math.atan2(v, u) - Math.PI / 2, z + 0.04); } for (const s of [-1, 1]) for (const t of [-1, 1]) { H.tree(s * (hw - 2.6 - H.r()), c + t * (c - 2 - 0.6 * H.r()), (how === 'deco' ? 8 : 7) + 2.5 * H.r()); H.bush(s * (hw - 0.9), c + t * 2.2, 1.0 + 0.4 * H.r()); H.bush(s * 2.1, c + t * (c - 0.9), 0.75, 0.6, 0.6); } H.lamp(-1.5, 1.2, 3.1); H.lamp(1.5, D - 1.2, 3.1); H.bin(1.6, 1.3);
  } else if (l.kind === 'beds') {
    H.slab(0, D / 2, W - 1, D - 1, [0.34, 0.29, 0.22], S.tar); const n = W > 15 ? 4 : 3, m = D > 11 ? 3 : 2, du = (W - 4.5) / n, dv = (D - 2.6) / m; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const u = -hw + 1.4 + du * (i + 0.5), v = 1.3 + dv * (j + 0.5), bw = du - 0.9, bd = 1.35; H.box(1, u, v, T - 0.1, T + 0.34, bw, bd, mul(PINE, 0.6 + 0.3 * H.r()), S.wood); H.box(1, u, v, T, T + 0.36, bw - 0.12, bd - 0.12, SOIL, S.tar); const crop = H.r(); if (crop < 0.25) { for (const s of [-0.28, 0.28]) for (let q = 0; q < 2; q++) { const e = u + (q - 0.5) * bw * 0.55, t = [e, v, T + 2.1] as const; H.beam(0, [e - 0.3, v + s, T + 0.3], t, 0.025, 0.025, PINE, S.wood); H.beam(0, [e + 0.3, v + s, T + 0.3], t, 0.025, 0.025, PINE, S.wood); if (s > 0) H.bush(e, v, 0.62, 1.55, 0, T + 0.28); } } else for (let q = 0; q < 4; q++) H.bush(u + (q - 1.5) * bw * 0.23, v + (q % 2 ? 0.2 : -0.2), 0.42 + 0.22 * H.r(), 0.28 + 0.35 * crop, crop > 0.75 ? 0.9 : 0, T + 0.31); }
    const u = hw - 1.9, v = D - 1.9, c = GAY[3]; H.box(1, u, v, T - 0.05, T + 2.05, 2.2, 1.8, mul(c, 0.8), S.wood); for (const s of [-1, 1]) H.beam(1, [u + s * 1.3, v, T + 1.95], [u, v, T + 2.72], 2.1, 0.06, [0.12, 0.10, 0.09], S.tar); H.box(1, u, v, T + 2.0, T + 2.35, 1.1, 1.76, mul(c, 0.8), S.wood); H.box(1, u - 0.2, v - 0.92, T, T + 1.85, 0.85, 0.05, WHITE, S.wood); H.drum(1, u - 1.5, v + 0.4, T, T + 0.95, 0.32, [0.06, 0.13, 0.22], S.stone); H.table(hw - 1.9, 2.6, Math.PI / 2, T);
    for (const [a, b] of [[[-hw + 0.2, D - 0.2], [hw - 0.2, D - 0.2]], [[-hw + 0.2, 0.2], [-hw + 0.2, D - 0.2]], [[hw - 0.2, 0.2], [hw - 0.2, D - 0.2]], [[-hw + 0.2, 0.2], [-0.8, 0.2]], [[0.8, 0.2], [hw - 0.2, 0.2]]] as const) H.fence(a, b, 0.95, false, how === 'timber' ? [0.27, 0.19, 0.13] : WHITE);
  } else if (l.kind === 'picnic') {
    for (const [u, v, pw, pd] of paving(l)) { const z = Math.max(H.z(u - pw / 2, v), H.z(u + pw / 2, v), H.z(u, v - pd / 2), H.z(u, v + pd / 2)) + 0.03; H.box(1, u, v, z - 0.6, z, pw, pd, SLAB, S.stone); H.table(u, v, 0.1 * (H.r() - 0.5), z); if (how === 'deco' || H.r() < 0.4) H.shade(u, v, z, 1.45, STRIPE[Math.floor(H.r() * 4)]); } const u = W * 0.02, v = D * 0.78, z = H.z(u, v); H.box(1, u, v, z, z + 0.85, 0.09, 0.09, IRON, S.iron); H.box(1, u, v, z + 0.85, z + 1.08, 0.55, 0.42, IRON, S.iron); H.bin(W * 0.1, D * 0.5); H.tree(-hw + 1.2, D - 1.4, 7 + 2 * H.r()); H.tree(hw - 1.4, D - 1.0, 7.5 + 2 * H.r()); H.tree(hw - 1.2, 1.8, 6.5 + 2 * H.r()); for (let i = 0; i < 5; i++) H.bush(-hw * 0.6 + i * 1.9, D + 0.1, 0.9 + 0.5 * H.r(), 0.9, 0.25);
  } else if (l.kind === 'timber') {
    H.slab(0, D / 2, W, D, [0.25, 0.235, 0.21], S.tar); H.stack(-hw + 3, D - 2.4, 0, 4.6, 1.5, 6, T); H.stack(-hw + 3.1, D - 4.9, 0.04, 4.4, 1.4, 4, T, mul(PINE, 0.85)); H.stack(-hw + 3.4, D - 7.3, -0.05, 4.0, 1.3, 3, T); const c: RGB = [[0.05, 0.12, 0.20], [0.26, 0.07, 0.035], [0.09, 0.15, 0.08]][Math.floor(H.r() * 3)] as unknown as RGB, u = hw - 4, v = D - 2.2; H.box(2, u, v, T + 0.08, T + 2.67, 6.06, 2.44, c, S.tin); for (const s of [-1, 1]) { for (const t of [-1, 1]) H.box(1, u + s * 2.98, v + t * 1.17, T, T + 2.72, 0.16, 0.16, mul(c, 0.8), S.iron); H.box(1, u, v + s * 1.19, T + 2.58, T + 2.72, 6.1, 0.10, mul(c, 0.8), S.iron); H.box(1, u, v + s * 1.19, T + 0.02, T + 0.18, 6.1, 0.10, mul(c, 0.8), S.iron); }
    for (let i = 0; i < 6; i++) { const q = T + i * 0.15, a = 0.05 * (H.r() - 0.5); for (let k = -2; k <= 2; k++) H.part(1.2, D * 0.34, a, 0, k * 0.24, q + 0.10, q + 0.125, 1.2, 0.11, mul(PINE, 0.75), S.wood, 0); for (const k of [-0.52, 0, 0.52]) H.part(1.2, D * 0.34, a, k, 0, q, q + 0.10, 0.09, 1.1, mul(PINE, 0.6), S.wood, 1); } for (let i = 0; i < 5; i++) { const x = hw - 1 - (i % 3) * 0.72, y = D * 0.30 + Math.floor(i / 3) * 0.72, k = mul(GAY[i % 2 ? 2 : 0], 0.6); H.drum(1, x, y, T, T + 0.88, 0.29, k, S.iron); for (const q of [0.29, 0.58]) H.drum(0, x, y, T + q, T + q + 0.03, 0.305, mul(k, 1.3), S.iron); } for (let i = 0; i < 3; i++) for (let k = 0; k < 3 - i; k++) H.beam(1, [-1.3 + k * 0.42 + i * 0.21, D * 0.48, T + 0.2 + i * 0.36], [-1.3 + k * 0.42 + i * 0.21, D * 0.48 + 4.6, T + 0.2 + i * 0.36], 0.36, 0.36, GALV, S.iron);
    H.fence([-hw, D], [hw, D], 2.1, true, GALV); H.fence([-hw, 0], [-hw, D], 2.1, true, GALV); H.fence([hw, 0], [hw, D], 2.1, true, GALV); H.fence([-hw, 0], [-2.4, 0], 2.1, true, GALV); H.fence([2.4, 0], [hw, 0], 2.1, true, GALV); H.lamp(-2.4, 0.3, 4.6, T);
  } else if (l.kind === 'site') {
    const u = -W * 0.14, v = D * 0.54, w = W * 0.6, d = D * 0.72, g = T + 0.22, h = 2.55; H.box(2, u, v, l.lo - 0.35, g, w, d, [0.47, 0.455, 0.43], S.stone); H.slab(W * 0.33, D * 0.5, W * 0.24, D * 0.8, [0.26, 0.19, 0.125], S.tar); const wall = (a: readonly [number, number], b: readonly [number, number], gap: number) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(L / 0.6), t = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let i = 0; i <= n; i++) { const f = i / n; if (gap > 0 && Math.abs(f - gap) * L < 0.75) continue; H.box(1, a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, g + 0.04, g + h, 0.045, 0.14, mul(PINE, 0.9 + 0.25 * H.r()), S.wood, t); } for (const [p, q] of [[0, 0.045], [h, h + 0.09]]) H.box(1, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, g + p, g + q, L + 0.1, 0.15, PINE, S.wood, t); if (gap > 0) H.box(1, a[0] + (b[0] - a[0]) * gap, a[1] + (b[1] - a[1]) * gap, g + 2.1, g + 2.3, 1.6, 0.14, PINE, S.wood, t); };
    const x0 = u - w / 2 + 0.2, x1 = u + w / 2 - 0.2, y0 = v - d / 2 + 0.2, y1 = v + d / 2 - 0.2, xm = x0 + (x1 - x0) * 0.58; wall([x0, y0], [x1, y0], 0.4); wall([x0, y1], [x1, y1], 0); wall([x0, y0], [x0, y1], 0); wall([x1, y0], [x1, y1], 0.5); wall([xm, y0], [xm, y1], 0.7); const many = Math.floor((x1 - x0) / 0.62 * (0.45 + 0.55 * H.r())), ym = (y0 + y1) / 2, up = g + h + 0.09, rise = (y1 - y0) * 0.30; for (let i = 0; i <= many; i++) { const x = x0 + i * 0.62; if (x > x1) break; for (const s of [-1, 1]) H.beam(1, [x, ym + s * ((y1 - y0) / 2 + 0.35), up - 0.12], [x, ym, up + rise], 0.045, 0.14, PINE, S.wood); H.box(1, x, ym, up, up + 0.10, 0.045, y1 - y0, PINE, S.wood); H.box(0, x, ym, up, up + rise, 0.045, 0.09, PINE, S.wood); } for (let i = 0; i < 3; i++) H.box(1, x0 + 1.25 + i * 2.44, y1 + 0.085, g + 0.05, g + 2.49, 2.42, 0.02, mul(PINE, 0.95 + 0.1 * (i % 2)), S.wood);
    H.stack(W * 0.33, D * 0.62, Math.PI / 2, 3.6, 1.2, 3, T - 0.03); H.box(1, W * 0.40, D * 0.28, T - 0.05, T + 2.2, 1.1, 1.1, [0.03, 0.16, 0.34], S.stone); H.box(1, W * 0.40, D * 0.28, T + 2.2, T + 2.32, 1.2, 1.2, WHITE, S.stone); H.box(0, W * 0.40, D * 0.28 - 0.56, T + 0.05, T + 2.0, 0.8, 0.03, [0.05, 0.22, 0.42], S.stone); H.box(1, hw - 1.2, 0.5, T - 0.3, T + 1.7, 0.08, 0.08, PINE, S.wood); H.box(1, hw - 2.9, 0.5, T - 0.3, T + 1.7, 0.08, 0.08, PINE, S.wood); H.box(1, hw - 2.05, 0.46, T + 0.7, T + 1.7, 1.9, 0.04, WHITE, S.stone); H.box(1, hw - 2.05, 0.435, T + 1.35, T + 1.62, 1.7, 0.02, GAY[3], S.stone); for (const q of [0.95, 1.13]) H.box(0, hw - 2.2, 0.435, T + q, T + q + 0.07, 1.2, 0.02, [0.12, 0.12, 0.12], S.stone); for (let i = 0; i < 4; i++) { const x = -hw + 1 + i * 2.5, z = H.z(x, 0.4); H.box(0, x, 0.4, z, z + 0.04, 0.36, 0.36, IRON, S.tar); for (const [p, q, r] of [[0.04, 0.3, 0.13], [0.3, 0.45, 0.095], [0.45, 0.7, 0.06]]) H.drum(1, x, 0.4, z + p, z + q, r, q === 0.45 ? WHITE : [0.62, 0.14, 0.015], S.stone); }
  } else {
    H.slab(0, D / 2, W, D, PAVER, S.pave); const u = -W * 0.20, v = D * 0.66, c = GAY[Math.floor(H.r() * 4)], g = T + 0.42; H.box(1, u, v, g, g + 1.0, 5.6, 2.1, c, S.stone); H.box(1, u, v, g + 1.0, g + 2.25, 5.6, 2.1, [0.70, 0.66, 0.56], S.stone); H.box(1, u, v, g + 2.25, g + 2.33, 5.4, 1.95, WHITE, S.stone); H.box(1, u + 0.6, v, g + 2.33, g + 2.65, 0.8, 0.8, GALV, S.tin); H.box(1, u - 2.83, v, g + 0.95, g + 1.85, 0.03, 1.7, [0.03, 0.045, 0.05], S.glass); H.box(1, u + 0.35, v - 1.06, g + 0.95, g + 1.85, 3.0, 0.04, [0.75, 0.55, 0.32], S.glass); H.box(1, u + 0.35, v - 1.2, g + 0.90, g + 0.95, 3.1, 0.34, GALV, S.iron); H.beam(1, [u + 0.35, v - 1.05, g + 1.95], [u + 0.35, v - 2.2, g + 1.62], 3.3, 0.04, c, S.cloth); H.box(0, u - 1.9, v - 1.07, g + 1.05, g + 1.75, 0.7, 0.03, IRON, S.stone); for (const q of [-1.9, 1.7]) for (const s of [-0.98, 0.98]) for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 4, k = 0.43, [x, y] = H.at(u + q, v + s), L = l; P.raw(1, x, T + k, -y, [L.tx * Math.cos(a) * k * 2, Math.sin(a) * k * 2, -L.ty * Math.cos(a) * k * 2], [-L.tx * Math.sin(a) * k * 0.828, Math.cos(a) * k * 0.828, L.ty * Math.sin(a) * k * 0.828], [L.nx * 0.24, 0, -L.ny * 0.24], [0.03, 0.03, 0.03], S.tar); }
    const spots: [number, number][] = W > 15 ? [[3.2, D * 0.30], [6.2, D * 0.55], [3.4, D * 0.80]] : [[2.8, D * 0.3], [3.6, D * 0.72]]; for (const [x, y] of spots) { H.drum(1, x, y, T + 0.70, T + 0.74, 0.42, WHITE, S.stone); H.box(1, x, y, T, T + 0.7, 0.06, 0.06, IRON, S.iron); H.drum(0, x, y, T, T + 0.04, 0.26, IRON, S.iron); H.shade(x, y, T, 1.35, c); for (let i = 0; i < 3; i++) { const a = i * 2.1 + x, p = x + Math.cos(a) * 0.82, q = y + Math.sin(a) * 0.82; H.box(1, p, q, T + 0.43, T + 0.47, 0.40, 0.40, c, S.stone, a); H.part(x, y, a, 1.0, 0, T + 0.47, T + 0.88, 0.03, 0.38, c, S.stone); for (const s of [-0.16, 0.16]) for (const t of [-0.16, 0.16]) H.box(0, p + s, q + t, T, T + 0.43, 0.025, 0.025, IRON, S.iron); } }
    const post: [number, number][] = [[-hw + 0.3, 0.3], [hw - 0.3, 0.3], [hw - 0.3, D - 0.3], [-hw + 0.3, D - 0.3]]; post.forEach(([x, y], k) => { H.box(1, x, y, T, T + 3.5, 0.10, 0.10, TEAK, S.wood); const [p, q] = post[(k + 1) % 4], n = 9, hang = (f: number) => [x + (p - x) * f, y + (q - y) * f, T + 3.4 - 2.2 * f * (1 - f)] as const; for (let i = 0; i < n; i++) { const a = hang(i / n), b = hang((i + 1) / n); H.beam(1, a, b, 0.016, 0.016, IRON, S.iron); if (i) H.box(1, a[0], a[1], a[2] - 0.16, a[2] - 0.04, 0.09, 0.09, [1, 0.74, 0.40], S.lamp); } }); H.bin(-hw + 0.7, 1.4, T); H.tree(hw - 1, D + 0.4, 7.5 + 2 * H.r()); for (let i = 0; i < 6; i++) H.bush(-hw + 1 + i * 2.2, D + 0.5, 1 + 0.4 * H.r(), 1.1, 0.35);
  }
}
