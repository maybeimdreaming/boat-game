// Everything else afloat, in full colour, each hull a single draw call, with the lights the law asks for after dark. Bow toward -Z.
import * as THREE from 'three';
import { addHead, addOrganicTorso } from './docklife.ts';
import type { Appearance } from './docklife.ts';
import { rng } from '../../sim/traffic.ts';
import type { Kind } from '../../sim/traffic.ts';
import { air } from './atmosphere.ts';
import { Fused, LAMP, S, halos, panes, running, vesselFinish } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { at, both, box, cyl, limb, lines, pair, surf, tube } from './shapes.ts';
import type { HullSpec, P3 } from './shapes.ts';
import { HAZARDS, buildHazard } from '../hazards.ts';

const F = {
  white: { c: 0xeceeee, r: 0.34 }, cream: { c: 0xdcd5c6, r: 0.5 }, navy: { c: 0x122746, r: 0.26 }, red: { c: 0xa3281f, r: 0.45 }, rust: { c: 0x5c2620, r: 0.8 }, black: { c: 0x101317, r: 0.45 }, charcoal: { c: 0x1e2329, r: 0.52 }, steel: { c: 0xc3cacd, r: 0.24, m: 0.9 }, wood: { c: 0x9b6b3f, r: 0.7 }, bark: { c: 0x4a3423, r: 1 }, teal: { c: 0x0d7480, r: 0.32 }, orange: { c: 0xe8641a, r: 0.45 }, yellow: { c: 0xe6b012, r: 0.4 }, green: { c: 0x146b3a, r: 0.5 }, sky: { c: 0x1e6fb8, r: 0.3 }, gold: { c: 0xd9a21d, r: 0.35 }, grey: { c: 0x7d868c, r: 0.6 }, deck: { c: 0xb9bdba, r: 0.8, s: S.deck }, skin: { c: 0x20272c, r: 0.5 }, pale: { c: 0x9aa3a6, r: 0.5 }, fur: { c: 0x3a2a1e, r: 0.5 },
  sail: { c: 0xf5f1e6, r: 0.85, s: S.sail }, win: { c: 0x0a1015, r: 0.06, m: 0.25, s: S.window }, glass: { c: 0x070b0f, r: 0.05, m: 0.32 }, solar: { c: 0x0b172a, r: 0.16, m: 0.35, s: S.solar }, lit: { c: 0x101010, r: 0.4, s: S.warm }, lamp: { c: 0xffffff, r: 0.4, s: S.white }, port: { c: 0x661008, r: 0.4, s: S.red }, stbd: { c: 0x0a5a22, r: 0.4, s: S.green },
} satisfies Record<string, Finish>;
const SHIRTS = [0xc8452f, 0x2f6da8, 0xe9e4d6, 0x2c3a4c, 0xe0a030, 0x4d7f5a, 0x7b4a78], SKIN = [0xe0b08d, 0xb98563, 0x7d5238];

function hull(k: Fused, s: HullSpec, side: Finish, bottom: Finish, deck: Finish, stripe?: Finish, dx = 0, n = 34) {
  const H = lines(s), mv = (g: THREE.BufferGeometry[]) => (dx ? g.map((q) => at(q, dx)) : g);
  k.add(bottom, mv(both(n, 4, H.bottom)), mv(both(n, 1, (u, v) => H.side(u, v * 0.14))));
  k.add(side, mv(both(n, 6, (u, v) => H.side(u, 0.14 + v * 0.86))));
  if (stripe) k.add(stripe, mv(both(n, 1, (u, v) => H.side(u, 0.74 + v * 0.1, 0.012 + s.beam * 0.001))));
  k.add(side, mv([surf(8, 4, (a, v) => { const p = H.side(0, v); return [p[0] * (a * 2 - 1), p[1], p[2]]; })]));
  k.add(deck, mv([surf(n, 4, (u, v) => { const w = H.half(u), x = v * 2 - 1; return [w * x, H.deck(u) - 0.02 + 0.03 * s.beam * 0.3 * (1 - x * x) * Math.min(1, w), H.z(u)]; })]));
  return H;
}
/** Superstructure block with a raked front and softened corners. */
const house = (w: number, h: number, l: number, rake: number, r = 0.35): THREE.BufferGeometry => {
  const g = box(w, h, l, r), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h + 0.5;
    if (p.getZ(i) < 0) p.setZ(i, p.getZ(i) + rake * t);
    p.setX(i, p.getX(i) * (1 - 0.05 * t));
  }
  g.computeVertexNormals(); return g;
};
/** Handrails with stanchions along a line of points on the deck. */
const railing = (k: Fused, pts: P3[], h: number, r = 0.03, every = 2) => {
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
function crew(k: Fused, R: () => number, x: number, y: number, z: number, turn = 0, stand = false, shirt?: number) {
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
const lampsOf = (k: Fused, l: Lamp[], r: number) => { for (const q of l) k.add(q.c === LAMP ? F.lamp : (q.face ?? 0) < 0 ? F.port : F.stbd, at(new THREE.SphereGeometry(r, 8, 6), ...q.p)); };

let boxM: THREE.MeshStandardMaterial | null = null;
const containers = () => (boxM ??= air(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66 }), 'container', (s) => {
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
export const CASTAWAY_ID = 900_001;

export function realVessel(kind: Kind, len: number, beam: number, id: number): THREE.Group {
  const k = new Fused(), R = rng(id * 31 + 7), pick = <T>(...a: T[]) => a[Math.floor(R() * a.length)], out = new THREE.Group();
  let L: Lamp[] = [];
  if (HAZARDS.has(kind)) {
    buildHazard(kind, len, beam, id, (p, ...g) => { k.add({ c: p.c, r: p.r ?? 0.6, m: p.m }, ...g); });
    L = kind === 'tug'
      ? [...running(beam * 0.24, 8.8, -len * 0.13, [0, 13.4, -len * 0.09], [0, 4, len * 0.47], 1.6), { p: [0, 12.2, -len * 0.09], c: LAMP, size: 1.6 }]
      : kind === 'barge' ? running(beam * 0.45, 3.4, -len * 0.44, null, [0, 3.6, len * 0.48], 1.4)
        : kind === 'dredger' ? [{ p: [0, 21.6, -len * 0.48], c: LAMP, size: 2 }, ...[1, -1].flatMap((s): Lamp[] => [{ p: [s * beam * 0.46, 5, -len * 0.4], c: LAMP, size: 1.6 }, { p: [s * beam * 0.46, 5, len * 0.45], c: LAMP, size: 1.6 }])] : [];
  }
  switch (kind) {
    case 'ferry': { // Fast catamaran with recessed deck glazing bands, bulwarks, benches, life-raft canisters, radar mast & funnels.
      const [a, b] = pick<[Finish, Finish]>([F.navy, F.teal], [F.sky, F.gold], [F.navy, F.red]), l = len, w = beam;
      const side = (y0: number, y1: number, z0: number, z1: number, x: number, f: Finish, slant = 0) => k.add(f, both(2, 1, (u, v) => [x, y0 + (y1 - y0) * v, z0 + (z1 - z0) * u + slant * v], true));
      for (const s of [1, -1]) {
        hull(k, { len: l, beam: w * 0.29, draft: 1.3, deck: 2.75, sheer: 0.55, full: 0.52, flare: 0.93, chine: 0.1, rake: 2.2 }, F.white, a, F.deck, a, s * w * 0.355);
        k.add(F.black, at(box(0.48, 0.26, l * 0.88, 0.1), s * (w * 0.495), 2.55, 0.8));
      }
      // Bridging wet-deck & main hull fascia.
      k.add(F.white, at(house(w, 1.0, l * 0.92, 2.8, 0.35), 0, 3.05, 0.6), at(box(w * 0.42, 0.9, l * 0.8, 0.2), 0, 2.1, 0.6));
      // Lower cabin deck: recessed dark glazing band inset behind white overhang fascia & angled structural mullions.
      k.add(F.win, panes(at(house(w * 0.92, 2.20, l * 0.73, 2.55, 0.28), 0, 4.60, 1.8), 1.55, 2.2, 3.5));
      k.add(F.white, at(house(w * 0.99, 0.30, l * 0.81, 1.25, 0.12), 0, 5.78, 1.5), at(house(w * 0.985, 0.22, l * 0.77, 0.8, 0.08), 0, 3.55, 1.7));
      for (const mz of [-l * 0.17, -l * 0.04, l * 0.09, l * 0.22]) k.add(F.white, ...pair(at(box(0.24, 2.18, 0.42, 0), w * 0.47, 4.62, mz, 0.14)));
      side(3.55, 5.62, l * 0.40, l * 0.23, w * 0.482, F.white);
      side(3.0, 5.65, l * 0.20, l * 0.09, w * 0.486, a, -2.4);
      side(3.0, 5.65, l * 0.07, l * 0.045, w * 0.486, b, -2.4);
      // Upper saloon deck: recessed glazing band with crisp cantilevered roof fascia & livery accent slash.
      k.add(F.win, panes(at(house(w * 0.77, 1.98, l * 0.41, 2.35, 0.28), 0, 6.90, -0.4), 1.45, 2.0, 5.92));
      k.add(F.white, at(house(w * 0.87, 0.28, l * 0.51, 1.15, 0.12), 0, 8.02, -0.2));
      for (const mz of [-l * 0.12, l * 0.04]) k.add(F.white, ...pair(at(box(0.20, 1.95, 0.38, 0), w * 0.395, 6.90, mz, 0.15)));
      side(6.0, 7.9, l * 0.16, l * 0.10, w * 0.398, a, -1.6);
      // Wheelhouse with recessed bridge glazing, cantilevered brow visor & wing consoles.
      k.add(F.win, panes(at(house(w * 0.42, 1.52, 4.5, 1.45, 0.24), 0, 8.90, -l * 0.115), 0.95, 1.52, 8.15));
      k.add(F.white, at(house(w * 0.52, 0.24, 5.6, 0.55, 0.1), 0, 9.80, -l * 0.115), ...pair(at(box(0.75, 0.95, 1.2, 0.12), w * 0.25, 8.65, -l * 0.115 - 0.6)));
      k.add(F.black, at(box(w * 0.44, 0.07, 0.55, 0), 0, 9.56, -l * 0.115 - 1.85));
      // Open aft sun deck with solid waist-high side bulwarks, railings, framed deck benches & passengers.
      k.add(F.deck, at(box(w * 0.94, 0.06, l * 0.27, 0), 0, 5.95, l * 0.31));
      const e = w * 0.455, z0 = l * 0.19, z1 = l * 0.435;
      k.add(F.white, ...pair(at(box(0.14, 0.56, z1 - z0, 0), e, 6.24, (z0 + z1) / 2)), at(box(w * 0.92, 0.56, 0.14, 0), 0, 6.24, z1));
      railing(k, [[e, 6.45, z0], [e, 6.45, z1], [-e, 6.45, z1], [-e, 6.45, z0]], 0.58, 0.032, 1.6);
      for (let r = 0; r < 4; r++) for (const s of [1, -1]) {
        const bx = s * w * 0.23, bz = l * 0.24 + r * 1.9;
        k.add(b, at(box(w * 0.28, 0.07, 0.44, 0), bx, 6.40, bz), at(box(w * 0.28, 0.40, 0.06, 0), bx, 6.64, bz + 0.22, -0.14));
        k.add(F.steel, ...[-1, 1].map((u) => at(box(0.06, 0.42, 0.36, 0), bx + u * w * 0.11, 6.18, bz)));
        for (let i = 0; i < 4; i++) if (R() < 0.55) crew(k, R, bx + (i - 1.5) * 0.72, 6.5, bz);
      }
      for (let i = 0; i < 4; i++) crew(k, R, (R() - 0.5) * w * 0.7, 5.98, l * 0.41, Math.PI * (0.8 + R() * 0.4), true);
      // Foredeck bulwarks, railings & mooring bollards.
      const fz = -l * 0.335;
      k.add(F.white, ...pair(at(box(0.14, 0.46, l * 0.14, 0), w * 0.38, 3.76, -l * 0.35)));
      railing(k, [[w * 0.40, 3.55, fz + 2.5], [w * 0.36, 3.55, -l * 0.43], [-w * 0.36, 3.55, -l * 0.43], [-w * 0.40, 3.55, fz + 2.5]], 1.0, 0.035, 1.8);
      k.add(F.black, ...pair(at(cyl(0.11, 0.11, 0.38, 8), w * 0.28, 3.74, -l * 0.40)));
      crew(k, R, w * 0.2, 3.56, fz - 1.6, 0.2, true); crew(k, R, w * 0.12, 3.56, fz - 1.9, -0.2, true);
      // Sculpted twin funnels with louvered vents, livery stripes & twin exhaust uptakes, plus SOLAS life-raft canisters & lifebuoys.
      k.add(a, ...pair(at(house(1.38, 2.25, 3.35, 0.95, 0.26), w * 0.33, 9.05, l * 0.16)));
      k.add(b, ...pair(at(house(1.42, 0.38, 3.1, 0.5, 0.1), w * 0.33, 9.42, l * 0.165)));
      k.add(F.charcoal, ...pair(at(box(1.42, 0.7, 1.4, 0), w * 0.33, 8.7, l * 0.16)));
      k.add(F.black, ...pair(at(cyl(0.20, 0.24, 0.85, 10), w * 0.33, 10.35, l * 0.14)), ...pair(at(cyl(0.16, 0.19, 0.75, 10), w * 0.33, 10.30, l * 0.20)));
      for (const i of [0, 1, 2]) {
        const lz = 1.0 + i * 1.55;
        k.add(F.white, ...pair(at(cyl(0.34, 0.34, 1.2, 12), w * 0.39, 8.52, lz, Math.PI / 2)));
        k.add(F.steel, ...pair(at(box(0.55, 0.38, 0.85, 0), w * 0.39, 8.22, lz)));
        k.add(F.black, ...pair(at(new THREE.TorusGeometry(0.35, 0.03, 5, 12), w * 0.39, 8.52, lz - 0.32)), ...pair(at(new THREE.TorusGeometry(0.35, 0.03, 5, 12), w * 0.39, 8.52, lz + 0.32)));
        k.add(F.orange, ...pair(at(new THREE.TorusGeometry(0.33, 0.075, 6, 14), w * 0.48, 6.62, l * 0.22 + i * 3, 0, Math.PI / 2)));
      }
      // Raked mast with dual radar scanner bars, twin satcom domes & whip antennas.
      k.add(F.white, limb([[0, 9.8, -2.2], [0, 11.7, -1.7], [0, 13.4, -1.5]], [0.32, 0.17, 0.07], 0.8, 8, 8), at(box(2.8, 0.11, 0.24, 0), 0, 11.7, -1.75), at(box(2.1, 0.15, 0.20, 0), 0, 10.75, -2.5), at(box(1.75, 0.12, 0.18, 0), 0, 12.6, -1.6), ...pair(at(new THREE.SphereGeometry(0.32, 12, 8), 0.82, 12.02, -1.7)));
      k.add(F.steel, ...pair(at(cyl(0.02, 0.03, 2.5, 5), 1.25, 12.8, -1.7)));
      L = running(w * 0.29, 8.6, -l * 0.10, [0, 13.6, -1.5], [0, 5.4, l * 0.46], 1.5); lampsOf(k, L, 0.14);
      k.add(F.lit, at(box(w * 0.8, 0.03, 0.05, 0), 0, 5.60, l * 0.42));
      break;
    }
    case 'ship': { // Container ship with sculpted forecastle, hawse pipes, strutted bridge wings, varied container bays, funnel & cranes.
      const c = pick<Finish>(F.navy, { c: 0x1c5a3c, r: 0.45 }, F.teal, F.black, { c: 0x1d4d74, r: 0.45 }, { c: 0x8f2f25, r: 0.5 });
      const H = hull(k, { len, beam, draft: 5, deck: 15, sheer: 3.4, full: 0.8, flare: 0.96, chine: 0.5, rake: 9 }, { ...c, r: 0.5 }, F.rust, { c: 0x6f3a30, r: 0.85 }, undefined, 0, 60), hz = len * 0.245;
      // Bulbous bow, crisp sheer coaming rail & sculpted forecastle wave-breaker shield with windlass winches and hawse-pipe anchors.
      k.add(F.rust, at(limb([[0, -2.6, -len * 0.5 - 1.2], [0, -2.2, -len * 0.44], [0, -2, -len * 0.38]], [2.2, 2.65, 2.45], 1, 14, 12)));
      k.add(F.white, both(60, 1, (u, v) => H.side(0.02 + u * 0.96, 0.955 + v * 0.022, 0.06)));
      k.add(F.white, ...pair(at(box(beam * 0.32, 3.4, 0.65, 0.1), beam * 0.14, 19.6, -len * 0.43, -0.32, 0.28)));
      k.add(F.grey, ...pair(at(box(2.2, 1.4, 2.6, 0.15), beam * 0.12, 18.8, -len * 0.46)));
      k.add(F.black, ...pair(at(cyl(0.85, 0.85, 1.6, 10), H.side(0.93, 0.65)[0] - 0.15, 12.6, H.z(0.93), 0, 0, 1.2)), ...pair(at(box(0.65, 2.8, 1.9, 0.22), H.side(0.93, 0.58)[0] + 0.12, 11.2, H.z(0.93))));
      // Stacked varied container bays with hatch coamings & steel lashing bridges.
      const g = new THREE.BoxGeometry(2.38, 2.5, 12.1);
      const pal = [0x8b2f27, 0x1e4d7a, 0x2a6d52, 0xd8dcdc, 0xd06a24, 0x37424d, 0x7a5a3a, 0xc9a83a, 0x23a0b8, 0xa8326a, 0x1f7a4c];
      const mats: THREE.Matrix4[] = []; let bay = 0;
      for (let z = -len * 0.36; z < len * 0.42; z += 13.4, bay++) {
        if (z > len * 0.2 && z < len * 0.285) continue;
        const t = z < -len * 0.3 ? 4 : z > len * 0.3 ? 5 : 6, across = z < -len * 0.3 ? 11 : 15;
        k.add(F.grey, at(box(across * 2.5, 1.35, 12.4, 0), 0, 15.65, z));
        for (const y of [18, 21.5, 25]) k.add(F.steel, at(box(across * 2.5, 0.24, 0.65, 0), 0, y, z + 6.72));
        for (let q = 0; q <= 5; q++) k.add(F.steel, at(box(0.32, 10.2, 0.52, 0), (q / 5 - 0.5) * across * 2.5, 20.5, z + 6.72));
        for (let x = 0; x < across; x++) {
          const hgt = t - Math.floor(R() * 2.6);
          for (let y = 0; y < hgt; y++) if (y === hgt - 1 || x === 0 || x === across - 1 || R() < 0.12) mats.push(new THREE.Matrix4().makeTranslation((x - (across - 1) / 2) * 2.5, 17.5 + y * 2.62, z));
        }
      }
      const im = new THREE.InstancedMesh(g, containers(), mats.length), col = new THREE.Color();
      mats.forEach((q, i) => { im.setMatrixAt(i, q); im.setColorAt(i, col.set(pick(...pal)).multiplyScalar(0.82 + R() * 0.32)); });
      im.computeBoundingSphere(); out.add(im);
      // Accommodation block, cantilevered bridge wings with angled support struts, wing conning cabs & roof brow.
      k.add(F.win, panes(at(box(beam * 0.88, 26, 11, 0.3), 0, 29, hz), 2.2, 3.1, 16));
      for (let y = 16; y < 43; y += 3.1) k.add(F.white, at(box(beam * 0.93, 0.36, 12.2, 0.05), 0, y, hz));
      k.add(F.white,
        at(box(beam * 1.14, 1.15, 5.8, 0.2), 0, 42.6, hz - 1.2),
        at(box(beam * 1.14, 0.85, 0.35, 0.06), 0, 43.55, hz - 4.0),
        ...pair(at(box(1.2, 1.2, 5.4, 0.15), beam * 0.55, 43.6, hz - 1.2)),
        ...pair(at(box(0.55, 10.5, 0.55, 0.05), beam * 0.47, 38.4, hz - 1.2, 0, 0, -0.46)),
      );
      k.add(F.win, panes(at(house(beam * 0.74, 2.95, 7.6, 0.95, 0.2), 0, 44.55, hz), 1.7, 2.9, 43.1));
      k.add(F.white, at(box(beam * 0.80, 0.65, 9.0, 0.2), 0, 46.25, hz - 0.3));
      // Sculpted aft funnel with livery stripe, louvered vents, cowl & triple exhaust stacks.
      k.add(c, at(house(9.2, 17.5, 9.4, 1.4, 0.85), 0, 36.2, len * 0.335));
      k.add(F.white, at(box(9.35, 3.2, 9.3, 0.8), 0, 40.8, len * 0.335));
      k.add(F.charcoal, at(box(9.3, 2.4, 5.2, 0.1), 0, 34.0, len * 0.335), at(box(8.4, 0.9, 8.4, 0.4), 0, 45.1, len * 0.335));
      k.add(F.black, ...pair(at(cyl(1.15, 1.35, 5.2, 12), 1.85, 46.5, len * 0.335)), at(cyl(0.75, 0.85, 4.2, 10), 0, 46.1, len * 0.348));
      // Davit lifeboats & aft provision cranes.
      k.add(F.orange, ...pair(at(limb([[beam * 0.50, 25, hz + 3], [beam * 0.50, 25, hz + 7], [beam * 0.50, 25, hz + 11]], [1.3, 1.5, 1.3], 1, 10, 10))));
      k.add(F.steel, ...pair(at(box(0.5, 4.2, 0.5, 0.05), beam * 0.46, 23.6, hz + 4.5)), ...pair(at(box(0.5, 4.2, 0.5, 0.05), beam * 0.46, 23.6, hz + 9.5)));
      // Provision deck crane behind funnel & radar mast + foremast.
      k.add(F.yellow, ...pair(at(cyl(0.75, 0.95, 7.5, 10), beam * 0.36, 20.5, len * 0.39)), ...pair(at(box(0.7, 0.7, 13.5, 0.08), beam * 0.36, 26.8, len * 0.39 + 5.2, 0.42)));
      k.add(F.white,
        at(cyl(0.32, 0.55, 13.5, 8), 0, 52.4, hz - 1),
        at(box(9.6, 0.32, 0.52, 0.05), 0, 54.4, hz - 1),
        at(box(5.4, 0.42, 0.42, 0.1), 0, 50.8, hz - 2),
        at(box(4.2, 0.35, 0.35, 0.08), 0, 57.0, hz - 1),
        ...pair(at(new THREE.SphereGeometry(0.95, 10, 8), 3.6, 48.0, hz - 1.5)),
        at(cyl(0.35, 0.62, 15.5, 8), 0, 25.2, -len * 0.455),
        at(cyl(1.15, 1.0, 1.2, 10), 0, 29.5, -len * 0.455),
      );
      L = [...running(beam * 0.55, 43.4, hz - 1.2, [0, 33.2, -len * 0.455], [0, 17, len * 0.495], 4), { p: [0, 59.2, hz - 1], c: LAMP, face: 0, arc: 112.5, size: 4.6 }];
      lampsOf(k, L, 0.6);
      break;
    }
    case 'sailboat': case 'moored': {
      const c = pick<Finish>(F.white, F.white, F.navy, F.cream, F.teal, F.red);
      const H = hull(k, { len, beam, draft: 0.6, deck: 1.05, sheer: 0.32, full: 0.4, flare: 0.8, chine: 0.02, rake: 0.9, stern: 0.72 }, c, F.black, F.deck, c === F.white ? F.navy : F.white);
      const top = len * 1.32, mz = -len * 0.1, cz = len * 0.31;
      // Sculpted coachroof, teak grab-rails, recessed portlights & framed acrylic deck hatches.
      k.add(F.white, at(house(beam * 0.54, 0.50, len * 0.36, 0.9, 0.18), 0, 1.33, -0.5));
      k.add(F.glass, ...pair(at(box(0.03, 0.17, len * 0.22, 0.01), beam * 0.262, 1.41, -0.15)), at(box(0.52, 0.04, 0.52, 0.01), 0, 1.60, -len * 0.18), at(box(0.46, 0.04, 0.44, 0.01), 0, 1.25, -len * 0.31));
      k.add(F.white, at(box(0.60, 0.06, 0.60, 0.02), 0, 1.585, -len * 0.18), at(box(0.54, 0.06, 0.52, 0.02), 0, 1.235, -len * 0.31));
      k.add(F.wood, ...pair(at(box(0.05, 0.05, len * 0.24, 0.015), beam * 0.22, 1.61, -0.25)));
      // Teak cockpit sole, raised wraparound cockpit coaming, seat cushions, winches & spray hood.
      k.add(F.wood, at(box(beam * 0.52, 0.03, len * 0.28, 0), 0, 1.13, cz));
      k.add(F.white, ...pair(at(box(0.38, 0.32, len * 0.28, 0.08), beam * 0.30, 1.26, cz)), at(box(beam * 0.68, 0.26, 0.30, 0.06), 0, 1.24, len * 0.44));
      k.add(F.navy, ...pair(at(box(0.30, 0.09, len * 0.24, 0.04), beam * 0.30, 1.44, cz)));
      k.add(F.steel, ...pair(at(cyl(0.06, 0.075, 0.12, 10), beam * 0.34, 1.48, cz - len * 0.06)));
      k.add(F.navy, surf(8, 6, (u, v) => [(v * 2 - 1) * beam * 0.27, 1.60 + Math.sin(v * Math.PI) * 0.62 * (0.35 + 0.65 * u), len * 0.10 + u * len * 0.11]));
      // Helm binnacle pedestal, compass dome & spoked stainless wheel.
      k.add(F.white, at(cyl(0.07, 0.09, 0.65, 10), 0, 1.42, len * 0.35));
      k.add(F.black, at(new THREE.SphereGeometry(0.08, 10, 6), 0, 1.77, len * 0.35));
      k.add(F.steel, at(new THREE.TorusGeometry(0.42, 0.02, 6, 24), 0, 1.65, len * 0.365));
      for (let i = 0; i < 6; i++) k.add(F.steel, at(cyl(0.01, 0.01, 0.82, 5), 0, 1.65, len * 0.365, 0, 0, (i * Math.PI) / 6));
      // Tapered mast, boom, rigid boom vang strut, swept twin spreaders, shrouds, forestay with furler & split backstay.
      k.add(F.white,
        limb([[0, 1.0, mz], [0, top * 0.55, mz], [0, top, mz]], [0.09, 0.075, 0.045], 1.4, 10, 8),
        limb([[0, 2.02, mz], [0, 2.06, mz + len * 0.42]], [0.068, 0.05], 1.4, 4, 8),
      );
      k.add(F.steel,
        tube([[0, 1.28, mz + 0.06], [0, 1.98, mz + len * 0.13]], 0.024, 3), // rigid boom vang
        at(cyl(0.07, 0.07, 0.28, 8), 0, 1.48, H.z(1) + 0.12), // genoa furler drum
        at(cyl(0.01, 0.01, 0.9, 5), 0, top + 0.42, mz), // masthead whip
      );
      for (const [y, sp] of [[0.42, 0.27], [0.72, 0.21]] as const) {
        k.add(F.white, limb([[-beam * sp, top * y, mz + 0.14], [0, top * y + 0.04, mz], [beam * sp, top * y, mz + 0.14]], [0.022, 0.032, 0.022], 1, 6, 6));
      }
      for (const s of [1, -1]) {
        k.add(F.steel,
          tube([[s * beam * 0.44, 1.1, mz + 0.3], [s * beam * 0.27, top * 0.42, mz + 0.14], [s * beam * 0.21, top * 0.72, mz + 0.14], [0, top - 0.15, mz]], 0.012, 16),
          tube([[s * beam * 0.43, 1.1, mz + 0.45], [0, top * 0.42, mz]], 0.010, 6), // lower shroud
          tube([[s * beam * 0.24, 1.12, len * 0.48], [0, top * 0.35, len * 0.34], [0, top, mz]], 0.011, 8), // split backstay
        );
      }
      k.add(F.steel, tube([[0, 1.4, H.z(1) + 0.1], [0, top * 0.5, (H.z(1) + mz) / 2], [0, top - 0.35, mz]], 0.013, 6));
      // Pulpit, pushpit, double lifelines, stanchions & bright orange life-ring on the stern pulpit.
      for (const h of [0.62, 0.32]) k.add(F.steel, ...pair(tube([[beam * 0.36, 1.05 + h, len * 0.47], [beam * 0.46, 1.08 + h, len * 0.1], [beam * 0.44, 1.12 + h, -len * 0.15], [beam * 0.28, 1.22 + h, -len * 0.35], [0.05, 1.3 + h, -len * 0.48]], 0.012, 22)));
      for (const [x, z] of [[0.37, 0.44], [0.45, 0.2], [0.455, -0.03], [0.38, -0.24], [0.2, -0.41]]) k.add(F.steel, ...pair(at(cyl(0.012, 0.012, 0.64, 5), beam * x, 1.41, len * z)));
      k.add(F.orange, at(new THREE.TorusGeometry(0.26, 0.062, 7, 16), beam * 0.28, 1.52, len * 0.475));
      if (kind === 'sailboat') {
        // Fuller cambered mainsail with horizontal batten ribs & overlapping genoa jib.
        const belly = (u: number, v: number) => Math.sin(Math.PI * Math.pow(u, 0.68)) * (0.19 + 0.11 * (1 - v)) * Math.sin(Math.PI * Math.min(1, v * 0.84 + 0.16));
        const main = (u: number, v: number): P3 => {
          const ch = len * 0.42 * (0.17 + 0.83 * Math.pow(1 - v, 0.60)) * (1 + 0.06 * Math.sin(v * Math.PI));
          return [belly(u, v) * ch * 0.96 + u * (0.95 * (1 - v) + 0.58 * v), 2.12 + v * (top - 2.45), mz + 0.08 + u * ch];
        };
        const jib = (u: number, v: number): P3 => {
          const z0 = H.z(1) + 0.15 + (mz - H.z(1) - 0.2) * v, ch = len * 0.42 * Math.pow(1 - v, 0.92) + 0.03;
          return [belly(u, v) * ch * 1.15 + u * 0.68 * (1 - v), 1.5 + v * (top * 0.91 - 1.5) + u * 0.36 * (1 - v), z0 + u * ch];
        };
        k.add(F.sail, surf(16, 22, main), surf(16, 22, jib));
        const tint = pick<Finish>(F.navy, F.teal, F.sky);
        k.add({ ...tint, r: 0.85 },
          surf(2, 20, (u, v) => { const p = jib(0.962 + u * 0.038, v); return [p[0] + 0.012, p[1], p[2]]; }),
          surf(2, 20, (u, v) => { const p = jib(0.962 + u * 0.038, v); return [p[0] - 0.012, p[1], p[2]]; }),
        );
        // Sail number stripe & 3 crisp horizontal mainsail batten seams.
        for (const s of [1, -1]) k.add({ ...tint, r: 0.85 }, surf(6, 2, (u, v) => { const p = main(0.30 + u * 0.24, 0.74 + v * 0.035); return [p[0] + s * 0.02, p[1], p[2]]; }));
        for (const bv of [0.28, 0.52, 0.76]) k.add(F.grey, tube([0.1, 0.4, 0.7, 0.98].map((u) => main(u, bv)), 0.012, 8));
        crew(k, R, -beam * 0.30, 1.50, cz + len * 0.04, -Math.PI / 2);
        crew(k, R, -beam * 0.30, 1.50, cz - len * 0.05, -Math.PI / 2);
        if (R() < 0.6) crew(k, R, beam * 0.05, 1.12, len * 0.41, 0, true);
        L = running(beam * 0.24, 1.5, -len * 0.37, null, [0, 1.35, len * 0.49], 0.7);
      } else {
        k.add(pick<Finish>(F.navy, F.teal, { c: 0x5a1f22, r: 0.85 }), limb([[0, 2.34, mz + 0.1], [0, 2.25, mz + len * 0.2], [0, 2.15, mz + len * 0.41]], [0.28, 0.23, 0.13], 1.2, 12, 10));
        k.add(F.sail, limb([[0, 1.6, H.z(1) + 0.14], [0, top * 0.5, (H.z(1) + mz) / 2], [0, top - 0.7, mz - 0.06]], [0.075, 0.058, 0.032], 1, 10, 6));
        L = [{ p: [0, top + 0.1, mz], c: LAMP, size: 0.7 }];
      }
      lampsOf(k, L, 0.045);
      break;
    }
    case 'powerboat': case 'patrol': {
      const law = kind === 'patrol', stranded = !law && id === CASTAWAY_ID, type = law ? 1 : id % 3, l = len, w = beam;
      const c = law ? F.white : stranded ? F.cream : type === 1 ? F.black : pick<Finish>(F.white, F.navy, F.white, { c: 0x5f7d8c, r: 0.3 });
      const H = hull(k, { len: l, beam: w, draft: 0.45, deck: 1.05, sheer: 0.40, full: 0.46, flare: 0.82, chine: 0.03, rake: 1.0 }, c, F.black, type === 1 ? F.deck : F.white, law ? F.navy : stranded ? F.orange : type === 1 ? F.orange : c === F.white ? F.teal : F.white);
      const D = H.deck;
      // Sleek stainless bow rail following the sheer line with stanchion bases & bow roller.
      const rail = (h: number): P3[] => Array.from({ length: 10 }, (_, i) => { const u = 0.46 + (i / 9) * 0.52; return [Math.max(0.05, H.half(u) - 0.14), D(u) + h * Math.min(1, i * 0.85), H.z(u)]; });
      k.add(F.steel, ...pair(tube(rail(0.52), 0.015, 32)), at(box(0.14, 0.06, 0.36, 0.02), 0, D(0.98) + 0.04, H.z(0.98)));
      for (let i = 1; i < 10; i += 2) { const u = 0.46 + (i / 9) * 0.52; k.add(F.steel, ...pair(at(cyl(0.012, 0.012, 0.52, 5), H.half(u) - 0.14, D(u) + 0.26, H.z(u)))); }
      // Sculpted twin outboard cowlings with upper crown, air-intake groove, livery stripe & lower skeg/prop hub.
      const engines = (n: number, dark = false) => {
        for (let i = 0; i < n; i++) {
          const x = (i - (n - 1) / 2) * 0.72, ef = dark ? F.charcoal : type === 0 ? F.white : F.black;
          k.add(ef,
            at(house(0.44, 0.66, 0.74, 0.14, 0.17), x, 1.24, l * 0.535),
            at(box(0.20, 1.08, 0.36, 0.06), x, 0.42, l * 0.53),
            at(box(0.28, 0.04, 0.48, 0.01), x, 0.32, l * 0.54),
          );
          k.add(F.black, at(box(0.30, 0.07, 0.22, 0.02), x, 1.54, l * 0.54), at(cyl(0.06, 0.07, 0.18, 8), x, 0.16, l * 0.57, Math.PI / 2));
          k.add(law ? F.sky : F.red, at(box(0.45, 0.045, 0.56, 0.01), x, 1.15, l * 0.535));
        }
      };

      if (stranded) { // Stranded castaway day-cruiser: cuddy cabin, tilted-up disabled outboard, orange rescue gear, bow tow bridle & waving skipper.
        k.add(F.white, at(house(w * 0.74, 0.58, l * 0.38, 0.95, 0.14), 0, 1.38, -l * 0.12));
        k.add(F.teal, at(house(w * 0.76, 0.11, l * 0.36, 0.24, 0.05), 0, 1.70, -l * 0.11));
        k.add(F.glass, at(house(w * 0.68, 0.48, l * 0.22, 0.92, 0.10), 0, 1.92, -0.52));
        k.add(F.charcoal, ...pair(at(cyl(0.018, 0.018, 0.66, 6), w * 0.32, 1.98, -0.82, 0.72)), at(box(w * 0.68, 0.04, 0.06, 0.015), 0, 2.18, -0.58));
        // Tilted-up single disabled outboard + open cowling vent, orange lifebuoy & deck cooler.
        k.add(F.charcoal, at(house(0.48, 0.68, 0.74, 0.14, 0.15), 0, 1.48, l * 0.54, 0.78), at(box(0.22, 1.05, 0.34, 0.05), 0, 0.98, l * 0.64, 0.78));
        k.add(F.red, at(box(0.50, 0.05, 0.56, 0.01), 0, 1.44, l * 0.55, 0.78));
        k.add(F.orange,
          at(new THREE.TorusGeometry(0.27, 0.068, 7, 16), -w * 0.44, 1.28, l * 0.22, 0, Math.PI / 2),
          at(box(0.68, 0.36, 0.42, 0.05), -0.45, 1.22, l * 0.34),
        );
        k.add(F.cream, at(box(w * 0.70, 0.32, 0.56, 0.07), 0, 1.20, l * 0.39), at(box(0.46, 0.52, 0.44, 0.07), 0.36, 1.32, 0.58));
        // Reinforced stainless bow Sampson post + high-vis orange tow bridle shackle right at H.z(0.96) (-l * 0.46).
        const bz = H.z(0.96), by = D(0.96);
        k.add(F.steel,
          at(cyl(0.055, 0.065, 0.30, 10), 0, by + 0.13, bz + 0.18),
          at(box(0.30, 0.055, 0.065, 0.015), 0, by + 0.22, bz + 0.18),
          at(new THREE.TorusGeometry(0.095, 0.022, 7, 14), 0, by + 0.08, bz, Math.PI / 2),
        );
        k.add(F.orange,
          tube([[0, by + 0.08, bz], [w * 0.14, by + 0.05, bz + 0.42]], 0.022, 6),
          tube([[0, by + 0.08, bz], [-w * 0.14, by + 0.05, bz + 0.42]], 0.022, 6),
        );
        // Stranded skipper standing in the cockpit wearing a bright orange PFD lifejacket (right arm animates separately below).
        const sx = 0.26, sy = 1.06, sz = 0.92;
        k.add({ c: 0x2c3542, r: 0.8 },
          limb([[sx - 0.09, sy + 0.86, sz], [sx - 0.10, sy + 0.43, sz], [sx - 0.10, sy, sz]], [0.08, 0.06, 0.05], 1, 5, 6),
          limb([[sx + 0.09, sy + 0.86, sz], [sx + 0.10, sy + 0.43, sz], [sx + 0.10, sy, sz]], [0.08, 0.06, 0.05], 1, 5, 6),
        );
        // The same head, neck and body as the people on the docks.
        const look: Appearance = { skin: 0xdba984, hair: 0x4a3526, top: 0xe8622a, bottom: 0x2c3542, hat: 'cap', hatColor: 0xf2c230, height: 1 }, put = (g: THREE.BufferGeometry) => g.translate(sx, 0, sz), skin: Finish = { c: look.skin, r: 0.72 }, ball = (r: number, x: number, y: number, z: number) => at(new THREE.SphereGeometry(r, 9, 7), x, y, z);
        addOrganicTorso(k, look, sy + 0.86, 1, put); addHead(k, look, sy + 1.59, 0, 1, put);
        k.add(F.orange, ball(0.060, sx - 0.165, sy + 1.33, sz + 0.01), limb([[sx - 0.17, sy + 1.36, sz + 0.01], [sx - 0.25, sy + 1.08, sz - 0.03], [sx - 0.19, sy + 0.90, sz - 0.16]], [0.056, 0.048, 0.040], 1, 6, 8));
        k.add(skin, ball(0.046, sx - 0.195, sy + 0.92, sz - 0.145));
        // Animated waving right arm pivoted at shoulder so the skipper signals for rescue while adrift.
        const armF = new Fused();
        armF.add(F.orange, ball(0.060, 0, 0, 0), limb([[0, -0.03, 0], [0.05, 0.24, -0.02], [0.08, 0.50, -0.04]], [0.056, 0.048, 0.040], 1, 6, 8));
        armF.add({ c: 0xdba984, r: 0.72 }, ball(0.050, 0.08, 0.48, -0.04));
        const waveArm = armF.build(vesselFinish(), false);
        waveArm.position.set(sx + 0.165, sy + 1.33, sz + 0.01);
        out.add(waveArm);
        out.userData.waveArm = waveArm;
        k.add(F.steel, at(cyl(0.016, 0.020, 0.20, 6), 0, 2.27, -0.52)); // the masthead light stands on this
        L = running(H.half(0.8), D(0.8) - 0.05, H.z(0.8), [0, 2.35, -0.52], [0, 1.15, l * 0.48], 0.65);
        lampsOf(k, L, 0.048);
        break;
      }

      if (type === 0) { // Center console: wraparound windscreen frame, T-top hardtop brow, cockpit seating & bolsters, twin outboards.
        k.add(F.white, at(house(w * 0.42, 0.88, l * 0.19, 0.32, 0.11), 0, 1.46, 0.1));
        k.add(F.glass, at(house(w * 0.40, 0.52, 0.64, 0.48, 0.06), 0, 2.10, -0.34));
        k.add(F.charcoal, ...pair(at(cyl(0.018, 0.018, 0.56, 6), w * 0.20, 2.10, -0.45, 0.48)), at(box(w * 0.42, 0.04, 0.05, 0.01), 0, 2.35, -0.22));
        // Sculpted T-top hardtop with overhanging brow, radar dome, whip antennas & rod holders.
        k.add(F.white, at(house(w * 0.66, 0.10, l * 0.27, 0.22, 0.04), 0, 3.06, 0.45), at(cyl(0.24, 0.26, 0.16, 12), 0, 3.18, 0.35));
        k.add(F.navy, at(box(w * 0.64, 0.05, l * 0.25, 0.03), 0, 3.02, 0.45));
        for (const z of [-0.35, 1.25]) k.add(F.steel, ...pair(at(cyl(0.026, 0.026, 1.88, 6), w * 0.24, 2.12, z, z > 0 ? -0.05 : 0.08)));
        k.add(F.steel, ...pair(at(cyl(0.012, 0.015, 1.7, 5), w * 0.30, 3.85, 0.9, -0.22)));
        // Cockpit helm bolster seat, aft bench, padded side gunwale bolsters & bow sunpad.
        k.add(F.cream,
          at(box(w * 0.44, 0.56, 0.52, 0.09), 0, 1.36, 1.35),
          at(box(w * 0.44, 0.26, 0.12, 0.05), 0, 1.72, 1.56),
          at(box(w * 0.72, 0.32, 0.56, 0.08), 0, 1.22, l * 0.40),
          at(box(w * 0.72, 0.30, 0.12, 0.05), 0, 1.50, l * 0.45),
          at(box(w * 0.54, 0.14, 1.25, 0.06), 0, 1.25, -l * 0.25),
          ...pair(at(box(0.11, 0.16, l * 0.48, 0.04), w * 0.42, 1.24, 0.85)),
        );
        for (let i = 0; i < 4; i++) k.add(F.steel, at(cyl(0.013, 0.02, 1.85, 5), (i - 1.5) * 0.5, 3.72, 1.72, -0.45));
        engines(2);
        crew(k, R, 0.28, 1.2, 0.95, 0, true); crew(k, R, -0.35, 1.35, l * 0.38);
      } else if (type === 1) { // Pilot launch & harbor patrol RIB: thick RIB collar tube, wheelhouse brow, lightbar housing, radar dome & whips.
        k.add(law ? F.navy : F.orange, at(house(w * 0.68, 1.15, l * 0.34, 0.35, 0.10), 0, 1.55, 0.0));
        k.add(F.win, panes(at(house(w * 0.65, 0.72, l * 0.32, 0.46, 0.08), 0, 2.45, 0.05), 0.62, 0.72, 2.09));
        // Overhanging wheelhouse brow visor & roof grab rails.
        k.add(F.white, at(house(w * 0.74, 0.13, l * 0.40, 0.28, 0.05), 0, 2.88, 0.0));
        k.add(F.steel, ...pair(at(cyl(0.016, 0.016, l * 0.30, 6), w * 0.33, 2.98, 0.12, Math.PI / 2)));
        // Crisp RIB inflatable collar fender tube wrapping full perimeter around to a reinforced bow bumper + wear bands.
        const colPts = Array.from({ length: 14 }, (_, i): P3 => { const u = (i / 13) * 0.99, p = H.side(u, 0.90, 0.08); return [p[0], p[1], p[2]]; });
        for (const s of [1, -1]) k.add(F.charcoal, tube(colPts.map(([x, y, z]): P3 => [s * x, y, z]), law ? 0.19 : 0.11, 40));
        if (law) {
          k.add(F.black, at(new THREE.SphereGeometry(0.21, 10, 8), 0, D(0.99) - 0.04, H.z(0.99) - 0.04));
          // High-contrast patrol bow diagonal slash & roof lightbar aluminum housing (flashing meshes sit at y=3.02, z=-0.7).
          k.add(F.white, both(2, 1, (u, v) => H.side(0.64 + u * 0.09 + v * 0.04, 0.22 + v * 0.66, 0.03), true));
          k.add(F.orange, both(2, 1, (u, v) => H.side(0.74 + u * 0.04 + v * 0.04, 0.22 + v * 0.66, 0.03), true));
          k.add(F.charcoal, at(box(1.56, 0.10, 0.34, 0.03), 0, 2.94, -0.7), at(box(0.22, 0.20, 0.32, 0.03), 0, 3.03, -0.7));
        }
        // Radar dome on short mast pedestal, forward spotlight & twin tall angled whip antennas.
        k.add(F.white, at(cyl(0.06, 0.09, 0.72, 8), 0, 3.24, 0.55), at(cyl(0.28, 0.30, 0.20, 14), 0, 3.62, 0.55), at(cyl(0.09, 0.09, 0.14, 10), -0.45, 3.01, -0.2));
        k.add(F.steel, ...pair(at(cyl(0.012, 0.018, 2.2, 5), w * 0.28, 3.92, 0.85, -0.24)));
        if (law) engines(2, true);
        railing(k, [[w * 0.40, 1.1, l * 0.15], [w * 0.40, 1.1, l * 0.45], [-w * 0.40, 1.1, l * 0.45], [-w * 0.40, 1.1, l * 0.15]], 0.8, 0.02, 1.1);
        crew(k, R, 0.55, 1.1, l * 0.32, 0.4, true, law ? 0x16243d : 0xe8641a);
        crew(k, R, -0.50, 1.1, l * 0.30, -0.4, true, law ? 0x16243d : 0xe8641a);
      } else { // Express cruiser: sleeker wraparound windscreen frame, radar arch/hardtop brow, cockpit seating & bolsters, twin outboards.
        k.add(F.white, at(house(w * 0.78, 0.44, l * 0.46, 1.55, 0.15), 0, 1.38, -l * 0.10));
        k.add(F.glass, at(house(w * 0.75, 0.64, l * 0.30, 1.38, 0.14), 0, 1.88, -0.35), ...both(10, 2, (u, v) => H.side(0.5 + u * 0.28, 0.48 + v * 0.18 * Math.sin(u * Math.PI), 0.016)), at(box(0.58, 0.04, 0.56, 0.01), 0, 1.62, -l * 0.24));
        // Crisp windscreen frame mullions & brow header.
        k.add(F.charcoal, ...pair(at(cyl(0.02, 0.02, 0.85, 6), w * 0.35, 1.94, -0.82, 0.78)), at(box(w * 0.74, 0.05, 0.08, 0.02), 0, 2.22, -0.48));
        // Sculpted radar arch & hardtop brow with radome & twin whip antennas.
        k.add(F.white,
          at(house(w * 0.76, 0.11, l * 0.32, 0.36, 0.05), 0, 2.40, 0.42),
          limb([[-w * 0.35, 1.2, 1.75], [-w * 0.31, 2.66, 1.32], [0, 2.82, 1.26], [w * 0.31, 2.66, 1.32], [w * 0.35, 1.2, 1.75]], [0.11, 0.085, 0.075, 0.085, 0.11], 0.6, 22, 8),
          at(cyl(0.24, 0.26, 0.16, 12), 0, 2.94, 1.26),
        );
        k.add(F.steel, ...pair(at(cyl(0.012, 0.016, 1.6, 5), w * 0.26, 3.45, 1.35, -0.22)));
        // Wraparound cockpit seating, bolsters, foredeck sunpad & teak swim platform.
        k.add(F.cream,
          at(box(w * 0.72, 0.36, 0.62, 0.08), 0, 1.22, l * 0.36),
          at(box(w * 0.72, 0.42, 0.14, 0.05), 0, 1.46, l * 0.41),
          ...pair(at(box(0.32, 0.34, 1.35, 0.07), w * 0.30, 1.24, 1.45)),
          at(box(w * 0.52, 0.10, 1.45, 0.05), 0, 1.62, -l * 0.26),
        );
        k.add(F.wood, at(box(w * 0.82, 0.08, 0.82, 0.03), 0, 0.36, l * 0.54));
        engines(2);
        crew(k, R, 0.4, 1.42, l * 0.34); crew(k, R, -0.4, 1.42, l * 0.34); crew(k, R, 0.45, 1.05, 1.15, 0, true);
      }
      L = running(H.half(0.8), D(0.8) - 0.05, H.z(0.8), [0, type === 1 ? 4.15 : 3.25, 0.5], [0, 1.1, l * 0.49], 0.6);
      lampsOf(k, L, 0.045);
      break;
    }
    case 'kayak': { // Contoured cockpit coaming rim, backrest, deck bungees, hatches, sleeker paddler/PFD & angled blades.
      const c = pick<Finish>(F.orange, F.yellow, F.red, F.sky, { c: 0x3d9a55, r: 0.4 });
      hull(k, { len, beam, draft: 0.1, deck: 0.24, sheer: 0.10, full: 0.45, flare: 0.8, chine: 0.02, rake: 0.35, stern: 0.05 }, { ...c, r: 0.25 }, { ...c, r: 0.3 }, { ...c, r: 0.25 }, F.white);
      // Contoured raised cockpit coaming rim, dark spray-skirt recess, ergonomic backrest & fore/aft oval storage hatches.
      k.add(F.charcoal,
        at(new THREE.TorusGeometry(0.25, 0.036, 9, 24).scale(1, 1.55, 1), 0, 0.295, 0.24, Math.PI / 2),
        at(cyl(0.22, 0.22, 0.06, 16).scale(1, 1, 1.45), 0, 0.26, 0.24),
        at(box(0.32, 0.22, 0.06, 0.025), 0, 0.39, 0.56, -0.22), // backrest
        at(cyl(0.14, 0.15, 0.03, 14).scale(1, 1, 1.35), 0, 0.30, -len * 0.26), // fore hatch
        at(cyl(0.15, 0.16, 0.03, 14).scale(1, 1, 1.45), 0, 0.27, len * 0.30), // aft hatch
      );
      // Crossed elastic deck bungee cords forward & aft of cockpit.
      for (const [z0, z1, y0] of [[-len * 0.12, -len * 0.22, 0.305], [len * 0.17, len * 0.25, 0.275]] as const) {
        k.add(F.black, tube([[-0.18, y0, z0], [0.16, y0 + 0.01, z1]], 0.008, 3), tube([[0.18, y0, z0], [-0.16, y0 + 0.01, z1]], 0.008, 3));
      }
      // Sleeker paddler with contoured PFD life-vest (chest panels, shoulder straps & buckle belt).
      crew(k, R, 0, 0.18, 0.26, 0, false, 0xd8402a);
      k.add(F.yellow,
        limb([[0, 0.30, 0.26], [0, 0.63, 0.29]], [0.19, 0.165], 0.72, 6, 10),
        ...pair(at(box(0.075, 0.24, 0.05, 0.018), 0.095, 0.50, 0.18)),
        ...pair(at(box(0.055, 0.06, 0.16, 0.015), 0.11, 0.69, 0.26)),
      );
      k.add(F.charcoal, at(box(0.32, 0.04, 0.25, 0.01), 0, 0.38, 0.27));
      // Double-ended paddle with drip rings & angled asymmetric spooned blades.
      const a = 0.24, end = (s: number, d: number): P3 => [s * Math.cos(a) * d, 0.61 + s * Math.sin(a) * d, -0.14];
      k.add(F.black, tube([end(-1, 0.98), end(1, 0.98)], 0.014, 3));
      for (const s of [1, -1]) {
        k.add(F.charcoal, at(cyl(0.032, 0.032, 0.02, 8), ...end(s, 0.80), 0, 0, a + Math.PI / 2));
        k.add(F.white, at(box(0.46, 0.17, 0.022, 0.01), ...end(s, 1.15), s * 0.28, 0, a));
      }
      L = [{ p: [0, 1.05, 0.3], c: LAMP, size: 0.45 }];
      break;
    }
    case 'whale': { // Humpback: smoother dorsal ridge, knuckled caudal peduncle, long pale flippers & sculpted crescent flukes.
      const l = len / 2;
      const girth = (u: number) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.60))), 0.70) * (beam / 2) * (1 - 0.36 * u) * (1 - 0.09 * Math.exp(-Math.pow((u - 0.2) * 9, 2)));
      const spine = (u: number) => -0.52 - u * u * 0.86 + 0.14 * Math.sin(u * 4.8);
      k.add(F.skin, surf(44, 24, (u, v) => {
        const a = v * Math.PI * 2, r = girth(u), under = Math.max(0, -Math.sin(a));
        // Subtle sculpted dorsal ridge along the upper back & caudal peduncle.
        const topRidge = Math.pow(Math.max(0, Math.sin(a)), 6) * (0.07 * Math.sin(u * Math.PI) + (u > 0.72 ? 0.055 * Math.sin((u - 0.72) * 38) : 0));
        return [Math.cos(a) * r, Math.sin(a) * r * 0.86 * (1 + under * 0.12 * (1 - u)) + spine(u) + topRidge, -l + u * len];
      }, true));
      k.add(F.pale, ...[-3, -2, -1, 0, 1, 2, 3].map((i) => tube(Array.from({ length: 9 }, (_, j): P3 => { const u = 0.05 + j * 0.055, a = -Math.PI / 2 + i * 0.17, r = girth(u); return [Math.cos(a) * r, Math.sin(a) * r * 0.99 + spine(u), -l + u * len]; }), 0.035, 14)));
      // Head tubercles (characteristic humpback knobs).
      for (let i = 0; i < 14; i++) {
        const u = 0.03 + R() * 0.15, a = 0.4 + R() * 2.3, r = girth(u);
        k.add(F.skin, at(new THREE.SphereGeometry(0.07, 7, 5), Math.cos(a) * r, Math.sin(a) * r * 0.86 + spine(u), -l + u * len));
      }
      // Smoother falcate dorsal fin & sculpted swept crescent tail flukes with central V-notch.
      const fu = 0.67;
      k.add(F.skin,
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
      k.add(F.pale, ...pair(limb([[beam * 0.36, -1.0, -l * 0.42], [beam * 0.36 + 1.6, -1.35, -l * 0.30], [beam * 0.36 + 3.2, -1.22, -l * 0.06]], [0.34, 0.44, 0.10], 0.28, 16, 8)));
      break;
    }
    case 'log':
      k.add(F.bark, limb([[0, 0.10, -len / 2], [0.10, 0.14, -len * 0.1], [-0.04, 0.12, len / 2]], [beam / 2, beam / 2.15, beam / 2.5], 1, 14, 11), at(cyl(0.05, 0.1, 0.9, 6), 0.2, 0.6, 0.7, 0.4, 0, -0.5), at(cyl(0.03, 0.07, 0.6, 6), -0.22, 0.45, -0.9, -0.3, 0, 0.7));
      k.add(F.wood, at(cyl(beam / 2.6, beam / 2.6, 0.06, 11), 0, 0.10, -len / 2 + 0.03, Math.PI / 2));
      break;
  }
  const body = k.build(vesselFinish(), false);
  body.position.y = kind === 'powerboat' || kind === 'sailboat' || kind === 'moored' ? -0.12 : 0;
  out.add(body);
  if (L.length) out.add(halos(L));
  if (kind === 'patrol') {
    const lamp = (x: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.60, 0.19, 0.28), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.75, 10) }));
      m.position.set(x, 3.04, -0.7);
      out.add(m);
      return m;
    };
    out.userData.flash = [lamp(-0.42), lamp(0.42)];
  }
  return out;
}

const aids = new Map<string, THREE.BufferGeometry>();
export function realNavaid(kind: string, buoy: boolean): THREE.Group {
  const key = `${kind}${buoy}${buoy && ++navs % 2}`, out = new THREE.Group();
  let g = aids.get(key);
  if (!g) { g = navaidShape(kind, buoy, navs % 2 > 0); aids.set(key, g); }
  out.add(new THREE.Mesh(g, vesselFinish()));
  return out;
}

function navaidShape(kind: string, buoy: boolean, lions: boolean): THREE.BufferGeometry {
  const k = new Fused(), c: Finish = kind === 'red' ? F.red : kind === 'green' ? F.green : kind === 'yellow' ? F.yellow : F.white;
  if (buoy) {
    // Heavy steel float drum, anti-fouling rim, lifting lugs, 4-leg X-braced lattice tower, crisp daymark boards, radar reflector & solar lantern cap.
    k.add(c, at(cyl(1.26, 1.36, 0.82, 24), 0, 0.30, 0), at(cyl(0.72, 1.26, 0.26, 24), 0, 0.82, 0));
    k.add(F.black, at(cyl(1.38, 1.38, 0.16, 24), 0, 0.12, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.78, s = Math.sin(a), q = Math.cos(a), b = a + Math.PI / 2, sb = Math.sin(b), qb = Math.cos(b);
      k.add(c,
        tube([[s * 0.96, 0.80, q * 0.96], [s * 0.52, 2.40, q * 0.52], [s * 0.24, 3.74, q * 0.24]], 0.052, 6),
        // Double diagonal lattice X-bracing between adjacent legs.
        tube([[s * 0.88, 1.05, q * 0.88], [sb * 0.58, 2.22, qb * 0.58]], 0.025, 2),
        tube([[sb * 0.88, 1.05, qb * 0.88], [s * 0.58, 2.22, q * 0.58]], 0.025, 2),
        tube([[s * 0.54, 2.30, q * 0.54], [sb * 0.30, 3.48, qb * 0.30]], 0.022, 2),
        // Crisp daymark panel boards mounted around the upper lattice.
        at(box(0.76, 0.72, 0.035, 0), s * 0.44, 2.76, q * 0.44, 0, a),
      );
      k.add(F.white, at(box(0.52, 0.46, 0.042, 0), s * 0.44, 2.76, q * 0.44, 0, a));
      k.add(F.steel, at(new THREE.TorusGeometry(0.08, 0.022, 5, 10), s * 1.12, 0.78, q * 1.12, 0, a));
    }
    for (const [y, r] of [[1.18, 0.86], [2.25, 0.58], [3.50, 0.30]] as const) k.add(c, at(new THREE.TorusGeometry(r, 0.036, 6, 20), 0, y, 0, Math.PI / 2));
    k.add(F.steel, at(new THREE.OctahedronGeometry(0.28), 0, 3.36, 0), at(cyl(0.28, 0.28, 0.05, 14), 0, 3.74, 0));
    // Solar panel cap angled below the lantern dome + lantern housing & protective ring.
    k.add(F.solar, at(box(0.42, 0.025, 0.34, 0), 0.22, 3.78, 0, 0, 0, -0.35), at(box(0.42, 0.025, 0.34, 0), -0.22, 3.78, 0, 0, 0, 0.35));
    k.add(F.black, at(cyl(0.16, 0.21, 0.19, 12), 0, 3.86, 0));
    k.add(F.white, at(new THREE.SphereGeometry(0.125, 10, 6), 0, 3.98, 0));
    k.add(F.steel, at(new THREE.TorusGeometry(0.17, 0.014, 5, 14), 0, 4.02, 0, Math.PI / 2));
    // The bay's sea lions treat buoys as furniture.
    if (lions) for (const [a, h] of [[0.3, 0.55], [2.6, 0.25]]) {
      const r = 0.98, X = Math.sin(a), Z = Math.cos(a), T: P3 = [Z, 0, -X];
      const q = (t: number, y: number, o: number): P3 => [X * r + T[0] * t + X * o, 0.72 + y, Z * r + T[2] * t + Z * o];
      k.add(F.fur,
        limb([q(0.75, 0.10, -0.05), q(0.25, 0.20, 0.05), q(-0.25, 0.30, 0.05), q(-0.50, 0.42 + h, 0), q(-0.66, 0.50 + h, -0.02), q(-0.84, 0.50 + h, -0.02)], [0.05, 0.21, 0.25, 0.14, 0.11, 0.045], 1, 16, 9),
        limb([q(-0.35, 0.28, 0.1), q(-0.42, 0.04, 0.34)], [0.09, 0.05], 0.4, 5, 6),
        limb([q(0.72, 0.09, 0), q(0.98, 0.05, 0.10)], [0.06, 0.09], 0.35, 5, 6),
      );
    }
  } else {
    // Fixed beacon: piling with steel lattice upper frame, crisp bordered daymark boards, solar panel cap & lantern dome.
    k.add(F.wood, at(cyl(0.20, 0.26, 7.0, 12), 0, 1.4, 0));
    k.add(F.white, at(cyl(0.22, 0.23, 0.65, 12), 0, 4.72, 0));
    // Lattice steel head-frame & collar bands below the daymark.
    k.add(F.steel, at(cyl(0.36, 0.36, 0.08, 12), 0, 4.92, 0), at(cyl(0.28, 0.28, 0.08, 12), 0, 3.25, 0));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.78, s = Math.sin(a), q = Math.cos(a);
      k.add(F.steel, tube([[s * 0.24, 3.25, q * 0.24], [s * 0.30, 4.92, q * 0.30]], 0.022, 3));
    }
    const d = kind === 'red' ? Math.PI / 4 : 0;
    for (const z of [0.20, -0.20]) {
      k.add(F.white, at(box(1.58, 1.58, 0.035, 0), 0, 4.10, z * 0.82, 0, 0, d));
      k.add(c, at(box(1.42, 1.42, 0.055, 0), 0, 4.10, z, 0, 0, d));
      k.add(F.white, at(box(0.56, 0.48, 0.016, 0), 0, 4.10, z * 1.18, 0, 0, d));
    }
    // Solar panel cap on angled steel bracket + lantern housing, lens dome & bird-guard ring.
    k.add(F.steel, at(box(0.46, 0.04, 0.36, 0), 0.26, 4.98, 0, 0.42));
    k.add(F.solar, at(box(0.42, 0.025, 0.32, 0), 0.26, 5.01, 0, 0.42));
    k.add(F.black, at(cyl(0.13, 0.16, 0.32, 10), 0, 5.08, 0));
    k.add(F.white, at(new THREE.SphereGeometry(0.115, 10, 6), 0, 5.27, 0));
    k.add(F.steel, at(new THREE.TorusGeometry(0.16, 0.013, 5, 14), 0, 5.31, 0, Math.PI / 2));
  }
  return k.geometry();
}
let navs = 0;

