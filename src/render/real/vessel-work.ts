// Powerboats, patrol boats, harbor workboats, and the stranded boat of a tow.
import * as THREE from 'three';
import { drawing, light } from '../level.ts';
import { next } from '../look.ts';
import { air } from './atmosphere.ts';
import { addHead, addOrganicTorso } from './docklife.ts';
import type { Appearance } from './docklife.ts';
import { Fused, S, panes, running, vesselFinish } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { Kit, at, both, box, cyl, limb, pair, tube } from './shapes.ts';
import type { P3 } from './shapes.ts';
import { measured } from './steelwork.ts';
import { dress } from './surfaces.ts';
import { CASTAWAY_ID, F, crew, house, hull, lampsOf, railing } from './vessel-kit.ts';
import type { Make } from './vessel-kit.ts';
import type { Work } from '../chores.ts';

const workMats = new Map<string, THREE.MeshStandardMaterial>();
const workSurface = (kind: 'tread' | 'rope', color: number, roughness: number, metalness: number, tint: number) => {
  const key = `${drawing.level}:${kind}:${color.toString(16)}`;
  let m = workMats.get(key);
  if (!m) {
    m = measured(dress(air(new THREE.MeshStandardMaterial({ color, roughness, metalness }), `work-${kind}`), kind, { by: 'uv', metres: [1, 1], tint }));
    workMats.set(key, m);
  }
  return m;
};

const AMBER_BEACON: Finish = { c: 0xe6a817, r: 0.25, s: S.spare };
const SALT_WEAR: Finish = { c: 0xb8c0c4, r: 0.78 };
const BRONZE: Finish = { c: 0x9c7a3c, r: 0.34, m: 0.85 };

export function* powerboat({ k, R, pick, out, kind, len, beam, id }: Make): Work<Lamp[]> {
  let L: Lamp[] = [];
  const hi = next() && !light();
  const law = kind === 'patrol', stranded = !law && id === CASTAWAY_ID, type = law ? 1 : id % 3, l = len, w = beam;
  const c = law ? F.white : stranded ? F.cream : type === 1 ? F.black : pick<Finish>(F.white, F.navy, F.white, { c: 0x5f7d8c, r: 0.3 });
  const H = hull(k, { len: l, beam: w, draft: 0.45, deck: 1.05, sheer: 0.40, full: 0.46, flare: 0.82, chine: 0.03, rake: 1.0 }, c, F.black, type === 1 ? F.deck : F.white, law ? F.navy : stranded ? F.orange : type === 1 ? F.orange : c === F.white ? F.teal : F.white);
  const D = H.deck;
  // Sleek stainless bow rail following the sheer line with stanchion bases & bow roller.
  const rail = (h: number): P3[] => Array.from({ length: 10 }, (_, i) => { const u = 0.46 + (i / 9) * 0.52; return [Math.max(0.05, H.half(u) - 0.14), D(u) + h * Math.min(1, i * 0.85), H.z(u)]; });
  yield; k.add(F.steel, ...pair(tube(rail(0.52), 0.015, 32)), at(box(0.14, 0.06, 0.36, 0.02), 0, D(0.98) + 0.04, H.z(0.98)));
  for (let i = 1; i < 10; i += 2) { const u = 0.46 + (i / 9) * 0.52; k.add(F.steel, ...pair(at(cyl(0.012, 0.012, 0.52, 5), H.half(u) - 0.14, D(u) + 0.26, H.z(u)))); }
  // Horn cleats along sheer (bow, midships, stern) for 15 m close-ups.
  const addCleats = (us: readonly number[]) => {
    for (const u of us) {
      const cx = Math.max(0.16, H.half(u) - 0.11), cy = D(u) + 0.03, cz = H.z(u);
      k.add(F.steel, ...pair(at(box(0.045, 0.025, 0.19, 0), cx, cy + 0.035, cz)), ...pair(at(cyl(0.016, 0.02, 0.045, 5), cx, cy + 0.01, cz)));
    }
  };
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
      if (hi) {
        // 3-blade stainless/bronze prop, transom mounting bracket & hydraulic tilt ram.
        for (let b = 0; b < 3; b++) {
          const a = (b * Math.PI * 2) / 3 + 0.3;
          k.add(F.steel, at(box(0.02, 0.16, 0.07, 0), x + Math.cos(a) * 0.09, 0.16 + Math.sin(a) * 0.09, l * 0.655, 0.35, 0, a + Math.PI / 2));
        }
        k.add(F.charcoal, at(box(0.34, 0.32, 0.14, 0), x, 0.86, l * 0.495));
      }
    }
    if (hi) {
      // Hydraulic steering tie-bar linking twin outboards & stern trim tabs.
      if (n > 1) k.add(F.steel, at(cyl(0.018, 0.018, (n - 1) * 0.76, 6), 0, 0.90, l * 0.495, 0, 0, Math.PI / 2));
      k.add(F.steel, ...pair(at(box(0.34, 0.025, 0.26, 0), w * 0.33, 0.09, l * 0.515, 0.18)));
    }
  };

  if (stranded) { // Stranded castaway day-cruiser: cuddy cabin, tilted-up disabled outboard, orange rescue gear, bow tow bridle & waving skipper.
    yield; k.add(F.white, at(house(w * 0.74, 0.58, l * 0.38, 0.95, 0.14), 0, 1.38, -l * 0.12));
    yield; k.add(F.teal, at(house(w * 0.76, 0.11, l * 0.36, 0.24, 0.05), 0, 1.70, -l * 0.11));
    yield; k.add(F.glass, at(house(w * 0.68, 0.48, l * 0.22, 0.92, 0.10), 0, 1.92, -0.52));
    yield; k.add(F.charcoal, ...pair(at(cyl(0.018, 0.018, 0.66, 6), w * 0.32, 1.98, -0.82, 0.72)), at(box(w * 0.68, 0.04, 0.06, 0.015), 0, 2.18, -0.58));
    // Tilted-up single disabled outboard + open cowling vent, orange lifebuoy & deck cooler.
    yield; k.add(F.charcoal, at(house(0.48, 0.68, 0.74, 0.14, 0.15), 0, 1.48, l * 0.54, 0.78), at(box(0.22, 1.05, 0.34, 0.05), 0, 0.98, l * 0.64, 0.78));
    yield; k.add(F.red, at(box(0.50, 0.05, 0.56, 0.01), 0, 1.44, l * 0.55, 0.78));
    yield; k.add(F.orange,
      at(new THREE.TorusGeometry(0.27, 0.068, 7, 16), -w * 0.44, 1.28, l * 0.22, 0, Math.PI / 2),
      at(box(0.68, 0.36, 0.42, 0.05), -0.45, 1.22, l * 0.34),
    );
    yield; k.add(F.cream, at(box(w * 0.70, 0.32, 0.56, 0.07), 0, 1.20, l * 0.39), at(box(0.46, 0.52, 0.44, 0.07), 0.36, 1.32, 0.58));
    // Reinforced stainless bow Sampson post + high-vis orange tow bridle shackle right at H.z(0.96) (-l * 0.46).
    const bz = H.z(0.96), by = D(0.96);
    yield; k.add(F.steel,
      at(cyl(0.055, 0.065, 0.30, 10), 0, by + 0.13, bz + 0.18),
      at(box(0.30, 0.055, 0.065, 0.015), 0, by + 0.22, bz + 0.18),
      at(new THREE.TorusGeometry(0.095, 0.022, 7, 14), 0, by + 0.08, bz, Math.PI / 2),
    );
    yield; k.add(F.orange,
      tube([[0, by + 0.08, bz], [w * 0.14, by + 0.05, bz + 0.42]], 0.022, 6),
      tube([[0, by + 0.08, bz], [-w * 0.14, by + 0.05, bz + 0.42]], 0.022, 6),
    );
    if (hi) {
      addCleats([0.14, 0.56, 0.86]);
      // Cuddy foredeck hatch, side portlights, center windscreen mullion & wipers.
      yield; k.add(F.steel, at(box(0.56, 0.04, 0.50, 0), 0, 1.74, -l * 0.22));
      yield; k.add(F.glass, at(box(0.48, 0.045, 0.42, 0), 0, 1.75, -l * 0.22), ...pair(at(box(0.03, 0.18, 0.62, 0), w * 0.365, 1.48, -l * 0.14)));
      yield; k.add(F.charcoal, at(cyl(0.016, 0.016, 0.54, 5), 0, 1.98, -0.82, 0.72), ...pair(at(box(0.02, 0.32, 0.015, 0), 0.36, 1.94, -0.86, 0.72, 0, 0.28)));
      // Raised disabled outboard prop blades, trim cylinder, transom ladder & spare coiled tow line + flare case.
      yield; k.add(F.steel, at(cyl(0.035, 0.035, 0.42, 6), 0, 1.02, l * 0.53, 0.48), ...pair(at(box(0.02, 0.16, 0.07, 0), 0.07, 0.66, l * 0.71, 0.78, 0, 0.5)));
      yield; k.add(F.steel, ...pair(at(cyl(0.014, 0.014, 0.72, 5), w * 0.28 + 0.14, 0.78, l * 0.51)), at(box(0.32, 0.025, 0.06, 0), w * 0.28, 0.56, l * 0.51), at(box(0.32, 0.025, 0.06, 0), w * 0.28, 0.84, l * 0.51));
      yield; k.add(F.red, at(box(0.36, 0.16, 0.24, 0), -0.45, 1.46, l * 0.34)); // distress flare kit atop cooler
      yield; k.add(F.cream, at(new THREE.TorusGeometry(0.20, 0.035, 6, 12), 0, by + 0.04, bz + 0.52, Math.PI / 2));
    }
    // Stranded skipper standing in the cockpit wearing a bright orange PFD lifejacket (right arm animates separately below).
    const sx = 0.26, sy = 1.06, sz = 0.92;
    yield; k.add({ c: 0x2c3542, r: 0.8 },
      limb([[sx - 0.09, sy + 0.86, sz], [sx - 0.10, sy + 0.43, sz], [sx - 0.10, sy, sz]], [0.08, 0.06, 0.05], 1, 5, 6),
      limb([[sx + 0.09, sy + 0.86, sz], [sx + 0.10, sy + 0.43, sz], [sx + 0.10, sy, sz]], [0.08, 0.06, 0.05], 1, 5, 6),
    );
    // The same head, neck and body as the people on the docks.
    const look: Appearance = { skin: 0xdba984, hair: 0x4a3526, top: 0xe8622a, bottom: 0x2c3542, hat: 'cap', hatColor: 0xf2c230, height: 1 }, put = (g: THREE.BufferGeometry) => g.translate(sx, 0, sz), skin: Finish = { c: look.skin, r: 0.72 }, ball = (r: number, x: number, y: number, z: number) => at(new THREE.SphereGeometry(r, 9, 7), x, y, z);
    addOrganicTorso(k, look, sy + 0.86, 1, put); addHead(k, look, sy + 1.59, 0, 1, put);
    yield; k.add(F.orange, ball(0.060, sx - 0.165, sy + 1.33, sz + 0.01), limb([[sx - 0.17, sy + 1.36, sz + 0.01], [sx - 0.25, sy + 1.08, sz - 0.03], [sx - 0.19, sy + 0.90, sz - 0.16]], [0.056, 0.048, 0.040], 1, 6, 8));
    yield; k.add(skin, ball(0.046, sx - 0.195, sy + 0.92, sz - 0.145));
    // Animated waving right arm pivoted at shoulder so the skipper signals for rescue while adrift.
    const armF = new Fused();
    armF.add(F.orange, ball(0.060, 0, 0, 0), limb([[0, -0.03, 0], [0.05, 0.24, -0.02], [0.08, 0.50, -0.04]], [0.056, 0.048, 0.040], 1, 6, 8));
    armF.add({ c: 0xdba984, r: 0.72 }, ball(0.050, 0.08, 0.48, -0.04));
    const waveArm = armF.build(vesselFinish(), false);
    waveArm.position.set(sx + 0.165, sy + 1.33, sz + 0.01);
    yield; out.add(waveArm);
    out.userData.waveArm = waveArm;
    yield; k.add(F.steel, at(cyl(0.016, 0.020, 0.20, 6), 0, 2.27, -0.52)); // the masthead light stands on this
    L = running(H.half(0.8), D(0.8) - 0.05, H.z(0.8), [0, 2.35, -0.52], [0, 1.15, l * 0.48], 0.65);
    yield; lampsOf(k, L, 0.048);
    return L;
  }

  if (type === 0) { // Center console: wraparound windscreen frame, T-top hardtop brow, cockpit seating & bolsters, twin outboards.
    yield; k.add(F.white, at(house(w * 0.42, 0.88, l * 0.19, 0.32, 0.11), 0, 1.46, 0.1));
    yield; k.add(F.glass, at(house(w * 0.40, 0.52, 0.64, 0.48, 0.06), 0, 2.10, -0.34));
    yield; k.add(F.charcoal, ...pair(at(cyl(0.018, 0.018, 0.56, 6), w * 0.20, 2.10, -0.45, 0.48)), at(box(w * 0.42, 0.04, 0.05, 0.01), 0, 2.35, -0.22));
    // Sculpted T-top hardtop with overhanging brow, radar dome, whip antennas & rod holders.
    yield; k.add(F.white, at(house(w * 0.66, 0.10, l * 0.27, 0.22, 0.04), 0, 3.06, 0.45), at(cyl(0.24, 0.26, 0.16, 12), 0, 3.18, 0.35));
    yield; k.add(F.navy, at(box(w * 0.64, 0.05, l * 0.25, 0.03), 0, 3.02, 0.45));
    yield; for (const z of [-0.35, 1.25]) k.add(F.steel, ...pair(at(cyl(0.026, 0.026, 1.88, 6), w * 0.24, 2.12, z, z > 0 ? -0.05 : 0.08)));
    yield; k.add(F.steel, ...pair(at(cyl(0.012, 0.015, 1.7, 5), w * 0.30, 3.85, 0.9, -0.22)));
    // Cockpit helm bolster seat, aft bench, padded side gunwale bolsters & bow sunpad.
    yield; k.add(F.cream,
      at(box(w * 0.44, 0.56, 0.52, 0.09), 0, 1.36, 1.35),
      at(box(w * 0.44, 0.26, 0.12, 0.05), 0, 1.72, 1.56),
      at(box(w * 0.72, 0.32, 0.56, 0.08), 0, 1.22, l * 0.40),
      at(box(w * 0.72, 0.30, 0.12, 0.05), 0, 1.50, l * 0.45),
      at(box(w * 0.54, 0.14, 1.25, 0.06), 0, 1.25, -l * 0.25),
      ...pair(at(box(0.11, 0.16, l * 0.48, 0.04), w * 0.42, 1.24, 0.85)),
    );
    yield; for (let i = 0; i < 4; i++) k.add(F.steel, at(cyl(0.013, 0.02, 1.85, 5), (i - 1.5) * 0.5, 3.72, 1.72, -0.45));
    if (hi) {
      addCleats([0.12, 0.52, 0.86]);
      // Helm console dash, dual MFD screens, stainless wheel, throttles & T-top spreader floodlight.
      yield; k.add(F.charcoal, at(box(w * 0.36, 0.28, 0.12, 0), 0, 1.74, 0.90, -0.32));
      yield; k.add(F.glass, ...pair(at(box(0.28, 0.18, 0.03, 0), 0.20, 1.75, 0.95, -0.32)));
      yield; k.add(F.steel, at(new THREE.TorusGeometry(0.18, 0.016, 5, 14), -0.22, 1.62, 1.02, -0.35), at(cyl(0.012, 0.012, 0.18, 5), 0.14, 1.70, 1.00, 0.25));
      yield; k.add(F.steel, at(box(w * 0.58, 0.04, 0.04, 0), 0, 2.98, 1.64)); // rocket-launcher cross-bar
      yield; k.add(F.lit, at(box(0.28, 0.05, 0.07, 0), 0, 2.96, 1.67)); // aft LED spreader light
      // Foredeck anchor locker hatch & folded transom swim ladder.
      yield; k.add(F.deck, at(box(0.54, 0.03, 0.48, 0), 0, D(0.88) + 0.01, H.z(0.88)));
      yield; k.add(F.steel, ...pair(at(cyl(0.014, 0.014, 0.65, 5), w * 0.30 + 0.12, 0.72, l * 0.51)));
    }
    engines(2);
    yield; crew(k, R, 0.28, 1.2, 0.95, 0, true); crew(k, R, -0.35, 1.35, l * 0.38);
  } else if (type === 1) { // Pilot launch & harbor patrol RIB: thick RIB collar tube, wheelhouse brow, lightbar housing, radar dome & whips.
    yield; k.add(law ? F.navy : F.orange, at(house(w * 0.68, 1.15, l * 0.34, 0.35, 0.10), 0, 1.55, 0.0));
    yield; k.add(F.win, panes(at(house(w * 0.65, 0.72, l * 0.32, 0.46, 0.08), 0, 2.45, 0.05), 0.62, 0.72, 2.09));
    // Overhanging wheelhouse brow visor & roof grab rails.
    yield; k.add(F.white, at(house(w * 0.74, 0.13, l * 0.40, 0.28, 0.05), 0, 2.88, 0.0));
    yield; k.add(F.steel, ...pair(at(cyl(0.016, 0.016, l * 0.30, 6), w * 0.33, 2.98, 0.12, Math.PI / 2)));
    // Crisp RIB inflatable collar fender tube wrapping full perimeter around to a reinforced bow bumper + wear bands.
    const colPts = Array.from({ length: 14 }, (_, i): P3 => { const u = (i / 13) * 0.99, p = H.side(u, 0.90, 0.08); return [p[0], p[1], p[2]]; });
    yield; for (const s of [1, -1]) k.add(F.charcoal, tube(colPts.map(([x, y, z]): P3 => [s * x, y, z]), law ? 0.19 : 0.11, 40));
    if (law) {
      yield; k.add(F.black, at(new THREE.SphereGeometry(0.21, 10, 8), 0, D(0.99) - 0.04, H.z(0.99) - 0.04));
      // High-contrast patrol bow diagonal slash & roof lightbar aluminum housing (flashing meshes sit at y=3.02, z=-0.7).
      yield; k.add(F.white, both(2, 1, (u, v) => H.side(0.64 + u * 0.09 + v * 0.04, 0.22 + v * 0.66, 0.03), true));
      yield; k.add(F.orange, both(2, 1, (u, v) => H.side(0.74 + u * 0.04 + v * 0.04, 0.22 + v * 0.66, 0.03), true));
      yield; k.add(F.charcoal, at(box(1.56, 0.10, 0.34, 0.03), 0, 2.94, -0.7), at(box(0.22, 0.20, 0.32, 0.03), 0, 3.03, -0.7));
    }
    // Radar dome on short mast pedestal, forward spotlight & twin tall angled whip antennas.
    yield; k.add(F.white, at(cyl(0.06, 0.09, 0.72, 8), 0, 3.24, 0.55), at(cyl(0.28, 0.30, 0.20, 14), 0, 3.62, 0.55), at(cyl(0.09, 0.09, 0.14, 10), -0.45, 3.01, -0.2));
    yield; k.add(F.steel, ...pair(at(cyl(0.012, 0.018, 2.2, 5), w * 0.28, 3.92, 0.85, -0.24)));
    if (law) engines(2, true);
    yield; railing(k, [[w * 0.40, 1.1, l * 0.15], [w * 0.40, 1.1, l * 0.45], [-w * 0.40, 1.1, l * 0.45], [-w * 0.40, 1.1, l * 0.15]], 0.8, 0.02, 1.1);
    if (hi) {
      addCleats([0.10, 0.48, 0.84]);
      const wz = -l * 0.16 + 0.05; // forward face of upper wheelhouse glazing
      // Recessed glazing mullions, forward windshield wipers & aft watertight cabin door with porthole.
      yield; k.add(F.charcoal,
        ...pair(at(box(0.045, 0.74, 0.05, 0), w * 0.315, 2.45, wz + 0.18, -0.52)),
        at(box(0.04, 0.74, 0.045, 0), 0, 2.45, wz + 0.18, -0.52),
        ...pair(at(box(0.018, 0.42, 0.015, 0), w * 0.14, 2.42, wz + 0.14, -0.52, 0, 0.22)),
      );
      yield; k.add(F.steel,
        ...pair(at(cyl(0.015, 0.015, l * 0.26, 5), w * 0.355, 1.92, 0.04, Math.PI / 2)), // cabin side grab rails
        at(box(0.68, 1.48, 0.04, 0), 0, 1.82, l * 0.172), // aft cabin watertight door frame
        at(box(0.14, 0.025, 0.05, 0), 0.24, 1.78, l * 0.195), // lever latch
      );
      yield; k.add(F.glass, at(box(0.42, 0.44, 0.05, 0), 0, 2.26, l * 0.175));
      // Searchlight lens & mounting yoke + GPS mushroom dome + antenna bases.
      yield; k.add(F.lamp, at(cyl(0.068, 0.068, 0.03, 10), -0.45, 3.01, -0.27, Math.PI / 2));
      yield; k.add(F.white, at(cyl(0.09, 0.07, 0.07, 10), 0.44, 2.98, 0.35));
      yield; k.add(F.charcoal, ...pair(at(cyl(0.032, 0.04, 0.12, 6), w * 0.28, 2.96, 0.62)));

      // A-01 photo-real non-skid tread work deck (+1 draw call, offset to match vessels.ts body.position.y).
      const kit = new Kit();
      const tread = workSurface('tread', law ? 0x5d646b : 0x5a5752, 0.74, 0.35, 0.8);
      kit.add(tread,
        at(box(w * 0.68, 0.024, l * 0.28, 0), 0, 1.055, l * 0.31),
        at(box(w * 0.34, 0.024, l * 0.16, 0), 0, D(0.78) + 0.005, H.z(0.78)),
      );

      if (law) {
        // Patrol RIB: segmented hypalon collar wear bands, outer D-fender strake & scalloped grab-line loops.
        for (const u of [0.16, 0.34, 0.52, 0.70, 0.86]) {
          const p = H.side(u, 0.90, 0.08);
          yield; k.add(F.black, ...pair(at(new THREE.TorusGeometry(0.196, 0.022, 5, 10), p[0], p[1], p[2])));
        }
        for (const s of [1, -1]) {
          yield; k.add(F.black, tube(colPts.map(([x, y, z]): P3 => [s * (x + 0.17), y, z]), 0.042, 24));
          yield; k.add(F.cream, tube([0.22, 0.36, 0.50, 0.64, 0.78].map((u, idx): P3 => { const p = H.side(u, 0.90, 0.08); return [s * (p[0] + 0.06), p[1] + 0.18 + (idx % 2 ? 0.03 : -0.02), p[2]]; }), 0.014, 16));
        }
        // Lightbar endcaps, top trim & twin siren horns (leaves ±0.42, 3.04, -0.7 flashing meshes unobstructed).
        yield; k.add(F.red, at(box(0.08, 0.19, 0.30, 0), -0.76, 3.04, -0.7));
        yield; k.add(F.sky, at(box(0.08, 0.19, 0.30, 0), 0.76, 3.04, -0.7));
        yield; k.add(F.charcoal, at(box(1.58, 0.025, 0.32, 0), 0, 3.15, -0.7), ...pair(at(cyl(0.055, 0.03, 0.14, 7), 0.24, 3.00, -0.45, Math.PI / 2)));
        // Aft aluminum tow-post arch (placed at z = l * 0.41, clear of prisoner spot at z = 2.3) & subtle salt-wear chine line.
        yield; k.add(F.steel,
          ...pair(at(cyl(0.032, 0.036, 0.95, 6), w * 0.34, 1.54, l * 0.41)),
          at(box(w * 0.70, 0.055, 0.065, 0), 0, 2.00, l * 0.41),
          at(cyl(0.045, 0.05, 0.32, 8), 0, 1.24, l * 0.43),
        );
        yield; k.add(F.orange, at(new THREE.TorusGeometry(0.24, 0.055, 6, 12), -w * 0.33, 1.88, l * 0.175));
        yield; k.add(SALT_WEAR, both(10, 1, (u, v) => H.side(0.08 + u * 0.84, 0.14 + v * 0.08, 0.016)));
      } else {
        // Pilot launch / harbor workboat: heavy bow push-knees, side tire fenders, twin weathered exhaust stacks, towing bitt & winch.
        const bz = H.z(0.98);
        yield; k.add(F.steel, ...pair(at(box(0.18, 0.68, 0.14, 0), 0.24, 1.34, bz + 0.06)));
        yield; k.add(F.black, ...pair(at(box(0.20, 0.72, 0.18, 0), 0.24, 1.34, bz - 0.05)));
        for (const u of [0.18, 0.36, 0.54, 0.72]) {
          const p = H.side(u, 0.66, 0.10);
          yield; k.add(F.black, ...pair(at(new THREE.TorusGeometry(0.24, 0.095, 6, 12), p[0], p[1], p[2], 0, Math.PI / 2)));
          yield; k.add(F.steel, ...pair(at(cyl(0.012, 0.012, 0.34, 5), p[0] - 0.04, p[1] + 0.28, p[2])));
        }
        // Twin exhaust stacks abaft wheelhouse with rust heat collars & soot-black beveled tips.
        yield; k.add(F.charcoal, ...pair(at(cyl(0.105, 0.115, 1.95, 8), w * 0.24, 2.35, l * 0.19)));
        yield; k.add(F.rust, ...pair(at(cyl(0.125, 0.125, 0.32, 8), w * 0.24, 1.92, l * 0.19)));
        yield; k.add(F.black, ...pair(at(cyl(0.095, 0.108, 0.32, 8), w * 0.24, 3.44, l * 0.19, 0.14)));
        // Amber pulsing work beacon on mast + twin aft deck floodlights.
        yield; k.add(AMBER_BEACON, at(cyl(0.075, 0.085, 0.16, 8), 0, 3.82, 0.55));
        yield; k.add(F.lit, ...pair(at(box(0.16, 0.08, 0.06, 0), w * 0.22, 2.86, l * 0.20)));
        // Steel bulwark coaming with scuppers, heavy cruciform towing bitt, aft deck winch, towing arch & work crate.
        yield; k.add(F.rust, both(12, 1, (u, v) => H.side(0.04 + u * 0.90, 0.14 + v * 0.11, 0.015)));
        yield; k.add(F.yellow,
          at(cyl(0.11, 0.13, 0.62, 8), 0, 1.36, l * 0.31),
          at(box(0.68, 0.09, 0.11, 0), 0, 1.56, l * 0.31),
          ...pair(at(box(0.10, 0.52, 0.56, 0), 0.36, 1.32, l * 0.23)),
          ...pair(at(cyl(0.045, 0.05, 0.95, 6), w * 0.36, 1.52, l * 0.43)),
          at(box(w * 0.74, 0.08, 0.10, 0), 0, 1.98, l * 0.43),
        );
        yield; k.add(F.steel, at(cyl(0.18, 0.18, 0.64, 10), 0, 1.34, l * 0.23, 0, 0, Math.PI / 2));
        yield; k.add(F.grey, at(box(0.56, 0.34, 0.40, 0), -w * 0.24, 1.24, l * 0.36));
        yield; k.add(F.orange, at(new THREE.TorusGeometry(0.25, 0.06, 6, 12), w * 0.33, 1.88, l * 0.175));
        // Coiled towing hawser rendered with A-01 laid rope texture.
        const rope = workSurface('rope', 0xd6cab0, 0.88, 0.0, 0.72);
        kit.add(rope,
          at(new THREE.TorusGeometry(0.28, 0.048, 6, 14), 0, 1.12, l * 0.31, Math.PI / 2),
          at(new THREE.TorusGeometry(0.24, 0.046, 6, 14), 0, 1.20, l * 0.31, Math.PI / 2),
          at(new THREE.TorusGeometry(0.26, 0.045, 6, 14), 0.56, 1.11, l * 0.34, Math.PI / 2),
        );
      }

      const dressed = kit.build(false);
      dressed.position.y = law ? 0 : -0.12;
      yield; out.add(dressed);
    }
    yield; crew(k, R, 0.55, 1.1, l * 0.32, 0.4, true, law ? 0x16243d : 0xe8641a);
    yield; crew(k, R, -0.50, 1.1, l * 0.30, -0.4, true, law ? 0x16243d : 0xe8641a);
  } else { // Express cruiser: sleeker wraparound windscreen frame, radar arch/hardtop brow, cockpit seating & bolsters, twin outboards.
    yield; k.add(F.white, at(house(w * 0.78, 0.44, l * 0.46, 1.55, 0.15), 0, 1.38, -l * 0.10));
    yield; k.add(F.glass, at(house(w * 0.75, 0.64, l * 0.30, 1.38, 0.14), 0, 1.88, -0.35), ...both(10, 2, (u, v) => H.side(0.5 + u * 0.28, 0.48 + v * 0.18 * Math.sin(u * Math.PI), 0.016)), at(box(0.58, 0.04, 0.56, 0.01), 0, 1.62, -l * 0.24));
    // Crisp windscreen frame mullions & brow header.
    yield; k.add(F.charcoal, ...pair(at(cyl(0.02, 0.02, 0.85, 6), w * 0.35, 1.94, -0.82, 0.78)), at(box(w * 0.74, 0.05, 0.08, 0.02), 0, 2.22, -0.48));
    // Sculpted radar arch & hardtop brow with radome & twin whip antennas.
    yield; k.add(F.white,
      at(house(w * 0.76, 0.11, l * 0.32, 0.36, 0.05), 0, 2.40, 0.42),
      limb([[-w * 0.35, 1.2, 1.75], [-w * 0.31, 2.66, 1.32], [0, 2.82, 1.26], [w * 0.31, 2.66, 1.32], [w * 0.35, 1.2, 1.75]], [0.11, 0.085, 0.075, 0.085, 0.11], 0.6, 22, 8),
      at(cyl(0.24, 0.26, 0.16, 12), 0, 2.94, 1.26),
    );
    yield; k.add(F.steel, ...pair(at(cyl(0.012, 0.016, 1.6, 5), w * 0.26, 3.45, 1.35, -0.22)));
    // Wraparound cockpit seating, bolsters, foredeck sunpad & teak swim platform.
    yield; k.add(F.cream,
      at(box(w * 0.72, 0.36, 0.62, 0.08), 0, 1.22, l * 0.36),
      at(box(w * 0.72, 0.42, 0.14, 0.05), 0, 1.46, l * 0.41),
      ...pair(at(box(0.32, 0.34, 1.35, 0.07), w * 0.30, 1.24, 1.45)),
      at(box(w * 0.52, 0.10, 1.45, 0.05), 0, 1.62, -l * 0.26),
    );
    yield; k.add(F.wood, at(box(w * 0.82, 0.08, 0.82, 0.03), 0, 0.36, l * 0.54));
    if (hi) {
      addCleats([0.12, 0.50, 0.88]);
      // Center windscreen mullion, wipers, bow anchor windlass + fluke, helm wheel & folded swim ladder.
      yield; k.add(F.charcoal, at(cyl(0.018, 0.018, 0.84, 5), 0, 1.94, -0.86, 0.78), ...pair(at(box(0.018, 0.38, 0.015, 0), 0.44, 1.92, -0.92, 0.78, 0, 0.26)));
      yield; k.add(F.steel,
        at(cyl(0.07, 0.08, 0.12, 8), 0, D(0.95) + 0.06, H.z(0.95) + 0.14), // anchor windlass drum
        at(box(0.18, 0.04, 0.26, 0), 0, D(0.99) - 0.02, H.z(0.99) - 0.10, 0.32), // anchor fluke on roller
        at(new THREE.TorusGeometry(0.17, 0.015, 5, 14), 0.45, 1.62, 0.68, -0.35), // helm wheel
        ...pair(at(cyl(0.014, 0.014, 0.52, 5), w * 0.28 + 0.12, 0.42, l * 0.56, Math.PI / 2)), // folded swim ladder
      );
      yield; k.add(BRONZE, at(cyl(0.04, 0.04, 0.06, 6), 0, D(0.95) + 0.14, H.z(0.95) + 0.14)); // windlass gypsy cap
      yield; k.add(F.lit, at(box(0.24, 0.04, 0.06, 0), 0, 2.75, 1.28)); // arch cockpit courtesy light
    }
    engines(2);
    yield; crew(k, R, 0.4, 1.42, l * 0.34); crew(k, R, -0.4, 1.42, l * 0.34); crew(k, R, 0.45, 1.05, 1.15, 0, true);
  }
  L = running(H.half(0.8), D(0.8) - 0.05, H.z(0.8), [0, type === 1 ? 4.15 : 3.25, 0.5], [0, 1.1, l * 0.49], 0.6);
  yield; lampsOf(k, L, 0.045);
  return L;
}

