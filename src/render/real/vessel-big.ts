// Ferries and container ships.
import * as THREE from 'three';
import { LAMP, panes, running } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { at, both, box, cyl, limb, pair } from './shapes.ts';
import { F, containers, crew, house, hull, lampsOf, railing } from './vessel-kit.ts';
import type { Make } from './vessel-kit.ts';

/** Fast catamaran with recessed deck glazing bands, bulwarks, benches, life-raft canisters, radar mast & funnels. */
export function ferry({ k, R, pick, len, beam }: Make): Lamp[] {
  let L: Lamp[] = [];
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
  return L;
}

/** Container ship with sculpted forecastle, hawse pipes, strutted bridge wings, varied container bays, funnel & cranes. */
export function ship({ k, R, pick, out, len, beam }: Make): Lamp[] {
  let L: Lamp[] = [];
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
  return L;
}
