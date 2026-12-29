// The streets of a town, up close: where they run and cross, what stands along them, which walls have shops, and the places worth finding.
// It is worked out a patch at a time, from the streets file and the buildings, and is the same on every visit. Nothing here draws or touches
// the page. Metres, x east and y north. A facing `a` is a compass bearing in radians: 0 looks north.
import { joinsDeck, TOUCH } from './streetnet.ts';
import { Kerbs, chains, mainCourse, mainEnds, streetEnds } from './kerbs.ts';
import type { Chain, Course, Span, Track } from './kerbs.ts';
import { ROOM, findsOf } from './finds.ts';
import type { FindKind } from './finds.ts';
import type { World } from './world.ts';

/** Every small street of a place. The main roads are in `Meta.roads`. */
export interface Streets { n: number; half: Float32Array; /** 0 among gardens, 1 in town, 2 a footpath. */ kind: Uint8Array; /** Where each one's points start, with one more at the end. */ from: Uint32Array; x: Float32Array; y: Float32Array; /** How far along its street each point is. */ s: Float32Array }
export function unpackStreets(b: Uint8Array): Streets {
  const [n, m] = new Uint32Array(b.slice(0, 8).buffer); let o = 8; const take = (k: number) => b.slice(o, (o += k)), at = new Int32Array(take(n * 8).buffer), count = new Uint16Array(take(n * 2).buffer), half = Float32Array.from(take(n), (v) => v / 10), kind = take(n), d = take(m * 4), from = new Uint32Array(n + 1), x = new Float32Array(n + m), y = new Float32Array(n + m), s = new Float32Array(n + m);
  for (let i = 0, k = 0, p = 0; i < n; i++) {
    let X = at[2 * i], Y = at[2 * i + 1]; from[i] = p; x[p] = X / 4; y[p] = Y / 4; p++;
    for (let j = 1; j < count[i]; j++, k++) { X += ((d[k] | (d[m + k] << 8)) << 16) >> 16; Y += ((d[2 * m + k] | (d[3 * m + k] << 8)) << 16) >> 16; // Quarter-metre quantization can collapse consecutive points.
      if (X / 4 === x[p - 1] && Y / 4 === y[p - 1] && (j + 1 < count[i] || p > from[i] + 1)) continue;
      x[p] = X / 4; y[p] = Y / 4; s[p] = s[p - 1] + Math.hypot(x[p] - x[p - 1], y[p] - y[p - 1]); p++; } from[i + 1] = p;
  } return { n, half, kind, from, x: x.subarray(0, from[n]), y: y.subarray(0, from[n]), s: s.subarray(0, from[n]) };
}
/** The buildings, as city.bin has them (`CityData` in render/real/land.ts). */
export interface Blocks { n: number; x: Int16Array; y: Int16Array; w: Uint8Array; l: Uint8Array; a: Uint8Array; h: Uint8Array; polys: Int16Array; k: number }

export type ThingKind = 'lamp' | 'tree' | 'bench' | 'bin' | 'hydrant' | 'post' | 'stand' | 'cart' | 'shelter' | 'car' | 'pin' | 'gnome' | 'pink' | 'bucket';
/** Something standing in a street. `r` is about how far it reaches, `h` how tall it is. */
export interface Thing { kind: ThingKind; x: number; y: number; /** The ground it stands on. */ z: number; a: number; r: number; h: number; /** 0 to 1, for its colours. */ look: number; /** Stops a boat on wheels. The rest gives way. */ solid: boolean }
export const SIZE: Record<ThingKind, readonly [r: number, h: number]> = { lamp: [0.2, 6], tree: [0.4, 6], bench: [0.9, 0.9], bin: [0.4, 1.1], hydrant: [0.3, 0.8], post: [0.4, 1.3], stand: [1.4, 2.6], cart: [1.2, 2.4], shelter: [1.8, 2.6], car: [2.3, 1.5], pin: [0.75, 2.4], gnome: [0.35, 1.1], pink: [0.4, 1.7], bucket: [0.35, 0.7] };
/** One shop front: the middle of its foot on the wall, the way it looks out, how wide it is and which name is over the door. */
export interface Shop { x: number; y: number; z: number; a: number; w: number; name: number; look: number }
/** One step across a street: the middle, square to the right of the way it runs, how far along it is, and metres to the nearest crossing's edge. */
export interface Row { x: number; y: number; nx: number; ny: number; s: number; j: number }
/** A stretch of a street with nothing else in it: only the tarmac, or only the pavements on both sides. `stop` says that whoever drives towards its end (1) or its start (-1) gives way there. */
export interface Strip { half: number; pave: number; kind: number; walk: boolean; stop: -1 | 0 | 1; rows: Row[] }
/** Where a small street comes out on a main road: the spot on the middle of the road, the way the road runs (`ux`, `uy`), square to that towards the street (`nx`, `ny`), and how far along the road it slides for each metre out, for a street that comes in at a slant. */
export interface Mouth { /** Which main road, and how far along it. */ road: number; s: number; x: number; y: number; ux: number; uy: number; nx: number; ny: number; slant: number; /** Half the width of the street, and of the road. */ w: number; half: number; /** How far out the outermost lane of the road runs. */ out: number; /** How high the road is there, and how much it climbs for each metre along. */ h: number; climb: number }
interface Piece { ax: number; ay: number; bx: number; by: number; half: number; kind: number; lane: number; s: number }
export interface House { p: number[]; x: number; y: number; r: number; h: number; id: number }

/** Shop signs. Kept clean of real names, and of anything players are meant to find out for themselves. */
export const NAMES = ['The Odd Sock', 'Toe Jam Records', 'Argyle & Daughters', 'Knot a Bakery', 'Buoy Oh Buoy Diner', 'Darn It! Mending', 'Hull & Back Tires', 'The Left Shoe', 'Port of Call Phones', 'Schlooper Lounge', 'Barnacle Barbers', 'Wool You Marry Me', 'Fishful Thinking', 'Seas the Day Gym', 'Loan Shark & Co.', 'Pier Pressure Bar', 'Sole Mates', 'Ankle Deep Books', 'Heel, Dog! Pets', 'Laundry Day', 'Sea Biscuits', 'Lost Sock Office', 'Static Cling Radio', 'Shrimply the Best', 'Cotton On?', 'Dryer Lint Art', 'Anchor Management', 'Current Affairs', 'The Daily Tide', 'Knee High Tea', 'Oar Else Hardware', 'Fresh Pair Florist'] as const;

/** Side of a patch, how much street is worked out at a time, and the step along it. */
export const PATCH = 200; const RUN = 50, STEP = 10, BANK = 5, KEEP = 160, ROAD = 100;
/** Width of the pavement on either side of a street in town, and among gardens. */ export const PAVED = 2.7, EDGE = 1.5;
export const chance = (a: number, b: number, c = 0) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
/** Which side of a narrow street the cars park on: 1 for the right of the way it runs, -1 for the left. */
export const kerbside = (n: number): 1 | -1 => (chance(n, 77) < 0.5 ? 1 : -1);
const cellOf = (i: number, j: number) => (i + 5000) * 10000 + j + 5000;
const near = (q: { ax: number; ay: number; bx: number; by: number }, x: number, y: number) => { const dx = q.bx - q.ax, dy = q.by - q.ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - q.ax) * dx + (y - q.ay) * dy) / l)) : 0, ex = x - q.ax - dx * t, ey = y - q.ay - dy * t; return Math.sqrt(ex * ex + ey * ey); };

interface Patch { pieces: Piece[]; strips?: Strip[]; things?: Thing[]; shops?: Shop[] }
/** What stands about loose at the finds: metres to the right and out in front, and which way it is turned. */
const LOOSE: Partial<Record<FindKind, readonly (readonly [ThingKind, right: number, front: number, turn: number])[]>> = {
  sock: [['bench', -6, 4, 0.6], ['bench', 6, 4, -0.6], ['lamp', -7.5, -5, 0.8], ['lamp', 7.5, -5, -0.8]], yarn: [['bench', -6, -4, 0.8], ['bench', 6, -4, -0.8]],
  fountain: [['bench', 0, 8.5, 0], ['bench', 0, -8.5, Math.PI], ['bench', 8.5, 0, Math.PI / 2], ['bench', -8.5, 0, -Math.PI / 2], ['lamp', 7.6, 7.6, Math.PI * 1.25], ['lamp', -7.6, 7.6, Math.PI * 0.75], ['lamp', 7.6, -7.6, -Math.PI / 4], ['lamp', -7.6, -7.6, Math.PI / 4], ['cart', 10, 4.4, 0.4]],
  market: [['lamp', -12.5, -7.5, 0], ['lamp', 12.5, -7.5, 0], ['lamp', -12.5, 7.5, Math.PI], ['lamp', 12.5, 7.5, Math.PI], ['bin', -11.2, 5, 0], ['bin', 11.2, -5, 0], ['cart', 0, -8, 0]],
  trucks: [['bench', -9, -1, Math.PI], ['bench', -6, 1.2, 0.3], ['bench', 0, -1, Math.PI], ['bench', 3, 1.4, -0.4], ['bench', 9, -1, Math.PI], ['bin', -4.4, -5, 0], ['bin', 4.4, -5, 0], ['lamp', -12.5, -4, 0], ['lamp', 12.5, -4, 0]],
  court: [['bench', -4, 9.2, Math.PI], ['bench', 4, 9.2, Math.PI], ['bin', 0, 9.4, 0], ['lamp', -9, 9, Math.PI], ['lamp', 9, 9, Math.PI], ['lamp', -9, -9, 0], ['lamp', 9, -9, 0]],
  drivein: [...[-6, 2, 10].flatMap((v, r) => [-14, -10.5, -7, 7, 10.5, 14].slice(r === 2 ? 1 : 0, r === 2 ? 5 : 6).map((u) => ['car', u, v, Math.PI] as const)), ['cart', -4, 19, Math.PI], ['bin', 4, 20, 0]],
  // The point of the triangle is towards the street, where she comes from.
  pins: [0, 1, 2, 3].flatMap((r) => Array.from({ length: r + 1 }, (_, i) => ['pin', (i - r / 2) * 2.3, 1 - r * 2, 0] as const)),
  gnomes: [['gnome', 0, -4.4, 0], ...Array.from({ length: 13 }, (_, i) => { const a = ((i % 7) / 6 - 0.5) * 2.2, r = i < 7 ? 3 : 4.6; return ['gnome', Math.sin(a) * r, Math.cos(a) * r - 1.5, Math.PI + a] as const; })],
  chess: [['lamp', -9.5, 0, Math.PI / 2], ['lamp', 9.5, 0, -Math.PI / 2]], lady: [['bench', -5, 5, 0.5], ['bench', 5, 5, -0.5], ['lamp', -6, -4, 0.8], ['lamp', 6, -4, -0.8]], stage: [['bench', -3, 3.5, Math.PI], ['bench', 0, 3.5, Math.PI], ['bench', 3, 3.5, Math.PI], ['bench', -3, 5.5, Math.PI], ['bench', 0, 5.5, Math.PI], ['bench', 3, 5.5, Math.PI]],
  bones: [['bench', -4, 9, 0], ['bench', 4, 9, 0], ['lamp', -9, 7, 0.5], ['lamp', 9, 7, -0.5]], hotdog: [['bin', 5, 3, 0], ['bench', 0, 5, 0]], phone: [['bin', 2.6, 0, 0]], piano: [['bench', 0, -8.5, 0], ['lamp', -8, -7, 0], ['lamp', 8, -7, 0]], carousel: [['bench', -6, 7, 0], ['bench', 6, 7, 0]], cabs: [['lamp', 5.5, 0, 0]], pigeon: [['bench', 0, 5.5, 0], ['bench', 5, 3, 0]], ducks: [['bench', 0, -7, 0]], washer: [['bench', -6, 2, 1], ['bench', 6, 2, -1]],
  // Twenty of them, not quite in rows.
  flock: Array.from({ length: 20 }, (_, i) => ['pink', (i % 5 - 2) * 2.1 + 0.8 * Math.sin(i * 2.7), Math.floor(i / 5) * 2.3 - 3 + 0.6 * Math.cos(i * 1.9), 0.9 * Math.sin(i * 3.1)] as const),
  buckets: [['bucket', 2, 1.5, 0], ['bucket', -1.4, 2.1, 0], ['bucket', -2.9, 1.2, 0], ['bucket', 0.5, 0.4, 0], ['bucket', 2.7, 4.2, 0], ['bin', 6, -2, 0]],
  flamingo: [['bench', -5, 4.5, 0.4], ['bench', 5, 4.5, -0.4]], hotel: [['bin', 7, 0, 0]], castle: [['bench', 7.4, 5, -0.6]], lifeguard: [['bench', -4.6, 4.6, 0.4]], buoy: [['bench', 0, 5.6, 0]], cafecito: [['bench', -5, 4.2, 0.4], ['bin', 6, 1, 0]], orange: [['bin', 4.6, 3.8, 0]], gate: [['lamp', -11, 4, Math.PI], ['lamp', 11, -4, 0]], ladies: [['lamp', -8.4, 1.5, 0], ['lamp', 8.4, 1.5, 0]], chowder: [['bench', -5, 4.4, 0.4], ['bin', 5.6, 0, 0]], cablecar: [['bench', -6.6, 5.6, 0.6]], fortune: [['bench', -5.4, 4.2, 0.6]], bean: [['bench', -5, 4.4, 0.4]], rink: [['bench', -7, 0, 1.57], ['bench', 7, 0, -1.57]], cups: [['bench', -5.6, 6.2, 0.5]], monster: [['bench', 0, 7.2, Math.PI], ['bench', -6.6, 2.6, 1.9]], accordion: [['bench', -3, 6.4, 0.2], ['bench', 3, 6.4, -0.2]], faucet: [['bench', -6, 5, 0.6]],
};
export class City {
  readonly world: World; readonly streets: Streets; private runs = new Map<number, number[]>(); private houses = new Map<number, House[]>(); private roads = new Map<number, Piece[]>(); /** Benches and such round the finds. */ private extra = new Map<number, Thing[]>(); private patches = new Map<number, Patch>(); /** Reach of the largest building from its middle. */ private big = 0;
  constructor(world: World, streets: Streets, blocks?: Blocks) {
    this.world = world; this.streets = streets; const { from, s } = streets;
    for (let i = 0; i < streets.n; i++) { const L = s[from[i + 1] - 1]; for (let k = 0; k * RUN < L; k++) { const [x, y] = this.at(i, Math.min(L, (k + 0.5) * RUN)), q = cellOf(Math.floor(x / PATCH), Math.floor(y / PATCH)), l = this.runs.get(q); if (l) l.push(i, k); else this.runs.set(q, [i, k]); } }
    for (const [n, r] of (world.meta.roads ?? []).entries()) for (let i = 0; i + 3 < r.p.length; i += 2) { const [ax, ay, bx, by] = r.p.slice(i, i + 4), L = Math.hypot(bx - ax, by - ay), h = ((r.h?.[i / 2] ?? 2) + (r.h?.[i / 2 + 1] ?? 2)) / 2; if (h - world.height((ax + bx) / 2, (ay + by) / 2) > 6) continue; const q: Piece = { ax, ay, bx, by, half: r.half, kind: 3, lane: -1 - n, s: i / 2 }; let last = NaN; for (let d = 0; d <= L; d += 25) { const k = cellOf(Math.floor((ax + ((bx - ax) * d) / (L || 1)) / ROAD), Math.floor((ay + ((by - ay) * d) / (L || 1)) / ROAD)); if (k === last) continue; last = k; const l = this.roads.get(k); if (l) l.push(q); else this.roads.set(k, [q]); } }
    if (blocks) this.build(blocks);
    for (const f of findsOf(world.meta.id)) { const s = Math.sin(f.a), t = Math.cos(f.a); for (const [k, right, front, turn] of LOOSE[f.kind] ?? []) { const x = f.x + t * right + s * front, y = f.y - s * right + t * front, q = cellOf(Math.floor(x / PATCH), Math.floor(y / PATCH)), l = this.extra.get(q) ?? []; l.push({ kind: k, x, y, z: world.height(x, y), a: f.a + turn, r: SIZE[k][0], h: SIZE[k][1], look: chance(Math.round(x * 10), Math.round(y * 10)), solid: false }); this.extra.set(q, l); } }
  }
  private build(c: Blocks) {
    const add = (h: House) => { this.big = Math.max(this.big, h.r); const k = cellOf(Math.floor(h.x / PATCH), Math.floor(h.y / PATCH)), l = this.houses.get(k); if (l) l.push(h); else this.houses.set(k, [h]); };
    for (let i = 0; i < c.n; i++) { const x = c.x[i] / c.k, y = c.y[i] / c.k, a = (c.a[i] / 255) * Math.PI, W = c.w[i] / 4, L = c.l[i] / 4, u = Math.cos(a), v = Math.sin(a), p = (s: number, t: number) => [x + s * W * u - t * L * v, y + s * W * v + t * L * u]; add({ x, y, r: Math.hypot(W, L), h: c.h[i] / 2, id: i, p: [...p(-1, -1), ...p(1, -1), ...p(1, 1), ...p(-1, 1)] }); }
    for (let i = 0, id = c.n; i < c.polys.length; id++) { const n = c.polys[i++], h = c.polys[i++] / 10, p: number[] = []; let x = 0, y = 0, turn = 0; for (let k = 0; k < 2 * n; k += 2) { p.push(c.polys[i + k] / c.k, c.polys[i + k + 1] / c.k); x += p[k] / n; y += p[k + 1] / n; } i += 2 * n; for (let k = 0; k < n; k++) { const m = (k + 1) % n; turn += p[2 * k] * p[2 * m + 1] - p[2 * m] * p[2 * k + 1]; } if (turn < 0) { const q: number[] = []; for (let k = n - 1; k >= 0; k--) q.push(p[2 * k], p[2 * k + 1]); p.splice(0, p.length, ...q); } let r = 0; for (let k = 0; k < n; k++) r = Math.max(r, Math.hypot(p[2 * k] - x, p[2 * k + 1] - y)); add({ x, y, r, h, id, p }); }
  }
  /** A spot so far along a street. */
  at(i: number, d: number): [number, number] { const { from, x, y, s } = this.streets; let a = from[i], b = from[i + 1] - 1; while (b - a > 1) { const m = (a + b) >> 1; if (s[m] <= d) a = m; else b = m; } const t = Math.max(0, Math.min(1, (d - s[a]) / (s[b] - s[a] || 1))); return [x[a] + (x[b] - x[a]) * t, y[a] + (y[b] - y[a]) * t]; }
  /** Half the width of a street, and how long it is. */
  width(i: number) { return this.streets.half[i]; }
  long(i: number) { return this.streets.s[this.streets.from[i + 1] - 1]; }
  private patch(i: number, j: number): Patch | null {
    const k = cellOf(i, j); let p = this.patches.get(k); if (p) return p; const runs = this.runs.get(k); if (!runs && !this.houses.has(k)) return null; const pieces: Piece[] = [];
    for (let q = 0; q < (runs?.length ?? 0); q += 2) { const n = runs![q], s0 = runs![q + 1] * RUN, L = this.long(n), end = Math.min(L, s0 + RUN); for (let s = s0; s < end - 0.01; s += STEP) { const [ax, ay] = this.at(n, s), [bx, by] = this.at(n, Math.min(L, s + STEP)); pieces.push({ ax, ay, bx, by, half: this.streets.half[n], kind: this.streets.kind[n], lane: n, s }); } }
    if (this.patches.size > KEEP) for (const o of this.patches.keys()) { this.patches.delete(o); if (this.patches.size <= KEEP * 0.7) break; } this.patches.set(k, (p = { pieces })); return p;
  }
  /** Stretches of street that may come within `r` of a spot. */
  *pieces(x: number, y: number, r: number): Generator<Piece> { const m = r + RUN / 2 + 2; for (let i = Math.floor((x - m) / PATCH); i <= Math.floor((x + m) / PATCH); i++) for (let j = Math.floor((y - m) / PATCH); j <= Math.floor((y + m) / PATCH); j++) { const p = this.patch(i, j); if (p) yield* p.pieces; } }
  private *mains(x: number, y: number, r: number): Generator<Piece> { const m = r + 26; for (let i = Math.floor((x - m) / ROAD); i <= Math.floor((x + m) / ROAD); i++) for (let j = Math.floor((y - m) / ROAD); j <= Math.floor((y + m) / ROAD); j++) yield* this.roads.get(cellOf(i, j)) ?? []; }
  private doors = new Map<number, Mouth | null>();
  /** Where a street comes out on a main road, at its start (0) or its end (1). Null if it does not. */
  mouth(n: number, end: 0 | 1): Mouth | null {
    const k = 2 * n + end, had = this.doors.get(k); if (had !== undefined) return had; const L = this.long(n), [x, y] = this.at(n, end ? L : 0), [bx, by] = this.at(n, end ? Math.max(0, L - 14) : Math.min(L, 14));
    let out: Mouth | null = null, d = TOUCH;
    if (this.streets.kind[n] !== 2) for (const best of this.mains(x, y, 6)) {
      const e = near(best, x, y) - best.half;
      if (e >= d) continue;
      const r = this.world.meta.roads![-1 - best.lane];
      const dx = best.bx - best.ax, dy = best.by - best.ay;
      const t = Math.max(0, Math.min(1, ((x - best.ax) * dx + (y - best.ay) * dy) / (dx * dx + dy * dy || 1)));
      if (!joinsDeck(r, best.s, t, this.world.height(x, y), this.world.height(best.ax + t * dx, best.ay + t * dy))) continue;
      const l = Math.hypot(best.bx - best.ax, best.by - best.ay) || 1, ux = (best.bx - best.ax) / l, uy = (best.by - best.ay) / l, off = (bx - best.ax) * uy - (by - best.ay) * ux, s = off < 0 ? -1 : 1, nx = uy * s, ny = -ux * s, tx = bx - x, ty = by - y, rise = tx * nx + ty * ny, slant = Math.max(-1.5, Math.min(1.5, (tx * ux + ty * uy) / (rise > 0.5 ? rise : 0.5))), u = (x - best.ax) * nx + (y - best.ay) * ny, a = Math.max(0, Math.min(l, (x - best.ax) * ux + (y - best.ay) * uy - u * slant)), h0 = r.h?.[best.s] ?? 2, climb = ((r.h?.[best.s + 1] ?? 2) - h0) / l, h = h0 + climb * Math.max(0, Math.min(l, a)), X = best.ax + ux * a, Y = best.ay + uy * a;
      if (Math.abs(h - this.world.height(X, Y)) >= 1.6) continue;
      d = e;
      let along = a; for (let k = 0; k < best.s; k++) along += Math.hypot(r.p[2 * k + 2] - r.p[2 * k], r.p[2 * k + 3] - r.p[2 * k + 1]);
      out = { road: -1 - best.lane, s: along, x: X, y: Y, ux, uy, nx, ny, slant, w: this.streets.half[n], half: r.half, out: Math.max(0, ...r.lanes.map(Math.abs)), h, climb };
    } this.doors.set(k, out); return out;
  }
  /** Those of the streets that start or end in one patch. */
  mouths(i: number, j: number): Mouth[] { const out: Mouth[] = [], runs = this.runs.get(cellOf(i, j)) ?? []; for (let q = 0; q < runs.length; q += 2) { const n = runs[q], s = runs[q + 1] * RUN; for (const e of [0, 1] as const) if (e ? s + RUN >= this.long(n) : s === 0) { const m = this.mouth(n, e); if (m) out.push(m); } } return out; }
  private walks = new Map<number, readonly [number, number]>();
  /** The part of a street where people can stay on its pavements: short of any street or road that it runs into. */
  walk(n: number): readonly [number, number] {
    let w = this.walks.get(n); if (w) return w; const L = this.long(n), o = this.width(n) + (this.streets.kind[n] === 1 ? 1.75 : 0.95), off = (s: number) => { const [x, y] = this.at(n, s), [ax, ay] = this.at(n, Math.max(0, s - 1)), [bx, by] = this.at(n, Math.min(L, s + 1)), l = Math.hypot(bx - ax, by - ay) || 1; return [1, -1].every((k) => this.kerbs.edge(x + ((by - ay) / l) * k * o, y - ((bx - ax) / l) * k * o) > 0.4); };
    let a = 0, b = L; while (a < Math.min(L, 40) && !off(a)) a++; while (b > Math.max(0, L - 40) && !off(b)) b--; this.walks.set(n, (w = [a, b])); return w;
  }
  /** The buildings that reach within `r` of a spot. */
  *homes(x: number, y: number, r: number): Generator<House> { const m = r + this.big; for (let i = Math.floor((x - m) / PATCH); i <= Math.floor((x + m) / PATCH); i++) for (let j = Math.floor((y - m) / PATCH); j <= Math.floor((y + m) / PATCH); j++) for (const h of this.houses.get(cellOf(i, j)) ?? []) if (Math.abs(h.x - x) < h.r + r && Math.abs(h.y - y) < h.r + r) yield h; }
  /** In a building, or within `m` of one. */
  housed(x: number, y: number, m = 0): boolean { for (const { p } of this.homes(x, y, m)) { let far = -1e9; for (let i = 0; i < p.length; i += 2) { const k = (i + 2) % p.length, dx = p[k] - p[i], dy = p[k + 1] - p[i + 1], l = Math.hypot(dx, dy) || 1; far = Math.max(far, ((x - p[i]) * dy - (y - p[i + 1]) * dx) / l); } if (far < m) return true; } return false; }
  /** Metres from a spot to the edge of the nearest carriageway, main roads and their pavements included, up to `r`. Below 0 on one. `but` leaves one of `chains` out. */
  kerb(x: number, y: number, r = 20, but = 0): number { let m = r; const own = but < 0 ? new Set(this.chains[-1 - but].parts.map((q) => -1 - q.road)) : null; for (const q of this.pieces(x, y, r + 8)) if (Math.abs(q.ax - x) < r + 20 && Math.abs(q.ay - y) < r + 20) m = Math.min(m, near(q, x, y) - q.half); for (const q of this.mains(x, y, r + 12)) if (!own?.has(q.lane)) m = Math.min(m, near(q, x, y) - q.half); return own ? m : Math.min(m, this.kerbs.edge(x, y)); }
  /** On the tarmac of a street or the floor of a place to find. */
  paved(x: number, y: number): boolean { return this.kerbs.edge(x, y) < 0 || findsOf(this.world.meta.id).some((f) => Math.hypot(f.x - x, f.y - y) < ROOM[f.kind]); }
  /** Height of the ground a street lies on, for ground that is `g` high. Beside a main road it comes up, or down, to that, plus `over`. */
  bank(x: number, y: number, g: number, over = 0): number { let w = 0, h = 0; for (const q of this.kerbs.near(x, y)) if (q.leg.c.id < 0) { const o = q.d - q.leg.c.pave, k = o <= 0 ? 1 : o < BANK ? 1 - o / BANK : 0, u = k / ((0.3 + Math.max(0, q.d)) * (0.3 + Math.max(0, o)) ** 2); w += u; h += u * (g + (q.h + over - g) * k); } return w ? h / w : g; }
  /** Room for something that reaches `r`: on dry land, off the road and out of every house. */
  free(x: number, y: number, r: number): boolean { return this.world.height(x, y) > 0.7 && this.kerb(x, y, r + 1) >= r && !this.housed(x, y, r); }

  /** Where other streets cross this run, as the distance along it and half the width taken up. */
  private crossings(n: number, s0: number, s1: number): [number, number][] {
    const out: [number, number][] = [], L = this.long(n), a = Math.max(0, s0 - 30), b = Math.min(L, s1 + 30), own: { ax: number; ay: number; bx: number; by: number; s: number; l: number }[] = [];
    for (let s = a; s < b - 0.01; s += STEP) { const e = Math.min(b, s + STEP), [ax, ay] = this.at(n, s), [bx, by] = this.at(n, e); own.push({ ax, ay, bx, by, s, l: e - s }); }
    const mid = own[own.length >> 1], long = (q: typeof own[number], back: number, on: number) => { const l = Math.hypot(q.bx - q.ax, q.by - q.ay) || 1, ux = (q.bx - q.ax) / l, uy = (q.by - q.ay) / l; return { ax: q.ax - ux * back, ay: q.ay - uy * back, bx: q.bx + ux * on, by: q.by + uy * on, s: q.s - back, l: q.l + back + on }; };
    const lines = own.map((q, i) => long(q, i === 0 && a === 0 ? 12 : 0, i === own.length - 1 && b === L ? 12 : 0)), hit = (q: Piece) => {
      if (Math.abs(q.ax - mid.ax) > 90 || Math.abs(q.ay - mid.ay) > 90) return; const dx = q.bx - q.ax, dy = q.by - q.ay;
      for (const o of lines) { const ex = o.bx - o.ax, ey = o.by - o.ay, D = ex * dy - ey * dx, el = Math.hypot(ex, ey), dl = Math.hypot(dx, dy), sin = Math.abs(D) / (el * dl || 1); if (sin < 0.3) continue; const t = ((q.ax - o.ax) * dy - (q.ay - o.ay) * dx) / D, u = ((q.ax - o.ax) * ey - (q.ay - o.ay) * ex) / D; if (t < 0 || t > 1 || u < -0.05 - 8 / dl || u > 1.05 + 8 / dl) continue; const s = o.s + t * o.l; if (!out.some(([v]) => Math.abs(v - s) < 5)) out.push([s, q.half / sin + 0.5]); } };
    for (const q of this.pieces(mid.ax, mid.ay, 65)) if (q.lane !== n && q.kind < 2) hit(q); for (const q of this.mains(mid.ax, mid.ay, 65)) hit(q); return out;
  }
  private lines: Kerbs | null = null; private long_: Chain[] | null = null;
  /** The main roads, each as one line for as long as it carries on. A course in `kerbs` with a number below 0 is one of these: -1 less its place here. */
  get chains(): Chain[] {
    if (this.long_) return this.long_; const all = (this.long_ = chains(this.world.meta.roads ?? [])), many = new Map<number, number>(), { from, x, y, n, half, kind } = this.streets; for (const c of all) if (c.e) for (const e of c.e) many.set(e, (many.get(e) ?? 0) + 1);
    const tips = all.flatMap((c) => (c.e ? c.e.flatMap((e, z) => (many.get(e) === 1 ? [{ c, z, x: z ? c.x[c.x.length - 1] : c.x[0], y: z ? c.y[c.y.length - 1] : c.y[0] }] : [])) : [])); if (tips.length) for (let i = 0; i < n; i++) if (kind[i] !== 2) for (let k = from[i]; k + 1 < from[i + 1]; k++) for (const t of tips) { const m = Math.max(half[i], t.c.half) + 4; if (Math.min(x[k], x[k + 1]) - m > t.x || Math.max(x[k], x[k + 1]) + m < t.x || Math.min(y[k], y[k + 1]) - m > t.y || Math.max(y[k], y[k + 1]) + m < t.y || near({ ax: x[k], ay: y[k], bx: x[k + 1], by: y[k + 1] }, t.x, t.y) > m) continue; (t.c.tip ??= [0, 0])[t.z] = Math.max(t.c.tip[t.z], half[i]); }
    return all;
  }
  /** Where every kerb runs, junctions and all. */
  get kerbs(): Kerbs {
    if (this.lines) return this.lines; const { from, x, y, s, n, half, kind } = this.streets, w = this.world, roads = w.meta.roads ?? [], small: Track[] = [], mains: Track[] = [], out: Course[] = [], all = this.chains, ends = mainEnds(all);
    for (let i = 0; i < n; i++) { if (kind[i] === 2 || from[i + 1] - from[i] < 2) continue; const p: number[] = []; for (let k = from[i]; k < from[i + 1]; k++) p.push(x[k], y[k]); small.push({ id: i, half: half[i], p, s: [...s.subarray(from[i], from[i + 1])] }); }
    // Main roads count where they lie on the ground. A bridge or a ramp up to one is not in anybody's way.
    const flat = (c: Chain, k: number) => [0, 0.5, 1].every((t) => Math.abs(c.h![k] + (c.h![k + 1] - c.h![k]) * t - w.height(c.x[k] + (c.x[k + 1] - c.x[k]) * t, c.y[k] + (c.y[k + 1] - c.y[k]) * t)) < 1.7);
    all.forEach((c, i) => { const m = c.x.length; for (let k = 0; k + 1 < m; k++) { if (!flat(c, k)) continue; let e = k + 1; while (e + 1 < m && flat(c, e)) e++; const q = mainCourse(c, i, ends[i], k, e); out.push(q); k = e - 1; } });
    roads.forEach((r, i) => { if (r.own || r.gate !== undefined || !r.h) return; const S = [0]; for (let k = 2; k < r.p.length; k += 2) S.push(S[S.length - 1] + Math.hypot(r.p[k] - r.p[k - 2], r.p[k + 1] - r.p[k - 1])); mains.push({ id: -1 - i, half: r.half, p: r.p, s: S }); });
    const level = (road: number, at: number, X: number, Y: number) => { const r = roads[road]; let k = 0, a = 0, l = 0; for (; k + 2 < r.h!.length; k++) { l = Math.hypot(r.p[2 * k + 2] - r.p[2 * k], r.p[2 * k + 3] - r.p[2 * k + 1]); if (a + l >= at) break; a += l; } l = Math.hypot(r.p[2 * k + 2] - r.p[2 * k], r.p[2 * k + 3] - r.p[2 * k + 1]); const t = Math.max(0, Math.min(1, (at - a) / (l || 1))); return joinsDeck(r, k, t, w.height(X, Y), w.height(r.p[2 * k] + (r.p[2 * k + 2] - r.p[2 * k]) * t, r.p[2 * k + 1] + (r.p[2 * k + 3] - r.p[2 * k + 1]) * t)); };
    streetEnds(small, mains, level).forEach(({ p, s0, ends: e }, q) => { const i = small[q].id; out.push({ id: i, half: half[i], pave: kind[i] === 1 ? PAVED : EDGE, round: kind[i] === 1 ? 4 : 3, x: p.filter((_, k) => !(k & 1)), y: p.filter((_, k) => k & 1), s0, ends: e }); });
    return (this.lines = new Kerbs(out));
  }
  private gaps_: { all: Span[]; median: Span[] }[] | null = null;
  /** For each of `chains`: where small streets come out on it, and where that opens its planted middle. */
  get openings(): { all: Span[]; median: Span[] }[] {
    if (this.gaps_) return this.gaps_; const all = this.chains, where = new Map<number, { c: number; s: number; back: boolean }>(), out = all.map((): { all: Span[]; median: Span[] } => ({ all: [], median: [] })), roads = this.world.meta.roads ?? []; all.forEach((c, i) => c.parts.forEach((q) => where.set(q.road, { c: i, s: q.s, back: q.back })));
    for (let n = 0; n < this.streets.n; n++) for (const e of [0, 1] as const) { const m = this.mouth(n, e); if (!m) continue; const q = where.get(m.road)!, at = q.back ? q.s + this.length(roads[m.road].p) - m.s : q.s + m.s, w = m.w * Math.hypot(1, m.slant); out[q.c].all.push([at - w - 6, at + w + 6]); if (m.out > 7.3) out[q.c].median.push([at - w - 2.5, at + w + 2.5]); }
    // Two openings with hardly any grass between them are one.
    const merge = (l: Span[], least: number) => { l.sort((a, b) => a[0] - b[0]); const o: Span[] = []; for (const q of l) { const z = o[o.length - 1]; if (z && q[0] - z[1] < least) z[1] = Math.max(z[1], q[1]); else o.push([...q]); } return o; }; for (const q of out) { q.all = merge(q.all, 16); q.median = merge(q.median, 13); } return (this.gaps_ = out);
  }
  private length(p: readonly number[]) { let l = 0; for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return l; }
  /** The streets of one patch that can be laid as plain ribbons. What lies between them is in `kerbs`. */
  strips(i: number, j: number): Strip[] {
    const p = this.patch(i, j); if (!p) return []; if (p.strips) return p.strips; const out: Strip[] = [], runs = this.runs.get(cellOf(i, j)) ?? [];
    for (let q = 0; q < runs.length; q += 2) {
      const n = runs[q], kind = this.streets.kind[n], half = this.streets.half[n], L = this.long(n), a = runs[q + 1] * RUN, b = Math.min(L, a + RUN), from = a > 0 ? a : -1e9, to = b >= L ? 1e9 : b; if (kind === 2) { this.path(n, a, b, out); continue; }
      for (const r of this.kerbs.runs(n)) {
        const pave = r.c.pave, part = ([u, v]: Span): Span | null => { const s = Math.max(u, from), e = Math.min(v, to); return e - s > 0.05 ? [s, e] : null; }, S = r.side && part(r.side), T = part(r.lane); if (S) out.push({ half, pave, kind, walk: true, stop: 0, rows: this.kerbs.rows(r.c, ...S, [(r.lane[0] + r.lane[1]) / 2, r.lane[0] + 40, r.lane[1] - 40]).map((v) => ({ ...v, j: Math.min(40, v.s - r.lane[0], r.lane[1] - v.s) })) }); if (!T) continue;
        // The paint counts from where the street has a kerb on both sides again, and at a main road past the shape of the junction, which can lie a little higher there. Halfway along it starts to count from the other end.
        const [u0, v0] = r.lane, most = Math.max(0, Math.min(16, (v0 - u0) / 2 - 1)), room = kind === 1 ? 3 : 0, bare = !r.side && v0 - u0 < 40 /* a short piece of a wider mouth: no paint at all */, u = r.meet[0] && !bare && T[0] < u0 + 41 ? Math.max(u0 + this.kerbs.mouth(r.c, u0, 1, most, room), (r.main[0] && r.side?.[0]) || u0) : u0, v = r.meet[1] && !bare && T[1] > v0 - 41 ? Math.min(v0 - this.kerbs.mouth(r.c, v0, -1, most, room), (r.main[1] && r.side?.[1]) || v0) : v0, near_ = (s: number) => bare ? 0 : Math.max(0, Math.min(40, r.meet[0] ? s - u : 40, r.meet[1] ? v - s : 40)), mid = r.meet[0] && r.meet[1] ? (Number.isFinite(u + v) ? (u + v) / 2 : (u0 + v0) / 2) : r.meet[0] ? Math.min(v0, Math.min(u, u0) + 53) : r.meet[1] ? Math.max(u0, Math.max(v, v0) - 53) : u0;
        for (const [z, half_] of [[-1, [T[0], Math.min(T[1], mid)]], [1, [Math.max(T[0], mid), T[1]]]] as const) if (half_[1] - half_[0] > 0.02) { const own = z < 0 ? 0 : 1, stops = own ? [v - 40, v] : [u, u + 40]; out.push({ half, pave, kind, walk: false, stop: kind === 1 && r.meet[own] && r.main[own] ? z : 0 /* a street with no other paint has none here either */, rows: this.kerbs.rows(r.c, half_[0], half_[1], stops).map((q) => ({ ...q, j: near_(q.s) })) }); }
      }
    } return (p.strips = out);
  }
  /** A footpath, as far as the pavement of any street it comes to. */
  private path(n: number, a: number, b: number, out: Strip[]) {
    const half = this.streets.half[n], L = this.long(n), off = (s: number) => { const [x, y] = this.at(n, s), H = this.kerbs.near(x, y).length; return !H || this.kerbs.edge(x, y) > this.kerbs.wide(x, y) - 0.4; }, row = (s: number): Row => { const [x, y] = this.at(n, s), [ax, ay] = this.at(n, Math.max(0, s - STEP)), [bx, by] = this.at(n, Math.min(L, s + STEP)), l = Math.hypot(bx - ax, by - ay) || 1; return { x, y, nx: (by - ay) / l, ny: -(bx - ax) / l, s, j: 40 }; };
    let rows: Row[] = [], was = false; const end = () => { if (rows.length > 1) out.push({ half, pave: 0, kind: 2, walk: false, stop: 0, rows }); rows = []; }, m = Math.ceil((b - a) / 2); for (let i = 0; i <= m; i++) { const s = a + ((b - a) * i) / m, ok = off(s); if (ok && (!was || i % 5 === 0 || i === m)) rows.push(row(s)); if (!ok && was) { rows.push(row(s)); end(); } was = ok; } end();
  }
  /** What stands in the streets of one patch. */
  things(i: number, j: number): Thing[] {
    const p = this.patch(i, j), more = this.extra.get(cellOf(i, j)) ?? []; if (!p) return more; if (p.things) return p.things; const out: Thing[] = [...more], runs = this.runs.get(cellOf(i, j)) ?? [];
    // Nothing grows between a find and whoever stands in front of it.
    const views = findsOf(this.world.meta.id).map((f) => [f.x, f.y, Math.sin(f.a), Math.cos(f.a), ROOM[f.kind] + 10] as const);
    for (let q = 0; q < runs.length; q += 2) {
      const n = runs[q], kind = this.streets.kind[n], half = this.streets.half[n], s0 = runs[q + 1] * RUN, L = this.long(n), s1 = Math.min(L, s0 + RUN), town = kind === 1, X = kind === 2 ? [] : this.crossings(n, s0, s1); if (L < 40) continue;
      const put = (k: ThingKind, s: number, side: number, out_: number, look: number, turn = 0, clear = 4) => {
        if (s < s0 || s >= s1 || s < 5 || s > L - 5 || X.some(([c, w]) => Math.abs(s - c) < w + clear)) return; const [x, y] = this.at(n, s), [bx, by] = this.at(n, Math.min(L, s + 2)), [ax, ay] = this.at(n, Math.max(0, s - 2)), l = Math.hypot(bx - ax, by - ay) || 1, tx = (bx - ax) / l, ty = (by - ay) / l, X0 = x + ty * side * out_, Y0 = y - tx * side * out_, [r, h] = SIZE[k];
        if (k === 'car') { if (this.kerb(X0 + ty * side * (half - out_ + 0.4), Y0 - tx * side * (half - out_ + 0.4), 3) < 0 || this.housed(X0, Y0, 1.2) || this.world.height(X0, Y0) < 0.8) return; } else if (this.kerb(X0, Y0, 3) < 0.25 || this.housed(X0, Y0, Math.min(r, 0.8)) || this.world.height(X0, Y0) < 0.8) return;
        if (k === 'tree' && views.some(([x, y, s, c, r]) => { const f = (X0 - x) * s + (Y0 - y) * c; return f > 0 && f < r && Math.abs((X0 - x) * c - (Y0 - y) * s) < r * 0.45; })) return;
        if (out.some((o) => Math.abs(o.x - X0) < 6 && Math.abs(o.y - Y0) < 6 && Math.hypot(o.x - X0, o.y - Y0) < (o.kind === 'car' && k === 'car' ? 5.6 : k === 'car' || o.kind === 'car' ? 0.9 : o.r + r + 0.3))) return;
        // Faces the road, unless turned.
        out.push({ kind: k, x: X0, y: Y0, z: this.world.height(X0, Y0), a: Math.atan2(-ty * side, tx * side) + turn, r, h, look, solid: false });
      };
      const each = (gap: number, f: (s: number, m: number) => void) => { for (let m = Math.ceil(s0 / gap); m * gap < s1; m++) f(m * gap, m); };
      if (kind === 2) { each(44, (s, m) => { put('lamp', s, 1, half + 0.6, chance(n, m, 1)); if (chance(n, m, 2) < 0.6) put('bench', s + 14, m % 2 ? 1 : -1, half + 0.9, chance(n, m, 3)); }); continue; }
      each(town ? 32 : 48, (s, m) => put('lamp', s + 6, m % 2 ? 1 : -1, half + 0.45, chance(n, m, 1)));
      if (town) {
        each(16, (s, m) => { for (const side of [1, -1]) { const c = chance(n, m, side + 11); if (c < 0.5) put('tree', s, side, half + 0.8, chance(n, m, side + 21)); } });
        each(11, (s, m) => { for (const side of [1, -1]) { const c = chance(n, m, side + 31), look = chance(n, m, side + 41); if (c < 0.10) put('bin', s + 3, side, half + 0.55, look); else if (c < 0.17) put('hydrant', s + 3, side, half + 0.45, look); else if (c < 0.25) put('bench', s + 3, side, half + 0.75, look, Math.PI); else if (c < 0.30) put('post', s + 3, side, half + 0.5, look); else if (c < 0.325) put('stand', s + 3, side, half + 1.5, look, Math.PI); else if (c < 0.345) put('cart', s + 3, side, half + 1.3, look, Math.PI); else if (c < 0.36) put('shelter', s + 3, side, half + 1.4, look, 0, 14); } });
      } else each(23, (s, m) => { const c = chance(n, m, 51); if (c < 0.3) put('post', s, m % 2 ? 1 : -1, half + 0.6, chance(n, m, 52)); else if (c < 0.42) put('hydrant', s, 1, half + 0.5, 0.2); else if (c < 0.6) put('bin', s, -1, half + 0.6, chance(n, m, 53)); });
      // Parked along the kerb, on both sides where the street is wide enough to leave room to pass.
      if (half >= 4.5) each(6.6, (s, m) => { for (const side of half >= 6 ? [1, -1] : [kerbside(n)]) { const busy = town ? 0.25 + 0.55 * chance(n, Math.floor(m / 9), side + 61) : 0.16; if (chance(n, m, side + 71) < busy) put('car', s, side, half - 1.2, chance(n, m, side + 81), Math.PI / 2, 9); } });
    } return (p.things = out);
  }
  /** The shop fronts of one patch: ground floors that look out on a street in town. */
  shops(i: number, j: number): Shop[] {
    const p = this.patch(i, j); if (!p) return []; if (p.shops) return p.shops; const out: Shop[] = [];
    for (const h of this.houses.get(cellOf(i, j)) ?? []) {
      if (h.h < 6.5 || chance(h.id, 5) > (h.h > 14 ? 0.72 : 0.6)) continue; let any = false; for (const q of this.pieces(h.x, h.y, h.r + 12)) if (q.kind === 1 && near(q, h.x, h.y) < h.r + 14) { any = true; break; } if (!any) continue;
      for (let k = 0; k < h.p.length; k += 2) {
        const e = (k + 2) % h.p.length, dx = h.p[e] - h.p[k], dy = h.p[e + 1] - h.p[k + 1], l = Math.hypot(dx, dy); if (l < 5) continue; const ux = dx / l, uy = dy / l, ox = uy, oy = -ux, m = Math.max(1, Math.round((l - 1) / 8)), w = (l - 1) / m;
        for (let t = 0; t < m; t++) {
          if (chance(h.id, k * 16 + t, 9) < 0.12) continue; const d = 0.5 + (t + 0.5) * w, x = h.p[k] + ux * d, y = h.p[k + 1] + uy * d; let good = false; for (const q of this.pieces(x + ox * 6, y + oy * 6, 10)) { const g = near(q, x, y) - q.half; if (q.kind === 1 && g > 0.8 && g < 6.5) { const qx = q.bx - q.ax, qy = q.by - q.ay; if (Math.abs(qx * ox + qy * oy) / (Math.hypot(qx, qy) || 1) < 0.45 && ((q.ax + q.bx) / 2 - x) * ox + ((q.ay + q.by) / 2 - y) * oy > 0) { good = true; break; } } }
          if (!good || this.housed(x + ox * 1.3, y + oy * 1.3)) continue; out.push({ x, y, z: this.world.height(x + ox, y + oy), a: Math.atan2(ox, oy), w: w - 0.5, name: Math.floor(chance(h.id, k * 16 + t, 10) * NAMES.length), look: chance(h.id, k * 16 + t, 12) });
        }
      }
    } return (p.shops = out);
  }
  /** Everything standing in the streets within `r` of a spot. */
  around(x: number, y: number, r: number): Thing[] { const out: Thing[] = []; for (let i = Math.floor((x - r - RUN) / PATCH); i <= Math.floor((x + r + RUN) / PATCH); i++) for (let j = Math.floor((y - r - RUN) / PATCH); j <= Math.floor((y + r + RUN) / PATCH); j++) for (const t of this.things(i, j)) if (Math.hypot(t.x - x, t.y - y) < r) out.push(t); return out; }
}
