// Shapes for everything hazards.ts puts in the water, shared by both views. Each part comes with its real colour and finish; the simple view repaints it.
// Bow toward -Z, y up, waterline at 0, metres.
import * as THREE from 'three';
import { rng } from '../sim/traffic.ts';
import type { Kind } from '../sim/traffic.ts';
import { at, both, box, cyl, limb, lines, pair, surf, tube } from './real/shapes.ts';
import type { P3 } from './real/shapes.ts';
import { whole } from './chores.ts';
import type { Work } from './chores.ts';

/** Colour, roughness and metalness, and whether the simple view should draw it dark. */
export interface Paint { c: number; r?: number; m?: number; dark?: boolean }
type Put = (p: Paint, ...g: (THREE.BufferGeometry | THREE.BufferGeometry[])[]) => void;
const P = {
  hull: { c: 0x1f3a4d, r: 0.5 }, rust: { c: 0x6a3426, r: 0.85, dark: true }, white: { c: 0xe9e8e2, r: 0.45 }, black: { c: 0x14171a, r: 0.6, dark: true }, orange: { c: 0xf0641c, r: 0.5 }, yellow: { c: 0xe4ae16, r: 0.5 }, red: { c: 0xb12b20, r: 0.45 }, steel: { c: 0xaeb6b9, r: 0.35, m: 0.7 }, glass: { c: 0x0a1116, r: 0.08, m: 0.3, dark: true }, deck: { c: 0x8a8f8c, r: 0.9 }, gravel: { c: 0x9a8f7a, r: 1, dark: true }, rope: { c: 0xd8cfb4, r: 0.9 }, grey: { c: 0x6f787d, r: 0.7, dark: true },
} satisfies Record<string, Paint>;
const SKIN = [0xe0b08d, 0xb98563, 0x7d5238], CAPS = [0xff4fa0, 0xf4e22a, 0x35c7e0, 0xff6a1c], BOXES = [0x9c2f24, 0x1f5a86, 0x2f7a55, 0xc77a22];
export const HAZARDS = new Set<Kind>(['swimmer', 'pot', 'container', 'dredger', 'tug', 'barge', 'towline', 'jetski', 'mark']);
/** How much of the waves each rides to, and how far off it is worth drawing. */
export const RIDE: Partial<Record<Kind, number>> = { dredger: 0.08, barge: 0.06, tug: 0.4, towline: 0, container: 0.7, swimmer: 1, pot: 1, mark: 1 }, REACH: Partial<Record<Kind, number>> = { swimmer: 700, pot: 520, mark: 1500, container: 1400, dredger: 7000, tug: 6000, barge: 6000, towline: 1800, jetski: 1500 };

export const buildHazard = (kind: Kind, len: number, beam: number, id: number, put: Put) => whole(hazardWork(kind, len, beam, id, put));
/** The same in steps. */
export function* hazardWork(kind: Kind, len: number, beam: number, id: number, put: Put): Work<void> {
  const R = rng(id * 47 + 3), pick = <T>(a: readonly T[]) => a[Math.floor(R() * a.length)], ball = (r: number, n = 14) => new THREE.SphereGeometry(r, n, Math.round(n * 0.7));
  const wedge = (w: number, h: number, l: number, rake: number) => { const g = box(w, h, l, 0.08), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) < -l * 0.3 && p.getY(i) < 0) p.setZ(i, p.getZ(i) + rake); g.computeVertexNormals(); return g; };
  switch (kind) {
    case 'swimmer': { // Head and shoulders, one arm coming over, and the bright float open-water swimmers tow.
      const sk = { c: pick(SKIN), r: 0.6 }, cap = { c: pick(CAPS), r: 0.4 }; yield; put(sk, at(ball(0.13), 0, 0.14, -0.52), limb([[-0.24, 0.0, -0.22], [0, 0.05, -0.24], [0.24, 0.0, -0.22]], [0.07, 0.12, 0.07], 0.7, 8, 9), limb([[0.24, 0.04, -0.24], [0.34, 0.40, -0.42], [0.27, 0.12, -0.80]], [0.055, 0.045, 0.035], 1, 8, 7), limb([[-0.24, 0, -0.22], [-0.36, -0.12, 0.1], [-0.3, -0.2, 0.35]], [0.055, 0.045, 0.035], 1, 6, 7)); yield; put(P.black, limb([[0, 0.05, -0.26], [0, -0.03, 0.2], [0, -0.12, 0.62]], [0.165, 0.14, 0.08], 0.72, 10, 10)); yield; put(cap, at(new THREE.SphereGeometry(0.142, 14, 8, 0, 6.3, 0, 1.75), 0, 0.165, -0.50, -0.35)); yield; put(P.orange, limb([[0, 0.14, 1.0], [0, 0.17, 1.35], [0, 0.14, 1.7]], [0.12, 0.2, 0.12], 0.9, 10, 12)); break;
    }
    case 'pot': { const c = pick([P.orange, P.white, P.yellow, P.red]), d = c === P.white ? P.red : P.white; yield; put(c, at(ball(0.3, 16), 0, 0.12, 0)); yield; put(d, at(cyl(0.305, 0.305, 0.12, 18), 0, 0.12, 0), at(cyl(0.03, 0.03, 1.1, 7), 0, 0.75, 0)); yield; put(P.black, at(box(0.02, 0.26, 0.36, 0), 0, 1.16, 0.18)); break; }
    case 'mark': put(P.orange, at(cyl(0.72, 0.8, 1.7, 26), 0, 0.72, 0), at(new THREE.TorusGeometry(0.72, 0.10, 8, 26), 0, 1.55, 0, Math.PI / 2), at(new THREE.TorusGeometry(0.80, 0.10, 8, 26), 0, 0.02, 0, Math.PI / 2)); yield; put(P.black, at(cyl(0.79, 0.80, 0.22, 26), 0, 0.72, 0)); break;
    case 'container': { // Almost awash and lying over, which is what makes them so hard to see.
      const c = { c: pick(BOXES), r: 0.7 }, g: THREE.BufferGeometry[] = [box(beam, 2.5, len, 0.03)]; for (let z = -len / 2 + 0.5; z < len / 2 - 0.3; z += 0.55) g.push(...pair(at(box(0.05, 2.2, 0.24, 0), beam / 2 + 0.01, 0, z)), at(box(beam * 0.92, 0.05, 0.24, 0), 0, 1.26, z)); const tilt = (q: THREE.BufferGeometry) => at(q, 0, -0.80, 0, 0.035, 0, 0.12); yield; put(c, ...g.map(tilt)); yield; put(P.rust, ...[-1, 1].map((s) => tilt(at(box(beam * 1.02, 2.54, 0.14, 0), 0, 0, (s * len) / 2)))); yield; put({ c: 0x4d6b45, r: 1, dark: true }, ...[-0.3, 0.25].map((z) => tilt(at(box(0.7, 0.04, 2.2, 0.02), -0.6, 1.28, z * len)))); break;
    }
    case 'dredger': {
      const l = len, w = beam; yield; put(P.rust, at(wedge(w, 2.2, l, 4), 0, 0.1, 0)); yield; put(P.hull, at(box(w * 1.005, 1.3, l * 0.985, 0.05), 0, 1.75, 0.3)); yield; put(P.deck, at(box(w * 0.98, 0.1, l * 0.97, 0), 0, 2.44, 0.3)); yield; put(P.yellow, ...[0, 1].flatMap((i) => pair(at(cyl(0.62, 0.62, 25, 12), w * 0.44, 8.5, (i ? 1 : -1) * l * 0.36))));
      put(P.white, at(box(w * 0.62, 5.4, l * 0.2, 0.2), 0, 5.1, l * 0.34), at(box(w * 0.42, 2.6, l * 0.12, 0.2), 0, 9.0, l * 0.32)); yield; put(P.glass, at(box(w * 0.43, 1.0, l * 0.122, 0.1), 0, 9.5, l * 0.319), ...[3.9, 6.2].map((y) => at(box(w * 0.63, 0.8, l * 0.17, 0.05), 0, y, l * 0.34))); yield; put(P.black, at(cyl(0.6, 0.7, 4.5, 12), w * 0.2, 11, l * 0.40));
      const z0 = -l * 0.2; yield; put(P.orange, at(cyl(3.1, 3.4, 1.3, 26), 0, 3.1, z0), at(box(5, 3.6, 6.4, 0.3), 0, 5.6, z0 + 1)); yield; put(P.glass, at(box(1.7, 1.6, 1.8, 0.1), 2.0, 5.9, z0 - 2.4)); const tip: P3 = [0, 21, z0 - 21]; for (const s of [-1, 1]) put(P.yellow, tube([[s * 1.5, 4.8, z0 - 2], [s * 0.4, 21, z0 - 21]], 0.2, 2)); for (let i = 1; i < 9; i++) { const u = i / 9, x = 1.5 - 1.1 * u, y = 4.8 + 16.2 * u, z = z0 - 2 - 19 * u; yield; put(P.yellow, at(box(x * 2, 0.16, 0.16, 0), 0, y, z)); }
      put(P.steel, tube([[0, 7.4, z0 + 3], [0, 13, z0 + 2.5], tip], 0.06, 12), tube([tip, [0, 12, z0 - 21.2], [0, 5.8, z0 - 21.4]], 0.05, 6)); yield; put(P.rust, ...pair(at(box(1.5, 2.1, 2.4, 0.3), 0.75, 4.6, z0 - 21.4, 0, 0, 0.22))); yield; put(P.steel, at(cyl(0.09, 0.14, 9, 8), 0, 14.6, l * 0.32)); yield; put(P.black, at(ball(0.7), 0, 18.2, l * 0.32), at(ball(0.7), 0, 16.2, l * 0.32)); break;
    }
    case 'tug': {
      const H = lines({ len, beam, draft: 2.4, deck: 2.3, sheer: 2.0, full: 0.55, flare: 0.92, chine: 0.2, rake: 1.6, stern: 0.86 }); yield; put(P.rust, both(26, 4, H.bottom)); yield; put(P.hull, both(30, 5, H.side), surf(8, 3, (a, v) => { const p = H.side(0, v); return [p[0] * (a * 2 - 1), p[1], p[2]]; })); yield; put(P.deck, surf(26, 3, (u, v) => [H.half(u) * (v * 2 - 1), H.deck(u) - 0.05, H.z(u)]));
      put(P.black, ...both(40, 1, (u, v) => { const p = H.side(u, 0.86 + v * 0.14, 0.24); return p; }), ...Array.from({ length: 7 }, (_, i) => pair(at(new THREE.TorusGeometry(0.42, 0.18, 7, 14), H.half(0.12 + i * 0.1) + 0.18, 1.5, H.z(0.12 + i * 0.1), 0, Math.PI / 2)))[0], limb([[-1.6, 3.6, H.z(1) + 0.5], [0, 3.5, H.z(1) - 0.35], [1.6, 3.6, H.z(1) + 0.5]], [0.4, 0.55, 0.4], 1, 10, 10)); for (let i = 1; i < 7; i++) put(P.black, ...pair(at(new THREE.TorusGeometry(0.42, 0.18, 7, 14), H.half(0.12 + i * 0.1) + 0.18, 1.5, H.z(0.12 + i * 0.1), 0, Math.PI / 2)));
      put(P.white, at(box(beam * 0.62, 3.0, len * 0.34, 0.25), 0, 4.2, -len * 0.10), at(box(beam * 0.46, 2.7, len * 0.17, 0.25), 0, 7.0, -len * 0.13), at(box(beam * 0.52, 0.25, len * 0.2, 0.08), 0, 8.45, -len * 0.13)); yield; put(P.glass, at(box(beam * 0.47, 1.0, len * 0.172, 0.1), 0, 7.4, -len * 0.13), at(box(beam * 0.63, 0.7, len * 0.25, 0.05), 0, 4.7, -len * 0.10)); yield; put(P.red, ...pair(at(cyl(0.5, 0.6, 3.4, 12), beam * 0.2, 6.6, len * 0.06))); yield; put(P.black, ...pair(at(cyl(0.52, 0.52, 0.6, 12), beam * 0.2, 8.4, len * 0.06)), at(ball(0.35), 0, 10.6, -len * 0.09), at(ball(0.35), 0, 12.2, -len * 0.09)); yield; put(P.steel, at(cyl(0.08, 0.13, 5.4, 8), 0, 11, -len * 0.09), at(cyl(0.9, 0.9, 1.9, 16), 0, 3.0, len * 0.2, 0, 0, Math.PI / 2)); yield; put(P.yellow, ...pair(at(box(0.3, 1.9, 1.5, 0.05), 1.15, 2.9, len * 0.2))); break;
    }
    case 'barge': {
      const l = len, w = beam; yield; put(P.rust, at(wedge(w, 2.4, l, 5), 0, 0.2, 0)); yield; put(P.black, at(box(w * 1.004, 1.2, l * 0.99, 0.05), 0, 1.85, 0)); yield; put(P.deck, at(box(w * 0.98, 0.1, l * 0.98, 0), 0, 2.46, 0)); yield; put(P.grey, ...pair(at(box(0.35, 1.5, l * 0.8, 0.05), w * 0.43, 3.1, 0)), ...[-1, 1].map((s) => at(box(w * 0.86, 1.5, 0.35, 0.05), 0, 3.1, s * l * 0.4)));
      for (let i = 0; i < 4; i++) { const g = new THREE.ConeGeometry(w * 0.42, 3.4 + R() * 1.6, 22, 3), p = g.attributes.position; for (let j = 0; j < p.count; j++) if (p.getY(j) > -1.6) { p.setX(j, p.getX(j) * (0.94 + R() * 0.12)); p.setZ(j, p.getZ(j) * (0.94 + R() * 0.12)); } g.computeVertexNormals(); yield; put(P.gravel, at(g, 0, 4.2, (i - 1.5) * l * 0.195)); } put(P.orange, at(cyl(0.12, 0.12, 3, 8), 0, 4, -l * 0.47), at(ball(0.3), 0, 5.6, -l * 0.47)); break;
    }
    case 'towline': { const h = len / 2; yield; put(P.rope, tube([[0, 2.9, -h], [0, 1.0, -h * 0.55], [0, 0.35, 0], [0, 0.9, h * 0.55], [0, 2.5, h]], 0.09, 30)); yield; put(P.orange, ...[-0.3, 0, 0.3].map((u) => at(ball(0.32), 0, 0.35 + Math.abs(u) * 1.1, u * len))); break; }
    case 'jetski': {
      const c = pick([P.red, P.yellow, { c: 0x1d9bd1, r: 0.3 }]), shirt = { c: pick([0xd8402a, 0x2f6da8, 0xf2d21b]), r: 0.7 }, sk = { c: pick(SKIN), r: 0.6 }, H = lines({ len, beam, draft: 0.18, deck: 0.42, sheer: 0.28, full: 0.45, flare: 0.85, chine: 0.02, rake: 0.5 }); yield; put(c, both(18, 5, H.side)); yield; put(P.black, both(18, 3, H.bottom), at(box(0.42, 0.34, 1.25, 0.12), 0, 0.72, 0.35), limb([[-0.36, 0.98, -0.38], [0, 1.0, -0.42], [0.36, 0.98, -0.38]], [0.035, 0.05, 0.035], 1, 6, 7)); yield; put(P.white, surf(16, 3, (u, v) => [H.half(u) * (v * 2 - 1), H.deck(u) + 0.10 * (1 - (v * 2 - 1) ** 2), H.z(u)]), at(box(0.44, 0.42, 0.9, 0.16), 0, 0.72, -0.62, 0.3));
      put(shirt, limb([[0, 0.92, 0.42], [0, 1.2, 0.3], [0, 1.45, 0.18]], [0.17, 0.2, 0.13], 0.75, 8, 10)); yield; put(sk, at(ball(0.12), 0, 1.68, 0.12), ...pair(limb([[0.19, 1.42, 0.17], [0.32, 1.16, -0.08], [0.31, 1.0, -0.36]], [0.055, 0.045, 0.04], 1, 6, 7)), ...pair(limb([[0.13, 0.94, 0.38], [0.34, 0.86, 0.02], [0.36, 0.5, 0.2]], [0.09, 0.075, 0.05], 1, 7, 8))); yield; put(P.black, at(new THREE.SphereGeometry(0.128, 12, 7, 0, 6.3, 0, 1.6), 0, 1.70, 0.13)); break;
    }
  }
}
