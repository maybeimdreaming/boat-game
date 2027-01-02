// What lies between a wall and the pavement, and along the street itself: a path to the door, something low along the front of the lot,
// bushes at the foot of the walls, poles and the wires between them, stop signs at the corners, and planting on lots where nobody built.
// All of it is made of the same boxes as trim.ts, and of hedges.ts. None of it is solid: it is for the eye, like the grass.
import { PATCH, chance } from '../../sim/city.ts';
import type { City } from '../../sim/city.ts';
import type { World } from '../../sim/world.ts';
import { Pieces, STUFF } from './pieces.ts';
import type { RGB, Wall } from './pieces.ts';
import type { Work } from '../chores.ts';

/** The manner of building of each map. */
export type Manner = 'metro' | 'deco' | 'timber' | 'mill';
export const manner = (id: string, warm: boolean): Manner => (warm ? 'deco' : id === 'foghorn' ? 'timber' : id === 'great-leaks' ? 'mill' : 'metro');
/** What a garden needs to know of the map: the ground as it is drawn, how far a spot is behind the pavement (less than 0 on it), and whether a building stands there. */
export interface Ground { /** Whether a lot of lots.ts is laid out within `r` metres. */ taken?(x: number, y: number, r: number): boolean; z(x: number, y: number): number; /** Metres behind the pavement of the nearest street. */ lot(x: number, y: number): number; shut(x: number, y: number): boolean }
/** Numbers to a plant: its kind (0 a bush, 1 a length of hedge, 2 a tree), x, y, z, its turn, its size three ways, its colour. */
export const PLANT = 11;

const S = STUFF, mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
export const LEAF: Record<Manner, RGB[]> = {
  metro: [[0.050, 0.075, 0.026], [0.060, 0.085, 0.022], [0.038, 0.066, 0.030]], deco: [[0.066, 0.105, 0.026], [0.050, 0.092, 0.030], [0.082, 0.112, 0.022]],
  timber: [[0.046, 0.066, 0.034], [0.055, 0.074, 0.030], [0.060, 0.070, 0.042]], mill: [[0.060, 0.082, 0.024], [0.074, 0.084, 0.024], [0.048, 0.072, 0.028]],
};
/** Bushes in flower, or turning. */
export const BLOOM: Record<Manner, RGB[]> = { metro: [[0.17, 0.045, 0.040]], deco: [[0.155, 0.032, 0.070], [0.175, 0.070, 0.032], [0.205, 0.078, 0.056]], timber: [[0.115, 0.095, 0.185]], mill: [[0.21, 0.095, 0.024], [0.19, 0.045, 0.024]] };
const CONCRETE: RGB = [0.40, 0.385, 0.355], IRON: RGB = [0.030, 0.033, 0.034], WHITE: RGB = [0.78, 0.77, 0.73], CEDAR: RGB = [0.27, 0.19, 0.13], BRICK: RGB = [0.27, 0.125, 0.09], STUCCO: RGB = [0.80, 0.77, 0.69], POLE: RGB = [0.15, 0.115, 0.085], GALV: RGB = [0.34, 0.35, 0.35];
export const planted = (P: Pieces, kind: 0 | 1 | 2, x: number, y: number, z: number, a: number, sx: number, sy: number, sz: number, c: RGB) => { P.plants.push(kind, x, y, z, a, sx, sy, sz, c[0], c[1], c[2]); };

/** A run from one spot on the ground to another: as high as `h` above it from `up`, `thick` across. */
function run(P: Pieces, seen: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, up: number, h: number, thick: number, col: RGB, stuff: number) {
  const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1; P.raw(seen, (ax + bx) / 2, (az + bz) / 2 + up + h / 2, -(ay + by) / 2, [dx, bz - az, -dy], [0, h, 0], [(dy / l) * thick, 0, (dx / l) * thick], col, stuff);
}
/** A box standing at a spot, turned so that `t` is its long side. */
function stand(P: Pieces, seen: number, x: number, y: number, z0: number, z1: number, tx: number, ty: number, l: number, d: number, col: RGB, stuff: number) { P.raw(seen, x, (z0 + z1) / 2, -y, [tx * l, 0, -ty * l], [0, z1 - z0, 0], [ty * d, 0, tx * d], col, stuff); }

/** Along the front of a lot from one corner to the next. `style` 0 to 1 picks what it is; false if the lot is left open. */
function border(P: Pieces, how: Manner, style: number, ax: number, ay: number, bx: number, by: number, g: Ground, seed: number, k: number): boolean {
  const l = Math.hypot(bx - ax, by - ay), az = g.z(ax, ay), bz = g.z(bx, by); if (l < 0.4 || Math.abs(az - bz) > l * 0.5) return true; const tx = (bx - ax) / l, ty = (by - ay) / l, r = (n: number) => chance(seed, k, n), at = (u: number) => [ax + (bx - ax) * u, ay + (by - ay) * u, az + (bz - az) * u] as const;
  const hedge = (h: number) => { const [x, y, z] = at(0.5); planted(P, 1, x, y, Math.min(z, az, bz) - 0.04, Math.atan2(ty, tx), (l / 3) * 1.03, h * (0.94 + 0.12 * r(1)), 0.95 + 0.1 * r(2), LEAF[how][Math.floor(chance(seed, 7) * 3)]); };
  const wall = (h: number, d: number, col: RGB, cap: RGB) => { run(P, 1, ax, ay, az, bx, by, bz, -0.4, h + 0.4, d, col, S.stone); run(P, 1, ax, ay, az, bx, by, bz, h, 0.08, d + 0.10, cap, S.stone); };
  const rails = (h: number, gap: number, w: number, d: number, col: RGB, stuff: number, top: number) => { const n = Math.max(2, Math.round(l / gap)); for (let i = 0; i < n; i++) { const [x, y, z] = at((i + 0.5) / n); stand(P, 0, x, y, z + 0.07, z + h + top * (i % 2), tx, ty, w, d, col, stuff); } run(P, 1, ax, ay, az, bx, by, bz, h * 0.80, 0.07, 0.045, col, stuff); run(P, 1, ax, ay, az, bx, by, bz, 0.18, 0.07, 0.045, col, stuff); stand(P, 1, ax, ay, az - 0.4, az + h + 0.14, tx, ty, 0.10, 0.10, col, stuff); };
  if (how === 'deco') { if (style < 0.34) { wall(0.62, 0.20, STUCCO, WHITE); stand(P, 1, ax, ay, az - 0.4, az + 0.92, tx, ty, 0.34, 0.34, STUCCO, S.stone); stand(P, 1, ax, ay, az + 0.92, az + 1.0, tx, ty, 0.44, 0.44, WHITE, S.stone); } else if (style < 0.72) hedge(0.92); else return false; }
  else if (how === 'timber') { if (style < 0.34) rails(0.92, 0.17, 0.095, 0.022, WHITE, S.stone, 0); else if (style < 0.62) { rails(1.05, 0.155, 0.125, 0.022, CEDAR, S.wood, 0); } else if (style < 0.84) hedge(1.05); else return false; }
  else if (how === 'mill') { if (style < 0.26) rails(0.95, 0.19, 0.10, 0.022, WHITE, S.stone, 0); else if (style < 0.48) wall(0.55, 0.24, BRICK, CONCRETE); else if (style < 0.72) hedge(0.86); else return false; }
  else { if (style < 0.46) { wall(0.24, 0.22, CONCRETE, mul(CONCRETE, 1.08)); rails(1.16, 0.165, 0.022, 0.022, IRON, S.iron, 0.06); } else if (style < 0.72) hedge(0.90); else return false; }
  return true;
}

/** Round one wall of a house, from `a` to `e` along it, with its way in at `door` (or NaN): planting against it and, if it looks out on a street across a lot, a path and a border. */
export function garden(P: Pieces, w: Wall, a: number, e: number, door: number, foot: number, how: Manner, g: Ground, seed: number, leafy: number) {
  const on = (u: number, d: number) => [w.x + w.tx * u + w.nx * d, w.y + w.ty * u + w.ny * d] as const, r = (k: number, n: number) => chance(seed, k, n);
  // How far the lot reaches out from the wall here, or 0 if it has none.
  const deep = (u: number) => { for (let d = 1; d <= 17; d += 0.5) { const [x, y] = on(u, d); if (d > 1.5 && g.shut(x, y)) return 0; if (g.lot(x, y) < 0.30) return d < 2 ? 0 : d - 0.1; } return 0; };
  // ---- at the foot of the wall ----
  if (r(0, 1) < leafy) for (let u = a + 0.7, k = 0; u < e - 0.6; k++) {
    const big = r(k, 11), s = 0.7 + 0.75 * big * big + 0.25 * r(k, 12), step = s * (0.72 + 0.3 * r(k, 13)); u += step * 0.5; if (!Number.isNaN(door) && Math.abs(u - door) < 0.75 + s * 0.55) { u = Math.max(u, door + 0.8); u += step * 0.5; continue; }
    const [x, y] = on(u, 0.28 + s * 0.42); u += step * 0.5; if (r(k, 14) < 0.13 || g.lot(x, y) < s * 0.5 + 0.15 || g.shut(x, y)) continue; const z = g.z(x, y); if (Math.abs(z - foot) > 1.4) continue;
    const l = BLOOM[how], flower = r(k, 15) < (how === 'deco' ? 0.24 : 0.12); planted(P, 0, x, y, z - 0.05, r(k, 16) * 6.28, s * (0.95 + 0.2 * r(k, 17)), s * (0.72 + 0.55 * r(k, 18)), s, flower ? l[Math.floor(r(k, 19) * l.length)] : mul(LEAF[how][Math.floor(r(k, 20) * 3)], 0.85 + 0.35 * r(k, 21)));
  }
  // ---- out to the pavement ----
  const mid = Number.isNaN(door) ? (a + e) / 2 : door, D = deep(mid); if (!D) return;
  if (!Number.isNaN(door)) { const n = Math.max(1, Math.round((D - 1.1) / 1.2)), s = (D + 0.5 - 1.1) / n; if (D > 1.6) for (let i = 0; i < n; i++) { const [ax, ay] = on(door, 1.1 + i * s + 0.015), [bx, by] = on(door, 1.1 + (i + 1) * s - 0.015); run(P, 1, ax, ay, g.z(ax, ay), bx, by, g.z(bx, by), -0.22, 0.27, 1.15, mul(CONCRETE, 0.92 + 0.16 * r(i, 31)), S.stone); } }
  if (D < 2.3) return; const style = r(0, 2), gate = Number.isNaN(door) ? -99 : door, from = a - 0.2, to = e + 0.2, n = Math.max(1, Math.round((to - from) / 3)), cuts = [from]; for (let i = 1; i < n; i++) cuts.push(from + ((to - from) * i) / n); cuts.push(to);
  // The gateway is cut out of whatever runs across the path.
  const parts: [number, number][] = []; for (let i = 0; i < n; i++) { const p = cuts[i], q = cuts[i + 1]; if (q < gate - 0.75 || p > gate + 0.75) parts.push([p, q]); else { if (gate - 0.75 - p > 0.5) parts.push([p, gate - 0.75]); if (q - gate - 0.75 > 0.5) parts.push([gate + 0.75, q]); } }
  parts.forEach(([p, q], i) => { const dp = deep(p), dq = deep(q); if (!dp || !dq || Math.abs(dp - dq) > (q - p) * 0.8) return; const s = how === 'deco' || style > 0.5 ? 0.45 : 0.1, [ax, ay] = on(p, dp - s), [bx, by] = on(q, dq - s); border(P, how, style, ax, ay, bx, by, g, seed, i); });
  // A letter box by the gate.
  if (gate > 0 && how !== 'metro' && r(0, 3) < 0.7) { const d = deep(gate + 1.05), [x, y] = on(gate + 1.05, d - 0.1); if (d) { const z = g.z(x, y); stand(P, 0, x, y, z - 0.2, z + 1.02, w.tx, w.ty, 0.09, 0.09, how === 'deco' ? WHITE : CEDAR, S.wood); stand(P, 0, x, y, z + 1.02, z + 1.24, w.tx, w.ty, 0.19, 0.48, r(0, 4) < 0.5 ? IRON : [0.50, 0.50, 0.48], S.tin); stand(P, 0, x + w.tx * 0.11, y + w.ty * 0.11, z + 1.14, z + 1.34, w.tx, w.ty, 0.015, 0.05, [0.45, 0.03, 0.025], S.iron); } }
}

// The letters of the sign, as strokes on a grid of 4 by 6: left, bottom, width, height.
const LETTERS: readonly (readonly (readonly [number, number, number, number])[])[] = [[[0, 0, 4, 1], [3, 0, 1, 3.5], [0, 2.5, 4, 1], [0, 2.5, 1, 3.5], [0, 5, 4, 1]], [[1.5, 0, 1, 6], [0, 5, 4, 1]], [[0, 0, 1, 6], [3, 0, 1, 6], [0, 0, 4, 1], [0, 5, 4, 1]], [[0, 0, 1, 6], [0, 5, 4, 1], [0, 2.2, 4, 1], [3, 2.2, 1, 3.8]]];
/** A stop sign that faces `n`. */
function stop(P: Pieces, x: number, y: number, z: number, nx: number, ny: number) {
  const tx = ny, ty = -nx, c = z + 2.25, at = (d: number) => [x + nx * d, y + ny * d] as const, plate = (half: number, d: number, col: RGB, seen: number) => { const [X, Y] = at(d); for (let i = 0; i < 4; i++) { const q = (i * Math.PI) / 4, C = Math.cos(q), s = Math.sin(q), L = half * 2, H = half * 0.828; P.raw(seen, X, c, -Y, [tx * C * L, s * L, -ty * C * L], [-tx * s * H, C * H, ty * s * H], [nx * 0.008, 0, -ny * 0.008], col, S.iron); } };
  stand(P, 1, x, y, z - 0.3, z + 2.62, tx, ty, 0.055, 0.055, GALV, S.iron); plate(0.375, 0.040, WHITE, 1); plate(0.345, 0.046, [0.44, 0.018, 0.022], 1); plate(0.37, 0.034, GALV, 1);
  const k = 0.040, [X, Y] = at(0.054); LETTERS.forEach((l, i) => { for (const [u, v, a, b] of l) { const o = (i - 1.5) * 0.165 + (u + a / 2 - 2) * k * 0.82, h = (v + b / 2 - 3) * k; P.raw(0, X + tx * o, c + h, -(Y + ty * o), [tx * a * k * 0.82, 0, -ty * a * k * 0.82], [0, b * k, 0], [nx * 0.006, 0, -ny * 0.006], WHITE, S.stone); } });
}
/** A pole. Returns where its wires hang: three on the arm, one below. */
function pole(P: Pieces, x: number, y: number, z: number, tx: number, ty: number, seed: number): [number, number, number][] {
  const nx = ty, ny = -tx, h = 9.1 + 0.7 * chance(seed, 1), c = Math.SQRT1_2; for (const [u, v, d] of [[tx, ty, 0.235], [(tx + nx) * c, (ty + ny) * c, 0.235]] as const) stand(P, 2, x, y, z - 0.6, z + h, u, v, d, d, POLE, S.wood);
  const arm = z + h - 0.55, out: [number, number, number][] = []; stand(P, 2, x + tx * 0.16, y + ty * 0.16, arm, arm + 0.12, nx, ny, 2.4, 0.10, mul(POLE, 1.1), S.wood);
  for (const k of [-1.08, -0.42, 1.08]) { stand(P, 0, x + tx * 0.16 + nx * k, y + ty * 0.16 + ny * k, arm + 0.12, arm + 0.30, nx, ny, 0.09, 0.09, [0.20, 0.10, 0.06], S.glass); out.push([x + tx * 0.16 + nx * k, y + ty * 0.16 + ny * k, arm + 0.30]); } out.push([x + nx * 0.16, y + ny * 0.16, z + h - 2.5], [x + nx * 0.16, y + ny * 0.16, z + h - 2.9]);
  if (chance(seed, 2) < 0.4) { const X = x + nx * 0.42, Y = y + ny * 0.42; for (const [u, v] of [[tx, ty], [(tx + nx) * c, (ty + ny) * c]] as const) stand(P, 1, X, Y, z + h - 2.15, z + h - 1.25, u, v, 0.46, 0.46, GALV, S.iron); }
  stand(P, 0, x + nx * 0.13, y + ny * 0.13, z, z + 3.2, tx, ty, 0.06, 0.05, GALV, S.iron); return out;
}
const WIRE: RGB = [0.018, 0.018, 0.019];
function wire(P: Pieces, a: readonly [number, number, number], b: readonly [number, number, number], thick: number) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), sag = 0.30 + L * 0.011, n = L > 14 ? 7 : 4, at = (t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 4 * sag * t * (1 - t)] as const; for (let i = 0; i < n; i++) { const p = at(i / n), q = at((i + 1) / n); run(P, 2, p[0], p[1], p[2], q[0], q[1], q[2], -thick / 2, thick, thick, WIRE, S.iron); } }

/** Metres from one pole to the next. */
const SPAN = 36;
/** What stands along the streets of one patch. Poles and signs belong to the patch they stand in, and a wire to its first pole. */
export function* waysiding(P: Pieces, w: World, city: City, i: number, j: number, how: Manner, g: Ground): Work<void> {
  const { kind, half } = city.streets, here = (x: number, y: number) => Math.floor(x / PATCH) === i && Math.floor(y / PATCH) === j, seen = new Set<number>(), K = city.kerbs;
  for (const q of city.pieces((i + 0.5) * PATCH, (j + 0.5) * PATCH, PATCH * 0.5)) if (q.kind !== 2 && q.lane >= 0) seen.add(q.lane);
  for (const n of seen) {
    yield;
    const L = city.long(n), [s0, s1] = city.walk(n), town = kind[n] === 1, spot = (s: number, side: number, past: number) => { const [x, y] = city.at(n, s), [ax, ay] = city.at(n, Math.max(0, s - 2)), [bx, by] = city.at(n, Math.min(L, s + 2)), l = Math.hypot(bx - ax, by - ay) || 1, tx = (bx - ax) / l, ty = (by - ay) / l, d = half[n] + past; return { x: x + ty * side * d, y: y - tx * side * d, tx, ty }; };
    // ---- wires overhead, except in the middle of the big city, where they run underground ----
    if (!(town && how === 'metro') && s1 - s0 > SPAN * 1.2 && chance(n, 401) < (town ? 0.45 : 0.8)) {
      const side = chance(n, 402) < 0.5 ? 1 : -1, count = Math.floor((s1 - s0 - 4) / SPAN), gap = (s1 - s0 - 4) / count, stands = (m: number) => { if (m < 0 || m > count) return null; const p = spot(s0 + 2 + m * gap, side, 0), pave = K.wide(p.x + p.ty * side * 0.8, p.y - p.tx * side * 0.8), o = Math.max(0.5, pave - 0.28), x = p.x + p.ty * side * o, y = p.y - p.tx * side * o; return K.edge(x, y) < 0.35 || city.housed(x, y, 0.5) || w.height(x, y) < 0.8 || w.structDist(x, y, 6) < 3 ? null : { x, y, tx: p.tx, ty: p.ty, z: g.z(x, y) }; };
      for (let m = 0; m <= count; m++) { const a = stands(m); if (!a || !here(a.x, a.y)) continue; const from = pole(P, a.x, a.y, a.z, a.tx, a.ty, n * 64 + m), b = stands(m + 1); if (!b) continue; const to = pole(P0, b.x, b.y, b.z, b.tx, b.ty, n * 64 + m + 1); P0.clear(); from.forEach((f, k) => { if (![0.25, 0.5, 0.75].some((t) => city.housed(f[0] + (to[k][0] - f[0]) * t, f[1] + (to[k][1] - f[1]) * t))) wire(P, f, to[k], k < 3 ? 0.022 : 0.045); }); }
    }
    // ---- a sign for whoever comes out of a side street ----
    for (const end of [0, 1] as const) { if (!city.mouth(n, end) && chance(n, 411 + end) < 0.45) continue; const s = end ? Math.min(L - 3, s1 - 1.2) : Math.max(3, s0 + 1.2), p = spot(s, end ? 1 : -1, 0.55); if (L < 30 || !here(p.x, p.y) || K.edge(p.x, p.y) < 0.25 || city.housed(p.x, p.y, 0.5) || w.height(p.x, p.y) < 0.8) continue; stop(P, p.x, p.y, g.z(p.x, p.y), end ? -p.tx : p.tx, end ? -p.ty : p.ty); }
    // ---- lots where nobody built ----
    for (let m = Math.ceil(s0 / 9); m * 9 < s1 - 3; m++) for (const side of [1, -1]) {
      if (side > 0) yield;
      const p = spot(m * 9, side, 0), pave = K.wide(p.x + p.ty * side, p.y - p.tx * side), nx = p.ty * side, ny = -p.tx * side, on = (u: number, d: number) => [p.x + p.tx * u + nx * (pave + d), p.y + p.ty * u + ny * (pave + d)] as const, r = (k: number) => chance(n * 2 + (side > 0 ? 1 : 0), m, k); if (!here(p.x, p.y)) continue;
      const clear = (x: number, y: number) => g.lot(x, y) > 0.3 && w.height(x, y) > 0.8 && !g.taken?.(x, y, 1.6) && w.structDist(x, y, 8) > 5, [cx, cy] = on(0, 7); if (!clear(cx, cy) || city.housed(cx, cy, 7) || g.taken?.(cx, cy, 1)) continue; const lot = Math.floor(m / 4), style = chance(n * 2 + (side > 0 ? 1 : 0), lot, 421);
      if (style < 0.72 && m % 4 !== 3) for (const u of [-3, 0, 3]) { const [ax, ay] = on(u - 1.5, 0.75), [bx, by] = on(u + 1.5, 0.75); if (clear(ax, ay) && clear(bx, by) && !city.housed(ax, ay, 1) && !city.housed(bx, by, 1)) border(P, how, style / 0.72, ax, ay, bx, by, g, n * 8 + lot, m * 3 + u); }
      // A tree here and there, a little way in, where its crown has room.
      if (g.taken && r(432) < 0.34) { const [x, y] = on((r(433) - 0.5) * 6, 4.5 + r(434) * 6), h = (how === 'deco' ? 7.5 : 6.5) + 3 * r(435); if (clear(x, y) && !city.housed(x, y, how === 'deco' ? 2.6 : 3.8) && !g.taken(x, y, 3)) planted(P, 2, x, y, g.z(x, y) - 0.1, r(436) * 6.28, h * (0.95 + 0.15 * r(437)), h, h, mul(LEAF[how][Math.floor(r(438) * 3)], 1 + 0.3 * r(439))); }
      const many = Math.floor(1 + r(431) * 4.5); for (let k = 0; k < many; k++) { const [x, y] = on((r(440 + k) - 0.5) * 8, 2.2 + r(450 + k) * 10), s = 0.8 + 1.5 * r(460 + k) * r(470 + k); if (!clear(x, y) || city.housed(x, y, s * 0.6)) continue; const l = BLOOM[how]; planted(P, 0, x, y, g.z(x, y) - 0.06, r(480 + k) * 6.28, s * (1 + 0.35 * r(490 + k)), s * (0.7 + 0.35 * r(500 + k)), s, r(510 + k) < 0.14 ? l[Math.floor(r(520 + k) * l.length)] : mul(LEAF[how][Math.floor(r(530 + k) * 3)], 0.8 + 0.4 * r(540 + k))); }
    }
  }
}
/** Takes the next pole along, which is only asked where its wires hang. */
const P0 = new Pieces();
