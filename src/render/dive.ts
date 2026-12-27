// The flight from the driving view down to the screen at the helm: the path the camera takes, in the boat's own frame, and the
// sums that lay a flat page on the screen as it comes nearer. No page or renderer in here, so tests can fly it.
import type { BoatId } from '../sim/boats.ts';

export type V3 = readonly [number, number, number];
/** Where a boat's main screen is: its middle, how far it leans back, and its size in metres. `x` is to starboard, `y` up and `z` astern. */
export interface Glass { x: number; y: number; z: number; tilt: number; w: number; h: number }
/** One moment of the flight. `fov` is across the height of the picture, in degrees. */
export interface Shot { at: [number, number, number]; look: [number, number, number]; fov: number }

/** How much of a smooth step has been taken at `x` between `a` and `b`. */
export const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const LAST = 40, T = Math.tan((LAST * Math.PI) / 360);

/** How near the camera must come for the screen to fill a picture `aspect` wide for its height. */
export const fillAt = (g: Glass, aspect: number) => (aspect > g.w / g.h ? g.w / aspect / 2 / T : g.h / 2 / T);

/** Each boat's way in from astern: how far along, where the camera is and what it looks at. The last leg, to the glass, is worked out. */
const WAY: Record<BoatId, readonly (readonly [number, V3, V3])[]> = {
  runabout: [[0, [0, 6.6, 20], [0, 1.5, -14]], [0.3, [-0.05, 3.7, 8.2], [0, 1.3, -6]], [0.55, [-0.04, 2.2, 2.2], [0.1, 1.45, -2.4]], [0.75, [0.02, 2.12, 0.62], [0.32, 1.35, -0.8]]],
  yacht: [[0, [0, 6.8, 22], [0, 1.8, -14]], [0.3, [0, 3.2, 9.4], [0, 1.7, -6]], [0.55, [0, 2.5, 3.6], [0.1, 1.9, -2.6]], [0.75, [0.05, 2.36, 0.62], [0.4, 1.75, -0.95]]],
  catamaran: [[0, [0, 7, 23], [0, 2, -14]], [0.3, [0, 3.7, 9.6], [0, 2.2, -6]], [0.55, [0, 3, 2.4], [0.1, 2.3, -4]], [0.75, [0.05, 2.86, -1.1], [0.45, 2.2, -2.7]]],
  launch: [[0, [0, 6.8, 21], [0, 1.8, -14]], [0.3, [0, 3.1, 8.8], [0, 1.9, -6]], [0.55, [0, 2.55, 2.4], [0.1, 1.95, -3.6]], [0.75, [0.05, 2.5, -0.75], [0.4, 1.85, -2.3]]],
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const curve = (a: number, b: number, c: number, d: number, t0: number, t1: number, t2: number, t3: number, t: number) => { // a smooth curve through b and c, whatever the gaps between
  const k = (t - t1) / (t2 - t1), m1 = ((c - a) / (t2 - t0)) * (t2 - t1), m2 = ((d - b) / (t3 - t1)) * (t2 - t1), k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * b + (k3 - 2 * k2 + k) * m1 + (-2 * k3 + 3 * k2) * c + (k3 - k2) * m2;
};
/** Where the camera is `u` of the way in, 0 to 1, having set out from `from`. */
export function dive(id: BoatId, g: Glass, aspect: number, from: Shot, u: number): Shot {
  const d = fillAt(g, aspect) * 0.97, end: V3 = [g.x, g.y + Math.sin(-g.tilt) * d, g.z + Math.cos(g.tilt) * d], glass: V3 = [g.x, g.y, g.z], keys = [...WAY[id], [1, end, glass] as const], tall = aspect < 1, r0 = Math.hypot(from.at[0], from.at[2]);
  if (r0 < 3.2) { const k = ease(0, 1, u); return { at: from.at.map((v, i) => mix(v, end[i], k)) as Shot['at'], look: from.look.map((v, i) => mix(v, glass[i], ease(0, 0.6, u))) as Shot['look'], fov: mix(from.fov, LAST, k) }; } // already at the helm
  let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++; const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], e = keys[Math.min(keys.length - 1, i + 2)], go = (n: 1 | 2, j: number) => curve(a[n][j], b[n][j], c[n][j], e[n][j], a[0] - (i ? 0 : 0.3), b[0], c[0], e[0] + (i + 2 < keys.length ? 0 : 0.25), u);
  const at: Shot['at'] = [go(1, 0), go(1, 1), go(1, 2)], look: Shot['look'] = [go(2, 0), go(2, 1), go(2, 2)];
  // It sets out from wherever the camera happens to be, and swings round to come in over the stern: round the boat, not through her.
  const w = 1 - ease(0, 0.42, u), s = WAY[id][0], turn = Math.atan2(from.at[0], from.at[2]), r = Math.hypot(at[0], at[2]) + (r0 - Math.hypot(s[1][0], s[1][2])) * w, th = Math.atan2(at[0], at[2]) + turn * w; if (w > 0) { at[0] = Math.sin(th) * r; at[2] = Math.cos(th) * r; at[1] += (from.at[1] - s[1][1]) * w; for (let j = 0; j < 3; j++) look[j] += (from.look[j] - s[2][j]) * w; }
  const wide = tall ? 62 : 50, near = tall ? 58 : 49; return { at, look, fov: u < 0.55 ? mix(mix(wide, near, u / 0.55), from.fov, w) : mix(near, LAST, ease(0.55, 1, u)) };
}
/** The corners of the glass in the boat's frame: top left, top right, bottom right, bottom left, as somebody at the helm sees them. */
export const corners = (g: Glass): V3[] => ([[-1, 1], [1, 1], [1, -1], [-1, -1]] as const).map(([a, b]) => { const h = (b * g.h) / 2; return [g.x + (a * g.w) / 2, g.y + h * Math.cos(g.tilt), g.z + h * Math.sin(g.tilt)] as const; });

type P2 = readonly [number, number];
/** The 3x3 that takes the unit square to four points, given clockwise from the top left. */
export function square(q: readonly P2[]): number[] {
  const [[a, b], [c, d], [e, g], [i, j]] = q, x1 = c - e, x2 = i - e, x3 = a - c + e - i, y1 = d - g, y2 = j - g, y3 = b - d + g - j, D = x1 * y2 - x2 * y1, p = (x3 * y2 - x2 * y3) / D, r = (x1 * y3 - x3 * y1) / D;
  return [c - a + p * c, i - a + r * i, a, d - b + p * d, j - b + r * j, b, p, r, 1];
}
const put = (m: readonly number[], u: number, v: number): [number, number] => { const w = m[6] * u + m[7] * v + 1; return [(m[0] * u + m[1] * v + m[2]) / w, (m[3] * u + m[4] * v + m[5]) / w]; };
/** The CSS that lays a page of `W` by `H` pixels on the glass whose corners are at `q`, squaring up to the window over the last of the way. */
export function layOn(q: readonly P2[], g: Glass, W: number, H: number, u: number): string {
  const m = square(q), R = g.w / g.h, A = W / H, a = A < R ? A / R : 1, b = A < R ? 1 : R / A, l = 0.5 - a / 2, t = 0.5 - b / 2, z = Math.max(0, (u - 0.86) / 0.14), edge: P2[] = [[0, 0], [W, 0], [W, H], [0, H]];
  const h = square(([[l, t], [l + a, t], [l + a, t + b], [l, t + b]] as const).map((p, i) => { const s = put(m, p[0], p[1]); return [mix(s[0], edge[i][0], z), mix(s[1], edge[i][1], z)] as const; }));
  return `matrix3d(${[h[0] / W, h[3] / W, 0, h[6] / W, h[1] / H, h[4] / H, 0, h[7] / H, 0, 0, 1, 0, h[2], h[5], 0, 1].map((v) => +v.toPrecision(9)).join(',')})`;
}

interface Spot { x: number; y: number; z: number }
/** Whether something `len` long and `tall` high at `at` hides a boat of length `boat` at `b` from a camera at `c`. All in the scene's own metres, `y` up. */
export function inTheWay(c: Spot, b: Spot, boat: number, at: Spot, len: number, tall: number): boolean {
  const dx = b.x - c.x, dz = b.z - c.z, L = Math.hypot(dx, dz) || 1, t = ((at.x - c.x) * dx + (at.z - c.z) * dz) / (L * L), off = Math.abs((at.x - c.x) * dz - (at.z - c.z) * dx) / L;
  if (t < -len / 2 / L || t > 1 - (boat * 0.3) / L || off > len / 2 + boat * 0.35 * Math.max(0, t)) return false; const near = Math.min(1, Math.max(0, t));
  return c.y + (1 - c.y) * near < tall + 0.8;
}
