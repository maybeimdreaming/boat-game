// Humpback whales.
import * as THREE from 'three';
import type { Lamp } from './finish.ts';
import { at, limb, pair, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { F } from './vessel-kit.ts';
import type { Make } from './vessel-kit.ts';
import type { Work } from '../chores.ts';

/** Humpback: smoother dorsal ridge, knuckled caudal peduncle, long pale flippers & sculpted crescent flukes. */
export function* whale({ k, R, len, beam }: Make): Work<Lamp[]> {
  const l = len / 2;
  const girth = (u: number) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.60))), 0.70) * (beam / 2) * (1 - 0.36 * u) * (1 - 0.09 * Math.exp(-Math.pow((u - 0.2) * 9, 2)));
  const spine = (u: number) => -0.52 - u * u * 0.86 + 0.14 * Math.sin(u * 4.8);
  yield; k.add(F.skin, surf(44, 24, (u, v) => {
    const a = v * Math.PI * 2, r = girth(u), under = Math.max(0, -Math.sin(a));
    // Subtle sculpted dorsal ridge along the upper back & caudal peduncle.
    const topRidge = Math.pow(Math.max(0, Math.sin(a)), 6) * (0.07 * Math.sin(u * Math.PI) + (u > 0.72 ? 0.055 * Math.sin((u - 0.72) * 38) : 0));
    return [Math.cos(a) * r, Math.sin(a) * r * 0.86 * (1 + under * 0.12 * (1 - u)) + spine(u) + topRidge, -l + u * len];
  }, true));
  yield; k.add(F.pale, ...[-3, -2, -1, 0, 1, 2, 3].map((i) => tube(Array.from({ length: 9 }, (_, j): P3 => { const u = 0.05 + j * 0.055, a = -Math.PI / 2 + i * 0.17, r = girth(u); return [Math.cos(a) * r, Math.sin(a) * r * 0.99 + spine(u), -l + u * len]; }), 0.035, 14)));
  // Head tubercles (characteristic humpback knobs).
  for (let i = 0; i < 14; i++) {
    const u = 0.03 + R() * 0.15, a = 0.4 + R() * 2.3, r = girth(u);
    yield; k.add(F.skin, at(new THREE.SphereGeometry(0.07, 7, 5), Math.cos(a) * r, Math.sin(a) * r * 0.86 + spine(u), -l + u * len));
  }
  // Smoother falcate dorsal fin & sculpted swept crescent tail flukes with central V-notch.
  const fu = 0.67;
  yield; k.add(F.skin,
    limb([
      [0, spine(fu) + girth(fu) * 0.58, -l + fu * len - 0.75],
      [0, spine(fu) + girth(fu) * 0.84 + 0.18, -l + fu * len - 0.15],
      [0, spine(fu) + girth(fu) * 0.88 + 0.42, -l + fu * len + 0.25],
      [0, spine(fu) + girth(fu) * 0.72 + 0.16, -l + fu * len + 0.68],
    ], [0.34, 0.22, 0.11, 0.04], 0.42, 14, 8),
    ...pair(surf(14, 8, (u, v) => {
      const span = u * 2.55, chord = 1.32 * Math.pow(1 - u * 0.92, 0.58) * (1 + 0.06 * Math.sin(u * 14));
      const sweep = u * u * 1.32 - (1 - u) * 0.18 * Math.max(0, v - 0.45);
      const arch = Math.sin(u * 2.5) * 0.26 - u * u * 0.12;
      return [span + 0.04, spine(1) + 0.06 + arch, l - 0.42 + (v - 0.28) * chord + sweep];
    })),
  );
  yield; k.add(F.pale, ...pair(limb([[beam * 0.36, -1.0, -l * 0.42], [beam * 0.36 + 1.6, -1.35, -l * 0.30], [beam * 0.36 + 3.2, -1.22, -l * 0.06]], [0.34, 0.44, 0.10], 0.28, 16, 8)));
  return [];
}
