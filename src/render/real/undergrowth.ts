// Ferns under the trees and bushes on the slopes, dealt out like the grass.
import type { World } from '../../sim/world.ts';
import { rng } from '../../sim/traffic.ts';
import { drawing } from '../level.ts';
import { Growth, cards, growing } from './grass.ts';
import type { Spread } from './grass.ts';
import { CARDS } from './surfaces.ts';

type V = [number, number, number];
/** Fronds that arch out from the middle, each a little different. */
const fern = () => { const R = rng(5); return cards(Array.from({ length: 7 }, (_, i) => { const a = i * 0.898 + R() * 0.3, c = Math.cos(a), s = Math.sin(a), l = 0.85 + R() * 0.3, h = 0.62 + R() * 0.3, at = (r: number, y: number): V => [c * r * l, y * h, s * r * l]; return { line: [at(0.02, 0), at(0.42, 0.78), at(0.95, 0.66)], side: [-s * 0.26, 0, c * 0.26] as V, card: CARDS.fern }; })); };
/** Leafy twigs pointing every way out of a low dome, which is what makes it a bush: a round outline, with the light in its top and gaps between. */
const bush = (n: number) => { const R = rng(9); return cards(Array.from({ length: n }, (_, i) => { const u = (i + 0.5) / n, a = i * 2.39996, e = Math.asin(u) * 0.95 + 0.05, c = Math.cos(a) * Math.cos(e), z = Math.sin(a) * Math.cos(e), y = Math.sin(e), k = 0.42 + 0.16 * R(), len = 0.34 + R() * 0.12, roll = R() * 3.14, at = (r: number): V => [c * r + (R() - 0.5) * 0.06, y * r * 0.85 + 0.04, z * r], t: V = [-z, 0, c], b: V = [-c * y, Math.cos(e), -z * y], cr = Math.cos(roll) * 0.17, sr = Math.sin(roll) * 0.17; return { line: [at(k * 0.55), at(k * 0.55 + len)], side: [t[0] * cr + b[0] * sr, t[1] * cr + b[1] * sr, t[2] * cr + b[2] * sr] as V, card: CARDS.twig }; })); };

export function undergrowth(w: World, free: (x: number, y: number) => boolean): Growth[] {
  const full = drawing.level === 'full', a: Spread = full ? { far: 85, dense: 0.42 } : { far: 45, dense: 0.13 }, b: Spread = full ? { far: 120, dense: 0.10 } : { far: 80, dense: 0.035 };
  return [
    new Growth(w, free, fern(), growing('fern', a.far, 0.02, 'float patchy = textureLod(uNoise, aAt.xz / 17.0, 0.0).r; want = g.z * smoothstep(0.30, 0.55, patchy) + g.w * 0.12; size = 0.45 + 0.55 * aHow.x * aHow.x; tint = mix(vec3(0.040, 0.078, 0.022), vec3(0.085, 0.110, 0.034), aHow.w + aHow.x * 0.8);'), a, 137),
    new Growth(w, free, bush(full ? 30 : 16), growing('bush', b.far, 0.018, 'want = max(max(g.w * 0.95, g.z * 0.28), max(g.x, g.y) * 0.05); size = 0.8 + 1.5 * aHow.x * aHow.x; high = 0.7 + 0.5 * aHow.w; tint = mix(vec3(0.040, 0.056, 0.020), vec3(0.092, 0.096, 0.046), aHow.w) * (0.55 + 0.6 * position.y);'), b, 211),
  ];
}
