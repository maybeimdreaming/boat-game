// Ferns under the trees and bushes on the slopes, dealt out like the grass.
import type { World } from '../../sim/world.ts';
import { rng } from '../../sim/traffic.ts';
import { drawing } from '../level.ts';
import { next } from '../look.ts';
import { Growth, cards, growing } from './grass.ts';
import type { Spread } from './grass.ts';

type V = [number, number, number];
/** Where a flat spray and a loose bunch of leaves lie on the foliage sheet of the trees. */
const spray = [0, 0, 0.5, 0.5], bunch = [0, 0.5, 0.5, 0.5];
/** Fronds that arch out from the middle and droop at the tip, each a little different. */
const fern = (n: number) => { const R = rng(5); return cards(Array.from({ length: n }, (_, i) => { const a = i * 2.39996 + R() * 0.3, c = Math.cos(a), s = Math.sin(a), l = 0.72 + R() * 0.38, h = 0.5 + 0.55 * R(), at = (r: number, y: number): V => [c * r * l, y * h, s * r * l], w = 0.25 + 0.06 * R(); return { line: [at(0.02, 0), at(0.34, 0.80), at(0.98, 0.72 - 0.3 * R())], side: [-s * w, 0, c * w] as V, card: spray, along: true }; })); };
/** Bunches of leaves all over a low dome, each facing out and a little up. */
const bush = (n: number) => { const R = rng(9); return cards(Array.from({ length: n }, (_, i) => { const u = (i + 0.4) / n, a = i * 2.39996, e = Math.asin(u) * 0.9, c = Math.cos(a) * Math.cos(e), z = Math.sin(a) * Math.cos(e), y = Math.sin(e), k = 0.18 + 0.34 * R(), h = 0.22 + 0.12 * R(), o: V = [c * k + (R() - 0.5) * 0.16, 0.18 + y * k * 1.25, z * k + (R() - 0.5) * 0.16], roll = R() * 6.283, t: V = [-z, 0, c], nod = (R() - 0.5) * 1.3, b: V = [-c * Math.sin(e + nod), Math.cos(e + nod), -z * Math.sin(e + nod)], C = Math.cos(roll) * h, S = Math.sin(roll) * h, up: V = [b[0] * C - t[0] * S, b[1] * C - t[1] * S, b[2] * C - t[2] * S], side: V = [t[0] * C + b[0] * S, t[1] * C + b[1] * S, t[2] * C + b[2] * S]; return { line: [[o[0] - up[0], o[1] - up[1], o[2] - up[2]], [o[0] + up[0], o[1] + up[1], o[2] + up[2]]] as V[], side, card: bunch }; })); };

export function undergrowth(w: World, free: (x: number, y: number) => boolean): Growth[] {
  const full = drawing.level === 'full', fullNext = full && next();
  const a: Spread = fullNext ? { far: 125, dense: 0.48 } : full ? { far: 85, dense: 0.34 } : { far: 45, dense: 0.13 };
  const b: Spread = fullNext ? { far: 175, dense: 0.15 } : full ? { far: 120, dense: 0.10 } : { far: 80, dense: 0.035 };
  return [
    new Growth(w, free, fern(fullNext ? 11 : full ? 9 : 6), growing('fern', a.far, 0.02, 'float patchy = textureLod(uNoise, aAt.xz / 17.0, 0.0).r; want = g.z * smoothstep(0.30, 0.55, patchy) + g.w * 0.12; size = 0.45 + 0.55 * aHow.x * aHow.x; tint = mix(vec3(0.050, 0.090, 0.024), vec3(0.092, 0.125, 0.036), aHow.w + aHow.x * 0.8);', 0.6), a, 137),
    new Growth(w, free, bush(fullNext ? 20 : full ? 17 : 10), growing('bush', b.far, 0.018, 'want = max(max(g.w * 0.95, g.z * 0.28), max(g.x, g.y) * 0.05); size = 0.8 + 1.5 * aHow.x * aHow.x; high = 0.7 + 0.5 * aHow.w; tint = mix(vec3(0.060, 0.084, 0.028), vec3(0.128, 0.132, 0.060), aHow.w) * (0.55 + 0.6 * position.y);', 1.5), b, 211),
  ];
}
