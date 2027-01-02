// Looks at the roads of a place as they are drawn, from straight above, and counts the spots where they are malformed:
//   node tools/road-shapes.ts [place ...] [--every 5] [--list]
// It reads the triangles that go to the graphics card and holds them against the bare centre lines of the map, so it does not trust the code that shapes the junctions.
import { whole } from '../src/render/chores.ts';
import type { Work } from '../src/render/chores.ts';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import type * as THREE from 'three';
import type { City } from '../src/sim/city.ts';
import type { Shore } from '../src/sim/shore.ts';

const ROOT = process.env.GAME ? pathToFileURL(process.env.GAME + '/').href : new URL('..', import.meta.url).href, use = (p: string) => import(new URL(p, ROOT).href);
/** What is on top at a spot. */
const NONE = 0, TAR = 1, WALK = 2, MEDIAN = 3, LINE = 4, EDGE = 5, G = 0.5;
export const FAULTS = ['pavement or grass in the road', 'a line painted through a junction', 'tarmac with no kerb', 'a splinter of pavement', 'a step in the road', 'something standing in the road', 'a building in the road', 'wheels off the drawn road'] as const;
export interface Spot { x: number; y: number; what: number; size: number }
interface Seg { ax: number; ay: number; ux: number; uy: number; L: number; half: number; id: number; h0: number; h1: number; main: boolean; first: boolean; last: boolean }

/** Everything drawn in a place, a square at a time. */
export class Shapes {
  readonly city: City; private cells = new Map<string, Seg[]>(); private meshes: { g: THREE.BufferGeometry; x0: number; y0: number; x1: number; y1: number }[]; private town: { lay(i: number, j: number): Work<THREE.Mesh | null> }; private posts: [number, number, number][] = []; readonly size: number; private shore: Shore;
  static async open(id: string): Promise<Shapes> {
    const g = globalThis as unknown as { document?: unknown }; g.document ??= { createElement: () => ({ style: {}, getContext: () => null }), createElementNS: () => ({ style: {}, getContext: () => null }) };
    const [{ loadWorld }, { City, unpackStreets, PATCH }, { unpackCity }, { Town }, { streets }, { Shore }] = await Promise.all([use('test/load.ts'), use('src/sim/city.ts'), use('src/render/real/land.ts'), use('src/render/real/city.ts'), use('src/render/real/streets.ts'), use('src/sim/shore.ts')]);
    const read = (f: string) => { const b = fs.readFileSync(new URL(`public/data/${f}`, ROOT)); return new Uint8Array(b[0] === 0x1f ? zlib.gunzipSync(b) : b); }, w = loadWorld(id), city = new City(w, unpackStreets(read(`${id}-streets.bin`)), unpackCity(read(`${id}-city.bin`))), town = Object.assign(Object.create(Town.prototype), { w, city, street: null, group: { add() {} }, square: null }); const shore = new Shore(w); shore.streets = (x: number, y: number) => city.paved(x, y); shore.bank = (x: number, y: number, g: number) => city.bank(x, y, g); return new Shapes(city, town, streets(w, city), PATCH, shore);
  }
  private constructor(city: City, town: Shapes['town'], main: { meshes: THREE.Mesh[]; lamps: number[]; palms: number[] }, size: number, shore: Shore) {
    this.shore = shore;
    this.city = city; this.town = town; this.size = size; this.meshes = main.meshes.map((m) => { const b = m.geometry; b.computeBoundingBox(); const q = b.boundingBox!; return { g: b, x0: q.min.x, x1: q.max.x, y0: -q.max.z, y1: -q.min.z }; }); for (const l of [main.lamps, main.palms]) for (let i = 0; i < l.length; i += 3) this.posts.push([l[i], -l[i + 2], l[i + 1]]);
    const S = city.streets, put = (q: Seg) => { const n = Math.max(1, Math.ceil(q.L / 20)), seen = new Set<string>(); for (let k = 0; k <= n; k++) for (const u of [-25, 0, 25]) for (const v of [-25, 0, 25]) seen.add(`${Math.floor((q.ax + (q.ux * q.L * k) / n + u) / 40)},${Math.floor((q.ay + (q.uy * q.L * k) / n + v) / 40)}`); for (const k of seen) { const l = this.cells.get(k); if (l) l.push(q); else this.cells.set(k, [q]); } };
    // Small streets, less the last few metres of one that sticks out past the street it ends on.
    const lines: { i: number; p: [number, number][] }[] = []; for (let i = 0; i < S.n; i++) if (S.kind[i] !== 2) lines.push({ i, p: Array.from({ length: S.from[i + 1] - S.from[i] }, (_, k) => [S.x[S.from[i] + k], S.y[S.from[i] + k]]) }); const grid = new Map<string, [number, number][]>(); lines.forEach((l, n) => { for (let k = 0; k + 1 < l.p.length; k++) { const [a, b] = [l.p[k], l.p[k + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.ceil(L / 20) + 1, seen = new Set<string>(); for (let q = 0; q <= m; q++) for (const u of [-25, 0, 25]) for (const v of [-25, 0, 25]) seen.add(`${Math.floor((a[0] + ((b[0] - a[0]) * q) / m + u) / 40)},${Math.floor((a[1] + ((b[1] - a[1]) * q) / m + v) / 40)}`); for (const q of seen) { const c = grid.get(q); if (c) c.push([n, k]); else grid.set(q, [[n, k]]); } } });
    const tidy = (n: number, p: [number, number][]) => { let back = 0; for (let k = p.length - 1; k > 0 && back < 22; k--) { const [ax, ay] = p[k], [bx, by] = p[k - 1], L = Math.hypot(bx - ax, by - ay) || 1; let best = Infinity; for (const [m, q] of grid.get(`${Math.floor(ax / 40)},${Math.floor(ay / 40)}`) ?? []) { if (m === n) continue; const [cx, cy] = lines[m].p[q], [dx, dy] = lines[m].p[q + 1], fx = dx - cx, fy = dy - cy, D = (bx - ax) * fy - (by - ay) * fx; if (Math.abs(D) < 1e-6) continue; const t = ((cx - ax) * fy - (cy - ay) * fx) / D, u = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / D; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) best = Math.min(best, t); } if (back + best * L < 22) return [...p.slice(0, k), [ax + (bx - ax) * best, ay + (by - ay) * best] as [number, number]]; back += L; } return p; };
    lines.forEach((l, n) => { const p = tidy(n, tidy(n, l.p).slice().reverse()); for (let k = 0; k + 1 < p.length; k++) { const dx = p[k + 1][0] - p[k][0], dy = p[k + 1][1] - p[k][1], L = Math.hypot(dx, dy) || 1; put({ ax: p[k][0], ay: p[k][1], ux: dx / L, uy: dy / L, L, half: S.half[l.i], id: l.i, h0: NaN, h1: NaN, main: false, first: k === 0, last: k + 2 === p.length }); } });
    for (const [i, r] of (city.world.meta.roads ?? []).entries()) { if (r.own || r.gate !== undefined) continue; const out = Math.max(...r.lanes.map(Math.abs)), edge = Math.max(r.half - (r.half >= 7.5 ? 2.6 : 0.85), Math.min(out + 1.5, r.half - 0.3)); for (let k = 0; k + 3 < r.p.length; k += 2) { const dx = r.p[k + 2] - r.p[k], dy = r.p[k + 3] - r.p[k + 1], L = Math.hypot(dx, dy) || 1; put({ ax: r.p[k], ay: r.p[k + 1], ux: dx / L, uy: dy / L, L, half: edge, id: -1 - i, h0: r.h?.[k / 2] ?? 2, h1: r.h?.[k / 2 + 1] ?? 2, main: true, first: k === 0, last: k + 4 >= r.p.length }); } }
  }
  /** One square of the map from above, with a margin: what is on top at each spot, and how high. */
  grid(pi: number, pj: number) {
    const P = this.size, M = 6, x0 = pi * P - M, y0 = pj * P - M, n = Math.round((P + 2 * M) / G), top = new Float32Array(n * n).fill(-1e9), kind = new Uint8Array(n * n), list = [...this.meshes.filter((m) => m.x0 < x0 + n * G && m.x1 > x0 && m.y0 < y0 + n * G && m.y1 > y0).map((m) => m.g)]; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const m = whole(this.town.lay(pi + a, pj + b)); if (m) list.push(m.geometry); }
    for (const g of list) this.paint(g, x0, y0, n, top, kind); return { P, x0, y0, n, top, kind };
  }
  /** The faults in one square of the map. */
  look(pi: number, pj: number): Spot[] {
    const { P, x0, y0, n, top, kind } = this.grid(pi, pj), C = this.city, w = C.world, bad = FAULTS.map(() => new Uint8Array(n * n)), at = (i: number, j: number) => j * n + i;
    const far = (x: number, y: number, z: number): { d: number; id: number; main: boolean; s: number }[] => { const best = new Map<number, { d: number; id: number; main: boolean; s: number }>(); for (const q of this.cells.get(`${Math.floor(x / 40)},${Math.floor(y / 40)}`) ?? []) { const f = (x - q.ax) * q.ux + (y - q.ay) * q.uy; if ((f < 0 && q.first) || (f > q.L && q.last)) continue; const t = Math.max(0, Math.min(q.L, f)), d = Math.hypot(x - q.ax - q.ux * t, y - q.ay - q.uy * t) - q.half; if (d > 3) continue; if (q.main && Math.abs(q.h0 + ((q.h1 - q.h0) * t) / q.L - z) > 1.5) continue; const had = best.get(q.id); if (!had || d < had.d) best.set(q.id, { d, id: q.id, main: q.main, s: t }); } return [...best.values()]; };
    const run = (i: number, j: number, u: number, v: number): [number, number, number] => { let k = 1; while (k < 4 && kind[at(i + u * k, j + v * k)] === WALK) k++; let m = 1; while (m < 4 && kind[at(i - u * m, j - v * m)] === WALK) m++; return [k + m - 1, kind[at(i + u * k, j + v * k)], kind[at(i - u * m, j - v * m)]]; };
    for (let j = 5; j < n - 5; j++) for (let i = 5; i < n - 5; i++) {
      const k = at(i, j), x = x0 + (i + 0.5) * G, y = y0 + (j + 0.5) * G, c = kind[k], land = w.height(x, y), z = c ? top[k] : land; if (land < -0.5 && !c) continue; const near = far(x, y, z); if (!near.length && !c) continue; let deep = 0, main = 9, deepest = 9; for (const q of near) { if (q.d < -0.6) deep++; if (q.d < deepest) deepest = q.d; if (q.main && q.d < main) main = q.d; }
      if (deep && (c === NONE || c === WALK || (c === MEDIAN && deep > 1))) bad[0][k] = 1; if ((c === EDGE || (c === LINE && near.every((q) => q.d > -1 || q.main || near.every((o) => !o.main)))) && near.filter((q) => q.d < -1).length > 1 && !this.straight(near, x, y)) bad[1][k] = 1;
      const beside = [k - 1, k + 1, k - n, k + n]; if (c === TAR || c >= LINE) { if (beside.some((q) => kind[q] === NONE) && w.height(x, y) > 0.8 && Math.abs(z - land) < 1.2) bad[2][k] = 1; } if (c === WALK) { for (const [u, v] of [[1, 0], [0, 1], [1, 1], [1, -1]]) { const [l, a, b] = run(i, j, u, v); if (l * (u && v ? 1.41 : 1) <= 2 && a !== NONE && a !== WALK && b !== NONE && b !== WALK) bad[3][k] = 1; } } if (c !== NONE && c !== WALK && !(i % 2) && !(j % 2)) { if (C.housed(x, y)) bad[6][k] = bad[6][k + 1] = bad[6][k + n] = bad[6][k + n + 1] = 1; const g = this.shore.ground(x, y, z); if (Math.abs(g.z - z) > 0.3 || (!g.paved && deepest < -0.5)) bad[7][k] = bad[7][k + 1] = bad[7][k + n] = bad[7][k + n + 1] = 1; } if (c) for (const q of beside) if (kind[q] && Math.abs(top[q] - top[k]) > 0.34 && Math.abs(top[q] - top[k]) < 2.5) bad[4][k] = 1;
    }
    const stand = (x: number, y: number, r: number, z: number) => { const i = Math.floor((x - x0) / G), j = Math.floor((y - y0) / G); if (i < 6 || j < 6 || i >= n - 6 || j >= n - 6) return; const c = kind[at(i, j)]; if ((c === TAR || c >= LINE) && Math.abs(top[at(i, j)] - z) < 1.5 && far(x, y, z).some((q) => q.d < -r)) for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) bad[5][at(i + a, j + b)] = 1; };
    for (const t of C.things(pi, pj)) if (t.kind !== 'car') stand(t.x, t.y, 0.15, t.z); for (const [x, y, z] of this.posts) stand(x, y, 0.15, z);
    const out: Spot[] = []; bad.forEach((b, what) => { for (let k = 0; k < b.length; k++) { if (!b[k]) continue; const go = [k]; b[k] = 0; let c = 0, X = 0, Y = 0; while (go.length) { const q = go.pop()!, i = q % n, j = (q - i) / n; c++; X += i; Y += j; for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) { const a = i + u, e = j + v; if (a >= 0 && e >= 0 && a < n && e < n && b[at(a, e)]) { b[at(a, e)] = 0; go.push(at(a, e)); } } } const x = x0 + (X / c + 0.5) * G, y = y0 + (Y / c + 0.5) * G; if (c >= 4 && x >= pi * P && x < (pi + 1) * P && y >= pj * P && y < (pj + 1) * P) out.push({ x: Math.round(x), y: Math.round(y), what, size: c * G * G }); } }); return out;
  }
  /** Whether what overlaps here is one road that is written down as two, end to end. */
  private straight(near: { id: number; main: boolean }[], x: number, y: number): boolean { const l = near.filter((q) => (q as unknown as { d: number }).d < -1), ways = l.map((q) => { let b: Seg | null = null, m = 1e9; for (const s of this.cells.get(`${Math.floor(x / 40)},${Math.floor(y / 40)}`) ?? []) if (s.id === q.id) { const t = Math.max(0, Math.min(s.L, (x - s.ax) * s.ux + (y - s.ay) * s.uy)), d = Math.hypot(x - s.ax - s.ux * t, y - s.ay - s.uy * t); if (d < m) { m = d; b = s; } } return b!; }); return ways.every((a) => Math.abs(a.ux * ways[0].ux + a.uy * ways[0].uy) > 0.95); }
  /** Puts the triangles of one mesh on the grid, the highest on top. */
  private paint(g: THREE.BufferGeometry, x0: number, y0: number, n: number, top: Float32Array, kind: Uint8Array) {
    const p = g.attributes.position.array, R = g.attributes.aR.array, T = g.attributes.aT?.array, J = g.attributes.aJ?.array, ix = g.index!.array, X1 = x0 + n * G, Y1 = y0 + n * G; for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t], b = ix[t + 1], c = ix[t + 2], ax = p[3 * a], ay = -p[3 * a + 2], bx = p[3 * b], by = -p[3 * b + 2], cx = p[3 * c], cy = -p[3 * c + 2], lx = Math.min(ax, bx, cx), hx = Math.max(ax, bx, cx), ly = Math.min(ay, by, cy), hy = Math.max(ay, by, cy); if (hx < x0 || lx > X1 || hy < y0 || ly > Y1) continue; const D = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(D) < 1e-9) continue;
      const tol = (0.002 * Math.max(hx - lx, hy - ly)) / Math.abs(D), za = p[3 * a + 1], zb = p[3 * b + 1], zc = p[3 * c + 1]; if (Math.abs(R[4 * a + 2] - 10.4) < 0.01 || za - this.city.world.height(ax, ay) > 5) continue; // the side of a bank, or a bridge overhead
      for (let j = Math.max(0, Math.ceil((ly - y0) / G - 0.5)); j <= Math.min(n - 1, Math.floor((hy - y0) / G - 0.5)); j++) for (let i = Math.max(0, Math.ceil((lx - x0) / G - 0.5)); i <= Math.min(n - 1, Math.floor((hx - x0) / G - 0.5)); i++) {
        const x = x0 + (i + 0.5) * G, y = y0 + (j + 0.5) * G, v = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / D, w = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / D, u = 1 - v - w; if (u < -tol || v < -tol || w < -tol) continue; const z = u * za + v * zb + w * zc, k = j * n + i; if (z <= top[k]) continue; const at = (A: ArrayLike<number>, s: number, o: number) => u * A[s * a + o] + v * A[s * b + o] + w * A[s * c + o];
        let q: number; const o = Math.abs(at(R, 4, 0)), half = at(R, 4, 2), far = at(R, 4, 3); if (T) { const e = Math.round(T[a]) % 20; q = e >= 10 ? WALK : e === 2 ? WALK : TAR; if (q === TAR && far > 5.6 && e === 1 && half >= 5.9 && o < 0.3) q = LINE; } else { const edge = Math.max(half - (half >= 7.5 ? 2.6 : 0.85), Math.min(far + 1.5, half - 0.3)), grass = J ? at(J, 3, 1) > 0.5 : true; q = o > half + 0.01 && o < 900 ? NONE : o > edge ? WALK : far > 7.3 && o < 2.6 && grass ? MEDIAN : J && far < 0.01 ? TAR : Math.abs(o - edge + 0.3) < 0.13 ? EDGE : far <= 7.3 && Math.abs(o - (half >= 7.5 ? 1 : 0.15)) < 0.27 ? LINE : TAR; if (q === NONE) continue; }
        top[k] = z; kind[k] = q;
      }
    }
  }
  /** Squares with any road in them. */
  squares(): [number, number][] { const seen = new Set<string>(); for (const k of this.cells.keys()) { const [i, j] = k.split(',').map(Number); seen.add(`${Math.floor((i * 40 + 20) / this.size)},${Math.floor((j * 40 + 20) / this.size)}`); } return [...seen].map((k) => k.split(',').map(Number) as [number, number]); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv.slice(2), n = arg.indexOf('--every'), every = n < 0 ? 1 : +arg[n + 1], from = arg.indexOf('--from') < 0 ? 0 : +arg[arg.indexOf('--from') + 1], ids = arg.filter((a, i) => !a.startsWith('--') && !(arg[i - 1] === '--every' || arg[i - 1] === '--from'));
  for (const id of ids.length ? ids : ['foghorn', 'flamingo', 'great-leaks', 'empire-harbor']) {
    const S = await Shapes.open(id), all = S.squares().filter((_, i) => i % every === from), spots = all.flatMap(([i, j]) => S.look(i, j)); console.log(JSON.stringify({ id, squares: all.length, faults: Object.fromEntries(FAULTS.map((f, i) => [f, spots.filter((s) => s.what === i).length])) }));
    if (arg.includes('--list')) for (const s of spots.sort((a, b) => b.size - a.size)) console.log(`${FAULTS[s.what]} ${s.x},${s.y} ${s.size.toFixed(1)} m2`);
  }
}
