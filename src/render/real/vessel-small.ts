// Sailing boats, boats on moorings, and kayaks.
import * as THREE from 'three';
import { LAMP, running } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { at, box, cyl, limb, pair, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { F, crew, house, hull, lampsOf } from './vessel-kit.ts';
import type { Make } from './vessel-kit.ts';

export function sailboat({ k, R, pick, kind, len, beam }: Make): Lamp[] {
  let L: Lamp[] = [];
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
  return L;
}

/** Contoured cockpit coaming rim, backrest, deck bungees, hatches, sleeker paddler/PFD & angled blades. */
export function kayak({ k, R, pick, len, beam }: Make): Lamp[] {
  let L: Lamp[] = [];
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
  return L;
}
