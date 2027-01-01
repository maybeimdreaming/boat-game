// The building kit for city blocks seen from the pavement (C-01 in docs/GRAPHICS-PLAN.md). A building is a footprint given storeys,
// then real ledges, piers, shop fronts and a roof. Windows are cut in the shader: each is set back in its wall, with a frame, and
// a furnished room behind the glass. Everything stays inside the footprint at street level, because that is what is solid.
import * as THREE from 'three';
import { chance } from '../../sim/city.ts';
import { next } from '../look.ts';
import type { Front } from './wetstreet.ts';
import { air } from './atmosphere.ts';
import { dress } from './surfaces.ts';

type P2 = readonly [x: number, y: number]; type RGB = readonly [r: number, g: number, b: number];
/** What a wall is made of. */ export const FACE = { brick: 0, stone: 1, curtain: 2, concrete: 3, shop: 5, sign: 6, door: 7 } as const;
/** What a part is made of. */ export const MADE = { paint: 0, metal: 1, lamp: 2, gravel: 3, stone: 4, wood: 5, beacon: 6 } as const;
/** How the windows of a wall are laid out: width of a bay and a storey in metres, how much of each the window takes, how high it starts, and how far back the glass is. */
interface Openings { bay: number; sty: number; w: number; h: number; sill: number; deep: number }

/** Lists of numbers on their way to becoming one mesh. */
class Sheet {
  private at: Record<string, { k: number; v: number[] }>; private ix: number[] = []; private n = 0;
  constructor(kinds: Record<string, number>) { this.at = { position: { k: 3, v: [] }, normal: { k: 3, v: [] } }; for (const k in kinds) this.at[k] = { k: kinds[k], v: [] }; }
  /** Four corners, the way round that faces out. `each` holds what is the same at all four, and `uv` what is not. */
  quad(c: readonly (readonly [number, number, number])[], n: readonly [number, number, number], each: Record<string, readonly number[]>, uv?: readonly (readonly number[])[]) {
    for (let i = 0; i < c.length; i++) { this.at.position.v.push(...c[i]); this.at.normal.v.push(...n); for (const k in each) this.at[k].v.push(...each[k]); if (uv) this.at.aU.v.push(...uv[i]); }
    for (let i = 2; i < c.length; i++) this.ix.push(this.n, this.n + i - 1, this.n + i); this.n += c.length;
  }
  get empty() { return !this.n; }
  make(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); for (const k in this.at) g.setAttribute(k, new THREE.Float32BufferAttribute(this.at[k].v, this.at[k].k)); g.setIndex(this.ix); g.computeBoundingSphere(); return g; }
}

/** One side of a footprint: where it starts, the way it runs, the way it looks, and how long it is. */
export interface Side { x: number; y: number; tx: number; ty: number; nx: number; ny: number; l: number }
export const sides = (p: readonly P2[]): Side[] => p.map(([x, y], i) => { const [bx, by] = p[(i + 1) % p.length], l = Math.hypot(bx - x, by - y) || 1, tx = (bx - x) / l, ty = (by - y) / l; return { x, y, tx, ty, nx: ty, ny: -tx, l }; });
/** The same footprint with every side moved in by `d` metres, or out if it is below 0. */
export function inset(p: readonly P2[], d: number): P2[] {
  const S = sides(p); return S.map((s, i) => { const q = S[(i + S.length - 1) % S.length], ax = q.x - q.nx * d, ay = q.y - q.ny * d, bx = s.x - s.nx * d, by = s.y - s.ny * d, D = q.tx * s.ty - q.ty * s.tx; if (Math.abs(D) < 1e-3) return [bx, by] as const; const t = ((bx - ax) * s.ty - (by - ay) * s.tx) / D; return [ax + q.tx * t, ay + q.ty * t] as const; });
}
/** Shortest way across, from the middle to a side. */
const girth = (p: readonly P2[]) => { let x = 0, y = 0; for (const [a, b] of p) { x += a / p.length; y += b / p.length; } return Math.min(...sides(p).map((s) => (s.x - x) * s.nx + (s.y - y) * s.ny)); };

const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
/** `hue` of the shader below. */ const hue = (r: number): RGB => { const f = (x: number) => x - Math.floor(x), c = [0, 0.33, 0.67].map((o) => 0.5 + 0.5 * Math.cos(6.2832 * (r + o))), g = 0.33 * (c[0] + c[1] + c[2]), k = 0.30 + 0.45 * f(r * 17.3), b = 0.45 + 0.75 * f(r * 5.7); return c.map((v) => (g + k * (v - g)) * b) as unknown as RGB; };
/** The light a name board gives off at night, letters and board together, with the sums of `kind > 5.5` in the shader below. */
const boardGlow = (tone: number, seed: number, frame: RGB): RGB => { const letters = hue(seed * 5), back = hue(seed); return [0, 1, 2].map((i) => tone < 0.4 ? 0.28 * frame[i] + 0.34 * [1, 0.86, 0.62][i] : tone < 0.7 ? 0.1 * back[i] ** 2 + 0.34 * (0.3 + letters[i]) : 0.62 * [1, 0.95, 0.83][i]) as unknown as RGB; };
const IRON: RGB = [0.03, 0.034, 0.036], ZINC: RGB = [0.32, 0.33, 0.33], TAR: RGB = [0.10, 0.10, 0.105];
/** Brick, then limestone, then concrete. */
const BRICKS: RGB[] = [[0.27, 0.105, 0.07], [0.36, 0.20, 0.13], [0.20, 0.10, 0.085], [0.42, 0.33, 0.23], [0.17, 0.13, 0.12]], STONES: RGB[] = [[0.50, 0.46, 0.38], [0.42, 0.40, 0.36], [0.55, 0.50, 0.42], [0.36, 0.30, 0.25]], METALS: RGB[] = [[0.045, 0.048, 0.052], [0.10, 0.075, 0.05], [0.26, 0.28, 0.29], [0.05, 0.075, 0.085]], CONCRETE: RGB[] = [[0.44, 0.43, 0.40], [0.52, 0.50, 0.46], [0.34, 0.33, 0.32]];
const AWNINGS: RGB[] = [[0.30, 0.03, 0.03], [0.03, 0.14, 0.09], [0.03, 0.07, 0.20], [0.42, 0.26, 0.04], [0.05, 0.05, 0.055], [0.28, 0.07, 0.16]];

export interface Plot { id: number; foot: P2[]; /** Height in metres above the ground at its middle. */ h: number; /** Ground at its middle. */ z: number; ground: (x: number, y: number) => number; /** Whether a side looks out on a street or a square. */ open: (s: Side) => boolean; /** How many names there are for shops. */ names: number }

/** Collects buildings into three meshes: walls, what is worth seeing from afar, and the small things for close by. */
export class Block {
  readonly walls = new Sheet({ aU: 4, aV: 4, aC: 4, aS: 2 }); readonly parts = new Sheet({ color: 3, aM: 1 }); readonly small = new Sheet({ color: 3, aM: 1 }); /** The name boards it hangs, as `StreetFinish` wants them to mirror them in a wet street. */ readonly fronts: Front[] = [];

  /** `low`: the small things are made of fewer triangles, for Balanced. */
  private low: boolean; constructor(low = false) { this.low = low; }

  // ---- the pieces ----
  /** A stretch of wall on one side, from `y0` up to `y1`. Storeys count from `y0`. */
  private wall(s: Side, y0: number, y1: number, o: Openings, c: RGB, kind: number, seed: number, u0 = 0, u1 = s.l) {
    const L = u1 - u0, bay = L / Math.max(1, Math.round(L / o.bay)), sty = (y1 - y0) / Math.max(1, Math.round((y1 - y0) / o.sty)), at = (u: number, y: number) => [s.x + s.tx * u, y, -(s.y + s.ty * u)] as const;
    this.walls.quad([at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1)], [s.nx, 0, -s.ny], { aV: [o.w, o.h, o.sill, o.deep], aC: [...c, kind], aS: [seed, y1 - y0] }, [[0, 0, bay, sty], [L, 0, bay, sty], [L, y1 - y0, bay, sty], [0, y1 - y0, bay, sty]]);
  }
  /** A box against a side: from `u0` to `u1` along it, from `d0` to `d1` out from it. The back is left off. */
  private box(to: Sheet, s: Side, u0: number, u1: number, y0: number, y1: number, d0: number, d1: number, c: RGB, made: number, ends = true) {
    const at = (u: number, y: number, d: number) => [s.x + s.tx * u + s.nx * d, y, -(s.y + s.ty * u + s.ny * d)] as const, e = { color: c, aM: [made] }, n = [s.nx, 0, -s.ny] as const, t = [s.tx, 0, -s.ty] as const;
    to.quad([at(u0, y0, d1), at(u1, y0, d1), at(u1, y1, d1), at(u0, y1, d1)], n, e); to.quad([at(u0, y1, d1), at(u1, y1, d1), at(u1, y1, d0), at(u0, y1, d0)], [0, 1, 0], e); to.quad([at(u0, y0, d0), at(u1, y0, d0), at(u1, y0, d1), at(u0, y0, d1)], [0, -1, 0], e);
    if (ends) { to.quad([at(u1, y0, d1), at(u1, y0, d0), at(u1, y1, d0), at(u1, y1, d1)], t, e); to.quad([at(u0, y0, d0), at(u0, y0, d1), at(u0, y1, d1), at(u0, y1, d0)], [-t[0], 0, -t[2]], e); }
  }
  /** A ledge all the way round, standing out `out` metres. */
  private ledge(to: Sheet, p: readonly P2[], y0: number, y1: number, out: number, c: RGB, made: number) {
    const o = inset(p, -out), S = sides(p); S.forEach((s, i) => { const k = (i + 1) % p.length, a = p[i], b = p[k], A = o[i], B = o[k], e = { color: c, aM: [made] }, v = (q: P2, y: number) => [q[0], y, -q[1]] as const; to.quad([v(A, y0), v(B, y0), v(B, y1), v(A, y1)], [s.nx, 0, -s.ny], e); to.quad([v(A, y1), v(B, y1), v(b, y1), v(a, y1)], [0, 1, 0], e); to.quad([v(a, y0), v(b, y0), v(B, y0), v(A, y0)], [0, -1, 0], e); });
  }
  /** A flat top, on a footprint without hollows. */
  private top(p: readonly P2[], y: number, c: RGB, made: number) { this.parts.quad(p.map(([x, q]) => [x, y, -q] as const), [0, 1, 0], { color: c, aM: [made] }); }
  /** A box standing by itself. */
  private crate(to: Sheet, x: number, y: number, z0: number, z1: number, tx: number, ty: number, l: number, w: number, c: RGB, made: number) { const s: Side = { x: x - (tx * l) / 2, y: y - (ty * l) / 2, tx, ty, nx: ty, ny: -tx, l }, b: Side = { x: x + (tx * l) / 2, y: y + (ty * l) / 2, tx: -tx, ty: -ty, nx: -ty, ny: tx, l }; this.box(to, s, 0, l, z0, z1, 0, w / 2, c, made); this.box(to, b, 0, l, z0, z1, 0, w / 2, c, made); }
  private drum(to: Sheet, x: number, y: number, z0: number, z1: number, r0: number, r1: number, c: RGB, made: number, n = 12) {
    for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI, b = ((i + 1) / n) * 2 * Math.PI, m = (a + b) / 2, at = (t: number, r: number, z: number) => [x + Math.cos(t) * r, z, -(y + Math.sin(t) * r)] as const, up = (r0 - r1) / (z1 - z0), k = 1 / Math.hypot(1, up); to.quad([at(a, r0, z0), at(b, r0, z0), at(b, r1, z1), at(a, r1, z1)], [Math.cos(m) * k, up * k, -Math.sin(m) * k], { color: c, aM: [made] }); if (r1 > 0.02) to.quad([[x, z1, -y], at(a, r1, z1), at(b, r1, z1)], [0, 1, 0], { color: c, aM: [made] }); }
  }

  // ---- the ground floor ----
  /** Shop fronts between piers, set back from the wall line, with a sign over each. `y1` is where the wall above starts. */
  private shops(s: Side, q: Plot, y1: number, trim: RGB, made: number, seed: number, lobby: boolean) {
    const m = Math.max(1, Math.round(s.l / 6.4)), w = s.l / m, pier = 0.42, back = 0.55; let mid = lobby ? m >> 1 : -1;
    for (let i = 0; i <= m; i++) this.box(this.parts, s, Math.max(0, i * w - pier), Math.min(s.l, i * w + pier), q.z - 3, y1, -back - 0.1, 0, trim, made);
    this.box(this.parts, s, 0, s.l, y1 - 0.34, y1, -back - 0.1, 0.02, trim, made, false); // a beam over them all
    for (let i = 0; i < m; i++) {
      const u0 = i * w + pier, u1 = (i + 1) * w - pier, L = u1 - u0, R = (k: number) => chance(q.id, Math.round(seed * 97) * 32 + i, k), um = (u0 + u1) / 2, g = q.ground(s.x + s.tx * um + s.nx * 0.6, s.y + s.ty * um + s.ny * 0.6) + 0.26, hall = i === mid, head = y1 - 0.34 - (hall ? 0.2 : 1.05), at = (u: number, y: number, d: number) => [s.x + s.tx * u + s.nx * d, y, -(s.y + s.ty * u + s.ny * d)] as const, n = [s.nx, 0, -s.ny] as const, frame: RGB = hall ? [0.10, 0.075, 0.045] : R(1) < 0.5 ? [0.028, 0.03, 0.032] : mul(AWNINGS[Math.floor(R(2) * AWNINGS.length)], 0.7);
      const pane = (a: number, b: number, lo: number, d: number, kind: number, more: readonly number[]) => this.walls.quad([at(a, lo, d), at(b, lo, d), at(b, head, d), at(a, head, d)], n, { aV: more, aC: [...frame, kind], aS: [R(3), L] }, [[a - u0, 0, L, head - lo], [b - u0, 0, L, head - lo], [b - u0, head - lo, L, head - lo], [a - u0, head - lo, L, head - lo]]);
      // The door stands to one side, or in the middle for a lobby.
      const dw = hall ? 2.6 : 1.15, dx = hall ? um - dw / 2 : R(4) < 0.5 ? u0 + 0.12 : u1 - 0.12 - dw, foot = hall ? 0.12 : 0.55, stage = R(5); pane(dx, dx + dw, g, -back, FACE.door, [dw, hall ? 1 : 0, stage, 0]);
      for (const [a, b] of [[u0, dx], [dx + dw, u1]]) { if (b - a < 0.2) continue; this.box(this.parts, s, a, b, q.z - 3, g + foot, -back - 0.1, -back + 0.14, mul(frame, 0.8), MADE.paint); pane(a, b, g + foot, -back, FACE.shop, [stage, foot, hall ? 1 : 0, 0]); }
      this.parts.quad([at(u0, g, -back), at(u0, g, 0), at(u1, g, 0), at(u1, g, -back)], [0, 1, 0], { color: mul(trim, 0.7), aM: [MADE.stone] }); this.parts.quad([at(u0, head, -back), at(u1, head, -back), at(u1, head, 0), at(u0, head, 0)], [0, -1, 0], { color: mul(frame, 1.4), aM: [MADE.paint] });
      for (const u of [u0 + 0.05, u1 - 0.05, dx, dx + dw]) this.box(this.small, s, u - 0.05, u + 0.05, g, head, -back, -back + 0.09, frame, MADE.metal);
      if (hall) { // a flat canopy with lamps under it
        this.box(this.parts, s, um - 2.6, um + 2.6, head - 0.05, head + 0.2, 0, 1.5, [0.16, 0.12, 0.07], MADE.metal); for (const u of [-1.7, 0, 1.7]) this.box(this.small, s, um + u - 0.16, um + u + 0.16, head - 0.09, head - 0.05, 0.6, 0.92, [1, 1, 1], MADE.lamp); continue; }
      // The board with its name, a little proud of the wall, and lamps or an awning.
      const y0 = head + 0.02, yy = y1 - 0.38, name = Math.floor(R(6) * q.names); this.fronts.push({ x: s.x + s.tx * um, y: s.y + s.ty * um, z: (y0 + yy) / 2 - 3.62, a: Math.atan2(s.nx, s.ny), w: (L - 0.16) / 0.94, name, look: R(3), glow: boardGlow(R(7), R(3), frame) }); this.box(this.parts, s, u0, u1, y0, yy, -0.1, 0.10, mul(frame, 0.9), MADE.paint); this.walls.quad([at(u0 + 0.08, y0 + 0.05, 0.108), at(u1 - 0.08, y0 + 0.05, 0.108), at(u1 - 0.08, yy - 0.05, 0.108), at(u0 + 0.08, yy - 0.05, 0.108)], n, { aV: [name, R(7), 0, 0], aC: [...frame, FACE.sign], aS: [R(3), 1] }, [[0, 0, L - 0.16, yy - y0 - 0.1], [L - 0.16, 0, L - 0.16, yy - y0 - 0.1], [L - 0.16, yy - y0 - 0.1, L - 0.16, yy - y0 - 0.1], [0, yy - y0 - 0.1, L - 0.16, yy - y0 - 0.1]]);
      if (R(8) < 0.42) { const c = AWNINGS[Math.floor(R(9) * AWNINGS.length)], a = head + 0.12, b = head - 0.42, out = 1.15, k = Math.hypot(a - b, out), N = [s.nx * (a - b) / k, out / k, -s.ny * (a - b) / k] as const, strips = Math.max(4, Math.round(L / 0.55)), pale = R(10) < 0.5; for (let j = 0; j < strips; j++) { const p0 = u0 + (L * j) / strips, p1 = u0 + (L * (j + 1)) / strips, e = { color: j % 2 && pale ? [0.52, 0.49, 0.42] : c, aM: [MADE.paint] }; this.small.quad([at(p0, b, out), at(p1, b, out), at(p1, a, 0.1), at(p0, a, 0.1)], N, e); this.small.quad([at(p0, a - 0.02, 0.1), at(p1, a - 0.02, 0.1), at(p1, b - 0.02, out), at(p0, b - 0.02, out)], [-N[0], -N[1], -N[2]], e); this.small.quad([at(p0, b - 0.22, out), at(p1, b - 0.22, out), at(p1, b, out), at(p0, b, out)], n, e); } }
      else if (R(8) < 0.8) for (let j = 0; j < 3; j++) { const u = u0 + L * (0.2 + 0.3 * j); this.box(this.small, s, u - 0.03, u + 0.03, yy + 0.02, yy + 0.07, 0.1, 0.55, IRON, MADE.metal); this.box(this.small, s, u - 0.11, u + 0.11, yy - 0.06, yy + 0.04, 0.42, 0.62, [1, 0.9, 0.75], MADE.lamp); }
    }
  }

  // ---- the roof ----
  private roof(p: readonly P2[], y: number, q: Plot, style: 'old' | 'new', c: RGB, tall: boolean) {
    const R = (k: number) => chance(q.id, 900, k), g = girth(p), S = sides(p), s = S.reduce((a, b) => (b.l > a.l ? b : a)); let cx = 0, cy = 0; for (const [a, b] of p) { cx += a / p.length; cy += b / p.length; } const at = (u: number, v: number): P2 => [cx + s.tx * u * g + s.nx * v * g, cy + s.ty * u * g + s.ny * v * g];
    // The parapet has a back and a stone on top.
    const wall = 1.05, inner = inset(p, 0.32); this.top(inner, y, TAR, MADE.gravel); for (const [i, e] of sides(inner).entries()) { const a = inner[i], b = inner[(i + 1) % inner.length]; this.parts.quad([[b[0], y, -b[1]], [a[0], y, -a[1]], [a[0], y + wall, -a[1]], [b[0], y + wall, -b[1]]], [-e.nx, 0, e.ny], { color: mul(c, 0.8), aM: [MADE.stone] }); } this.ledge(this.parts, inner, y + wall, y + wall + 0.13, 0.4, style === 'old' ? [0.42, 0.40, 0.35] : ZINC, MADE.stone);
    const [hx, hy] = at(-0.35, 0.3); this.crate(this.parts, hx, hy, y, y + 3.1, s.tx, s.ty, Math.min(6, g * 0.6), Math.min(4.2, g * 0.42), mul(c, 0.9), MADE.stone); this.crate(this.small, hx, hy, y + 3.1, y + 3.25, s.tx, s.ty, Math.min(6.3, g * 0.63), Math.min(4.5, g * 0.45), ZINC, MADE.metal);
    for (let i = 0; i < (g > 9 ? 5 : 3); i++) { const [x, yy] = at(-0.62 + 0.36 * i, -0.5 + 0.22 * R(i + 20)), h = 1.2 + R(i + 30) * 0.9; this.crate(this.parts, x, yy, y + 0.25, y + h, s.tx, s.ty, 2.1, 1.6, mul(ZINC, 0.7 + 0.5 * R(i + 40)), MADE.metal); this.drum(this.small, x, yy, y + h, y + h + 0.14, 0.62, 0.62, IRON, MADE.metal, 10); }
    { const [x, yy] = at(0.1, -0.12); this.crate(this.small, x, yy, y + 0.3, y + 0.85, s.tx, s.ty, g * 0.9, 0.7, ZINC, MADE.metal); }
    if (style === 'old' && !tall) { // a timber tank on legs
      const [x, yy] = at(0.5, 0.36), r = 1.9, b = y + 3.4; for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) this.crate(this.parts, x + u * 1.15, yy + v * 1.15, y, b, 1, 0, 0.16, 0.16, IRON, MADE.metal); this.crate(this.parts, x, yy, b, b + 0.2, 1, 0, 3.4, 3.4, IRON, MADE.metal); this.drum(this.parts, x, yy, b + 0.2, b + 3.9, r, r * 0.95, [0.17, 0.115, 0.075], MADE.wood, 16); this.drum(this.parts, x, yy, b + 3.9, b + 5.1, r * 1.08, 0, [0.12, 0.10, 0.085], MADE.wood, 16); for (let j = 0; j < 4; j++) this.drum(this.small, x, yy, b + 0.6 + j * 0.85, b + 0.68 + j * 0.85, r + 0.03, r + 0.03, IRON, MADE.metal, 16); }
    if (tall) { this.crate(this.parts, cx, cy, y, y + 5.5, s.tx, s.ty, g * 0.95, g * 0.8, mul(c, 0.7), MADE.metal); if (q.h > 120) { const h = 10 + q.h * 0.09; this.drum(this.parts, cx, cy, y + 5.5, y + 5.5 + h, 0.35, 0.08, ZINC, MADE.metal, 6); this.drum(this.small, cx, cy, y + 5.4 + h, y + 5.9 + h, 0.22, 0.22, [1, 0.05, 0.02], MADE.beacon, 6); } }
  }
  /** Iron stairs down the front of an old building. */
  private escape(s: Side, y0: number, y1: number, sty: number, u: number) {
    const w = 3.3, out = 1.05, n = Math.round((y1 - y0) / sty), S = this.small, thin = 0.035, bars = this.low ? 6 : 11; for (let i = 0; i < n; i++) {
      const y = y0 + i * sty + 0.55; this.box(S, s, u, u + w, y - 0.07, y, 0, out, IRON, MADE.metal); this.box(S, s, u, u + w, y + 0.98, y + 1.03, out - thin, out, IRON, MADE.metal); for (let k = 0; k <= bars; k++) this.box(S, s, u + (w - thin) * (k / bars), u + (w - thin) * (k / bars) + thin, y, y + 1, out - thin, out, IRON, MADE.metal, false); for (const e of [u, u + w - thin]) this.box(S, s, e, e + thin, y + 0.98, y + 1.03, 0, out, IRON, MADE.metal);
      if (i + 1 < n) { const steps = this.low ? 7 : 11, lr = i % 2 ? 1 : -1; for (let k = 0; k < steps; k++) { const f = (k + 0.5) / steps, c = u + w / 2 + lr * (f - 0.5) * (w - 1), h = y + f * sty; this.box(S, s, c - 0.14, c + 0.14, h - 0.03, h, 0.35, 0.85, IRON, MADE.metal, false); } }
    }
  }

  // ---- whole buildings ----
  add(q: Plot) {
    const R = (k: number) => chance(q.id, 700, k), pick = <T,>(l: readonly T[], k: number) => l[Math.min(l.length - 1, Math.floor(R(k) * l.length))], F = q.foot, tower = q.h > 95, r = R(1), kind = tower ? (r < 0.34 ? 'deco' : r < 0.72 ? 'glass' : 'grid') : r < 0.62 ? 'loft' : r < 0.82 ? 'grid' : 'glass', z = q.z, end = z + q.h, base = z + (tower ? 6.2 : 4.9);
    const old = kind === 'loft' || kind === 'deco', skin = kind === 'loft' ? pick(BRICKS, 2) : kind === 'deco' ? pick(STONES, 2) : kind === 'glass' ? pick(METALS, 2) : pick(CONCRETE, 2), trim: RGB = kind === 'loft' ? mul(pick(STONES, 3), 0.9) : kind === 'deco' ? mul(skin, 0.86) : kind === 'glass' ? (R(3) < 0.5 ? [0.07, 0.07, 0.075] : [0.30, 0.28, 0.25]) : mul(skin, 0.75), stuff = kind === 'glass' ? MADE.metal : MADE.stone;
    const face = kind === 'loft' ? FACE.brick : kind === 'deco' ? FACE.stone : kind === 'glass' ? FACE.curtain : FACE.concrete, o: Openings = kind === 'loft' ? { bay: 2.5 + R(4) * 1.4, sty: 3.6, w: 0.56 + R(5) * 0.14, h: 0.60, sill: 0.22, deep: 0.24 } : kind === 'deco' ? { bay: 2.2 + R(4) * 0.6, sty: 3.7, w: 0.52, h: 0.62, sill: 0.20, deep: 0.30 } : kind === 'glass' ? { bay: 1.5 + R(4) * 0.5, sty: 3.95, w: 0.93, h: 0.74 + R(5) * 0.16, sill: 0.05, deep: 0.05 } : { bay: 2.8 + R(4) * 1.2, sty: 3.6, w: 0.80, h: 0.72, sill: 0.14, deep: 0.55 };
    // Street level.
    const S = sides(F), fronts = S.map((s) => s.l > 5 && q.open(s)), lead = fronts.reduce((a, f, i) => (f && (a < 0 || S[i].l > S[a].l) ? i : a), -1);
    S.forEach((s, i) => { if (fronts[i]) this.shops(s, q, base, trim, stuff, i / 16, i === lead && (tower || R(6) < 0.6)); else { this.wall(s, z - 3, base, { bay: 90, sty: 90, w: 0, h: 0, sill: 0, deep: 0 }, old ? trim : skin, old ? FACE.stone : FACE.concrete, R(7)); } });
    this.ledge(this.parts, F, base - 0.02, base + 0.26, old ? 0.22 : 0.10, trim, stuff); if (old) this.ledge(this.parts, F, base + 0.26, base + 0.36, 0.13, trim, stuff);
    // Each stage of the building, narrower than the last.
    const stages: { p: readonly P2[]; y0: number; y1: number }[] = [], g = girth(F); if (kind === 'deco') { const a = z + q.h * (0.42 + 0.12 * R(8)), b = z + q.h * (0.72 + 0.1 * R(9)); stages.push({ p: F, y0: base, y1: a }, { p: inset(F, g * 0.14), y0: a, y1: b }, { p: inset(F, g * 0.30), y0: b, y1: end }); } else if (tower && R(8) < 0.6) { const a = z + Math.min(q.h * 0.3, 24 + 14 * R(9)); stages.push({ p: F, y0: base, y1: a }, { p: inset(F, g * 0.10 + 0.6), y0: a, y1: end }); } else stages.push({ p: F, y0: base, y1: end });
    stages.forEach(({ p, y0, y1 }, n) => {
      const last = n === stages.length - 1, E = sides(p), sty = (y1 - y0) / Math.max(1, Math.round((y1 - y0) / o.sty)); E.forEach((s, i) => {
        // Brick sides that look at a neighbour have fewer windows.
        const plain = kind === 'loft' && !fronts[i] && s.l > 5; this.wall(s, y0, y1 + 1.05, { ...o, ...(plain ? { bay: 5.2, w: 0.24, h: 0.42, sill: 0.3 } : {}) }, plain ? mul(skin, 0.85) : skin, face, R(10) + i * 0.07 + n * 0.31); if (s.l < 3) return;
        const m = Math.max(1, Math.round(s.l / o.bay)), bay = s.l / m;
        if (kind === 'glass') for (let k = 0; k <= m; k++) { const u = k * bay; this.box(R(11) < 0.5 ? this.parts : this.small, s, Math.max(0, u - 0.045), Math.min(s.l, u + 0.045), y0, y1 + 1, 0, R(11) < 0.5 ? 0.20 : 0.09, mul(skin, 1.25), MADE.metal, true); }
        else if (kind === 'deco') for (let k = 0; k <= m; k++) { const u = k * bay, wide = k % 3 ? 0.17 : 0.36; this.box(this.parts, s, Math.max(0, u - wide), Math.min(s.l, u + wide), y0, y1 + (last ? 2.2 : 1.5) + (k % 3 ? 0 : 0.7), -0.3, k % 3 ? 0.14 : 0.30, mul(skin, 1.05), MADE.stone); }
        else if (kind === 'grid') { for (let k = 0; k <= m; k++) this.box(this.parts, s, Math.max(0, k * bay - 0.2), Math.min(s.l, k * bay + 0.2), y0, y1 + 1, 0, 0.32, mul(skin, 1.04), MADE.stone); for (let y = y0 + sty; y < y1 - 1; y += sty) this.box(this.parts, s, 0, s.l, y - 0.16, y + 0.16, 0, 0.26, skin, MADE.stone); }
        else if (!plain) { const by = Math.max(2, Math.round(m / Math.max(1, Math.round(s.l / 8)))); for (let k = 0; k <= m; k += by) this.box(this.parts, s, Math.max(0, k * bay - 0.26), Math.min(s.l, k * bay + 0.26), y0, y1, 0, 0.13, mul(skin, 1.06), MADE.paint);
          // Stone sills, and an air conditioner here and there.
          const rows = Math.round((y1 - y0) / sty); for (let j = 0; j < rows; j++) for (let k = 0; k < m; k++) { const u = (k + 0.5) * bay, y = y0 + (j + o.sill) * sty, half = (o.w * bay) / 2 + 0.1; this.box(this.small, s, u - half, u + half, y - 0.13, y, 0, 0.12, trim, MADE.stone, !this.low); if (chance(q.id * 31 + i, j * 64 + k, 5) < 0.13) this.box(this.small, s, u - 0.33, u + 0.33, y, y + 0.44, -0.15, 0.34, [0.40, 0.40, 0.37], MADE.metal); } }
      });
      if (kind === 'loft') { // a real cornice, on brackets
        const y = y1 + 0.2; this.ledge(this.parts, p, y1 - 3.8, y1 - 3.6, 0.16, trim, stuff); this.ledge(this.parts, p, y, y + 0.35, 0.28, trim, stuff); this.ledge(this.parts, p, y + 0.35, y + 0.6, 0.62, trim, stuff); this.ledge(this.parts, p, y + 0.6, y + 0.78, 0.78, trim, stuff); E.forEach((s, i) => { if (!fronts[i]) return; const m = Math.round(s.l / 1.1); for (let k = 0; k < m; k++) { const u = ((k + 0.5) * s.l) / m; this.box(this.small, s, u - 0.13, u + 0.13, y - 0.35, y + 0.35, 0, 0.5, trim, stuff); } }); }
      else if (kind === 'deco') this.ledge(this.parts, p, y1 + 0.4, y1 + 0.75, 0.2, trim, stuff); else this.ledge(this.parts, p, y1 + 0.2, y1 + 1.0, kind === 'grid' ? 0.36 : 0.12, trim, stuff);
      if (last) this.roof(p, y1, q, old ? 'old' : 'new', old ? trim : skin, tower); else this.top(p, y1, TAR, MADE.gravel);
    });
    if (kind === 'loft' && q.h < 60 && lead >= 0) { const s = S[lead], sty = (end - base) / Math.max(1, Math.round((end - base) / o.sty)); this.escape(s, base, end - 1, sty, s.l * 0.12); if (s.l > 28) this.escape(s, base, end - 1, sty, s.l * 0.70); }
  }
}

/** Every wall, window, shop front and sign of the kit. `signs` is the sheet of shop names. */
export function wallMaterial(signs: THREE.Texture, low: boolean): THREE.MeshStandardMaterial {
  const nx = next();
  return air(new THREE.MeshStandardMaterial({ roughness: 0.85 }), 'block-wall' + low + (nx ? '-n' : ''), (s) => {
    s.uniforms.uNames = { value: signs };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aU, aV, aC; attribute vec2 aS; varying vec2 vU; flat varying vec2 vB; flat varying vec4 vV, vC; flat varying vec2 vS; flat varying vec3 vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = aU.xy; vB = aU.zw; vV = aV; vC = aC; vS = aS; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D uNames; varying vec2 vU; flat varying vec2 vB; flat varying vec4 vV, vC; flat varying vec2 vS; flat varying vec3 vN; float gRough, gGlass; vec3 gEmit, gNorm;
      float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float inBox(vec2 p, vec2 h, float e) { vec2 d = (h - abs(p)) / e + 0.5; return clamp(d.x, 0.0, 1.0) * clamp(d.y, 0.0, 1.0); }
      vec3 hue(float r) { vec3 c = 0.5 + 0.5 * cos(6.2832 * (r + vec3(0.0, 0.33, 0.67))); return mix(vec3(dot(c, vec3(0.33))), c, 0.30 + 0.45 * fract(r * 17.3)) * (0.45 + 0.75 * fract(r * 5.7)); } // mostly quiet colours, now and then a loud one
      // A furnished room, looked into from the point q on its glass (metres from the left and up) along d. Rooms are lit from the ceiling.
      vec3 room(vec2 q, vec3 d, vec3 size, float r, float store, float e) {
        d.xy = mix(vec2(-1.0), vec2(1.0), step(vec2(0.0), d.xy)) * max(abs(d.xy), vec2(1e-4)); vec3 inv = 1.0 / d; float tx = ((d.x > 0.0 ? size.x : 0.0) - q.x) * inv.x, ty = ((d.y > 0.0 ? size.y : 0.0) - q.y) * inv.y, tz = size.z * inv.z, t = min(tz, min(tx, ty)); vec3 h = vec3(q, 0.0) + d * t;
        vec3 tone = mix(vec3(0.62, 0.58, 0.50), mix(vec3(0.40, 0.46, 0.48), vec3(0.55, 0.38, 0.27), step(0.5, fract(r * 7.0))), step(0.45, fract(r * 13.0))), c; float glowing = 0.0;
        if (t == tz) { c = tone; vec2 a = vec2(h.x - size.x * (0.3 + 0.4 * fract(r * 5.0)), h.y - 1.75); c = mix(c, hue(fract(r * 29.0)) * 0.35, inBox(a, vec2(0.55, 0.38), e)); if (store > 0.5) { vec2 k = vec2(h.x / 0.36, h.y / 0.52), f = fract(k); vec3 g = hue(h1(floor(k) + r * 50.0)) * 0.5 + 0.1; c = mix(tone * 0.4, g, step(h.y, 2.6) * step(0.14, f.x) * step(f.y, 0.3 + 0.5 * h1(floor(k) + 9.0))); } }
        else if (t == ty) { if (d.y > 0.0) { c = vec3(0.70); vec2 k = abs(fract(vec2(h.x / 1.9, h.z / 1.7)) - 0.5); glowing = step(k.x, 0.30) * step(k.y, 0.11); } else c = mix(vec3(0.20, 0.13, 0.08), vec3(0.16, 0.17, 0.19), step(0.5, fract(r * 17.0))); }
        else c = tone * 0.8;
        // Desks, shelves, plants and people stand on two planes across the room.
        ${low ? '' : `for (int i = 0; i < 2; i++) { float z = size.z * (i == 0 ? 0.62 : 0.24), tf = z * inv.z; if (tf > t) continue; vec3 p = vec3(q, 0.0) + d * tf; float wide = store > 0.5 ? 1.15 : 1.5, n = floor(p.x / wide), a = h1(vec2(n + float(i) * 17.0, r * 301.0)); vec2 o = vec2((fract(p.x / wide) - 0.5) * wide, p.y); if (a < 0.35) continue; float m = 0.0; vec3 k = vec3(0.10, 0.075, 0.055);
          if (a < 0.60) { m = max(inBox(o - vec2(0.0, 0.72), vec2(0.62, 0.05), e), inBox(o - vec2(0.0, 0.35), vec2(0.5, 0.35), e) * step(0.5, fract(a * 40.0))); float scr = inBox(o - vec2(0.1, 1.05), vec2(0.27, 0.17), e) * (1.0 - store); if (scr > 0.5) { m = 1.0; k = vec3(0.10, 0.16, 0.22) * 2.0; } }
          else if (a < 0.78) { m = inBox(o - vec2(0.0, 0.95), vec2(0.42, 0.95), e); k = mix(vec3(0.09, 0.06, 0.04), hue(h1(floor(o * vec2(9.0, 3.0)) + r)) * 0.4, step(0.2, fract(o.y * 3.0))); }
          else if (a < 0.90) { float lean = o.x + 0.05 * sin(a * 90.0); m = max(max(inBox(vec2(lean, o.y - 1.12), vec2(0.21 - 0.05 * abs(o.y - 1.2), 0.34), e), inBox(vec2(lean, o.y - 0.42), vec2(0.15, 0.42), e)), 1.0 - smoothstep(0.115 - e, 0.115 + e, length(vec2(lean, o.y - 1.62)))); k = mix(hue(a * 31.0) * 0.28, vec3(0.30, 0.18, 0.12), step(1.49, o.y)); if (o.y < 0.8) k = vec3(0.03, 0.035, 0.05); }
          else { m = max(inBox(o - vec2(0.0, 0.25), vec2(0.17, 0.25), e), step(length((o - vec2(0.0, 1.0)) * vec2(1.3, 0.8)) + 0.14 * sin(o.x * 38.0) * sin(o.y * 31.0), 0.46)); k = o.y > 0.5 ? vec3(0.04, 0.10, 0.03) : vec3(0.22); }
          if (m > 0.5) { c = k; h = p; t = tf; glowing = 0.0; } }`}
        vec3 lamp = h - vec3(size.x * 0.5, size.y - 0.3, size.z * 0.4); return c * (0.42 + 1.5 / (1.0 + 0.32 * dot(lamp, lamp))) + glowing * 2.6; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 vv = vWp - cameraPosition; float pd = length(vv); vv /= pd; vec3 nW = normalize(vN), Tn = vec3(nW.z, 0.0, -nW.x), d = vec3(dot(vv, Tn), vv.y, max(-dot(vv, nW), 0.02)); float kind = vC.a, seed = vS.x, far_ = 0.0; vec2 px = max(fwidth(vU), vec2(1e-4)); float e = max(px.x, px.y); gRough = 0.88; gGlass = 0.0; gEmit = vec3(0.0); gNorm = nW; vec3 day = uAmb * 0.16 + uSunC * 0.006;
      float n1 = texture2D(uNoise, vU * 0.62 + seed).g, n2 = texture2D(uNoise, vU * 0.043 + seed * 3.0).r${nx ? ', n3 = texture2D(uNoise, vU * 2.15 + seed * 1.7).g' : ''};
      if (kind > 6.5) { // a door of glass in a frame, or a pair
        vec3 r = room(vec2(vU.x, vU.y), d, vec3(vB.x, 3.3, 6.0), vV.z, 1.0 - vV.y, e); ${nx ? 'r = r / (1.0 + r * 0.38);' : ''} vec3 lit = mix(vec3(1.0, 0.74, 0.46), vec3(0.95, 0.95, 1.0), step(0.6, fract(seed * 7.0))); diffuseColor.rgb = vec3(${nx ? '0.022, 0.028, 0.036' : '0.015'}); gRough = 0.07; gGlass = 1.0; float bar = max(smoothstep(0.05 + e, 0.05, abs(vU.y - 1.02) - 0.02), smoothstep(0.08 + e, 0.08, abs(vU.y - 2.35)));
        if (bar > 0.5) { diffuseColor.rgb = ${nx ? 'max(vC.rgb, vec3(0.065, 0.070, 0.078))' : 'vC.rgb'}; gRough = 0.35; gGlass = 0.0; } else gEmit = r * (day * 0.9 + uNight * lit * 0.55); }
      else if (kind > 5.5) { // the name over a shop, on enamel, glass or painted boards
        float ink; vec2 u = vU / vB; u.x = (u.x - 0.5) * max(1.0, vB.x / (vB.y * 9.3)) + 0.5; u.y = (u.y - 0.5) * 1.12 + 0.5; float N = floor(vV.x + 0.5); ink = step(0.0, u.x) * step(u.x, 1.0) * step(0.0, u.y) * step(u.y, 1.0) * texture2D(uNames, vec2((mod(N, 2.0) + clamp(u.x, 0.01, 0.99)) * 0.5, 1.0 - (floor(N * 0.5) + 1.0 - clamp(u.y, 0.04, 0.96)) / 16.0)).r;
        vec3 back = vV.y < 0.4 ? vC.rgb * 0.8 + 0.01 : vV.y < 0.7 ? hue(seed) * hue(seed) * 0.30 : vec3(0.60, 0.57, 0.50), text = vV.y < 0.7 ? vec3(0.82, 0.77, 0.66) : hue(seed * 3.0) * 0.12; diffuseColor.rgb = mix(back, text, ink) * (0.9 + 0.2 * n1); gRough = 0.4; gEmit = uNight * (vV.y < 0.7 ? mix(back * 0.35, mix(vec3(1.0, 0.86, 0.62), 0.3 + hue(seed * 5.0), step(0.4, vV.y)) * 1.7, ink) : mix(back, text, ink) * 1.25); }
      else if (kind > 4.5) { // shop glass, with the window display close behind it
        float w = vB.x, open_ = step(0.12, fract(seed * 91.0)); vec3 lit = mix(vec3(1.0, 0.74, 0.46), vec3(0.95, 0.96, 1.0), step(0.6, fract(seed * 7.0))), r = room(vec2(vU.x, vU.y + vV.y), d, vec3(w, 3.4, 5.5), vV.x, 1.0 - vV.z, e); ${nx ? 'r = r / (1.0 + r * 0.38);' : ''} diffuseColor.rgb = vec3(${nx ? '0.020, 0.026, 0.034' : '0.012'}); gRough = 0.05; gGlass = 1.0;
        float tf = 0.55 / d.z; vec2 p = vU + d.xy * tf; if (vV.z < 0.5 && p.x > 0.0 && p.x < w && p.y > 0.0) { float c = 0.62, a = h1(vec2(floor(p.x / c), floor(seed * 400.0))); vec2 o = vec2((fract(p.x / c) - 0.5) * c, p.y); float m = 0.0; vec3 k = hue(a * 5.0) * 0.45 + 0.05;
          if (vV.x < 0.4) { float y = o.y - 0.22, x = abs(o.x + 0.02 * sin(a * 50.0)), coat = step(0.5, fract(a * 13.0)), body = y > 1.28 ? 0.045 : y > 0.75 ? mix(0.12, 0.19, smoothstep(0.75, 1.25, y)) : mix(0.15 + 0.05 * coat, 0.12, smoothstep(0.35, 0.75, y)), leg = step(0.03, x) * step(x, 0.10) * step(0.0, y) * step(y, 0.5), arm = step(abs(x - mix(0.25, 0.205, smoothstep(0.6, 1.2, y))), 0.032) * step(0.62, y) * step(y, 1.24); if (a < 0.72) { m = max(max(step(x, body) * step(mix(0.45, 0.25, coat), y) * step(y, 1.38), max(leg, arm)), step(length(vec2(x, (y - 1.50) * 0.82)), 0.085)); k = y > 1.26 ? vec3(0.50, 0.47, 0.42) : leg > 0.5 && y < 0.45 ? vec3(0.05, 0.05, 0.07) : k * (0.8 + 0.35 * step(0.012, x)); } if (o.y < 0.22) { m = 1.0; k = vec3(0.42, 0.38, 0.32); } } // dressed figures
          else { float shelf = floor(o.y / 0.5), b = h1(vec2(floor(p.x / 0.31), shelf + seed * 90.0)); vec2 v = vec2((fract(p.x / 0.31) - 0.5) * 0.31, fract(o.y / 0.5) * 0.5); m = step(shelf, 1.5) * step(0.25, b) * inBox(v - vec2(0.0, 0.03 + 0.17 * b), vec2(0.05 + 0.08 * fract(b * 7.0), 0.17 * b), e); k = hue(b * 9.0) * 0.5 + 0.05; m = max(m, step(o.y, 1.02) * step(0.46, fract(o.y / 0.5 + 0.03) * 0.5)); }
          if (m > 0.5) r = k * (1.1 + 1.1 * smoothstep(0.0, 2.2, o.y)); }
        vec2 edge = min(vU, vec2(1e3, vB.y - vU.y)); float bar = 1.0 - smoothstep(0.045, 0.045 + e, min(edge.y, abs(vU.y - (vB.y - 0.62)))); r *= 0.75 + 0.25 * n1; gEmit = r * (day * 1.0 + uNight * lit * open_ * 0.62 + uNight * 0.012); if (bar > 0.5) { diffuseColor.rgb = ${nx ? 'max(vC.rgb, vec3(0.065, 0.070, 0.078))' : 'vC.rgb'}; gRough = 0.35; gGlass = 0.0; gEmit = vec3(0.0); } }
      else {
        // ---- the wall itself ----
        float top = vS.y - vU.y; vec3 wall = vC.rgb * (0.82 + 0.36 * n2); vec2 bay = vB, g = vU / bay, c = floor(g), p = (fract(g) - 0.5) * bay; vec2 hw = 0.5 * vV.xy * bay; vec2 q = p - vec2(0.0, (vV.z + 0.5 * vV.y - 0.5) * bay.y); float has = step(0.01, vV.x) * step(1.0, vS.y - 1.05 - c.y * bay.y);
        float fine = 1.0 - smoothstep(0.010, 0.05, e); vec2 slope = vec2(0.0); float joint = 0.0;
        if (kind < 0.5) { vec2 k = vU / vec2(0.215, 0.075); k.x += 0.5 * step(0.5, fract(k.y * 0.5)); vec2 f = abs(fract(k) - 0.5), m = smoothstep(vec2(0.455, 0.40), vec2(0.49, 0.47), f); joint = max(m.x, m.y); float a = h1(floor(k) + floor(seed * 50.0)); wall *= mix(1.0, 0.72 + 0.56 * a, fine); wall = mix(wall, vec3(0.30, 0.28, 0.25) * (0.8 + 0.4 * n1), joint * fine * 0.8); slope = sign(fract(k) - 0.5) * m * 0.30 * fine; ${nx ? 'gRough = mix(0.82, 0.96, joint) - 0.08 * n3; slope += vec2(n3 - 0.5, n1 - 0.5) * 0.14 * fine;' : ''} }
        else if (kind < 1.5) { vec2 k = vU / vec2(1.25, 0.62); k.x += 0.5 * step(0.5, fract(k.y * 0.5)); vec2 f = abs(fract(k) - 0.5) * vec2(1.25, 0.62), m = smoothstep(vec2(0.612, 0.298), vec2(0.622, 0.308), f); float fd = 1.0 - smoothstep(0.02, 0.12, e); wall *= mix(1.0, 0.90 + 0.2 * h1(floor(k) + 3.0), fd); wall *= 1.0 - 0.42 * max(m.x, m.y) * fd; slope = sign(fract(k) - 0.5) * m * 0.25 * fd; ${nx ? 'gRough = 0.72 + 0.18 * n1; slope += vec2(n3 - 0.5, n1 - 0.5) * 0.10 * fd;' : ''} }
        else if (kind < 2.5) { wall *= 0.9 + 0.2 * h1(c + seed * 70.0); ${nx ? 'wall = max(wall, vec3(0.068, 0.075, 0.088)); float spand = smoothstep(0.0, 0.14, abs(fract(g.y) - 0.5)); wall *= 0.86 + 0.16 * spand; gRough = 0.24 + 0.14 * n1; slope = vec2(n3 - 0.5, n1 - 0.5) * 0.05 * fine;' : 'gRough = 0.38;'} }
        else { vec2 k = abs(fract(vU / vec2(bay.x, bay.y)) - 0.5) * bay; wall *= 1.0 - 0.3 * smoothstep(0.02 + e, 0.0, min(bay.x * 0.5 - k.x, bay.y * 0.5 - k.y)); wall *= 0.92 + 0.16 * n1; ${nx ? 'gRough = 0.76 + 0.16 * n1; slope = vec2(n3 - 0.5, n1 - 0.5) * 0.10 * fine;' : ''} }
        wall *= 1.0 + (n1 - 0.5) * 0.35 * (1.0 - smoothstep(0.02, 0.2, e)); { float run = texture2D(uNoise, vec2(vU.x * 0.9 + seed, vU.y * 0.03)).g; wall *= 1.0 - (vV.x > 0.01 ? 0.32 : 0.12) * smoothstep(0.45, 0.75, run) * exp(-max(top - 1.0, 0.0) * 0.12) * step(kind, 3.5); float under = has * step(abs(q.x), hw.x + 0.08) * smoothstep(-hw.y - 1.1, -hw.y, q.y) * step(q.y, -hw.y); wall *= 1.0 - 0.30 * under * run; } // soot from the top, streaks under the sills
        vec3 col = wall; float r1 = h1(c + floor(seed * 911.0)), r2 = h1(c * 1.7 + floor(seed * 377.0)), floorR = h1(vec2(c.y, floor(seed * 311.0)));
        // Who is in: offices light up by the floor, flats a room at a time.
        float office = step(1.5, kind) + step(0.5, kind) * step(kind, 1.5) * step(0.4, fract(seed * 9.0)); float group = office > 0.5 ? floor(c.x / (2.0 + floor(3.0 * floorR))) : c.x; float who = h1(vec2(group, c.y) + floor(seed * 733.0)), busy = mix(0.44, clamp(0.24 + 0.75 * floorR * floorR, 0.0, 0.88), office), on = step(1.0 - busy, who); float warm = office > 0.5 ? step(${nx ? '0.42' : '0.72'}, fract(seed * 23.0 + 0.4 * floorR + r2 * 0.25)) : step(r2, 0.85);
        ${nx
          ? `float accent = step(0.91, fract(r1 * 23.7 + r2 * 11.3));
        vec3 warmCol = mix(vec3(1.0, 0.52, 0.20), vec3(1.0, 0.76, 0.46), r1);
        vec3 coolCol = mix(vec3(0.66, 0.82, 0.98), vec3(0.84, 0.89, 0.96), r2);
        vec3 hospCol = mix(vec3(0.38, 0.84, 0.82), vec3(1.0, 0.56, 0.44), fract(r2 * 13.0));
        vec3 lamp = mix(mix(coolCol, warmCol, warm), hospCol, accent) * (0.36 + 0.52 * fract(who * 17.0));`
          : `vec3 lamp = mix(vec3(0.82, 0.93, 1.0), mix(vec3(1.0, 0.56, 0.24), vec3(1.0, 0.78, 0.50), r1), warm) * (0.35 + 0.75 * fract(who * 17.0));`}
        float cover = inBox(q, hw, e) * has, mean = 4.0 * hw.x * hw.y / (bay.x * bay.y) * has; vec2 cells = px / bay; far_ = smoothstep(0.25, 0.7, max(cells.x, cells.y)); vec3 dim = vec3(${nx ? '0.042, 0.056, 0.072' : '0.035, 0.045, 0.052'}); // what a window comes to when it is too small to see into
        float glass = 0.0; if (cover > 0.5 && far_ < 1.0) {
          float deep = vV.w, tg = deep / d.z; vec2 a = q + d.xy * tg; bool side = abs(a.x) > hw.x || abs(a.y) > hw.y; if (side) { // the edge of the opening
            vec2 t2 = (hw * sign(d.xy) - q) / d.xy; float tt = min(t2.x, t2.y); bool lr = t2.x < t2.y; gNorm = lr ? -Tn * sign(d.x) : vec3(0.0, -sign(d.y), 0.0); col = wall * (lr ? 0.82 : d.y > 0.0 ? 0.55 : 1.08) * (1.0 - 0.35 * tt * d.z / max(deep, 0.01)); }
          else { // frame, then glass, then whatever is behind it
            float fr = kind > 1.5 && kind < 2.5 ? ${nx ? '0.042' : '0.035'} : 0.065; vec2 k = hw - abs(a); float bars = min(k.x, k.y); if (kind < 1.5) bars = min(bars, abs(a.y - 0.05) - 0.005); else if (kind > 2.5) bars = min(bars, abs(a.x) + 0.01); vec3 frame = kind < 0.5 ? mix(vec3(0.42, 0.40, 0.36), vec3(${nx ? '0.06, 0.08, 0.075' : '0.03, 0.05, 0.045'}), step(0.5, fract(seed * 3.3))) : vec3(${nx ? '0.085, 0.092, 0.105' : '0.05, 0.052, 0.055'}); float isBar = 1.0 - smoothstep(fr - e * 0.5, fr + e * 0.5, bars);
            glass = 1.0; col = vec3(${nx ? '0.020, 0.028, 0.038' : '0.012, 0.016, 0.018'}); gRough = ${nx ? '0.045' : '0.05'}; gNorm = normalize(nW + (Tn * (r1 - 0.5) + vec3(0.0, r2 - 0.5, 0.0)) * 0.022 + (texture2D(uNoise, vU * 0.21 + r1).rgb - 0.5).xzy * 0.012);
            float near_ = 1.0 - smoothstep(0.02, 0.09, e); vec3 inside; float rw = office > 0.5 ? bay.x * 3.0 : bay.x; vec2 at = vec2(a.x + bay.x * 0.5 + (office > 0.5 ? mod(c.x, 3.0) * bay.x : 0.0), a.y + (vV.z + 0.5 * vV.y) * bay.y); vec3 flat_ = vec3(0.55, 0.50, 0.42); inside = near_ > 0.0 ? mix(flat_, room(at, d, vec3(rw, bay.y - 0.35, office > 0.5 ? 7.0 : 4.2), office > 0.5 ? h1(vec2(floor(c.x / 3.0), c.y) + seed) : r1, 0.0, max(e, 0.012)), near_) : flat_;
            float blind = step(0.58, r2) * step(1.0 - (0.15 + 0.85 * fract(r2 * 31.0)), 0.5 + 0.5 * a.y / hw.y), drape = (1.0 - office) * step(0.45, fract(r1 * 19.0)) * step(hw.x * (0.45 + 0.35 * r1), abs(a.x)); if (blind > 0.5) inside = vec3(0.62, 0.58, 0.50) * (office > 0.5 ? 0.80 + 0.2 * step(0.35, fract(a.y * 16.0)) : 1.0) * 0.62; else if (drape > 0.5) inside = mix(vec3(0.60, 0.54, 0.44), hue(r1 * 7.0) * 0.4, step(0.6, fract(r1 * 41.0))) * (0.65 + 0.35 * sin(a.x * 55.0));
            ${nx
              ? `float vGrad = mix(0.58, 1.12, smoothstep(-hw.y, hw.y, a.y));
            float hVig = 1.0 - 0.26 * pow(clamp(abs(a.x) / max(hw.x, 0.05), 0.0, 1.0), 2.0);
            float midMul = 1.0 - (1.0 - smoothstep(0.018, 0.018 + e * 1.1, abs(a.x))) * 0.72 * step(0.8, hw.x);
            vec3 compIn = (inside / (1.0 + inside * 0.88)) * vGrad * hVig * midMul;
            gEmit = compIn * (day * (blind + drape > 0.5 ? 1.15 : 0.62) + uNight * (on * lamp * 0.74 + vec3(0.042, 0.064, 0.105)));`
              : `gEmit = inside * (day * (blind + drape > 0.5 ? 1.2 : 0.62) + uNight * (on * lamp * 0.95 + 0.004));`}
            if (isBar > 0.5) { col = frame; gRough = ${nx ? '0.34' : '0.5'}; glass = 0.0; gEmit = vec3(0.0); gNorm = nW; } } }
        else if (dot(slope, slope) > 0.0) gNorm = normalize(nW + Tn * slope.x + vec3(0.0, slope.y, 0.0));
        // From further off the windows run together.
        float some = mix(cover, mean, far_); diffuseColor.rgb = mix(col, mix(wall, dim, some), far_); gGlass = mix(glass, some, far_); gRough = mix(gRough, mix(0.8, 0.12, some), far_); gEmit = mix(gEmit, some * vec3(0.55, 0.50, 0.42) * (day * 0.62 + uNight * (${nx ? 'mix(on, busy, smoothstep(0.7, 1.6, max(cells.x, cells.y))) * lamp * 0.76 + vec3(0.015, 0.024, 0.040)' : 'mix(on, busy, smoothstep(0.7, 1.6, max(cells.x, cells.y))) * lamp * 0.95'})), far_); if (far_ > 0.5) gNorm = nW;
      }
      diffuseColor.rgb = min(diffuseColor.rgb, vec3(0.8));`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mat3(viewMatrix) * gNorm);').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      // Glass low in a street mirrors the buildings across it more than the sky.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      ${nx
        ? `{ vec3 rr = reflect(vv, gNorm); float h = vWp.y + rr.y / max(length(rr.xz), 0.05) * 22.0, sky = smoothstep(22.0, 95.0, h);
        float ndv = clamp(dot(gNorm, -vv), 0.0, 1.0), fres = pow(1.0 - ndv, 4.0);
        reflectedLight.indirectSpecular *= mix(1.0, mix(0.48, 1.0, sky), gGlass) * mix(0.76, 1.0, gGlass);
        if (uNight > 0.01 && gGlass > 0.01) {
          float cld = 0.78 + 0.44 * texture2D(uNoise, rr.xz / (abs(rr.y) + 0.35) * 0.22 + vec2(uT * 0.0018, 0.0)).r;
          vec3 nightSkyRef = mix(vec3(0.095, 0.145, 0.245), vec3(0.042, 0.072, 0.148), clamp(rr.y * 1.4 + 0.15, 0.0, 1.0)) * cld;
          float oppWin = smoothstep(0.50, 0.84, texture2D(uNoise, vec2(atan(rr.z, rr.x) * 3.8 + vWp.x * 0.015, rr.y * 9.5 + vWp.y * 0.04)).g);
          vec3 canyonRef = mix(vec3(0.28, 0.18, 0.09), vec3(0.16, 0.22, 0.32), step(0.5, fract(vWp.x * 0.07))) * oppWin * smoothstep(0.38, -0.15, rr.y) * exp(-max(vWp.y - 10.0, 0.0) * 0.018);
          reflectedLight.indirectSpecular += uNight * gGlass * mix(0.42, 1.0, fres) * (nightSkyRef * mix(0.85, 1.55, sky) + canyonRef * 0.95);
        } }`
        : `{ vec3 rr = reflect(vv, gNorm); float h = vWp.y + rr.y / max(length(rr.xz), 0.05) * 22.0, sky = smoothstep(30.0, 110.0, h); reflectedLight.indirectSpecular *= mix(1.0, mix(0.16, 1.0, sky), gGlass) * mix(0.55, 1.0, gGlass); }`}`)
      .replace('#include <emissivemap_fragment>', nx
        ? `{
          float ndv = clamp(dot(gNorm, -vv), 0.0, 1.0), fres = pow(1.0 - ndv, 3.2);
          float moonWrap = clamp(dot(gNorm, uKey) * 0.5 + 0.5, 0.0, 1.0);
          float hLift = smoothstep(0.0, 65.0, vWp.y);
          float streetWash = exp(-max(vWp.y - 4.0, 0.0) * 0.065);
          vec3 baseMat = max(diffuseColor.rgb, vec3(0.12, 0.14, 0.18));
          vec3 moonSkyLift = uNight * (1.0 - gGlass * 0.65) * baseMat * (vec3(0.16, 0.22, 0.34) * (0.48 + 0.52 * moonWrap) + vec3(0.08, 0.12, 0.22) * fres * (0.45 + 0.55 * hLift));
          vec3 warmUplight = uNight * vec3(1.0, 0.64, 0.32) * streetWash * ((0.065 + 0.24 * baseMat) * (1.0 - 0.55 * gGlass) + gGlass * (0.032 + 0.085 * fres)) * (0.85 + 0.30 * n2);
          totalEmissiveRadiance += gEmit + moonSkyLift + warmUplight + STREETLIT * diffuseColor.rgb * vec3(1.0, 0.56, 0.22) * exp(-max(vWp.y - 6.0, 0.0) * 0.20) * 0.34;
        }`
        : 'totalEmissiveRadiance += gEmit + STREETLIT * diffuseColor.rgb * vec3(1.0, 0.56, 0.22) * exp(-max(vWp.y - 6.0, 0.0) * 0.20) * 0.30;');
  });
}

/** Ledges, piers, roofs and ironwork. */
export function partMaterial(low: boolean): THREE.MeshStandardMaterial {
  const nx = next();
  const mat = air(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), 'block-part' + low + (nx ? '-n' : ''), (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aM; flat varying float vM; flat varying vec3 vN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = aM; vN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nflat varying float vM; flat varying vec3 vN;').replace('#include <color_fragment>', `#include <color_fragment>
      vec2 flatP = abs(vN.y) > 0.7 ? vWp.xz : vec2(dot(vWp.xz, vec2(vN.z, -vN.x)), vWp.y); float pe = max(fwidth(flatP.x), fwidth(flatP.y)), n1 = texture2D(uNoise, flatP * 0.55).g, n2 = texture2D(uNoise, flatP * 0.07).r, near_ = 1.0 - smoothstep(0.02, 0.2, pe), rough_ = 0.82, metal_ = 0.0;
      if (vM > 0.5 && vM < 1.5) { rough_ = ${nx ? '0.32 + 0.24 * n1' : '0.42 + 0.3 * n1'}; metal_ = ${nx ? '0.68' : '0.55'}; diffuseColor.rgb *= 0.8 + 0.4 * n2; ${nx ? 'diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.058, 0.064, 0.074));' : ''} } else if (vM > 2.5 && vM < 3.5) { diffuseColor.rgb *= 0.65 + 0.8 * n1 * near_ + 0.35 * (1.0 - near_); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045), 0.25 * smoothstep(0.45, 0.75, n2)); rough_ = 0.95; }
      else if (vM > 4.5 && vM < 5.5) diffuseColor.rgb *= (0.7 + 0.6 * n1) * (0.75 + 0.25 * step(0.08, fract(flatP.x * 5.5))); else { diffuseColor.rgb *= 0.86 + 0.28 * n2; diffuseColor.rgb *= 1.0 + (n1 - 0.5) * 0.4 * near_; if (vN.y > 0.7) diffuseColor.rgb *= 0.78; if (vN.y < -0.7) diffuseColor.rgb *= 0.7; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough_;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal_;')
      .replace('#include <emissivemap_fragment>', nx
        ? `if (vM > 1.5 && vM < 2.5) totalEmissiveRadiance += uNight * vec3(1.0, 0.78, 0.5) * 7.0;
        else if (vM > 5.5) totalEmissiveRadiance += uNight * vec3(1.0, 0.03, 0.02) * 12.0 * step(0.5, fract(uT * 0.45));
        else {
          vec3 vvP = normalize(vWp - cameraPosition);
          vec3 nWP = normalize(vN);
          float ndvP = clamp(dot(nWP, -vvP), 0.0, 1.0), fresP = pow(1.0 - ndvP, 3.2);
          float moonWrapP = clamp(dot(nWP, uKey) * 0.5 + 0.5, 0.0, 1.0);
          float streetWashP = exp(-max(vWp.y - 4.0, 0.0) * 0.075);
          vec3 baseP = max(diffuseColor.rgb, vec3(0.11, 0.125, 0.155));
          vec3 moonP = uNight * baseP * (vec3(0.15, 0.21, 0.32) * (0.48 + 0.52 * moonWrapP) + vec3(0.08, 0.12, 0.20) * fresP);
          vec3 cityP = uNight * vec3(1.0, 0.64, 0.32) * streetWashP * (0.055 + 0.22 * baseP) * (0.85 + 0.30 * n2);
          totalEmissiveRadiance += moonP + cityP + STREETLIT * diffuseColor.rgb * vec3(1.0, 0.56, 0.22) * exp(-max(vWp.y - 6.0, 0.0) * 0.20) * 0.34;
        }`
        : 'if (vM > 1.5 && vM < 2.5) totalEmissiveRadiance += uNight * vec3(1.0, 0.78, 0.5) * 7.0; else if (vM > 5.5) totalEmissiveRadiance += uNight * vec3(1.0, 0.03, 0.02) * 12.0 * step(0.5, fract(uT * 0.45)); else totalEmissiveRadiance += STREETLIT * diffuseColor.rgb * vec3(1.0, 0.56, 0.22) * exp(-max(vWp.y - 6.0, 0.0) * 0.20) * 0.30;');
  });
  if (!nx) return mat;
  dress(mat, 'concrete', { tint: 1, bump: 0.65, vary: true });
  const before = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader
      .replace('if (uSfK > 0.0) {', 'if (uSfK > 0.0 && !(vM > 1.5 && vM < 2.5) && vM < 5.5) {')
      .replace('roughnessFactor = mix(roughnessFactor, sfR, k);', 'roughnessFactor = mix(roughnessFactor, sfR, (vM > 0.5 && vM < 1.5) ? k * 0.35 : k);');
  };
  mat.customProgramCacheKey = () => `${key}|part-guard`;
  mat.needsUpdate = true;
  return mat;
}
