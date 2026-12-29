// Lays flat patches and ribbons of road over the ground, and the paint that main roads and small streets have in common, so that no seam shows
// where one meets the other. `src/sim/kerbs.ts` says where the kerbs run.
import * as THREE from 'three';
import type { Patch } from '../../sim/kerbs.ts';

/** For fragment shaders: tarmac, and paving slabs with a kerb. `noise` is `uNoise`, `out_` metres out from the kerb, `along` metres along it, `n` and `m` noise at 6 and 61 m. */
export const PAINT = /* glsl */ `
  vec3 tarmacOf(float n, float m) { return mix(vec3(0.058, 0.060, 0.066), vec3(0.115, 0.113, 0.110), m) * (0.72 + 0.55 * n); }
  vec3 slabsOf(sampler2D noise, float out_, float along, float fu, float fs, float n, float m) {
    vec2 g = vec2(out_, along) / vec2(0.9, 1.35), f = abs(fract(g) - 0.5); float joint = max(smoothstep(0.5 - 0.018 - fu, 0.5, f.x), smoothstep(0.5 - 0.014 - fs, 0.5, f.y)) * smoothstep(0.7, 0.1, max(fu, fs)), slab = texture2D(noise, (floor(g) + 0.5) / 64.0).a;
    vec3 c = mix(vec3(0.25, 0.245, 0.23), vec3(0.34, 0.33, 0.305), m) * (0.80 + 0.32 * n) * (0.92 + 0.14 * slab) * (1.0 - 0.35 * joint);
    c = mix(c, vec3(0.44, 0.43, 0.41) * (0.8 + 0.3 * n), smoothstep(0.24 + fu, 0.24, out_)); return c * (1.0 - 0.4 * smoothstep(0.03 + fu, 0.0, out_)); }`;

/** Something to lay: a corner with whatever else goes with it, spread evenly between corners. */
export interface Spot { x: number; y: number; v: number[] }
/** How far the ground may stand out above a flat piece of road, or fall away under it, before the piece is split. */
const BULGE = 0.045, HOLLOW = 0.16, SMALL = 2.4;
/** One mesh of road: everything put in it is split until it follows the ground. */
export class Bed {
  readonly p: number[] = []; readonly v: number[][]; readonly ix: number[] = []; private sizes: number[]; private high: (x: number, y: number) => number; private mids = new Map<string, number>(); private base: number[] = [];
  /** `sizes` are the numbers in each attribute that goes with a corner, `high` the height of the road. */
  constructor(sizes: number[], high: (x: number, y: number) => number) { this.sizes = sizes; this.v = sizes.map(() => []); this.high = high; }
  private put(x: number, y: number, h: number, lift: number, v: number[]): number { this.p.push(x, h + lift, -y); this.base.push(h); let o = 0; this.sizes.forEach((n, i) => { for (let k = 0; k < n; k++) this.v[i].push(v[o++]); }); return this.p.length / 3 - 1; }
  /** The corner halfway along an edge, if the road has to bend there. */
  private half(a: number, b: number, lift: number): number {
    const id = a < b ? `${a},${b}` : `${b},${a}`, had = this.mids.get(id); if (had !== undefined) return had; const [A, B] = a < b ? [a, b] : [b, a], P = this.p, ax = P[3 * A], ay = -P[3 * A + 2], bx = P[3 * B], by = -P[3 * B + 2], L = Math.hypot(bx - ax, by - ay); let split = false, mid = 0;
    if (L > SMALL) for (const t of L > 9 ? [0.5, 0.25, 0.75] : [0.5]) { const h = this.high(ax + (bx - ax) * t, ay + (by - ay) * t), d = h - this.base[A] - (this.base[B] - this.base[A]) * t; if (t === 0.5) mid = h; if (d > BULGE || d < -HOLLOW) { split = true; break; } } if (!split) { this.mids.set(id, -1); return -1; }
    const v: number[] = []; this.sizes.forEach((n, i) => { for (let k = 0; k < n; k++) v.push((this.v[i][A * n + k] + this.v[i][B * n + k]) / 2); }); const m = this.put((ax + bx) / 2, (ay + by) / 2, mid, lift, v); this.mids.set(id, m); return m;
  }
  private tri(a: number, b: number, c: number, lift: number, deep = 0) {
    const u = deep > 5 ? -1 : this.half(a, b, lift), v = deep > 5 ? -1 : this.half(b, c, lift), w = deep > 5 ? -1 : this.half(c, a, lift), go = (x: number, y: number, z: number) => this.tri(x, y, z, lift, deep + 1); if (u < 0 && v < 0 && w < 0) { this.ix.push(a, b, c); return; }
    if (u >= 0 && v >= 0 && w >= 0) { go(a, u, w); go(u, b, v); go(w, v, c); go(u, v, w); } else if (u >= 0 && v >= 0) { go(u, b, v); go(a, u, v); go(a, v, c); } else if (v >= 0 && w >= 0) { go(v, c, w); go(b, v, w); go(b, w, a); } else if (w >= 0 && u >= 0) { go(w, a, u); go(c, w, u); go(c, u, b); } else if (u >= 0) { go(a, u, c); go(u, b, c); } else if (v >= 0) { go(b, v, a); go(v, c, a); } else { go(c, w, b); go(w, a, b); }
  }
  /** Lays corners, and triangles of three of them each. Any way round will do. */
  lay(s: Spot[], tris: number[], lift: number) { this.mids.clear(); const id = s.map((q) => this.put(q.x, q.y, this.high(q.x, q.y), lift, q.v)); for (let i = 0; i < tris.length; i += 3) { const [a, b, c] = [s[tris[i]], s[tris[i + 1]], s[tris[i + 2]]], up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); if (Math.abs(up) < 1e-7) continue; this.tri(id[tris[i]], id[up > 0 ? tris[i + 1] : tris[i + 2]], id[up > 0 ? tris[i + 2] : tris[i + 1]], lift); } }
  /** Rows of corners, one after another, all as long. */
  ribbon(rows: Spot[][], lift: number) { const n = rows[0].length, t: number[] = []; for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k + 1 < n; k++) { const b = r * n + k; t.push(b, b + 1, b + n, b + 1, b + n + 1, b + n); } this.lay(rows.flat(), t, lift); }
  /** A patch with holes in it. */
  patch(q: Patch, lift: number, v: (x: number, y: number) => number[]) { const pts = (p: number[]) => Array.from({ length: p.length / 2 }, (_, i) => new THREE.Vector2(p[2 * i], p[2 * i + 1])), rim = pts(q.rim), holes = q.holes.map(pts), f = THREE.ShapeUtils.triangulateShape(rim, holes); this.lay([...rim, ...holes.flat()].map((a) => ({ x: a.x, y: a.y, v: v(a.x, a.y) })), f.flat(), lift); }
}
