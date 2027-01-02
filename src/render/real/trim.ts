// What stands out from a wall: sills, hoods, cornices, corner posts, doors with their steps, awnings, balconies, downpipes, chimneys and
// whatever clutters a roof. The fronts themselves stay as facade.ts paints them. This works out the same storeys, bays and colours from the
// same numbers, so that every piece lands on the window it belongs to, and nothing has to be swapped when she comes close.
// It is all one box, drawn many times in one call. Behind ?look=next, on Full.
import * as THREE from 'three';
import { PATCH, chance } from '../../sim/city.ts';
import type { City, Shop } from '../../sim/city.ts';
import type { World } from '../../sim/world.ts';
import { drawing } from '../level.ts';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';
import type { CityData } from './land.ts';
import { Pieces, SEEN, STUFF } from './pieces.ts';
import type { RGB, Wall } from './pieces.ts';
import { PLANT, garden, manner, waysiding } from './yards.ts';
import type { Ground, Manner } from './yards.ts';
import { bushShape, hedgeShape } from './hedges.ts';
import { leafyMaterial } from './forest.ts';
import { boulevardTreeGeometry, climateForPlace } from './land-trees.ts';
import { layOut, lotsOf } from './lots.ts';
import type { Lots } from './lots.ts';
import { chores, whole } from '../chores.ts';
import type { Work } from '../chores.ts';

/** Most pieces in one picture. */
export const MOST = 22_000;
const FLOATS = 20; // a matrix, a colour, and what it is made of plus ten times how far off it is seen

/** What land.ts knows of the buildings it puts up: the number that sets each one's looks, the ground it stands on, and how far its roof rises to the ridge. */
export interface Seeds { look: Float32Array; base: Float32Array; rise: Float32Array }

const fract = (v: number) => v - Math.floor(v), mix = (a: number, b: number, t: number) => a + (b - a) * t, step = (e: number, v: number) => (v < e ? 0 : 1);
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const blend = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
/** Rounded off as the shader does it. */
const off = (v: number) => Math.floor(Math.fround(v) * 4096 + 0.5) / 4096;

type Steps = readonly (readonly [number, RGB])[];
const pick = (l: Steps, k: number): RGB => (l.find((q) => k < q[0]) ?? l[l.length - 1])[1];
/** `paint` and `cladding` of facade.ts, for a cool bay and for a warm coast. */
export const PAINT: readonly [Steps, Steps] = [
  [[0.20, [0.80, 0.78, 0.72]], [0.36, [0.79, 0.72, 0.57]], [0.46, [0.77, 0.61, 0.34]], [0.52, [0.42, 0.53, 0.56]], [0.59, [0.50, 0.58, 0.44]], [0.70, [0.78, 0.53, 0.40]], [0.79, [0.74, 0.62, 0.50]], [0.88, [0.46, 0.21, 0.135]], [0.94, [0.34, 0.37, 0.40]], [1, [0.60, 0.53, 0.43]]],
  [[0.36, [0.84, 0.83, 0.80]], [0.50, [0.82, 0.76, 0.62]], [0.59, [0.82, 0.60, 0.47]], [0.67, [0.55, 0.74, 0.66]], [0.75, [0.52, 0.69, 0.78]], [0.84, [0.83, 0.58, 0.57]], [0.92, [0.84, 0.72, 0.42]], [1, [0.66, 0.62, 0.58]]],
];
export const CLADDING: readonly [Steps, Steps] = [
  [[0.20, [0.24, 0.30, 0.35]], [0.42, [0.60, 0.55, 0.46]], [0.50, [0.34, 0.245, 0.185]], [0.70, [0.70, 0.68, 0.62]], [0.80, [0.22, 0.32, 0.33]], [0.92, [0.54, 0.42, 0.31]], [1, [0.36, 0.37, 0.39]]],
  [[0.46, [0.80, 0.79, 0.77]], [0.62, [0.70, 0.66, 0.58]], [0.80, [0.30, 0.42, 0.50]], [0.92, [0.42, 0.52, 0.56]], [1, [0.76, 0.62, 0.52]]],
];

/** One front as facade.ts lays it out: how high a storey and how wide a bay, where in each the window is, and its colours. */
export interface Front { id: number; k: RGB; tall: number; low: number; sty: number; bay: number; lo: readonly [number, number]; hi: readonly [number, number]; shop: boolean; wall: RGB; trim: RGB; brick: boolean; /** Bays from one pier of a tower to the next, and whether it has any. */ piers: number; curtain: number }
/** `w` is how wide the front is, or 0 for one that is measured across the map. */
export function front(look: number, H: number, w: number, warm: boolean): Front {
  const id = fract(look), k: RGB = [fract(id * 3.7), fract(id * 11.3), fract(id * 23.9)], tall = smooth(28, 60, H), low = 1 - tall, curtain = step(0.45, fract(id * 13)) * tall, ribbon = step(0.86, fract(id * 17)) * low, slim = step(0.35, fract(id * 29)) * low;
  const sty = mix(2.9 + 0.6 * k[1], 3.9, tall); let bay = mix(mix(3.1, 2, slim) + 0.9 * k[0] + ribbon * 2.2, 1.7 + 1.6 * fract(id * 7), tall); if (w > 0) bay = w / Math.max(1, Math.floor(w / bay));
  const lo = [mix(mix(0.24, 0.07, ribbon), 0.06, curtain), mix(mix(0.27, 0.34, ribbon), 0.16, curtain)] as const, hi = [mix(mix(0.76, 0.93, ribbon), 0.94, curtain), mix(mix(0.82, 0.80, ribbon), 0.95, curtain)] as const, L = warm ? 1 : 0;
  let wall = pick(PAINT[L], k[0]); const grey = 0.33 * (wall[0] + wall[1] + wall[2]); wall = blend(wall, [grey, grey, grey], 0.04 + 0.16 * k[1]); wall = blend(wall, pick(CLADDING[L], k[0]), tall * 0.94); const trim = k[1] >= 0.70 ? mul(wall, 0.52) : ([0.84, 0.82, 0.77] as const);
  wall = blend([wall[0] * 1.06, wall[1], wall[2] * 0.89], wall, tall);
  return { id, k, tall, low, sty, bay, lo, hi, shop: k[2] >= 0.45 && low > 0.5 && H >= 7, wall, trim, brick: !warm && k[0] >= 0.79 && k[0] < 0.88 && low > 0.5, piers: fract(id * 19) >= 0.25 && tall > 0.5 ? 3 + Math.floor(fract(id * 61) * 4) : 0, curtain };
}
/** A long low block is a row of houses that share walls: how wide each is. 0 if it is one building. */
export const rowOf = (look: number, H: number, w: number) => (1 - smooth(28, 60, H) <= 0.5 || (w > 0 && w < 27) ? 0 : w > 0 ? w / Math.floor(w / (9 + 9 * fract(look * 7.3)) + 0.5) : 11 + 10 * fract(look * 7.3));
export const nextDoor = (look: number, n: number) => fract(look + n * 0.3779 + 0.013 * n * n);

const IRON: RGB = [0.035, 0.038, 0.040], TIN: RGB = [0.36, 0.37, 0.37], CREAM: RGB = [0.84, 0.82, 0.77], GLASS: RGB = [0.03, 0.045, 0.05], TAR: RGB = [0.10, 0.10, 0.105];
const DOORS: RGB[] = [[0.22, 0.035, 0.03], [0.03, 0.10, 0.13], [0.05, 0.13, 0.07], [0.20, 0.10, 0.045], [0.035, 0.035, 0.04], [0.42, 0.28, 0.05]], CLOTH: RGB[] = [[0.42, 0.10, 0.09], [0.08, 0.24, 0.20], [0.10, 0.17, 0.32], [0.55, 0.33, 0.05], [0.19, 0.055, 0.085]];

export interface Building { /** Its number. */ n: number; x: number; y: number; r: number; walls: Wall[]; h: number; base: number; look: number; rise: number; /** Shorter and longer side, for a plain box. */ box: readonly [number, number] | null }

/** Everything on one building. */
export const dressUp = (...a: Parameters<typeof dressing>): Pieces => whole(dressing(...a));
/** The same in steps, a floor of a wall at a time. */
export function* dressing(b: Building, how: Manner, warm: boolean, ground: (x: number, y: number) => number, street: (x: number, y: number) => number, shut: (x: number, y: number) => boolean, shops: readonly Shop[], lot: Ground | null = null): Work<Pieces> {
  const P = new Pieces(), z = b.base, H = off(b.h), top = z + b.h, flat = b.rise <= 0, R = (k: number) => chance(b.n, 5101, k); let door = false;
  const S = STUFF; let lead = -1, near = 1e9; b.walls.forEach((w, i) => { const d = street(w.x + w.tx * w.l * 0.5 + w.nx * 1.5, w.y + w.ty * w.l * 0.5 + w.ny * 1.5); if (w.l > 3 && d < near) { near = d; lead = i; } });
  for (const [wi, w] of b.walls.entries()) {
    if (w.l < 1.6) continue; const open = (u: number) => !shut(w.x + w.tx * u + w.nx * 1.1, w.y + w.ty * u + w.ny * 1.1); if (!open(w.l * 0.5) && !open(w.l * 0.15) && !open(w.l * 0.85)) continue;
    const sw = rowOf(b.look, H, w.w), busy = shops.filter((s) => Math.abs((s.x - w.x) * w.nx + (s.y - w.y) * w.ny) < 1 && Math.abs(Math.sin(s.a) * w.nx + Math.cos(s.a) * w.ny) > 0.9).map((s) => [(s.x - w.x) * w.tx + (s.y - w.y) * w.ty, s.w / 2 + 0.35] as const), taken = (u: number) => busy.some(([c, h]) => Math.abs(u - c) < h);
    const first = sw ? Math.floor(w.at / sw + 1e-6) : 0, last = sw ? Math.ceil((w.at + w.l) / sw - 1e-6) : 1;
    for (let n = first; n < last; n++) {
      yield;
      // This house of the row, from a to e along the wall. `u(v)` turns a distance along the house into one along the wall.
      const o = sw ? n * sw : w.w > 0 ? 0 : w.at, a = Math.max(0, sw ? n * sw - w.at : 0), e = Math.min(w.l, sw ? (n + 1) * sw - w.at : w.l); if (e - a < 1.2) continue; const mid = (a + e) / 2; if (!open(mid)) continue;
      const f = front(sw ? nextDoor(b.look, n) : b.look, H, sw || w.w, warm), T = f.trim, seed = Math.floor(f.id * 9973), r = (k: number) => chance(seed, wi, k), m0 = sw || w.w > 0 ? 0 : Math.ceil(w.at / f.bay - 1e-6), count = Math.floor(((sw || (w.w > 0 ? w.l : w.at + w.l)) + 1e-3) / f.bay), at = (v: number) => (sw || w.w > 0 ? v + o - w.at : v - w.at), face = wi === lead || street(w.x + w.tx * mid + w.nx * 1.5, w.y + w.ty * mid + w.ny * 1.5) < 13, foot = ground(w.x + w.tx * mid + w.nx * 0.4, w.y + w.ty * mid + w.ny * 0.4); let way = NaN; if (sw && face) door = false;
      const paint = mul(T, 0.96), W = f.wall;
      if (f.tall < 0.5) {
        const floors = Math.floor((H - 1.2) / f.sty + (1 - f.hi[1])), y = (j: number) => z + j * f.sty, eyebrow = how === 'deco' && r(1) < 0.62, hood = how !== 'deco' && r(2) < (f.brick || how === 'mill' ? 0.8 : 0.55), fr = 0.10;
        // ---- windows ----
        for (let j = 0; j < floors; j++) {
          yield;
          const shopping = j === 0 && f.shop, y0 = y(j) + f.lo[1] * f.sty, y1 = y(j) + f.hi[1] * f.sty;
          if (shopping) { // a shop painted on the wall gets its posts, its plinth, its board and, over some, an awning
            if (busy.length) continue; for (let m = m0; m <= count; m++) { const u = at(m * f.bay); if (u < a + 0.08 || u > e - 0.08) continue; P.on(w, 1, u - 0.14, u + 0.14, foot - 0.3, y(0) + 0.80 * f.sty, 0, 0.16, paint); }
            P.on(w, 1, a, e, foot - 0.3, y(0) + 0.115 * f.sty, 0, 0.12, mul(W, 0.55)); const board = y(0) + 0.79 * f.sty, high = y(0) + 0.99 * f.sty, cloth = CLOTH[Math.floor(r(3) * CLOTH.length)];
            P.on(w, 1, a + 0.05, e - 0.05, board, high, 0, 0.14, blend(cloth, IRON, 0.45), S.wood); P.on(w, 1, a, e, high, high + 0.09, 0, 0.26, paint);
            if (face && r(4) < 0.7) for (let m = m0; m < count; m++) { if (r(20 + m) < 0.25) continue; const u0 = Math.max(a, at(m * f.bay) + 0.12), u1 = Math.min(e, at((m + 1) * f.bay) - 0.12); if (u1 - u0 < 1) continue; P.slope(w, 1, u0, u1, 0.10, board + 0.02, 1.25, board - 0.52, 0.03, cloth, S.cloth); P.on(w, 1, u0, u1, board - 0.72, board - 0.50, 1.23, 1.26, cloth, S.cloth); for (const c of [u0 + 0.03, u1 - 0.03]) P.slope(w, 0, c - 0.012, c + 0.012, 0.05, board - 0.55, 1.22, board - 0.55, 0.024, IRON, S.iron); }
            // Its door, of glass in a dark frame, and the mullions of the other bays.
            const entry = m0 + Math.floor((count - m0) / 2); if (face) for (let m = m0; m < count; m++) { const c = at((m + 0.5) * f.bay), g = Math.max(foot, y(0) + 0.02), head = y(0) + 0.76 * f.sty, dark: RGB = [0.045, 0.042, 0.040]; if (c < a + 0.6 || c > e - 0.6) continue;
              if (m === entry) { for (const s of [-1, 1]) P.on(w, 0, c + s * 0.56 - 0.035, c + s * 0.56 + 0.035, g, head, -0.02, 0.07, dark, S.iron); P.on(w, 0, c - 0.56, c + 0.56, g + 2.15, g + 2.24, -0.02, 0.07, dark, S.iron); P.on(w, 0, c - 0.53, c + 0.53, g, g + 0.26, -0.02, 0.05, dark, S.iron); P.on(w, 0, c + 0.34, c + 0.38, g + 0.85, g + 1.35, 0.04, 0.10, [0.5, 0.42, 0.25], S.iron); P.on(w, 0, c - 0.75, c + 0.75, foot - 0.3, g + 0.03, 0, 0.75, [0.42, 0.40, 0.37]); }
              else P.on(w, 0, c - 0.025, c + 0.025, y(0) + 0.12 * f.sty, head, -0.02, 0.05, dark, S.iron); }
            continue;
          }
          for (let m = m0; m < count; m++) {
            const u0 = at((m + f.lo[0]) * f.bay), u1 = at((m + f.hi[0]) * f.bay), c = (u0 + u1) / 2; if (u0 < a + 0.05 || u1 > e - 0.05 || (j === 0 && taken(c))) continue;
            // The way in, where the shader has a window.
            if (!door && j === 0 && face && foot - z < 0.9 && !busy.length && (m === Math.floor((m0 + count) / 2) || u1 > e - f.bay * 1.2)) {
              door = true; way = c; const g = Math.max(foot, z - 1.2), dh = 2.25, hw = Math.max(0.62, (u1 - u0) / 2 + fr + 0.04), up = Math.max(y1 + fr + 0.05, g + 0.2 + dh + 0.35), col = DOORS[Math.floor(r(5) * DOORS.length)], sill = g + 0.34;
              P.on(w, 1, c - hw, c + hw, g - 0.5, up, 0, 0.05, blend(W, T, 0.35)); P.on(w, 1, c - 0.50, c + 0.50, sill, sill + dh, 0.05, 0.085, col, S.wood);
              for (const s of [-1, 1]) { P.on(w, 1, c + s * 0.60 - 0.09, c + s * 0.60 + 0.09, sill - 0.3, sill + dh + 0.06, 0.05, 0.16, paint); P.on(w, 0, c + s * 0.21 - 0.15, c + s * 0.21 + 0.15, sill + 0.22, sill + 0.92, 0.085, 0.105, mul(col, 0.8), S.wood); } P.on(w, 0, c - 0.34, c + 0.34, sill + 1.12, sill + 2.02, 0.085, 0.10, GLASS, S.glass); P.on(w, 0, c + 0.36, c + 0.42, sill + 0.98, sill + 1.06, 0.085, 0.15, [0.55, 0.40, 0.14], S.iron);
              P.on(w, 1, c - 0.86, c + 0.86, sill + dh + 0.06, sill + dh + 0.24, 0.05, 0.24, paint); P.on(w, 1, c - 0.85, c + 0.85, g - 0.6, sill - 0.16, 0.05, 1.28, [0.44, 0.42, 0.39]); P.on(w, 1, c - 0.78, c + 0.78, sill - 0.16, sill, 0.05, 0.92, [0.47, 0.45, 0.42]);
              if (how === 'deco') P.on(w, 1, c - 1.25, c + 1.25, sill + dh + 0.24, sill + dh + 0.38, 0, 1.15, CREAM); else if (r(6) < 0.6) { P.slope(w, 1, c - 1.05, c + 1.05, 0.05, sill + dh + 0.72, 1.05, sill + dh + 0.32, 0.07, how === 'timber' ? [0.13, 0.115, 0.10] : [0.16, 0.17, 0.17], S.tar); for (const s of [-1, 1]) P.slope(w, 0, c + s * 0.92 - 0.035, c + s * 0.92 + 0.035, 0.08, sill + dh - 0.35, 0.92, sill + dh + 0.30, 0.07, paint, S.wood); }
              P.on(w, 0, c + 0.74, c + 0.86, sill + 1.65, sill + 1.90, 0.02, 0.15, [1, 0.80, 0.52], S.lamp); continue;
            }
            P.on(w, 0, u0 - fr * 1.9, u1 + fr * 1.9, y0 - fr - 0.13, y0 - fr + 0.01, 0, 0.13, mul(T, 1.04));
            for (const s of [u0 - fr, u1]) P.on(w, 0, s, s + fr, y0 - fr, y1 + fr, 0, 0.045, paint); P.on(w, 0, u0 - fr, u1 + fr, y1, y1 + fr, 0, 0.05, paint);
            if (hood) P.on(w, 0, u0 - fr * 1.7, u1 + fr * 1.7, y1 + fr, y1 + fr + 0.12, 0, 0.16, mul(T, 1.02));
            if (how === 'timber' && f.k[2] > 0.5 && f.lo[0] > 0.15 && !f.brick) { const sh = mul(blend(W, [0.05, 0.08, 0.09], 0.75), 0.8), sz = (u1 - u0) * 0.46; for (const q of [u0 - fr - sz, u1 + fr]) P.on(w, 0, q, q + sz, y0 - 0.04, y1 + 0.05, 0, 0.05, sh, S.cloth); }
            if (r(100 + j * 37 + m) < (warm ? 0.14 : 0.07) && j < 6) { const ac = c; P.on(w, 0, ac - 0.34, ac + 0.34, y0, y0 + 0.44, -0.1, 0.36, [0.52, 0.52, 0.49], S.tin); }
          }
          if (eyebrow && y1 + 0.2 < top - 0.9) P.on(w, 1, a + 0.12, e - 0.12, y1 + 0.13, y1 + 0.25, 0, 0.52, CREAM);
          else if (f.k[2] >= 0.6 && j > 0) P.on(w, 1, a, e, y(j) - 0.02, y(j) + 0.15, 0, 0.09, paint);
          // Balconies, where the shader has shaded the flat behind them.
          if (warm && H > 21 && fract(f.id * 53) < 0.78 && j > 0) { const run = fract(f.id * 5.7) >= 0.5; for (let m = Math.ceil(m0 / 3) * 3; m < count; m += 3) { const u0 = Math.max(a + 0.1, at((m + (run ? 0.48 : 0.02)) * f.bay)), u1 = Math.min(e - 0.1, at((m + 2.98) * f.bay)); if (u1 - u0 < 1.4) continue; const q = y(j); P.on(w, 2, u0, u1, q - 0.02, q + 0.16, 0, 1.35, CREAM); P.on(w, 1, u0, u1, q + 1.08, q + 1.13, 1.28, 1.33, [0.55, 0.57, 0.57], S.iron); P.on(w, 1, u0 + 0.04, u1 - 0.04, q + 0.24, q + 1.06, 1.295, 1.315, [0.20, 0.30, 0.31], S.glass); for (const s of [u0 + 0.03, u1 - 0.03]) P.on(w, 1, s - 0.03, s + 0.03, q + 0.16, q + 1.13, 0, 1.31, CREAM); } }
        }
        // ---- the whole front ----
        if (flat) {
          const deep = how === 'timber' ? 0.55 : how === 'mill' ? 0.34 : how === 'deco' ? 0.20 : 0.42;
          P.on(w, 2, a - 0.02, e + 0.02, top - 0.72, top - 0.44, 0, deep * 0.55, paint); P.on(w, 2, a - 0.02, e + 0.02, top - 0.44, top - 0.14, 0, deep, paint); P.on(w, 2, a - 0.02, e + 0.02, top - 0.14, top + 0.05, 0, deep + 0.10, mul(T, 1.05)); P.on(w, 2, a, e, top - 0.02, top + (how === 'deco' ? 0.75 : 0.55), -0.28, 0.02, how === 'deco' ? W : blend(W, T, 0.3)); P.on(w, 2, a - 0.02, e + 0.02, top + (how === 'deco' ? 0.75 : 0.55), top + (how === 'deco' ? 0.83 : 0.64), -0.34, 0.08, CREAM);
          if ((how === 'timber' || f.brick || (how === 'metro' && r(7) < 0.6)) && face) { const g = Math.max(2, Math.round((e - a) / 1.15)); for (let i = 0; i <= g; i++) { const u = a + 0.16 + ((e - a - 0.32) * i) / g; P.on(w, 1, u - 0.07, u + 0.07, top - 0.86, top - 0.16, 0, deep * 0.86, paint); } }
          if (how === 'deco' && face && e - a > 7) { const c = mid, fin = top + 1.7 + 0.9 * r(8); P.on(w, 2, c - 1.9, c + 1.9, top + 0.6, top + 1.25, -0.30, 0.08, W); P.on(w, 2, c - 1.1, c + 1.1, top + 1.25, top + 1.6, -0.30, 0.08, CREAM); for (const s of [-0.55, 0, 0.55]) P.on(w, 2, c + s - 0.09, c + s + 0.09, y(1) - 0.2, fin, 0.02, 0.26, s ? CREAM : mul(W, 1.06)); }
        }
        // Posts at the corners, and a pipe that brings the rain down.
        if (how !== 'deco' || r(9) < 0.5) for (const u of [a, e - 0.34]) P.on(w, 1, u, u + 0.34, foot - 0.4, flat ? top - 0.72 : top, 0, 0.075, f.brick ? mul(W, 0.9) : paint);
        if (face && r(10) < 0.7) { const u = e - 0.52; P.on(w, 1, u - 0.05, u + 0.05, foot, top - 0.6, 0.03, 0.13, mul(paint, 0.7), S.iron); for (let j = 1; j < floors; j++) P.on(w, 0, u - 0.08, u + 0.08, y(j), y(j) + 0.05, 0, 0.14, IRON, S.iron); }
        P.on(w, 1, a, e, foot - 0.6, z + 0.42, 0, 0.07, [0.36, 0.35, 0.33]);
        if (lot && !f.shop && !busy.length && H < 20) garden(P, w, a, e, way, foot, how, lot, seed * 4 + wi, face ? 0.85 : 0.6);
        // ---- a pitched roof: eaves along it, boards up the gable ----
        if (!flat && b.box) {
          if (!w.gable) { P.on(w, 2, a - (n === first ? 0.35 : 0), e + (n === last - 1 ? 0.35 : 0), top - 0.10, top + 0.06, -0.05, 0.48, paint); P.on(w, 1, a - 0.3, e + 0.3, top - 0.06, top + 0.08, 0.46, 0.60, mul(paint, 0.82), S.iron); }
          else if (n === first) { const h = w.l / 2, L = Math.hypot(h, b.rise); for (const s of [-1, 1]) { const cu = h + s * (h / 2 + 0.16), cy = top + b.rise / 2 - 0.02 - (0.16 * b.rise) / h; P.raw(2, w.x + w.tx * cu + w.nx * 0.20, cy, -(w.y + w.ty * cu + w.ny * 0.20), [(w.tx * s * h * (L + 0.5)) / L, (-b.rise * (L + 0.5)) / L, (-w.ty * s * h * (L + 0.5)) / L], [(w.tx * s * b.rise * 0.24) / L, (h * 0.24) / L, (-w.ty * s * b.rise * 0.24) / L], [w.nx * 0.42, 0, -w.ny * 0.42], paint, S.stone); } if (b.rise > 1.6) { P.on(w, 1, h - 0.42, h + 0.42, top + 0.25, top + 1.05, 0, 0.06, mul(paint, 0.55), S.cloth); } }
        }
      } else {
        // ---- a tower: its piers stand out all the way up, and the street has a base of its own ----
        const end = z + (b.box || H <= 55 || b.look <= 0.35 ? H - 2.2 : 0.715 * H), stone = f.curtain < 0.5, rib = mul(W, 1.24), base = z + 5.2;
        if (f.piers) for (let m = Math.ceil(m0 / f.piers) * f.piers; m <= count + f.piers; m += f.piers) { const u = at((m + f.piers * 0.5) * f.bay); if (u < a + 0.1 || u > e - 0.1) continue; const hw = Math.min(0.5, f.bay * (stone ? 0.26 : 0.13)); P.on(w, 2, u - hw, u + hw, base + 0.4, end, 0, stone ? 0.42 : 0.24, rib, stone ? S.stone : S.iron); }
        else for (let j = 2; j * f.sty < end - z && j < 24; j += 1) P.on(w, 2, a, e, z + j * f.sty - 0.10, z + j * f.sty + 0.22, 0, 0.16, rib, stone ? S.stone : S.iron);
        for (const u of [a, e - 0.5]) P.on(w, 2, u, u + 0.5, foot - 0.5, end, 0, 0.2, rib);
        P.on(w, 2, a - 0.05, e + 0.05, base, base + 0.42, 0, 0.5, mul(W, 1.05)); P.on(w, 2, a, e, base - 0.5, base, 0, 0.26, mul(W, 0.92));
        const bay = Math.max(3, f.bay * (f.bay < 2.4 ? 2 : 1)), g0 = Math.ceil((w.w > 0 ? 0 : w.at) / bay - 1e-6), g1 = Math.floor((w.w > 0 ? w.l : w.at + w.l) / bay + 1e-6), v = (m: number) => (w.w > 0 ? m * bay : m * bay - w.at);
        for (let m = g0; m <= g1; m++) { const u = v(m); if (u < a + 0.3 || u > e - 0.3) continue; P.on(w, 1, u - 0.36, u + 0.36, foot - 0.5, base - 0.5, 0, 0.3, mul(W, 1.02)); P.on(w, 1, u - 0.44, u + 0.44, foot - 0.5, foot + 0.5, 0, 0.36, [0.20, 0.195, 0.19]); if (face && m % 2 === 0) P.on(w, 0, u - 0.08, u + 0.08, z + 2.9, z + 3.3, 0.3, 0.46, [1, 0.80, 0.54], S.lamp); }
        if (face) for (let m = g0; m < g1; m++) { const c = v(m + 0.5); if (c < a + 1.5 || c > e - 1.5 || taken(c)) continue; const frame: RGB = [0.07, 0.065, 0.06]; P.on(w, 0, c - 0.04, c + 0.04, foot, base - 0.6, 0, 0.1, frame, S.iron); P.on(w, 1, c - bay / 2 + 0.36, c + bay / 2 - 0.36, z + 3.35, z + 3.47, 0, 0.12, frame, S.iron);
          if (!door && m >= (g0 + g1) / 2 - 1) { door = true; P.on(w, 1, c - bay * 0.55, c + bay * 0.55, z + 3.5, z + 3.78, 0, 2.3, [0.10, 0.085, 0.06], S.iron); P.on(w, 1, c - bay * 0.5, c + bay * 0.5, z + 3.47, z + 3.5, 0.3, 2.1, [1, 0.82, 0.56], S.lamp); for (const s of [-1, 1]) P.slope(w, 0, c + s * bay * 0.45 - 0.02, c + s * bay * 0.45 + 0.02, 0, z + 5.1, 2.1, z + 3.8, 0.04, IRON, S.iron); } }
      }
    }
  }
  // ---- on the roof ----
  const w = b.walls[Math.max(0, lead)]; if (w && H < 60) {
    if (!flat && b.box && b.box[0] < 15.5) { if (how !== 'deco') { const k = (0.15 + 0.3 * R(1)) * b.box[1] * (R(2) < 0.5 ? 1 : -1), g = b.walls.find((q) => q.gable)!, x = b.x + g.nx * k, y = b.y + g.ny * k, brick: RGB = [0.27, 0.13, 0.095]; P.free(g, 2, x, y, top, top + b.rise + 1.1, 0.95, 0.62, brick, S.stone); P.free(g, 2, x, y, top + b.rise + 1.1, top + b.rise + 1.24, 1.12, 0.78, [0.42, 0.40, 0.37], S.stone); for (const s of [-0.24, 0.24]) P.free(g, 1, x + g.tx * s, y + g.ty * s, top + b.rise + 1.24, top + b.rise + 1.6, 0.22, 0.22, [0.36, 0.17, 0.11], S.stone); } }
    else if (flat) {
      const g = b.box ? Math.min(...b.box) / 2 : b.r * 0.45, far = b.box ? Math.max(...b.box) / 2 : b.r * 0.45, long = b.walls.reduce((p, q) => (q.l > p.l ? q : p), w), put = (i: number): [number, number] => { const s = (R(40 + i) * 1.5 - 0.75) * far, t = (R(60 + i) * 1.1 - 0.55) * g; return [b.x + long.tx * s + long.nx * t, b.y + long.ty * s + long.ny * t]; };
      if (g > 3.2) { const n = Math.min(7, 2 + Math.floor((far * g) / 42)); for (let i = 0; i < n; i++) { const [x, y] = put(i), q = R(80 + i); if (q < 0.55) { P.free(long, 2, x, y, top + 0.25, top + 1.15 + 0.5 * R(90 + i), 1.7, 1.3, mul(TIN, 0.75 + 0.5 * R(95 + i)), S.tin); P.free(long, 1, x, y, top, top + 0.25, 1.5, 1.1, TAR, S.tar); } else if (q < 0.85) { P.free(long, 2, x, y, top, top + 0.95, 0.4, 0.4, TIN, S.tin); P.free(long, 1, x, y, top + 0.95, top + 1.1, 0.62, 0.62, TIN, S.tin); } else { P.free(long, 2, x, y, top, top + 0.55, 2.2, 1.5, TAR, S.tar); P.free(long, 1, x, y, top + 0.55, top + 0.63, 2.05, 1.35, [0.25, 0.32, 0.34], S.glass); } }
        if (g > 4.5 && H > 9) { const [x, y] = put(9); P.free(long, 2, x, y, top, top + 2.7, 3.4, 2.6, mul(front(b.look, H, 20, warm).wall, 0.9), S.stone); P.free(long, 2, x, y, top + 2.7, top + 2.86, 3.7, 2.9, TIN, S.tin); }
        if ((how === 'metro' || how === 'mill') && H > 13 && R(3) < 0.45) { const [x, y] = put(12), q = top + 2.6; for (const s of [-1, 1]) for (const t of [-1, 1]) P.free(long, 2, x + long.tx * s * 0.95 + long.nx * t * 0.95, y + long.ty * s * 0.95 + long.ny * t * 0.95, top, q, 0.14, 0.14, IRON, S.iron); P.free(long, 2, x, y, q, q + 0.16, 2.6, 2.6, IRON, S.iron); for (let i = 0; i < 4; i++) { const c = Math.cos((i * Math.PI) / 8), s = Math.sin((i * Math.PI) / 8), t: Wall = { ...long, tx: long.tx * c + long.nx * s, ty: long.ty * c + long.ny * s, nx: long.nx * c - long.tx * s, ny: long.ny * c - long.ty * s }; P.free(t, 2, x, y, q + 0.16, q + 3.1, 2.66, 1.1, [0.20, 0.135, 0.09], S.wood); P.free(t, 2, x, y, q + 3.1, q + 3.32, 2.3, 0.96, [0.13, 0.11, 0.095], S.wood); P.free(t, 2, x, y, q + 3.32, q + 3.6, 1.3, 0.54, [0.13, 0.11, 0.095], S.wood); } } }
    }
  }
  return P;
}

/** A shed on a quay, which the shader lays out in wide bays: piers between them, a plinth, rails over the doors, canopies, gutters and vents. */
function shedUp(b: Building): Pieces {
  const P = new Pieces(), z = b.base, H = off(b.h), top = z + b.h, S = STUFF, flat = b.rise <= 0, k1 = fract(off(b.look) * 11.3), sty = Math.max(3.4, H / Math.floor(Math.max(1, H / 4.6))), pale: RGB = k1 >= 0.6 ? [0.46, 0.54, 0.52] : [0.66, 0.62, 0.53], steel: RGB = [0.16, 0.18, 0.18];
  b.walls.forEach((w, wi) => {
    if (w.l < 3) return; const W = w.w || w.l, bay = W / Math.max(1, Math.floor(W / 6.5)), m0 = w.w > 0 ? 0 : Math.ceil(w.at / bay), m1 = Math.floor((w.w > 0 ? w.l : w.at + w.l) / bay + 1e-3), at = (m: number) => (w.w > 0 ? m * bay : m * bay - w.at);
    for (let m = m0; m <= m1; m++) { const u = Math.max(0.24, Math.min(w.l - 0.24, at(m))); P.on(w, 2, u - 0.24, u + 0.24, z - 1, top - 0.2, 0, 0.20, pale); P.on(w, 1, u - 0.30, u + 0.30, z - 1, z + 0.9, 0, 0.26, [0.30, 0.29, 0.27]); }
    P.on(w, 1, 0, w.l, z - 1, z + 0.45, 0, 0.12, [0.33, 0.32, 0.30]); for (let j = 1; j * sty < H - 1.5; j++) P.on(w, 2, 0, w.l, z + j * sty - 0.12, z + j * sty + 0.10, 0, 0.14, mul(pale, 0.92));
    for (let m = m0; m < m1; m++) { const c = at(m + 0.5), r = (k: number) => chance(b.n, wi * 64 + m, k); if (c < bay * 0.4 || c > w.l - bay * 0.4) continue; P.on(w, 1, c - bay * 0.40, c + bay * 0.40, z + 0.80 * sty, z + 0.80 * sty + 0.16, 0, 0.18, steel, S.iron); if (r(1) < 0.38) { P.slope(w, 1, c - bay * 0.44, c + bay * 0.44, 0.05, z + 0.80 * sty + 0.55, 1.7, z + 0.80 * sty + 0.22, 0.06, steel, S.tin); for (const s of [-1, 1]) P.slope(w, 0, c + s * bay * 0.40 - 0.03, c + s * bay * 0.40 + 0.03, 0.02, z + 0.80 * sty - 0.5, 1.5, z + 0.80 * sty + 0.20, 0.06, steel, S.iron); } P.on(w, 0, c - 0.16, c + 0.16, z + 0.80 * sty + 0.24, z + 0.80 * sty + 0.40, 0.05, 0.34, [1, 0.84, 0.58], S.lamp); }
    if (flat || !w.gable) { P.on(w, 2, -0.15, w.l + 0.15, top - 0.14, top + 0.06, 0, 0.42, mul(pale, 1.1)); P.on(w, 1, -0.1, w.l + 0.1, top - 0.08, top + 0.07, 0.42, 0.56, steel, S.iron); P.on(w, 1, 0.55, 0.67, z, top - 0.1, 0.06, 0.18, steel, S.iron); }
    else if (b.box) { const h = w.l / 2, L = Math.hypot(h, b.rise); for (const s of [-1, 1]) { const u = h + (s * h) / 2; P.raw(2, w.x + w.tx * u + w.nx * 0.16, top + b.rise / 2, -(w.y + w.ty * u + w.ny * 0.16), [(w.tx * s * h * (L + 0.4)) / L, (-b.rise * (L + 0.4)) / L, (-w.ty * s * h * (L + 0.4)) / L], [(w.tx * s * b.rise * 0.28) / L, (h * 0.28) / L, (-w.ty * s * b.rise * 0.28) / L], [w.nx * 0.36, 0, -w.ny * 0.36], mul(pale, 1.1), S.stone); } if (b.rise > 1.8) for (let i = 0; i < 4; i++) P.on(w, 1, h - 0.7, h + 0.7, top + 0.3 + i * 0.22, top + 0.42 + i * 0.22, 0, 0.10, steel, S.tin); }
  });
  const g = b.walls.reduce((p, q) => (q.l > p.l ? q : p), b.walls[0]); if (b.box) for (let i = 0; i < Math.min(6, Math.floor(b.box[1] / 12)); i++) { const s = (i + 0.5) / Math.min(6, Math.floor(b.box[1] / 12)) - 0.5, x = b.x + g.tx * s * b.box[1] * 0.9, y = b.y + g.ty * s * b.box[1] * 0.9, r = top + b.rise; P.free(g, 2, x, y, r - 0.2, r + 0.55, 1.0, 0.9, TIN, S.tin); P.free(g, 2, x, y, r + 0.55, r + 0.68, 1.3, 1.2, TIN, S.tin); }
  return P;
}
/** Most bushes close by, bushes further off, lengths of hedge, and trees close by, further off and far away in one picture. */
const GREEN = [420, 900, 220, 24, 90, 260] as const;
/** How far off a tree of a lot is drawn in every leaf, in fewer, and at all. */
const TREES = [55, 130, 290] as const;
/** The buildings of a map, ready to be dressed. */
export class Trims {
  readonly group = new THREE.Group(); readonly mesh: THREE.InstancedMesh; /** In the order of GREEN. */ readonly plants: THREE.InstancedMesh[] = []; private ways = new Map<number, Pieces>(); private lots: Ground; private open: Lots; private w: World; /** Pieces in the last picture. */ count = 0;
  private cells = new Map<number, number[]>(); private done = new Map<number, Pieces>(); private c: CityData; private seeds: Seeds; private starts: Int32Array; private city: City; private out: ReadonlySet<number>; private ground: (x: number, y: number) => number; private x = NaN; private y = NaN; private short = false; private tone: THREE.InstancedBufferAttribute; private how: Manner; private warm: boolean;
  constructor(w: World, city: City, c: CityData, seeds: Seeds, ground: (x: number, y: number) => number, out: ReadonlySet<number> = new Set()) {
    this.w = w; const K = city.kerbs; this.lots = { z: ground, lot: (x, y) => K.edge(x, y) - K.wide(x, y), shut: (x, y) => city.housed(x, y), taken: (x, y, r) => this.open.taken(x, y, r) }; this.open = lotsOf(w, city);
    this.city = city; this.c = c; this.seeds = seeds; this.ground = ground; this.out = out; this.warm = w.meta.look === 'tropic'; this.how = manner(w.meta.id, this.warm);
    const starts: number[] = [], add = (x: number, y: number, n: number) => { const k = Math.floor(x / PATCH) * 4096 + Math.floor(y / PATCH), l = this.cells.get(k); if (l) l.push(n); else this.cells.set(k, [n]); };
    for (let i = 0; i < c.n; i++) add(c.x[i] / c.k, c.y[i] / c.k, i); for (let i = 0; i < c.polys.length;) { starts.push(i); const n = c.polys[i]; add(c.polys[i + 2] / c.k, c.polys[i + 3] / c.k, c.n + starts.length - 1); i += 2 + 2 * n; } this.starts = Int32Array.from(starts);
    const g = new THREE.BoxGeometry(1, 1, 1); this.tone = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4); this.tone.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aC', this.tone);
    this.mesh = new THREE.InstancedMesh(g, trimMaterial(), MOST); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.count = 0; this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.receiveShadow = this.mesh.castShadow = true; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 1;
    const leaves = leafyMaterial(), climate = climateForPlace(w.meta.id, w.meta.look); for (const [g, most] of [[bushShape(54), GREEN[0]], [bushShape(22, 9), GREEN[1]], [hedgeShape(3, 1, 0.8, 180), GREEN[2]], [boulevardTreeGeometry(climate, false, 2), GREEN[3]], [boulevardTreeGeometry(climate, false, 1), GREEN[4]], [boulevardTreeGeometry(climate, false, 0), GREEN[5]]] as const) { const m = new THREE.InstancedMesh(g, leaves, most); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; this.plants.push(m); } this.group.add(this.mesh, ...this.plants);
  }
  /** One building as its walls. */
  building(n: number): Building | null {
    const { c, seeds } = this, look = off(seeds.look[n]), base = seeds.base[n], rise = seeds.rise[n]; if (base <= 0.2) return null;
    if (n < c.n) {
      const x = c.x[n] / c.k, y = c.y[n] / c.k; let a = (c.a[n] / 255) * Math.PI, W = c.w[n] / 2, L = c.l[n] / 2; if (W > L) { [W, L] = [L, W]; a += Math.PI / 2; } const C = Math.cos(a), S = Math.sin(a), w = off(W), l = off(L);
      const wall = (nx: number, ny: number, tx: number, ty: number, d: number, len: number, as: number, gable: boolean): Wall => ({ x: x + nx * d - tx * len * 0.5, y: y + ny * d - ty * len * 0.5, tx, ty, nx, ny, l: len, at: 0, w: as, gable });
      return { n, x, y, r: Math.hypot(W, L) / 2, h: c.h[n] / 2, base, look, rise, box: [W, L], walls: [wall(C, S, S, -C, W / 2, L, l, false), wall(-C, -S, S, -C, W / 2, L, l, false), wall(S, -C, C, S, L / 2, W, w, true), wall(-S, C, C, S, L / 2, W, w, true)] };
    }
    let i = this.starts[n - c.n]; const m = c.polys[i], h = c.polys[i + 1] / 10, p: [number, number][] = []; i += 2; let x = 0, y = 0, turn = 0; for (let k = 0; k < m; k++) { p.push([c.polys[i + 2 * k] / c.k, c.polys[i + 2 * k + 1] / c.k]); x += p[k][0] / m; y += p[k][1] / m; } for (let k = 0; k < m; k++) { const q = p[(k + 1) % m]; turn += p[k][0] * q[1] - q[0] * p[k][1]; } if (turn < 0) p.reverse();
    return { n, x, y, r: Math.max(...p.map((q) => Math.hypot(q[0] - x, q[1] - y))), h, base, look, rise: 0, box: null, walls: p.map((q, k) => { const r = p[(k + 1) % m], l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1, dx = (r[0] - q[0]) / l, dy = (r[1] - q[1]) / l; return { x: r[0], y: r[1], tx: -dx, ty: -dy, nx: dy, ny: -dx, l, at: -(r[0] * dx + r[1] * dy), w: 0, gable: false }; }) };
  }
  private *make(n: number): Work<Pieces> {
    const b = this.out.has(n) ? null : this.building(n); if (!b) return new Pieces(); const { city } = this, shops: Shop[] = []; for (let i = Math.floor((b.x - b.r - 3) / PATCH); i <= Math.floor((b.x + b.r + 3) / PATCH); i++) for (let j = Math.floor((b.y - b.r - 3) / PATCH); j <= Math.floor((b.y + b.r + 3) / PATCH); j++) for (const s of city.shops(i, j)) if (Math.hypot(s.x - b.x, s.y - b.y) < b.r + 3) shops.push(s);
    if (Math.abs(b.base - 2.1) < 0.01) return shedUp(b);
    return yield* dressing(b, this.how, this.warm, this.ground, (x, y) => city.kerb(x, y, 16), (x, y) => city.housed(x, y), shops, this.lots);
  }
  /** The street furniture and the open lots of one patch. */
  private *way(i: number, j: number): Work<Pieces> { const p = new Pieces(); yield* waysiding(p, this.w, this.city, i, j, this.how, this.lots); for (const l of this.open.of(i, j)) { yield; layOut(p, l, this.how, this.w); } return p; }
  /** Where a building stands. */
  private spot(n: number): [number, number] { const c = this.c, i = n < c.n ? 0 : this.starts[n - c.n]; return n < c.n ? [c.x[n] / c.k, c.y[n] / c.k] : [c.polys[i + 2] / c.k, c.polys[i + 3] / c.k]; }
  /** What is being made, a bit with every picture, and how long it has been since what is ready was last set out. */
  private going = new Set<string>(); private since = 0;
  private start(key: string, work: Work<Pieces>, done: (p: Pieces) => void, x: number, y: number) { if (this.going.has(key)) return; this.going.add(key); chores.add(work, (p) => { this.going.delete(key); done(p); this.short = true; }, () => 60 + Math.hypot(x - this.x, y - this.y)); /* after a boat or a street as near as that */ }
  /** Follows the camera. Up to `budget` buildings are dressed there and then when that is a lot, behind the loading screen; under way they are made in steps, the nearest first. */
  update(x: number, y: number, budget: number) {
    if (budget < 100) this.open.prepare(x, y); if (!(Math.hypot(x - this.x, y - this.y) >= 7 || Number.isNaN(this.x)) && !(this.short && ++this.since > (this.going.size ? 20 : 2))) return; this.since = 0; if (Math.hypot(x - this.x, y - this.y) > 150) budget = Math.max(budget, 60); /* set down somewhere else: the streets and the nearest houses at once */ this.x = x; this.y = y; this.short = false; const now = budget >= 60, far = SEEN[2] + 30, near: [number, number][] = [];
    for (let i = Math.floor((x - far) / PATCH); i <= Math.floor((x + far) / PATCH); i++) for (let j = Math.floor((y - far) / PATCH); j <= Math.floor((y + far) / PATCH); j++) for (const n of this.cells.get(i * 4096 + j) ?? []) { const [X, Y] = this.spot(n), d = Math.hypot(X - x, Y - y); if (d < far) near.push([d, n]); }
    near.sort((a, b) => a[0] - b[0]); let made = 0, k = 0; const M = this.mesh.instanceMatrix.array as Float32Array, C = this.tone.array as Float32Array;
    // The streets before the houses, since an empty lot shows more than a bare wall.
    const all: Pieces[] = []; for (let i = Math.floor((x - 300) / PATCH); i <= Math.floor((x + 300) / PATCH); i++) for (let j = Math.floor((y - 300) / PATCH); j <= Math.floor((y + 300) / PATCH); j++) { const n = i * 4096 + j; let p = this.ways.get(n); if (!p) { if (!now || made >= budget) { this.start(`w${n}`, this.way(i, j), (q) => this.ways.set(n, q), (i + 0.5) * PATCH, (j + 0.5) * PATCH); continue; } made++; this.ways.set(n, (p = whole(this.way(i, j)))); } all.push(p); }
    for (const [, n] of near) { let p = this.done.get(n); if (!p) { if (!now || made >= budget) { if (this.going.size < 40) this.start(`b${n}`, this.make(n), (q) => this.done.set(n, q), ...this.spot(n)); else this.short = true; continue; } made++; this.done.set(n, (p = whole(this.make(n)))); } all.push(p); }
    if (this.ways.size > 90) for (const n of this.ways.keys()) if (Math.hypot((Math.floor(n / 4096) + 0.5) * PATCH - x, (n - Math.floor(n / 4096) * 4096 + 0.5) * PATCH - y) > 300 + 2 * PATCH) this.ways.delete(n);
    this.sow(all, x, y); for (const p of all) {
      for (let q = 0; q < 3; q++) { const l = p.kinds[q], r2 = SEEN[q] * SEEN[q]; for (let i = 0; i < l.length && k < MOST; i += FLOATS) { const dx = l[i + 12] - x, dz = l[i + 14] + y; if (dx * dx + dz * dz > r2) continue; for (let e = 0; e < 16; e++) M[k * 16 + e] = l[i + e]; for (let e = 0; e < 4; e++) C[k * 4 + e] = l[i + 16 + e]; k++; } }
    }
    if (this.done.size > 900) for (const n of this.done.keys()) { const [X, Y] = this.spot(n); if (Math.hypot(X - x, Y - y) > far * 1.6) this.done.delete(n); }
    this.count = this.mesh.count = k; this.mesh.visible = k > 0; const I = this.mesh.instanceMatrix; I.clearUpdateRanges(); I.addUpdateRange(0, k * 16); I.needsUpdate = true; this.tone.clearUpdateRanges(); this.tone.addUpdateRange(0, k * 4); this.tone.needsUpdate = true;
  }
  /** Sets the plants out, the bushes close by in full leaf. */
  private sow(all: Pieces[], x: number, y: number) {
    const count = GREEN.map(() => 0); for (const { plants: l } of all) for (let i = 0; i < l.length; i += PLANT) {
      const d = Math.hypot(l[i + 1] - x, l[i + 2] - y), tree = l[i] === 2, k = tree ? (d < TREES[0] ? 3 : d < TREES[1] ? 4 : 5) : l[i] ? 2 : d < 60 ? 0 : 1; if (d > (tree ? TREES[2] : k === 2 ? 190 : 150) || count[k] >= GREEN[k]) continue; const m = this.plants[k], M = m.instanceMatrix.array as Float32Array, C = m.instanceColor!.array as Float32Array, t = count[k]++ * 16, c = Math.cos(l[i + 4]), s = Math.sin(l[i + 4]);
      M.fill(0, t, t + 16); M[t] = c * l[i + 5]; M[t + 2] = -s * l[i + 5]; M[t + 5] = l[i + 6]; M[t + 8] = s * l[i + 7]; M[t + 10] = c * l[i + 7]; M[t + 12] = l[i + 1]; M[t + 13] = l[i + 3]; M[t + 14] = -l[i + 2]; M[t + 15] = 1; C.set([l[i + 8], l[i + 9], l[i + 10]], (t / 16) * 3);
    }
    this.plants.forEach((m, k) => { m.count = count[k]; m.visible = count[k] > 0; for (const [a, n] of [[m.instanceMatrix, 16], [m.instanceColor!, 3]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, count[k] * n); a.needsUpdate = true; } });
  }
  dispose() { for (const m of this.plants) { m.geometry.dispose(); m.dispose(); } (this.plants[0].material as THREE.Material).dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
/** Whether this game has any. */
export const trimmed = () => next() && drawing.level === 'full';

function trimMaterial() {
  return air(new THREE.MeshStandardMaterial({ roughness: 0.8 }), 'trim', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aC; flat varying vec3 vTone; flat varying float vMade; flat varying vec3 vFaceN; flat varying vec2 vAlong;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { vTone = aC.rgb; float seen = floor(aC.a / 10.0), far_ = seen < 0.5 ? ${SEEN[0].toFixed(1)} : seen < 1.5 ? ${SEEN[1].toFixed(1)} : ${SEEN[2].toFixed(1)}; vMade = aC.a - 10.0 * seen; mat3 im = mat3(instanceMatrix); vAlong = normalize(im[0].xz + vec2(1e-5, 0.0)); vFaceN = normalize(im * (normal / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]))));
        transformed *= smoothstep(far_, far_ * 0.86, distance(instanceMatrix[3].xz, cameraPosition.xz)); } // grows out of the wall, so nothing pops`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nflat varying vec3 vTone; flat varying float vMade; flat varying vec3 vFaceN; flat varying vec2 vAlong;').replace('#include <color_fragment>', `
      vec3 tn = normalize(vFaceN); vec2 tp = abs(tn.y) > 0.7 ? vWp.xz : vec2(dot(vWp.xz, vec2(tn.z, -tn.x)), vWp.y); float te = max(fwidth(tp.x), fwidth(tp.y)), tk = 1.0 - smoothstep(0.02, 0.16, te), n1 = texture2D(uNoise, tp * 0.55).g, n2 = texture2D(uNoise, tp * 0.07).r, tr = 0.82, tm = 0.0; vec3 tc = vTone, tg = vec3(0.0);
      if (vMade < 0.5) { tc *= (0.86 + 0.28 * n2) * (1.0 + (n1 - 0.5) * 0.34 * tk); float run = texture2D(uNoise, vec2(tp.x * 0.8, tp.y * 0.05)).g; tc *= 1.0 - 0.22 * smoothstep(0.5, 0.8, run) * step(abs(tn.y), 0.7); if (tn.y > 0.7) tc *= 0.80 - 0.18 * n2; }
      else if (vMade < 1.5) { tr = 0.40 + 0.25 * n1; tm = 0.5; tc *= 0.8 + 0.4 * n2; }
      else if (vMade < 2.5) { tr = 0.06; tc *= 0.7 + 0.5 * n2; tg = vec3(1.0, 0.72, 0.42) * 0.10; }
      else if (vMade < 3.5) { float st = abs(tn.y) > 0.3 || abs(vTone.r - vTone.g) > 0.02 ? step(0.5, fract(dot(vWp.xz, normalize(vec2(tn.z, -tn.x) + 1e-5)) * 1.55)) : 0.0; tc = mix(tc, mix(vec3(0.66, 0.63, 0.56), tc, 0.06), st * step(fract(vTone.g * 97.0), 0.6)); tc *= 0.88 + 0.22 * n1; tr = 0.94; tg = tc * 0.05; }
      else if (vMade < 4.5) { float gr = texture2D(uNoise, vec2(tp.x * 2.3, tp.y * 0.16)).g; tc *= 0.74 + 0.50 * gr; tr = 0.55; }
      else if (vMade < 5.5) { tg = vTone * 5.0; tc *= 0.8; }
      else if (vMade < 6.5) { tr = 0.48; tm = 0.25; tc *= 0.78 + 0.44 * n2; if (abs(tn.y) < 0.7) tc *= 1.0 - 0.38 * tk * step(0.45, fract(vWp.y * 13.0)); }
      else if (vMade < 7.5) { tc *= 0.7 + 0.6 * n1; tr = 0.96; }
      else if (vMade > 8.5) { vec2 pv = vec2(dot(vWp.xz, vAlong), dot(vWp.xz, vec2(-vAlong.y, vAlong.x))) / vec2(0.90, 0.60); pv.x += 0.5 * mod(floor(pv.y), 2.0); vec2 pe = min(fract(pv), 1.0 - fract(pv)) * vec2(0.90, 0.60), cell = floor(pv); float seam = smoothstep(0.004, 0.014 + te, min(pe.x, pe.y)), one = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5); tc *= (0.84 + 0.26 * one * tk + 0.10 * (1.0 - tk)) * (0.88 + 0.24 * n2) * (1.0 + (n1 - 0.5) * 0.22 * tk) * mix(1.0, mix(0.48, 1.0, seam), step(0.7, abs(tn.y)) * (1.0 - smoothstep(0.03, 0.14, te))); tr = 0.84; }
      else { float w1 = texture2D(uNoise, vWp.xz * 0.21 + uT * vec2(0.016, 0.011)).r, w2 = texture2D(uNoise, vWp.xz * 0.27 - uT * vec2(0.012, 0.017)).r; tc *= 0.72 + 0.35 * n2 + 1.1 * pow(clamp(1.0 - abs(w1 - w2) * 5.0, 0.0, 1.0), 3.0); tr = 0.05; tg = vec3(0.02, 0.34, 0.42); }
      diffuseColor.rgb = tc;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tr;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = tm;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uNight * tg;');
  });
}
