// The light of all the lamps on a map, as one small picture seen from above: how much falls on the ground there, in what colour, and how
// high the ground is. It stands in for single lamps further off (L-04b). It is worked out from the streets when a place opens, in a few
// hundredths of a second, so it needs no download and always fits the streets as they are.
import * as THREE from 'three';
import type { City } from '../../sim/city.ts';
import type { World } from '../../sim/world.ts';
import { HUES, HEAD, POWER, hueOf } from './lamps.ts';
import type { Lamp } from './lamps.ts';

/** Where the lamps of the small streets stand, roughly: x, y, height of the light, and which hue. City.things() has the ones close by to the metre. */
export function streetLamps(w: World, city: City): Float32Array {
  const { streets: S } = city, out: number[] = [];
  for (let n = 0; n < S.n; n++) { const L = city.long(n), kind = S.kind[n], gap = kind === 2 ? 44 : kind === 1 ? 32 : 48; if (L < 40) continue; let m = 0;
    for (let s = kind === 2 ? 44 : 6; s < L - 5; s += gap, m++) { const [x, y] = city.at(n, s), [bx, by] = city.at(n, Math.min(L, s + 2)), l = Math.hypot(bx - x, by - y) || 1, o = (S.half[n] + 0.45 - 1.2) * (m % 2 ? 1 : -1), X = x + ((by - y) / l) * o, Y = y - ((bx - x) / l) * o, z = w.height(X, Y); if (z > 0.8) out.push(X, Y, z + HEAD, hueOf(X, Y)); } }
  return new Float32Array(out);
}
export interface Glow { data: Uint8Array; n: number; /** What the brightest colour in it stands for. */ white: number }
/** Adds up what every lamp throws on the ground round it. */
export function bakeGlow(w: World, streets: Float32Array, fixed: Iterable<Lamp>, n: number): Glow {
  const E = new Float32Array(n * n * 3), dx = (2 * w.halfX) / n, dy = (2 * w.halfY) / n, area = dx * dy;
  const put = (x: number, y: number, r: number, g: number, b: number) => { const u = (x + w.halfX) / dx - 0.5, v = (w.halfY - y) / dy - 0.5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j; for (const [a, c, k] of [[i, j, (1 - s) * (1 - t)], [i + 1, j, s * (1 - t)], [i, j + 1, (1 - s) * t], [i + 1, j + 1, s * t]]) if (a >= 0 && c >= 0 && a < n && c < n) { const o = (c * n + a) * 3; E[o] += r * k; E[o + 1] += g * k; E[o + 2] += b * k; } };
  // About this much of a lamp's strength, in square metres, ends up on the ground. Streets get nearly all of it and roofs none, so it counts double.
  const FLUX = 9 / area; for (let i = 0; i < streets.length; i += 4) { const c = HUES[streets[i + 3]], k = POWER.street * FLUX; put(streets[i], streets[i + 1], c[0] * k, c[1] * k, c[2] * k); }
  for (const l of fixed) if (l.sort !== 2) put(l.x, l.y, l.c[0] * FLUX, l.c[1] * FLUX, l.c[2] * FLUX);
  // Light spreads a little past the square it falls in.
  const T = new Float32Array(E.length); for (const [A, B, step] of [[E, T, 3], [T, E, 3 * n]] as const) for (let i = 0; i < A.length; i++) B[i] = A[i] * 0.6 + 0.2 * ((A[i - step] ?? 0) + (A[i + step] ?? 0));
  const white = 3, data = new Uint8Array(n * n * 4); for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) { for (let k = 0; k < 3; k++) data[o * 4 + k] = Math.min(255, Math.round(Math.sqrt(E[o * 3 + k] / white) * 255)); data[o * 4 + 3] = Math.max(0, Math.min(255, Math.round(w.height((i + 0.5) * dx - w.halfX, w.halfY - (j + 0.5) * dy)))); }
  return { data, n, white };
}
/** The same as a texture. */
export function glowTexture(g: Glow): THREE.DataTexture { const t = new THREE.DataTexture(g.data, g.n, g.n); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
