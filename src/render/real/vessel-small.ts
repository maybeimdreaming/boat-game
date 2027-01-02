// Sailing boats, boats on moorings, and kayaks.
import * as THREE from 'three';
import { light } from '../level.ts';
import { next } from '../look.ts';
import { LAMP, running } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { buildSailMesh } from './sailcloth.ts';
import { at, both, box, cyl, limb, pair, surf, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { F, crew, house, hull, lampsOf } from './vessel-kit.ts';
import type { Make } from './vessel-kit.ts';
import type { Work } from '../chores.ts';

function* sailboatLegacy({ k, R, pick, kind, len, beam }: Make): Work<Lamp[]> {
  let L: Lamp[] = [];
  const c = pick<Finish>(F.white, F.white, F.navy, F.cream, F.teal, F.red);
  const H = hull(k, { len, beam, draft: 0.6, deck: 1.05, sheer: 0.32, full: 0.4, flare: 0.8, chine: 0.02, rake: 0.9, stern: 0.72 }, c, F.black, F.deck, c === F.white ? F.navy : F.white);
  const top = len * 1.32, mz = -len * 0.1, cz = len * 0.31;
  // Sculpted coachroof, teak grab-rails, recessed portlights & framed acrylic deck hatches.
  yield; k.add(F.white, at(house(beam * 0.54, 0.50, len * 0.36, 0.9, 0.18), 0, 1.33, -0.5));
  yield; k.add(F.glass, ...pair(at(box(0.03, 0.17, len * 0.22, 0.01), beam * 0.262, 1.41, -0.15)), at(box(0.52, 0.04, 0.52, 0.01), 0, 1.60, -len * 0.18), at(box(0.46, 0.04, 0.44, 0.01), 0, 1.25, -len * 0.31));
  yield; k.add(F.white, at(box(0.60, 0.06, 0.60, 0.02), 0, 1.585, -len * 0.18), at(box(0.54, 0.06, 0.52, 0.02), 0, 1.235, -len * 0.31));
  yield; k.add(F.wood, ...pair(at(box(0.05, 0.05, len * 0.24, 0.015), beam * 0.22, 1.61, -0.25)));
  // Teak cockpit sole, raised wraparound cockpit coaming, seat cushions, winches & spray hood.
  yield; k.add(F.wood, at(box(beam * 0.52, 0.03, len * 0.28, 0), 0, 1.13, cz));
  yield; k.add(F.white, ...pair(at(box(0.38, 0.32, len * 0.28, 0.08), beam * 0.30, 1.26, cz)), at(box(beam * 0.68, 0.26, 0.30, 0.06), 0, 1.24, len * 0.44));
  yield; k.add(F.navy, ...pair(at(box(0.30, 0.09, len * 0.24, 0.04), beam * 0.30, 1.44, cz)));
  yield; k.add(F.steel, ...pair(at(cyl(0.06, 0.075, 0.12, 10), beam * 0.34, 1.48, cz - len * 0.06)));
  yield; k.add(F.navy, surf(8, 6, (u, v) => [(v * 2 - 1) * beam * 0.27, 1.60 + Math.sin(v * Math.PI) * 0.62 * (0.35 + 0.65 * u), len * 0.10 + u * len * 0.11]));
  // Helm binnacle pedestal, compass dome & spoked stainless wheel.
  yield; k.add(F.white, at(cyl(0.07, 0.09, 0.65, 10), 0, 1.42, len * 0.35));
  yield; k.add(F.black, at(new THREE.SphereGeometry(0.08, 10, 6), 0, 1.77, len * 0.35));
  yield; k.add(F.steel, at(new THREE.TorusGeometry(0.42, 0.02, 6, 24), 0, 1.65, len * 0.365));
  yield; for (let i = 0; i < 6; i++) k.add(F.steel, at(cyl(0.01, 0.01, 0.82, 5), 0, 1.65, len * 0.365, 0, 0, (i * Math.PI) / 6));
  // Tapered mast, boom, rigid boom vang strut, swept twin spreaders, shrouds, forestay with furler & split backstay.
  yield; k.add(F.white,
    limb([[0, 1.0, mz], [0, top * 0.55, mz], [0, top, mz]], [0.09, 0.075, 0.045], 1.4, 10, 8),
    limb([[0, 2.02, mz], [0, 2.06, mz + len * 0.42]], [0.068, 0.05], 1.4, 4, 8),
  );
  yield; k.add(F.steel,
    tube([[0, 1.28, mz + 0.06], [0, 1.98, mz + len * 0.13]], 0.024, 3), // rigid boom vang
    at(cyl(0.07, 0.07, 0.28, 8), 0, 1.48, H.z(1) + 0.12), // genoa furler drum
    at(cyl(0.01, 0.01, 0.9, 5), 0, top + 0.42, mz), // masthead whip
  );
  for (const [y, sp] of [[0.42, 0.27], [0.72, 0.21]] as const) {
    yield; k.add(F.white, limb([[-beam * sp, top * y, mz + 0.14], [0, top * y + 0.04, mz], [beam * sp, top * y, mz + 0.14]], [0.022, 0.032, 0.022], 1, 6, 6));
  }
  for (const s of [1, -1]) {
    yield; k.add(F.steel,
      tube([[s * beam * 0.44, 1.1, mz + 0.3], [s * beam * 0.27, top * 0.42, mz + 0.14], [s * beam * 0.21, top * 0.72, mz + 0.14], [0, top - 0.15, mz]], 0.012, 16),
      tube([[s * beam * 0.43, 1.1, mz + 0.45], [0, top * 0.42, mz]], 0.010, 6), // lower shroud
      tube([[s * beam * 0.24, 1.12, len * 0.48], [0, top * 0.35, len * 0.34], [0, top, mz]], 0.011, 8), // split backstay
    );
  }
  yield; k.add(F.steel, tube([[0, 1.4, H.z(1) + 0.1], [0, top * 0.5, (H.z(1) + mz) / 2], [0, top - 0.35, mz]], 0.013, 6));
  // Pulpit, pushpit, double lifelines, stanchions & bright orange life-ring on the stern pulpit.
  yield; for (const h of [0.62, 0.32]) k.add(F.steel, ...pair(tube([[beam * 0.36, 1.05 + h, len * 0.47], [beam * 0.46, 1.08 + h, len * 0.1], [beam * 0.44, 1.12 + h, -len * 0.15], [beam * 0.28, 1.22 + h, -len * 0.35], [0.05, 1.3 + h, -len * 0.48]], 0.012, 22)));
  yield; for (const [x, z] of [[0.37, 0.44], [0.45, 0.2], [0.455, -0.03], [0.38, -0.24], [0.2, -0.41]]) k.add(F.steel, ...pair(at(cyl(0.012, 0.012, 0.64, 5), beam * x, 1.41, len * z)));
  yield; k.add(F.orange, at(new THREE.TorusGeometry(0.26, 0.062, 7, 16), beam * 0.28, 1.52, len * 0.475));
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
    yield; k.add(F.sail, surf(16, 22, main), surf(16, 22, jib));
    const tint = pick<Finish>(F.navy, F.teal, F.sky);
    yield; k.add({ ...tint, r: 0.85 },
      surf(2, 20, (u, v) => { const p = jib(0.962 + u * 0.038, v); return [p[0] + 0.012, p[1], p[2]]; }),
      surf(2, 20, (u, v) => { const p = jib(0.962 + u * 0.038, v); return [p[0] - 0.012, p[1], p[2]]; }),
    );
    // Sail number stripe & 3 crisp horizontal mainsail batten seams.
    yield; for (const s of [1, -1]) k.add({ ...tint, r: 0.85 }, surf(6, 2, (u, v) => { const p = main(0.30 + u * 0.24, 0.74 + v * 0.035); return [p[0] + s * 0.02, p[1], p[2]]; }));
    yield; for (const bv of [0.28, 0.52, 0.76]) k.add(F.grey, tube([0.1, 0.4, 0.7, 0.98].map((u) => main(u, bv)), 0.012, 8));
    yield; crew(k, R, -beam * 0.30, 1.50, cz + len * 0.04, -Math.PI / 2);
    yield; crew(k, R, -beam * 0.30, 1.50, cz - len * 0.05, -Math.PI / 2);
    if (R() < 0.6) crew(k, R, beam * 0.05, 1.12, len * 0.41, 0, true);
    L = running(beam * 0.24, 1.5, -len * 0.37, null, [0, 1.35, len * 0.49], 0.7);
  } else {
    yield; k.add(pick<Finish>(F.navy, F.teal, { c: 0x5a1f22, r: 0.85 }), limb([[0, 2.34, mz + 0.1], [0, 2.25, mz + len * 0.2], [0, 2.15, mz + len * 0.41]], [0.28, 0.23, 0.13], 1.2, 12, 10));
    yield; k.add(F.sail, limb([[0, 1.6, H.z(1) + 0.14], [0, top * 0.5, (H.z(1) + mz) / 2], [0, top - 0.7, mz - 0.06]], [0.075, 0.058, 0.032], 1, 10, 6));
    L = [{ p: [0, top + 0.1, mz], c: LAMP, size: 0.7 }];
  }
  yield; lampsOf(k, L, 0.045);
  return L;
}

/** Upgraded 15 m sailboat (B-03a): glossy gelcoat & antifouling waterline, detailed deck hardware, rigging, and backlit woven sails. */
function* sailboatNext({ k, R, pick, out, kind, len, beam }: Make): Work<Lamp[]> {
  let L: Lamp[] = [];
  const baseC = pick<Finish>(F.white, F.white, F.navy, F.cream, F.teal, F.red);
  const hullSide: Finish = { ...baseC, r: Math.min(baseC.r, 0.20) };
  const antifoul = pick<Finish>({ c: 0x6b201c, r: 0.74 }, { c: 0x182538, r: 0.72 }, F.black);
  const bootStripe: Finish = baseC === F.white || baseC === F.cream ? F.navy : F.white;
  const coveStripe: Finish = baseC === F.white ? F.navy : baseC === F.navy ? F.gold : F.white;
  const accent = pick<Finish>(F.navy, F.teal, F.sky, { c: 0x6e2328, r: 0.85 });
  const rope: Finish = { c: 0xd8d0be, r: 0.88 };
  const teak: Finish = { c: 0x9e7144, r: 0.66 };
  const darkTrim: Finish = { c: 0x20262c, r: 0.42 };

  const H = hull(k, { len, beam, draft: 0.6, deck: 1.05, sheer: 0.32, full: 0.4, flare: 0.8, chine: 0.02, rake: 0.9, stern: 0.72 }, hullSide, antifoul, F.deck, coveStripe);
  // Crisp boot-top waterline stripe just above the antifouling & rubber/stainless sheer rub rail.
  yield; k.add(bootStripe, both(30, 1, (u, v) => H.side(u, 0.145 + v * 0.048, 0.012)));
  yield; k.add(darkTrim, both(30, 1, (u, v) => H.side(u, 0.965 + v * 0.035, 0.028)));
  yield; k.add(F.steel, both(28, 1, (u, v) => H.side(u, 0.978 + v * 0.012, 0.036)));
  // Recessed hull portlights along the topsides.
  for (const u of [0.46, 0.62]) {
    const p = H.side(u, 0.66, 0.016);
    yield; k.add(F.steel, ...pair(at(box(0.025, 0.14, 0.42, 0), p[0], p[1], p[2])));
    yield; k.add(F.glass, ...pair(at(box(0.032, 0.10, 0.36, 0), p[0] + 0.005, p[1], p[2])));
  }
  // Bow stemhead anchor roller, resting plough anchor & bow mooring cleats.
  const bowZ = H.z(1), bowY = H.deck(1);
  yield; k.add(F.steel,
    at(box(0.14, 0.08, 0.46, 0), 0, bowY + 0.02, bowZ - 0.10),
    at(cyl(0.045, 0.045, 0.10, 8), 0, bowY + 0.03, bowZ - 0.28, 0, 0, Math.PI / 2), // roller wheel
    at(box(0.05, 0.06, 0.48, 0), 0, bowY - 0.04, bowZ - 0.26, 0.35), // anchor shank
    at(box(0.24, 0.04, 0.28, 0), 0, bowY - 0.18, bowZ - 0.40, 0.65), // anchor fluke
    ...pair(at(box(0.04, 0.05, 0.20, 0), beam * 0.14, bowY - 0.02, bowZ + 0.48)),
  );
  // Transom swim step recess & stainless boarding ladder.
  yield; k.add(teak, at(box(beam * 0.44, 0.05, 0.28, 0), 0, 0.48, len * 0.50));
  yield; k.add(F.steel, ...pair(at(cyl(0.014, 0.014, 0.96, 6), beam * 0.12, 0.62, len * 0.525, 0.14)));
  yield; for (const ry of [0.28, 0.56, 0.84]) k.add(teak, at(box(beam * 0.23, 0.025, 0.05, 0), 0, ry, len * 0.525 + (0.62 - ry) * 0.14));

  const top = len * 1.32, mz = -len * 0.1, cz = len * 0.31;
  // Sculpted coachroof, framed wraparound portlights, companionway hood & teak grab-rails on standoffs.
  yield; k.add(F.white,
    at(house(beam * 0.54, 0.50, len * 0.36, 0.9, 0.18), 0, 1.33, -0.5),
    at(box(0.76, 0.12, 0.66, 0.03), 0, 1.59, len * 0.09), // companionway sliding hatch garage
    at(box(0.60, 0.06, 0.60, 0), 0, 1.585, -len * 0.18),
    at(box(0.54, 0.06, 0.52, 0), 0, 1.235, -len * 0.31),
  );
  yield; k.add(F.steel, ...pair(at(box(0.025, 0.20, len * 0.235, 0), beam * 0.260, 1.41, -0.15)));
  yield; k.add(F.glass,
    ...pair(at(box(0.032, 0.155, len * 0.22, 0), beam * 0.264, 1.41, -0.15)),
    at(box(0.52, 0.04, 0.52, 0), 0, 1.605, -len * 0.18),
    at(box(0.46, 0.04, 0.44, 0), 0, 1.255, -len * 0.31),
  );
  yield; k.add(teak,
    at(box(0.62, 0.42, 0.04, 0), 0, 1.34, len * 0.125), // companionway washboards
    ...pair(at(cyl(0.02, 0.02, len * 0.24, 6), beam * 0.22, 1.64, -0.25, Math.PI / 2)),
  );
  for (const gz of [-0.25 - len * 0.10, -0.25, -0.25 + len * 0.10]) {
    yield; k.add(teak, ...pair(at(cyl(0.016, 0.018, 0.07, 5), beam * 0.22, 1.60, gz)));
  }
  // Genoa jib sheet tracks & cars on the side decks.
  yield; k.add(F.steel,
    ...pair(at(box(0.035, 0.025, len * 0.20, 0), beam * 0.36, 1.11, len * 0.12)),
    ...pair(at(box(0.055, 0.055, 0.11, 0), beam * 0.36, 1.14, len * 0.14)),
  );

  // Teak cockpit sole & benches, wraparound coamings, cushions, 4 self-tailing winches, traveler & windowed spray hood.
  yield; k.add(teak,
    at(box(beam * 0.52, 0.03, len * 0.28, 0), 0, 1.13, cz),
    ...pair(at(box(0.34, 0.04, len * 0.27, 0), beam * 0.29, 1.41, cz)),
  );
  yield; k.add(F.white, ...pair(at(box(0.38, 0.32, len * 0.28, 0.08), beam * 0.30, 1.26, cz)), at(box(beam * 0.68, 0.26, 0.30, 0.06), 0, 1.24, len * 0.44));
  yield; k.add({ ...accent, r: 0.72 }, ...pair(at(box(0.28, 0.08, len * 0.23, 0.035), beam * 0.29, 1.46, cz)));
  // Primary sheet winches on coaming + halyard winches on coachroof with rope drums & clutch jammers.
  yield; k.add(F.steel,
    ...pair(at(cyl(0.062, 0.080, 0.13, 10), beam * 0.35, 1.49, cz - len * 0.06)),
    ...pair(at(cyl(0.072, 0.072, 0.025, 10), beam * 0.35, 1.56, cz - len * 0.06)), // self-tailing jaw
    ...pair(at(cyl(0.050, 0.064, 0.11, 10), beam * 0.18, 1.63, len * 0.08)), // coachroof halyard winches
  );
  yield; k.add(rope, ...pair(at(cyl(0.067, 0.067, 0.06, 10), beam * 0.35, 1.49, cz - len * 0.06)));
  yield; k.add(darkTrim, ...pair(at(box(0.11, 0.045, 0.13, 0), beam * 0.17, 1.60, len * 0.03))); // line clutches
  // Mainsheet traveler track & sliding car across the cockpit.
  yield; k.add(F.steel,
    at(box(beam * 0.56, 0.035, 0.05, 0), 0, 1.44, len * 0.19),
    at(box(0.11, 0.06, 0.08, 0), 0.12, 1.47, len * 0.19),
  );
  // Spray hood / dodger with canvas canopy, tinted vinyl windscreen & stainless bow frame.
  yield; k.add({ ...accent, r: 0.86 }, surf(8, 6, (u, v) => [(v * 2 - 1) * beam * 0.27, 1.60 + Math.sin(v * Math.PI) * 0.62 * (0.35 + 0.65 * u), len * 0.10 + u * len * 0.11]));
  yield; k.add(F.glass, surf(4, 6, (u, v) => [(v * 2 - 1) * beam * 0.22, 1.64 + Math.sin(v * Math.PI) * 0.44 * (0.45 + 0.55 * u), len * 0.092 + u * len * 0.032]));
  yield; k.add(F.steel, tube([0, 0.25, 0.5, 0.75, 1].map((v): P3 => [(v * 2 - 1) * beam * 0.275, 1.60 + Math.sin(v * Math.PI) * 0.62, len * 0.21]), 0.014, 10));

  // Helm binnacle pedestal, stainless guard bar, chartplotter pod, compass dome & leather-rimmed spoked wheel.
  yield; k.add(F.white, at(cyl(0.075, 0.095, 0.66, 10), 0, 1.42, len * 0.35));
  yield; k.add(darkTrim, at(box(0.24, 0.15, 0.07, 0), 0, 1.88, len * 0.335, -0.45)); // chartplotter pod
  yield; k.add(F.glass, at(box(0.20, 0.11, 0.015, 0), 0, 1.885, len * 0.365, -0.45));
  yield; k.add(F.black, at(new THREE.SphereGeometry(0.08, 10, 6), 0, 1.77, len * 0.35));
  yield; k.add(F.steel,
    tube([[-0.18, 1.15, len * 0.34], [-0.18, 1.96, len * 0.32], [0.18, 1.96, len * 0.32], [0.18, 1.15, len * 0.34]], 0.014, 12), // binnacle guard
    at(cyl(0.01, 0.01, 0.20, 6), 0.12, 1.68, len * 0.35, -0.35), // throttle lever
    at(new THREE.TorusGeometry(0.42, 0.022, 7, 22), 0, 1.65, len * 0.365),
  );
  yield; for (let i = 0; i < 6; i++) k.add(F.steel, at(cyl(0.01, 0.01, 0.82, 5), 0, 1.65, len * 0.365, 0, 0, (i * Math.PI) / 6));

  // Tapered anodized mast, boom, gooseneck, rigid vang, swept airfoil spreaders, turnbuckles & complete standing rigging.
  const mastFin: Finish = { c: 0xdce0e2, r: 0.32, m: 0.55 };
  yield; k.add(mastFin,
    limb([[0, 1.0, mz], [0, top * 0.55, mz], [0, top, mz]], [0.095, 0.078, 0.048], 1.45, 10, 8),
    limb([[0, 2.02, mz], [0, 2.06, mz + len * 0.42]], [0.070, 0.052], 1.4, 4, 8),
  );
  yield; k.add(F.steel,
    at(box(0.11, 0.14, 0.16, 0), 0, 2.02, mz + 0.05), // gooseneck fitting
    at(box(0.08, 0.08, 0.34, 0), 0, top - 0.02, mz + 0.12), // masthead crane
    at(box(0.06, 0.10, 0.08, 0), 0, top * 0.56, mz - 0.09), // steaming light housing
    tube([[0, 1.28, mz + 0.06], [0, 1.98, mz + len * 0.13]], 0.026, 3), // rigid boom vang
    tube([[0, top, mz + 0.18], [0, 2.08, mz + len * 0.41]], 0.008, 4), // topping lift
    tube([[0.12, 1.50, len * 0.19], [0, 2.02, mz + len * 0.36]], 0.012, 4), // mainsheet tackle
    at(cyl(0.075, 0.075, 0.30, 10), 0, 1.48, bowZ + 0.12), // genoa furler drum
    at(cyl(0.01, 0.01, 0.95, 5), 0, top + 0.44, mz), // VHF whip
    at(box(0.015, 0.04, 0.28, 0), 0, top + 0.32, mz + 0.08), // Windex wind vane
  );
  for (const [y, sp] of [[0.42, 0.28], [0.72, 0.21]] as const) {
    yield; k.add(mastFin, limb([[-beam * sp, top * y, mz + 0.14], [0, top * y + 0.04, mz], [beam * sp, top * y, mz + 0.14]], [0.022, 0.034, 0.022], 1, 6, 6));
    yield; k.add(darkTrim, ...pair(at(cyl(0.024, 0.024, 0.08, 6), beam * sp, top * y, mz + 0.14))); // spreader boots
  }
  for (const s of [1, -1]) {
    yield; k.add(F.steel,
      tube([[s * beam * 0.44, 1.12, mz + 0.30], [s * beam * 0.28, top * 0.42, mz + 0.14], [s * beam * 0.21, top * 0.72, mz + 0.14], [0, top - 0.15, mz]], 0.012, 16), // cap shroud
      tube([[s * beam * 0.43, 1.12, mz + 0.45], [0, top * 0.42, mz]], 0.010, 6), // lower shroud
      tube([[s * beam * 0.435, 1.12, mz + 0.20], [s * beam * 0.28, top * 0.42, mz + 0.14], [0, top * 0.72, mz]], 0.010, 8), // intermediate shroud
      tube([[s * beam * 0.24, 1.12, len * 0.48], [0, top * 0.35, len * 0.34], [0, top, mz + 0.22]], 0.011, 8), // split backstay
      at(cyl(0.022, 0.022, 0.26, 6), s * beam * 0.44, 1.24, mz + 0.30), // turnbuckle bottle-screw
      at(cyl(0.020, 0.020, 0.24, 6), s * beam * 0.43, 1.23, mz + 0.45),
    );
  }
  yield; k.add(F.steel, tube([[0, 1.4, bowZ + 0.1], [0, top * 0.5, (bowZ + mz) / 2], [0, top - 0.35, mz]], 0.014, 6));

  // Closed bow pulpit, stern pushpit, stanchions with deck bases, double lifelines, life-ring & stern ensign.
  for (const h of [0.62, 0.32]) {
    yield; k.add(F.steel,
      ...pair(tube([[beam * 0.36, 1.05 + h, len * 0.47], [beam * 0.46, 1.08 + h, len * 0.1], [beam * 0.44, 1.12 + h, -len * 0.15], [beam * 0.28, 1.22 + h, -len * 0.35], [0.05, 1.30 + h, -len * 0.48]], 0.012, 22)),
      tube([[-0.05, 1.30 + h, -len * 0.48], [0, 1.32 + h, -len * 0.495], [0.05, 1.30 + h, -len * 0.48]], 0.014, 4), // pulpit bow closure
    );
  }
  for (const [x, z] of [[0.37, 0.44], [0.45, 0.2], [0.455, -0.03], [0.38, -0.24], [0.2, -0.41]]) {
    yield; k.add(F.steel,
      ...pair(at(cyl(0.012, 0.012, 0.64, 5), beam * x, 1.41, len * z)),
      ...pair(at(cyl(0.028, 0.032, 0.04, 6), beam * x, 1.10, len * z)), // stanchion deck base
    );
  }
  yield; k.add(F.orange, at(new THREE.TorusGeometry(0.26, 0.062, 7, 16), beam * 0.28, 1.52, len * 0.475));
  yield; k.add(F.steel, at(cyl(0.012, 0.014, 0.95, 5), -beam * 0.22, 1.66, len * 0.485, 0.38)); // stern ensign staff
  yield; k.add(F.red, at(box(0.012, 0.22, 0.36, 0), -beam * 0.22, 2.02, len * 0.525, 0.05, 0.12));

  if (kind === 'sailboat') {
    // Cambered mainsail & overlapping genoa jib rendered in a single draw call via backlit woven sailcloth shader.
    const belly = (u: number, v: number) => Math.sin(Math.PI * Math.pow(u, 0.66)) * (0.20 + 0.11 * (1 - v)) * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.15));
    const main = (u: number, v: number): P3 => {
      const ch = len * 0.42 * (0.18 + 0.82 * Math.pow(1 - v, 0.58)) * (1 + 0.07 * Math.sin(v * Math.PI));
      return [belly(u, v) * ch * 0.96 + u * (0.95 * (1 - v) + 0.58 * v), 2.12 + v * (top - 2.45), mz + 0.08 + u * ch];
    };
    const jib = (u: number, v: number): P3 => {
      const z0 = bowZ + 0.15 + (mz - bowZ - 0.2) * v, ch = len * 0.42 * Math.pow(1 - v, 0.92) + 0.03;
      return [belly(u, v) * ch * 1.16 + u * 0.68 * (1 - v), 1.50 + v * (top * 0.91 - 1.50) + u * 0.36 * (1 - v), z0 + u * ch];
    };
    const clothTone = pick(0xf6f2e8, 0xf3eee0, 0xf8f6f0);
    const sailMesh = buildSailMesh([
      { geom: surf(16, 20, main), baseColor: clothTone, accentColor: accent.c },
      { geom: surf(14, 18, jib), baseColor: clothTone, accentColor: accent.c, isJib: true },
    ]);
    // Match `body.position.y = -0.12` in vessels.ts so sails seat cleanly on mast, boom, and forestay.
    sailMesh.position.y = -0.12;
    yield; out.add(sailMesh);

    // Subtle 3D batten ribs on the mainsail & jib sheet led from jib clew to side-deck fairlead car and winch.
    for (const bv of [0.23, 0.46, 0.68, 0.86]) {
      yield; k.add(F.grey, tube([0.08, 0.38, 0.68, 0.98].map((u) => main(u, bv)), 0.011, 8));
    }
    const clew = jib(0.98, 0.02);
    yield; k.add(rope, tube([clew, [beam * 0.36, 1.16, len * 0.14], [beam * 0.35, 1.48, cz - len * 0.06]], 0.010, 6));

    yield; crew(k, R, -beam * 0.30, 1.50, cz + len * 0.04, -Math.PI / 2);
    yield; crew(k, R, -beam * 0.30, 1.50, cz - len * 0.05, -Math.PI / 2);
    if (R() < 0.6) crew(k, R, beam * 0.05, 1.12, len * 0.41, 0, true);
    L = running(beam * 0.24, 1.5, -len * 0.37, null, [0, 1.35, len * 0.49], 0.7);
  } else {
    // Moored sailboat: fitted lazy-bag sail cover with lazy-jacks, furled genoa with UV wrap & bow mooring pennant.
    yield; k.add({ ...accent, r: 0.86 }, limb([[0, 2.34, mz + 0.10], [0, 2.25, mz + len * 0.21], [0, 2.15, mz + len * 0.41]], [0.28, 0.23, 0.13], 1.2, 12, 10));
    for (const s of [1, -1]) {
      yield; k.add(rope,
        tube([[s * beam * 0.14, top * 0.42, mz + 0.07], [s * 0.14, 2.26, mz + len * 0.18]], 0.006, 3),
        tube([[s * beam * 0.14, top * 0.42, mz + 0.07], [s * 0.10, 2.18, mz + len * 0.34]], 0.006, 3),
      );
    }
    yield; k.add({ ...accent, r: 0.84 }, limb([[0, 1.60, bowZ + 0.14], [0, top * 0.50, (bowZ + mz) / 2], [0, top - 0.70, mz - 0.06]], [0.078, 0.060, 0.034], 1, 10, 6));
    yield; k.add(rope, tube([[0, bowY + 0.02, bowZ - 0.28], [0, 0.45, bowZ - 1.2], [0, 0.02, bowZ - 2.4]], 0.015, 6));
    L = [{ p: [0, top + 0.1, mz], c: LAMP, size: 0.7 }];
  }
  yield; lampsOf(k, L, 0.045);
  return L;
}

export function sailboat(make: Make): Work<Lamp[]> {
  return next() && !light() ? sailboatNext(make) : sailboatLegacy(make);
}

/** Legacy kayak builder (default & Light graphics). */
function* kayakLegacy({ k, R, pick, len, beam }: Make): Work<Lamp[]> {
  let L: Lamp[] = [];
  const c = pick<Finish>(F.orange, F.yellow, F.red, F.sky, { c: 0x3d9a55, r: 0.4 });
  yield; hull(k, { len, beam, draft: 0.1, deck: 0.24, sheer: 0.10, full: 0.45, flare: 0.8, chine: 0.02, rake: 0.35, stern: 0.05 }, { ...c, r: 0.25 }, { ...c, r: 0.3 }, { ...c, r: 0.25 }, F.white);
  // Contoured raised cockpit coaming rim, dark spray-skirt recess, ergonomic backrest & fore/aft oval storage hatches.
  yield; k.add(F.charcoal,
    at(new THREE.TorusGeometry(0.25, 0.036, 9, 24).scale(1, 1.55, 1), 0, 0.295, 0.24, Math.PI / 2),
    at(cyl(0.22, 0.22, 0.06, 16).scale(1, 1, 1.45), 0, 0.26, 0.24),
    at(box(0.32, 0.22, 0.06, 0.025), 0, 0.39, 0.56, -0.22), // backrest
    at(cyl(0.14, 0.15, 0.03, 14).scale(1, 1, 1.35), 0, 0.30, -len * 0.26), // fore hatch
    at(cyl(0.15, 0.16, 0.03, 14).scale(1, 1, 1.45), 0, 0.27, len * 0.30), // aft hatch
  );
  // Crossed elastic deck bungee cords forward & aft of cockpit.
  for (const [z0, z1, y0] of [[-len * 0.12, -len * 0.22, 0.305], [len * 0.17, len * 0.25, 0.275]] as const) {
    yield; k.add(F.black, tube([[-0.18, y0, z0], [0.16, y0 + 0.01, z1]], 0.008, 3), tube([[0.18, y0, z0], [-0.16, y0 + 0.01, z1]], 0.008, 3));
  }
  // Sleeker paddler with contoured PFD life-vest (chest panels, shoulder straps & buckle belt).
  yield; crew(k, R, 0, 0.18, 0.26, 0, false, 0xd8402a);
  yield; k.add(F.yellow,
    limb([[0, 0.30, 0.26], [0, 0.63, 0.29]], [0.19, 0.165], 0.72, 6, 10),
    ...pair(at(box(0.075, 0.24, 0.05, 0.018), 0.095, 0.50, 0.18)),
    ...pair(at(box(0.055, 0.06, 0.16, 0.015), 0.11, 0.69, 0.26)),
  );
  yield; k.add(F.charcoal, at(box(0.32, 0.04, 0.25, 0.01), 0, 0.38, 0.27));
  // Double-ended paddle with drip rings & angled asymmetric spooned blades.
  const a = 0.24, end = (s: number, d: number): P3 => [s * Math.cos(a) * d, 0.61 + s * Math.sin(a) * d, -0.14];
  yield; k.add(F.black, tube([end(-1, 0.98), end(1, 0.98)], 0.014, 3));
  for (const s of [1, -1]) {
    yield; k.add(F.charcoal, at(cyl(0.032, 0.032, 0.02, 8), ...end(s, 0.80), 0, 0, a + Math.PI / 2));
    yield; k.add(F.white, at(box(0.46, 0.17, 0.022, 0.01), ...end(s, 1.15), s * 0.28, 0, a));
  }
  L = [{ p: [0, 1.05, 0.3], c: LAMP, size: 0.45 }];
  return L;
}

/** Upgraded 15 m sea kayak (B-03a): sculpted touring hull, deck lines, spray skirt, dry-bag, feathered spooned paddle & detailed paddler. */
function* kayakNext({ k, R, pick, len, beam }: Make): Work<Lamp[]> {
  const c = pick<Finish>(F.orange, F.yellow, F.red, F.sky, { c: 0x3d9a55, r: 0.35 });
  const glossDeck: Finish = { ...c, r: 0.20 };
  const keelFin: Finish = { c: 0xe6e4dc, r: 0.26 };
  const seamTape: Finish = c === F.yellow ? F.charcoal : F.white;
  const neoprene: Finish = { c: 0x181c21, r: 0.84 };
  const pfdColor = pick<Finish>(F.yellow, F.orange, F.red, { c: 0x2088c8, r: 0.62 });

  const H = hull(k, { len, beam, draft: 0.11, deck: 0.24, sheer: 0.12, full: 0.46, flare: 0.82, chine: 0.02, rake: 0.38, stern: 0.05 }, glossDeck, keelFin, glossDeck, seamTape);
  // Crisp deck/hull seam band, bow & stern carry toggles, and stern rudder/skeg fin.
  yield; k.add(F.black,
    both(24, 1, (u, v) => H.side(u, 0.94 + v * 0.06, 0.008)),
    at(box(0.022, 0.14, 0.26, 0), 0, 0.11, len * 0.495, -0.18), // stern rudder blade
  );
  for (const sz of [-1, 1]) {
    const zTip = sz < 0 ? -len * 0.48 : len * 0.47;
    const yTip = sz < 0 ? 0.35 : 0.27;
    yield; k.add(F.black, tube([[0, yTip, zTip], [0, yTip + 0.03, zTip + sz * 0.09]], 0.006, 3));
    yield; k.add(F.charcoal, at(cyl(0.016, 0.016, 0.10, 6), 0, yTip + 0.03, zTip + sz * 0.10, 0, 0, Math.PI / 2)); // carry toggle handle
  }

  // Contoured fiberglass cockpit coaming rim, taut neoprene spray skirt with grab-loop & ergonomic backrest.
  yield; k.add(F.charcoal,
    at(new THREE.TorusGeometry(0.255, 0.038, 9, 22).scale(1, 1.58, 1), 0, 0.30, 0.24, Math.PI / 2),
    at(box(0.32, 0.22, 0.06, 0.025), 0, 0.39, 0.56, -0.22),
  );
  // Domed neoprene spray skirt sealing the cockpit + bright grab-loop at the front of the coaming.
  yield; k.add(neoprene, surf(6, 12, (u, v) => {
    const a = v * Math.PI * 2, r = 0.09 + 0.16 * u;
    return [Math.cos(a) * r, 0.295 + (1 - u) * 0.075, 0.24 + Math.sin(a) * r * 1.52];
  }));
  yield; k.add(F.yellow, at(new THREE.TorusGeometry(0.036, 0.008, 6, 12), 0, 0.325, -0.17, 0.4));

  // Recessed oval fore & aft rubber hatches with rim seals + round day hatch behind cockpit.
  for (const [hz, hy, rx, rz] of [[-len * 0.26, 0.305, 0.145, 1.38], [len * 0.31, 0.275, 0.155, 1.48], [len * 0.165, 0.295, 0.10, 1.0]] as const) {
    yield; k.add(F.black, at(cyl(rx + 0.015, rx + 0.02, 0.022, 12).scale(1, 1, rz), 0, hy - 0.005, hz));
    yield; k.add(F.charcoal, at(cyl(rx, rx + 0.008, 0.028, 12).scale(1, 1, rz), 0, hy + 0.006, hz));
  }
  // Perimeter deck safety lines along both gunwales + crossed fore/aft elastic deck bungees & strapped dry-bag.
  for (const s of [1, -1]) {
    yield; k.add(F.white, tube([[s * 0.08, 0.33, -len * 0.42], [s * 0.28, 0.295, -len * 0.18], [s * 0.33, 0.27, len * 0.08], [s * 0.25, 0.265, len * 0.32], [s * 0.06, 0.26, len * 0.44]], 0.006, 12));
  }
  for (const [z0, z1, y0] of [[-len * 0.11, -len * 0.21, 0.312], [len * 0.20, len * 0.28, 0.282]] as const) {
    yield; k.add(F.black, tube([[-0.19, y0, z0], [0.16, y0 + 0.012, z1]], 0.008, 3), tube([[0.19, y0, z0], [-0.16, y0 + 0.012, z1]], 0.008, 3));
  }
  yield; k.add(F.sky, at(cyl(0.065, 0.070, 0.28, 10), 0, 0.33, -len * 0.16, Math.PI / 2, 0.12)); // foredeck dry-bag

  // Paddler silhouette with contoured PFD life-vest (chest pockets, shoulder straps, reflective strips, buckle belt & sun cap).
  yield; crew(k, R, 0, 0.18, 0.26, 0, false, pick(0x284e78, 0xd8402a, 0x2f6b55, 0x3b3e46));
  yield; k.add(pfdColor,
    limb([[0, 0.30, 0.26], [0, 0.63, 0.29]], [0.195, 0.168], 0.72, 6, 10),
    ...pair(at(box(0.080, 0.25, 0.055, 0.018), 0.095, 0.50, 0.175)),
    ...pair(at(box(0.055, 0.06, 0.17, 0), 0.11, 0.69, 0.26)),
  );
  yield; k.add(F.white, ...pair(at(box(0.045, 0.025, 0.015, 0), 0.11, 0.67, 0.195))); // reflective PFD tabs
  yield; k.add(F.charcoal,
    at(box(0.33, 0.042, 0.26, 0), 0, 0.38, 0.27), // waist buckle strap
    at(box(0.14, 0.025, 0.12, 0), 0, 0.96, 0.18, 0.18), // sun cap visor
  );

  // Feathered touring paddle: carbon shaft with center ferrule, rubber drip rings & curved asymmetric spooned blades (45° feather).
  const a = 0.25;
  const end = (s: number, d: number): P3 => [s * Math.cos(a) * d, 0.61 + s * Math.sin(a) * d, -0.14];
  yield; k.add(F.black, tube([end(-1, 0.98), end(1, 0.98)], 0.014, 4));
  yield; k.add(F.steel, at(cyl(0.017, 0.017, 0.07, 8), 0, 0.61, -0.14, 0, 0, a + Math.PI / 2)); // center ferrule joint
  for (const s of [1, -1]) {
    const feather = s > 0 ? 0.42 : -0.36; // ~45° touring blade feather
    yield; k.add(F.charcoal, at(cyl(0.034, 0.034, 0.022, 8), ...end(s, 0.80), 0, 0, a + Math.PI / 2)); // drip ring
    // Sculpted spooned asymmetric blade with curved dihedral camber & central spine rib.
    const blade = surf(6, 8, (u, v) => {
      const bx = (u - 0.5) * 0.48;
      const width = 0.04 + 0.145 * Math.sin(Math.pow(u, 0.72) * Math.PI);
      const by = (v - 0.5) * width + (u * 0.022) * s; // slight asymmetry
      const spoon = 0.018 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      return [bx, by, spoon];
    });
    const bladeFinish: Finish = c === F.yellow ? F.orange : F.yellow;
    yield; k.add(bladeFinish, at(blade, ...end(s, 1.16), feather, 0, a));
    yield; k.add(F.charcoal, at(box(0.32, 0.020, 0.026, 0), ...end(s, 1.10), feather, 0, a)); // blade spine rib
  }
  return [{ p: [0, 1.05, 0.3], c: LAMP, size: 0.45 }];
}

/** Contoured cockpit coaming rim, backrest, deck bungees, hatches, sleeker paddler/PFD & angled blades. */
export function kayak(make: Make): Work<Lamp[]> {
  return next() && !light() ? kayakNext(make) : kayakLegacy(make);
}
