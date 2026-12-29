// What other boats are put together from: colours, hulls, houses, railings, crews and lamps.
import * as THREE from 'three';
import type { Kind } from '../../sim/traffic.ts';
import { air } from './atmosphere.ts';
import { Fused, LAMP, S } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { at, both, box, cyl, limb, lines, surf, tube } from './shapes.ts';
import type { HullSpec, P3 } from './shapes.ts';

export const F = {
  white: { c: 0xeceeee, r: 0.34 }, cream: { c: 0xdcd5c6, r: 0.5 }, navy: { c: 0x122746, r: 0.26 }, red: { c: 0xa3281f, r: 0.45 }, rust: { c: 0x5c2620, r: 0.8 }, black: { c: 0x101317, r: 0.45 }, charcoal: { c: 0x1e2329, r: 0.52 }, steel: { c: 0xc3cacd, r: 0.24, m: 0.9 }, wood: { c: 0x9b6b3f, r: 0.7 }, bark: { c: 0x4a3423, r: 1 }, teal: { c: 0x0d7480, r: 0.32 }, orange: { c: 0xe8641a, r: 0.45 }, yellow: { c: 0xe6b012, r: 0.4 }, green: { c: 0x146b3a, r: 0.5 }, sky: { c: 0x1e6fb8, r: 0.3 }, gold: { c: 0xd9a21d, r: 0.35 }, grey: { c: 0x7d868c, r: 0.6 }, deck: { c: 0xb9bdba, r: 0.8, s: S.deck }, skin: { c: 0x20272c, r: 0.5 }, pale: { c: 0x9aa3a6, r: 0.5 }, fur: { c: 0x3a2a1e, r: 0.5 },
  sail: { c: 0xf5f1e6, r: 0.85, s: S.sail }, win: { c: 0x0a1015, r: 0.06, m: 0.25, s: S.window }, glass: { c: 0x070b0f, r: 0.05, m: 0.32 }, solar: { c: 0x0b172a, r: 0.16, m: 0.35, s: S.solar }, lit: { c: 0x101010, r: 0.4, s: S.warm }, lamp: { c: 0xffffff, r: 0.4, s: S.white }, port: { c: 0x661008, r: 0.4, s: S.red }, stbd: { c: 0x0a5a22, r: 0.4, s: S.green },
} satisfies Record<string, Finish>;
const SHIRTS = [0xc8452f, 0x2f6da8, 0xe9e4d6, 0x2c3a4c, 0xe0a030, 0x4d7f5a, 0x7b4a78], SKIN = [0xe0b08d, 0xb98563, 0x7d5238];

export function hull(k: Fused, s: HullSpec, side: Finish, bottom: Finish, deck: Finish, stripe?: Finish, dx = 0, n = 34) {
  const H = lines(s), mv = (g: THREE.BufferGeometry[]) => (dx ? g.map((q) => at(q, dx)) : g);
  k.add(bottom, mv(both(n, 4, H.bottom)), mv(both(n, 1, (u, v) => H.side(u, v * 0.14))));
  k.add(side, mv(both(n, 6, (u, v) => H.side(u, 0.14 + v * 0.86))));
  if (stripe) k.add(stripe, mv(both(n, 1, (u, v) => H.side(u, 0.74 + v * 0.1, 0.012 + s.beam * 0.001))));
  k.add(side, mv([surf(8, 4, (a, v) => { const p = H.side(0, v); return [p[0] * (a * 2 - 1), p[1], p[2]]; })]));
  k.add(deck, mv([surf(n, 4, (u, v) => { const w = H.half(u), x = v * 2 - 1; return [w * x, H.deck(u) - 0.02 + 0.03 * s.beam * 0.3 * (1 - x * x) * Math.min(1, w), H.z(u)]; })]));
  return H;
}
/** Superstructure block with a raked front and softened corners. */
export const house = (w: number, h: number, l: number, rake: number, r = 0.35): THREE.BufferGeometry => {
  const g = box(w, h, l, r), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h + 0.5;
    if (p.getZ(i) < 0) p.setZ(i, p.getZ(i) + rake * t);
    p.setX(i, p.getX(i) * (1 - 0.05 * t));
  }
  g.computeVertexNormals(); return g;
};
/** Handrails with stanchions along a line of points on the deck. */
export const railing = (k: Fused, pts: P3[], h: number, r = 0.03, every = 2) => {
  const up = (d: number): P3[] => pts.map(([x, y, z]) => [x, y + d, z]);
  for (const d of [1, 0.55]) k.add(F.steel, tube(up(h * d), d === 1 ? r : r * 0.6, pts.length * 3));
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / every));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      k.add(F.steel, at(cyl(r * 0.8, r * 0.8, h, 5), a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + h / 2, a[2] + (b[2] - a[2]) * t));
    }
  }
};
/** A figure seen from a distance, sitting or standing, facing `turn`. */
export function crew(k: Fused, R: () => number, x: number, y: number, z: number, turn = 0, stand = false, shirt?: number) {
  const put = (c: number, ...g: THREE.BufferGeometry[]) => k.add({ c, r: 0.8 }, ...g.map((q) => at(q, x, y, z, 0, turn)));
  const sk = SKIN[Math.floor(R() * 3)], top = shirt ?? SHIRTS[Math.floor(R() * SHIRTS.length)], u = stand ? 0.85 : 0;
  put(top, limb([[0, u, 0], [0, u + 0.3, 0.02], [0, u + 0.55, 0.03]], [0.13, 0.17, 0.08], 0.68, 6, 8));
  put(sk, at(new THREE.SphereGeometry(0.105, 9, 7), 0, u + 0.72, 0.01));
  put(0x2a1d14, at(new THREE.SphereGeometry(0.112, 9, 5, 0, 6.3, 0, 1.5), 0, u + 0.735, 0.03, 0.4));
  for (const s of [1, -1]) {
    put(top, limb([[s * 0.18, u + 0.48, 0.02], [s * 0.25, u + 0.22, -0.03], [s * 0.12, u + 0.16, -0.25]], [0.05, 0.04, 0.03], 1, 4, 5));
    put(0x2c3542, limb(stand ? [[s * 0.08, 0.9, 0], [s * 0.1, 0.45, 0], [s * 0.1, 0, 0]] : [[s * 0.08, 0.05, 0], [s * 0.12, 0.08, -0.4], [s * 0.12, -0.36, -0.44]], [0.08, 0.06, 0.05], 1, 5, 6));
  }
}
export const lampsOf = (k: Fused, l: Lamp[], r: number) => { for (const q of l) k.add(q.c === LAMP ? F.lamp : (q.face ?? 0) < 0 ? F.port : F.stbd, at(new THREE.SphereGeometry(r, 8, 6), ...q.p)); };

let boxM: THREE.MeshStandardMaterial | null = null;
export const containers = () => (boxM ??= air(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66 }), 'container', (s) => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; varying vec3 vBn; varying float vId;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = position; vBn = normal; vId = float(gl_InstanceID);');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vB; varying vec3 vBn; varying float vId;').replace('#include <color_fragment>', `#include <color_fragment>
    { float a = abs(vBn.x) > 0.5 ? vB.z : vB.x, e = fwidth(a) * 3.8, rib = abs(fract(a * 3.8) - 0.5) * 2.0, fade = 1.0 - smoothstep(0.32, 1.15, e);
      diffuseColor.rgb *= 1.0 - 0.34 * smoothstep(0.32, 0.72, rib) * fade;
      float edge = max(abs(vB.y) / 1.25, abs(vBn.x) > 0.5 ? abs(vB.z) / 6.05 : abs(vB.x) / 1.19);
      diffuseColor.rgb *= 1.0 - 0.42 * smoothstep(0.93, 0.965, edge);
      float h = fract(sin(floor(vId + 0.5) * 91.7) * 4375.5);
      if (abs(vBn.x) > 0.5 && h > 0.38) {
        vec2 q = vec2(vB.z * sign(-vBn.x) + 2.0 * (h - 0.68) * 6.0, vB.y - 0.24);
        float letters = step(abs(q.x), 1.6 + h) * step(abs(q.y), 0.40) * step(0.30, fract(q.x * 1.4 + h));
        float band = step(abs(vB.y + 0.58), 0.14) * step(0.68, h);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90), max(letters * 0.82, band * 0.55));
      }
      diffuseColor.rgb *= 0.78 + 0.22 * smoothstep(-1.2, 0.45, vB.y); }`);
}));

/** Stable vessel ID assigned to the stranded VHF Tow & Salvage castaway (`src/sim/gigs.ts`). */

/** The stranded boat of a tow. */
export const CASTAWAY_ID = 900_001;

/** What each builder is given: the model to add to, dice that always fall the same way for this boat, and her size. */
export interface Make { k: Fused; R: () => number; pick: <T>(...a: T[]) => T; out: THREE.Group; kind: Kind; len: number; beam: number; id: number }
