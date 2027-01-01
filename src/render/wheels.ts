// The four amphibious wheels and marine suspension rig she drives on ashore.
// Anchored into an under-hull structural chassis subframe (keel cradle on monohulls; twin pontoon cradles +
// bridgedeck cross-ties on the Twinfin catamaran) with double wishbone A-arms, CV drive half-shafts,
// hydraulic coilover shocks, upright steering knuckles, vented disc brakes and protective wheel-arch fenders.
import * as THREE from 'three';
import type { BoatSpec } from '../sim/boats.ts';
import { rideOf, wheelAt } from '../sim/shore.ts';
import type { Wheels } from '../sim/shore.ts';
import { Kit, at, cyl, surf } from './real/shapes.ts';
import type { P3 } from './real/shapes.ts';
import { bevel as box } from './real/yacht-parts.ts';

/** How big each wheel is, in metres from the middle to the ground, and how wide. */
export const TYRE = 0.92, WIDE = 0.66;
type Paint = (color: number, roughness: number, metalness: number) => THREE.Material;

/** Structural anchor coordinates (positive X = starboard; mirrored for port) for one axle station. */
export interface AxleRig {
  /** Subframe bottom height along the keel / pontoon bottom. */
  readonly subY: number;
  /** Height to which hull-mount gussets rise strictly inside the hull shell. */
  readonly gussetTopY: number;
  /** Half-width of hull-mount gusset tops measured from hull / pontoon centerline. */
  readonly gussetTopX: number;
  /** Lower wishbone inner pivot on the subframe (X from boat centerline, Y). */
  readonly lowerX: number;
  readonly lowerY: number;
  /** Upper wishbone inner pivot on the subframe tower (X from boat centerline, Y). */
  readonly upperX: number;
  readonly upperY: number;
  /** Drive half-shaft inner CV output flange (X from boat centerline, Y). */
  readonly diffX: number;
  readonly diffY: number;
  /** Upper hydraulic coilover shock tower mount, strictly embedded inside the hull body. */
  readonly shockX: number;
  readonly shockY: number;
  /** Fore-aft half-spread of the wishbone pivot base on the subframe. */
  readonly armSpread: number;
  /** Inboard stow X (from boat centerline) when retracted. */
  readonly stowX: number;
}

/** Complete under-hull suspension chassis layout for a playable boat. */
export interface RigProfile {
  /** Pontoon centerline offset from boat X=0 (0 for monohulls, 1.96 m for Twinfin catamaran). */
  readonly pontoonX: number;
  /** Safe interior stow height strictly inside the hull and below cockpit soles. */
  readonly stowY: number;
  readonly front: AxleRig;
  readonly rear: AxleRig;
}

const RIGS: Record<BoatSpec['id'], RigProfile> = {
  // Solstice 41: len 12.5, beam 4.0, draft 1.1, sole 0.66
  yacht: {
    pontoonX: 0,
    stowY: 0.14,
    front: {
      subY: -0.56, gussetTopY: 0.34, gussetTopX: 0.52,
      lowerX: 0.28, lowerY: -0.58, upperX: 0.42, upperY: -0.18,
      diffX: 0.24, diffY: -0.42, shockX: 0.64, shockY: 0.42,
      armSpread: 0.40, stowX: 0.34,
    },
    rear: {
      subY: -0.76, gussetTopY: 0.24, gussetTopX: 1.05,
      lowerX: 0.54, lowerY: -0.76, upperX: 0.72, upperY: -0.34,
      diffX: 0.32, diffY: -0.60, shockX: 1.18, shockY: 0.26,
      armSpread: 0.42, stowX: 0.62,
    },
  },
  // Skipjack 30: len 9.4, beam 3.1, draft 0.85, sole 0.56
  runabout: {
    pontoonX: 0,
    stowY: 0.12,
    front: {
      subY: -0.36, gussetTopY: 0.32, gussetTopX: 0.34,
      lowerX: 0.20, lowerY: -0.38, upperX: 0.28, upperY: -0.02,
      diffX: 0.18, diffY: -0.24, shockX: 0.40, shockY: 0.38,
      armSpread: 0.34, stowX: 0.24,
    },
    rear: {
      subY: -0.60, gussetTopY: 0.22, gussetTopX: 0.78,
      lowerX: 0.40, lowerY: -0.60, upperX: 0.52, upperY: -0.22,
      diffX: 0.26, diffY: -0.45, shockX: 0.88, shockY: 0.24,
      armSpread: 0.36, stowX: 0.48,
    },
  },
  // Twinfin 44: len 13.4, beam 5.2, draft 1.05, pontoons centered at x = +-1.96, tunnel underside 1.02, sole 1.45
  catamaran: {
    pontoonX: 1.96,
    stowY: 0.28,
    front: {
      subY: -0.54, gussetTopY: 0.42, gussetTopX: 0.14,
      lowerX: 1.86, lowerY: -0.54, upperX: 1.90, upperY: -0.16,
      diffX: 1.88, diffY: -0.38, shockX: 1.96, shockY: 0.44,
      armSpread: 0.38, stowX: 1.96,
    },
    rear: {
      subY: -0.80, gussetTopY: 0.36, gussetTopX: 0.28,
      lowerX: 1.86, lowerY: -0.80, upperX: 1.90, upperY: -0.42,
      diffX: 1.88, diffY: -0.64, shockX: 1.96, shockY: 0.38,
      armSpread: 0.40, stowX: 1.96,
    },
  },
  // Ironclad 38: len 11.6, beam 4.3, draft 1.25, sole 0.92
  launch: {
    pontoonX: 0,
    stowY: 0.18,
    front: {
      subY: -0.66, gussetTopY: 0.42, gussetTopX: 0.66,
      lowerX: 0.34, lowerY: -0.68, upperX: 0.48, upperY: -0.24,
      diffX: 0.28, diffY: -0.50, shockX: 0.78, shockY: 0.46,
      armSpread: 0.40, stowX: 0.42,
    },
    rear: {
      subY: -0.88, gussetTopY: 0.32, gussetTopX: 1.18,
      lowerX: 0.60, lowerY: -0.88, upperX: 0.78, upperY: -0.44,
      diffX: 0.36, diffY: -0.72, shockX: 1.32, shockY: 0.34,
      armSpread: 0.42, stowX: 0.72,
    },
  },
};

/** Returns the calibrated hull-anchored suspension rig layout for a given boat spec. */
export function rigProfile(spec: BoatSpec): RigProfile {
  return RIGS[spec.id] ?? RIGS.yacht;
}

const KNUCKLE_IN = 0.24;
const LOWER_BJ_Y = -0.17;
const UPPER_BJ_Y = 0.20;
const SHOCK_ARM_T = 0.72;
const UP_AXIS = new THREE.Vector3(0, 1, 0);

/** Cylinder segment aligned between two 3D points, for static merged structural members. */
function beam(a: P3, b: P3, r0: number, r1 = r0, segs = 10): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
  const L = Math.max(1e-4, d.length());
  const g = cyl(r1, r0, L, segs);
  g.translate(0, L * 0.5, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(UP_AXIS, d.multiplyScalar(1 / L));
  g.applyMatrix4(new THREE.Matrix4().compose(va, q, new THREE.Vector3(1, 1, 1)));
  return g;
}

/** Builds the spinning wheel assembly: chunky tyre, deep-dish alloy rim, 6 spokes, hub bolts & vented disc rotor. */
function buildWheelTemplate(
  rubber: THREE.Material,
  metal: THREE.Material,
  dark: THREE.Material,
  chrome: THREE.Material,
  trim: THREE.Material,
  shadow: boolean,
): THREE.Group {
  const K = new Kit(), R = TYRE, W = WIDE, h = Math.PI / 2;
  // Fat amphibious tyre with rounded shoulders and deep carcass
  const tyreProf: [number, number][] = [
    [0.50, -W / 2 + 0.04],
    [0.72, -W / 2],
    [0.84, -W / 2 + 0.05],
    [0.88, -W / 2 + 0.14],
    [0.88, W / 2 - 0.14],
    [0.84, W / 2 - 0.05],
    [0.72, W / 2],
    [0.50, W / 2 - 0.04],
  ];
  K.add(rubber, at(new THREE.LatheGeometry(tyreProf.map(([r, y]) => new THREE.Vector2((r * R) / 0.92, y)), 28), 0, 0, 0, 0, 0, h));

  // Staggered off-road tread lugs
  for (let i = 0; i < 18; i++) {
    for (const s of [-1, 1]) {
      const g = box(W * 0.46, 0.09, 0.17, 0.02);
      at(g, s * W * 0.25, R - 0.045, 0, 0, s * 0.35, 0);
      K.add(rubber, at(g, 0, 0, 0, ((i + (s > 0 ? 0.5 : 0)) / 18) * Math.PI * 2));
    }
  }

  // Hollow deep-dish rim barrel so the vented brake rotor & painted caliper show cleanly through the spokes
  const rimProf: [number, number][] = [
    [0.46, -W * 0.39], [0.52, -W * 0.39], [0.52, W * 0.39],
    [0.46, W * 0.39], [0.46, -W * 0.39],
  ];
  K.add(dark, at(new THREE.LatheGeometry(rimProf.map(([r, y]) => new THREE.Vector2(r, y)), 22), 0, 0, 0, 0, 0, h));

  // Vented steel brake rotor & central brake hat inside the hollow rim barrel
  K.add(metal, at(cyl(0.39, 0.39, 0.044, 24), 0, 0, 0, 0, 0, h));
  K.add(dark, at(cyl(0.20, 0.20, 0.14, 18), 0, 0, 0, 0, 0, h));
  // Subtle rotor ventilation slots / hub ring
  K.add(dark, at(new THREE.TorusGeometry(0.31, 0.012, 6, 20), 0.024, 0, 0, 0, h));
  K.add(dark, at(new THREE.TorusGeometry(0.31, 0.012, 6, 20), -0.024, 0, 0, 0, h));

  // Beadlock rim rings, 6 alloy spokes, lug nuts & accent center hub caps (outer & inner dish)
  for (const s of [-1, 1]) {
    K.add(metal, at(new THREE.TorusGeometry(0.50, 0.044, 8, 24), s * W * 0.41, 0, 0, 0, h));
    K.add(metal, at(cyl(0.16, 0.17, 0.11, 14), s * W * 0.37, 0, 0, 0, 0, h));
    K.add(trim, at(cyl(0.088, 0.088, 0.14, 12), s * W * 0.39, 0, 0, 0, 0, h));
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const sp = box(0.055, 0.41, 0.105, 0.018);
      at(sp, s * W * 0.35, 0.28, 0);
      K.add(metal, at(sp, 0, 0, 0, ang));
      // Lug bolt on hub flange
      K.add(chrome, at(cyl(0.017, 0.017, 0.04, 6), s * W * 0.425, Math.cos(ang) * 0.115, Math.sin(ang) * 0.115, 0, 0, h));
    }
  }
  return K.build(shadow);
}

/** Builds the non-spinning steering knuckle upright, painted brake caliper, and contoured wheel-arch fender for one side. */
function buildKnuckleTemplate(
  side: number,
  steel: THREE.Material,
  dark: THREE.Material,
  chrome: THREE.Material,
  trim: THREE.Material,
  shadow: boolean,
): THREE.Group {
  const K = new Kit(), h = Math.PI / 2;
  const kx = -side * KNUCKLE_IN;

  // Solid upright steering knuckle & hub bearing housing
  K.add(steel, at(box(0.11, 0.44, 0.19, 0.024), kx, 0.015, 0));
  K.add(steel, at(cyl(0.155, 0.17, 0.16, 14), -side * 0.16, 0, 0, 0, 0, h));
  // Upper & lower ball-joint clevis bosses + chrome pivot pins
  K.add(steel, at(box(0.14, 0.075, 0.14, 0.016), kx, UPPER_BJ_Y, 0));
  K.add(steel, at(box(0.14, 0.075, 0.14, 0.016), kx, LOWER_BJ_Y, 0));
  K.add(chrome, at(cyl(0.036, 0.036, 0.095, 10), kx, UPPER_BJ_Y, 0));
  K.add(chrome, at(cyl(0.036, 0.036, 0.095, 10), kx, LOWER_BJ_Y, 0));

  // Painted brake caliper straddling the vented rotor at upper-aft quadrant, bridged back to the upright knuckle
  K.add(trim, at(box(0.115, 0.17, 0.22, 0.026), 0, 0.26, 0.24, -0.72));
  K.add(steel, beam([kx, 0.14, 0.04], [-side * 0.05, 0.24, 0.20], 0.032, 0.028, 8));

  // Contoured protective wheel-arch mudguard fender hugging the upper tyre (moves with steering)
  const fMin = -1.04, fMax = 1.04;
  const fInner = TYRE + 0.068, fOuter = TYRE + 0.108;
  const fInX = -side * (WIDE * 0.50);
  const fOutX = side * (WIDE * 0.54);
  const fenderProfile = (v: number): [number, number] => {
    // Closed cross-section ring around the fender shell (6 segments: top outer -> outer lip -> underside -> inner skirt -> top inner)
    const pts: [number, number][] = [
      [fInX, fOuter - 0.022],
      [fInX + side * 0.06, fOuter],
      [fOutX - side * 0.05, fOuter],
      [fOutX, fOuter - 0.024],
      [fOutX, fInner - 0.016],
      [fInX + side * 0.02, fInner],
      [fInX, fInner - 0.055],
      [fInX, fOuter - 0.022],
    ];
    const t = v * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(t)), e = t - i;
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * e, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * e];
  };
  K.add(dark, surf(14, 7, (u, v): P3 => {
    const ang = fMin + (fMax - fMin) * u;
    const [x, r] = fenderProfile(v);
    return [x, Math.cos(ang) * r, Math.sin(ang) * r];
  }, side < 0));

  // Subtle accent trim strip along outer fender brow
  K.add(trim, surf(12, 1, (u, v): P3 => {
    const ang = -0.82 + 1.64 * u;
    const r = fOuter - 0.008 - v * 0.018;
    return [fOutX + side * 0.005, Math.cos(ang) * r, Math.sin(ang) * r];
  }, side < 0));

  // Twin tubular steel fender mounting stays connecting upright knuckle cleanly up to fender underside
  for (const dz of [-1, 1]) {
    const stayTop: P3 = [kx, Math.cos(dz * 0.34) * fInner, Math.sin(dz * 0.34) * fInner];
    K.add(steel, beam([kx, UPPER_BJ_Y, dz * 0.06], stayTop, 0.024, 0.020, 8));
    K.add(steel, beam(stayTop, [side * 0.14, Math.cos(dz * 0.34) * fInner, Math.sin(dz * 0.34) * fInner], 0.018, 0.018, 8));
  }

  return K.build(shadow);
}

/** Builds the under-hull structural steel subframe anchored strictly inside the hull bottom / pontoons. */
function buildSubframe(
  spec: BoatSpec,
  rig: RigProfile,
  steel: THREE.Material,
  dark: THREE.Material,
  metal: THREE.Material,
  shadow: boolean,
): THREE.Group {
  const K = new Kit();
  const f = spec.length * 0.33;
  const axles: [number, AxleRig][] = [[-f, rig.front], [f, rig.rear]];

  if (rig.pontoonX > 0) {
    // Catamaran (Twinfin 44): twin pontoon cradles anchored deep into each pontoon + bridgedeck-tucked cross-ties
    const px = rig.pontoonX;
    for (const side of [-1, 1]) {
      const cx = side * px;
      // Longitudinal pontoon keel cradle rails connecting front and rear pontoon cradles
      K.add(steel,
        beam([cx - 0.08, rig.front.subY + 0.04, -f], [cx - 0.08, rig.rear.subY + 0.04, f], 0.042, 0.042, 8),
        beam([cx + 0.08, rig.front.subY + 0.04, -f], [cx + 0.08, rig.rear.subY + 0.04, f], 0.042, 0.042, 8),
      );
      for (const [z, ax] of axles) {
        const sp = ax.armSpread;
        // Heavy pontoon cradle box + lower skid plate
        K.add(steel, at(box(0.32, 0.14, sp * 2 + 0.18, 0.025), cx, ax.subY + 0.05, z));
        K.add(dark, at(box(0.30, 0.05, sp * 2 + 0.12, 0.014), cx, ax.subY - 0.03, z));
        // Hydraulic drive gearbox housing tucked inside pontoon cradle
        K.add(dark, at(box(0.24, 0.24, 0.34, 0.03), side * ax.diffX, ax.diffY, z));
        K.add(metal, at(cyl(0.085, 0.085, 0.08, 12), side * (ax.diffX + 0.11), ax.diffY, z, 0, 0, Math.PI / 2));
        // Hull-mount gusset towers rising vertically & slightly splayed strictly inside the pontoon
        for (const dz of [-1, 1]) {
          K.add(steel,
            beam([cx - side * 0.07, ax.subY + 0.06, z + dz * sp * 0.85], [cx - side * ax.gussetTopX, ax.gussetTopY, z + dz * sp * 0.70], 0.046, 0.042, 8),
            beam([cx + side * 0.07, ax.subY + 0.06, z + dz * sp * 0.85], [cx + side * ax.gussetTopX, ax.gussetTopY, z + dz * sp * 0.70], 0.046, 0.042, 8),
          );
          // Clevis mounting brackets for lower & upper wishbone pivots
          K.add(steel,
            at(box(0.11, 0.09, 0.10, 0.012), side * ax.lowerX, ax.lowerY, z + dz * sp),
            at(box(0.11, 0.09, 0.10, 0.012), side * ax.upperX, ax.upperY, z + dz * sp * 0.84),
          );
        }
        // Upper wishbone backbone rail & embedded shock-tower pocket inside pontoon
        K.add(steel,
          at(box(0.16, 0.11, sp * 1.85, 0.02), side * ax.upperX, ax.upperY, z),
          at(box(0.22, 0.16, 0.24, 0.025), side * ax.shockX, ax.shockY, z),
        );
      }
    }

    // Rear cross-tie truss tucked cleanly under the bridgedeck tunnel (z = +f, tunnel underside = 1.02)
    K.add(steel,
      beam([-1.32, 0.62, f], [1.32, 0.62, f], 0.056, 0.056, 10),
      beam([-px, rig.rear.upperY + 0.06, f], [-1.32, 0.62, f], 0.052, 0.052, 8),
      beam([px, rig.rear.upperY + 0.06, f], [1.32, 0.62, f], 0.052, 0.052, 8),
      beam([-px, rig.rear.subY + 0.08, f], [-1.22, 0.60, f], 0.036, 0.036, 8),
      beam([px, rig.rear.subY + 0.08, f], [1.22, 0.60, f], 0.036, 0.036, 8),
    );
    // Bridgedeck center saddle gusset anchored into tunnel bottom (y = 1.02..1.16, well below sole 1.45)
    K.add(steel,
      beam([-0.45, 0.62, f], [-0.30, 1.14, f], 0.044, 0.044, 8),
      beam([0.45, 0.62, f], [0.30, 1.14, f], 0.044, 0.044, 8),
      at(box(0.84, 0.12, 0.34, 0.02), 0, 1.12, f),
    );

    // Front cross-tie arch linking front pontoon cradles + swept torque struts into forward bridgedeck bulkhead
    K.add(steel,
      beam([-1.38, 0.24, -f], [1.38, 0.24, -f], 0.052, 0.052, 10),
      beam([-px, rig.front.upperY + 0.04, -f], [-1.38, 0.24, -f], 0.048, 0.048, 8),
      beam([px, rig.front.upperY + 0.04, -f], [1.38, 0.24, -f], 0.048, 0.048, 8),
      beam([-px, rig.front.subY + 0.06, -f], [-1.28, 0.22, -f], 0.034, 0.034, 8),
      beam([px, rig.front.subY + 0.06, -f], [1.28, 0.22, -f], 0.034, 0.034, 8),
      // Swept aft torque braces anchored solidly into bridgedeck slab (z = -3.55, y = 1.14)
      beam([-1.12, 0.24, -f], [-1.06, 1.14, -3.55], 0.042, 0.042, 8),
      beam([1.12, 0.24, -f], [1.06, 1.14, -3.55], 0.042, 0.042, 8),
    );
  } else {
    // Monohulls (Solstice 41, Skipjack 30, Ironclad 38): central keel cradle spine + front & rear structural cross-members
    const railX = Math.min(rig.front.lowerX * 0.62, 0.18);
    // Twin longitudinal keel cradle spine rails hugging the keel from front cradle to rear cradle
    for (const s of [-1, 1]) {
      K.add(steel, beam([s * railX, rig.front.subY + 0.04, -f], [s * railX, rig.rear.subY + 0.04, f], 0.046, 0.046, 8));
    }
    // Periodic spine cross-ties along the keel
    for (const frac of [0.28, 0.50, 0.72]) {
      const zMid = -f + 2 * f * frac;
      const yMid = rig.front.subY + (rig.rear.subY - rig.front.subY) * frac + 0.04;
      K.add(steel, beam([-railX, yMid, zMid], [railX, yMid, zMid], 0.034, 0.034, 8));
    }

    for (const [z, ax] of axles) {
      const sp = ax.armSpread;
      // Heavy lower cross-member box + protective keel skid plate
      K.add(steel, at(box(ax.lowerX * 2 + 0.14, 0.13, sp * 2 + 0.14, 0.025), 0, ax.subY + 0.03, z));
      K.add(dark, at(box(ax.lowerX * 1.85, 0.05, sp * 2 + 0.18, 0.015), 0, ax.subY - 0.04, z));
      // Upper cross-member tie beam
      K.add(steel, at(box(ax.upperX * 2 + 0.12, 0.11, sp * 1.72, 0.022), 0, ax.upperY, z));
      // Central differential / hydraulic drive transfer housing + output flanges
      K.add(dark, at(box(ax.diffX * 1.7, 0.28, 0.36, 0.04), 0, ax.diffY, z));
      for (const s of [-1, 1]) {
        K.add(metal, at(cyl(0.085, 0.085, 0.09, 12), s * ax.diffX, ax.diffY, z, 0, 0, Math.PI / 2));
        // Angled structural hull-mount gussets rising solidly from lower cradle through upper tower deep into the hull
        for (const dz of [-1, 1]) {
          K.add(steel,
            beam([s * ax.lowerX, ax.lowerY + 0.03, z + dz * sp * 0.85], [s * ax.upperX, ax.upperY, z + dz * sp * 0.82], 0.048, 0.044, 8),
            beam([s * ax.upperX, ax.upperY, z + dz * sp * 0.82], [s * ax.gussetTopX, ax.gussetTopY, z + dz * sp * 0.68], 0.048, 0.044, 8),
            // Diagonal shear brace to central keel spine
            beam([0, ax.upperY + 0.12, z + dz * sp * 0.72], [s * ax.gussetTopX, ax.gussetTopY, z + dz * sp * 0.68], 0.038, 0.038, 8),
          );
          // Wishbone clevis ears
          K.add(steel,
            at(box(0.11, 0.09, 0.10, 0.014), s * ax.lowerX, ax.lowerY, z + dz * sp),
            at(box(0.11, 0.09, 0.10, 0.014), s * ax.upperX, ax.upperY, z + dz * sp * 0.84),
          );
        }
        // Hull-embedded upper shock-tower pocket + tie-strut back to the gusset frame
        K.add(steel,
          at(box(0.24, 0.16, 0.24, 0.025), s * ax.shockX, ax.shockY, z),
          beam([s * ax.gussetTopX, ax.gussetTopY, z], [s * ax.shockX, ax.shockY, z], 0.046, 0.046, 8),
        );
      }
      // Central spine vertical kingpost rising into keel interior
      K.add(steel, at(box(0.20, Math.max(0.22, ax.gussetTopY - ax.subY), 0.34, 0.025), 0, (ax.subY + ax.gussetTopY) * 0.5, z));
    }
  }

  const g = K.build(shadow);
  g.name = 'subframe';
  return g;
}

/** Shared unit-length (y in [0, 1]) articulated drive half-shaft with inner & outer ribbed CV boots. */
function buildHalfShaftGeo(): THREE.BufferGeometry {
  const prof: [number, number][] = [
    [0.055, 0.00], [0.072, 0.04], [0.058, 0.07], [0.070, 0.11], [0.046, 0.16],
    [0.038, 0.18], [0.038, 0.82],
    [0.046, 0.84], [0.070, 0.89], [0.058, 0.93], [0.072, 0.96], [0.055, 1.00],
  ];
  return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 12);
}

/** Shared unit-length (y in [0, 1]) coilover spring made of stacked accent-colored spring rings. */
function buildCoilSpringGeo(turns = 7): THREE.BufferGeometry {
  const K = new Kit(), mat = new THREE.MeshBasicMaterial();
  for (let i = 0; i < turns; i++) {
    const y = (i + 0.5) / turns;
    K.add(mat, at(new THREE.TorusGeometry(0.086, 0.017, 6, 16), 0, y, 0, Math.PI / 2, 0, 0.10));
  }
  const built = K.build(false);
  const merged = (built.children[0] as THREE.Mesh).geometry;
  mat.dispose();
  return merged;
}

/** Shared unit-length (y in [0, 1]) upper hydraulic shock cylinder body with spring seat collar. */
function buildShockBodyGeo(): THREE.BufferGeometry {
  const prof: [number, number][] = [
    [0.048, 0.00], [0.068, 0.04], [0.068, 0.90], [0.092, 0.92], [0.092, 0.98], [0.062, 1.00],
  ];
  return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 12);
}

interface WheelLeg {
  readonly hub: THREE.Group;
  readonly spin: THREE.Group;
  readonly knuckle: THREE.Group;
  readonly lowerFore: THREE.Mesh;
  readonly lowerAft: THREE.Mesh;
  readonly upperFore: THREE.Mesh;
  readonly upperAft: THREE.Mesh;
  readonly halfShaft: THREE.Mesh;
  readonly shockBody: THREE.Mesh;
  readonly shockRod: THREE.Mesh;
  readonly coilSpring: THREE.Mesh;
  readonly side: number;
  readonly axle: AxleRig;
}

export class WheelSet {
  readonly group = new THREE.Group();
  readonly id: BoatSpec['id'];
  private spec: BoatSpec;
  private rig: RigProfile;
  private subframe: THREE.Group;
  private legs: WheelLeg[] = [];
  private mats: THREE.Material[];
  private sharedGeos: THREE.BufferGeometry[];
  private shade: THREE.Mesh | null = null;

  /** `paint` makes a material the way the view it is for likes them. */
  constructor(spec: BoatSpec, paint: Paint, shadow = true) {
    this.id = spec.id;
    this.spec = spec;
    this.rig = rigProfile(spec);
    this.group.name = `wheelset-${spec.id}`;

    const rubber = paint(0x17181a, 0.92, 0);
    const metal = paint(0xbec4ca, 0.28, 0.80);
    const chrome = paint(0xe4e8ec, 0.14, 0.92);
    const steel = paint(0x3a4149, 0.46, 0.62);
    const dark = paint(0x21252b, 0.56, 0.35);
    const trim = paint(spec.accentColor, 0.36, 0.18);
    this.mats = [rubber, metal, chrome, steel, dark, trim];

    // Under-hull structural chassis subframe
    this.subframe = buildSubframe(spec, this.rig, steel, dark, metal, shadow);
    this.group.add(this.subframe);

    if (!shadow) {
      this.shade = this.blot(spec);
      this.group.add(this.shade);
    }

    // Shared templates & unit-length articulated suspension geometries
    const wheelTemplate = buildWheelTemplate(rubber, metal, dark, chrome, trim, shadow);
    const knucklePort = buildKnuckleTemplate(-1, steel, dark, chrome, trim, shadow);
    const knuckleStbd = buildKnuckleTemplate(1, steel, dark, chrome, trim, shadow);

    const armGeo = at(cyl(0.040, 0.044, 1, 10), 0, 0.5, 0);
    const shaftGeo = buildHalfShaftGeo();
    const shockBodyGeo = buildShockBodyGeo();
    const shockRodGeo = at(cyl(0.028, 0.032, 1, 10), 0, 0.5, 0);
    const coilGeo = buildCoilSpringGeo(7);
    this.sharedGeos = [armGeo, shaftGeo, shockBodyGeo, shockRodGeo, coilGeo];

    const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = shadow;
      m.receiveShadow = shadow;
      m.name = name;
      return m;
    };

    wheelAt(spec).forEach(([x], i) => {
      const side = Math.sign(x);
      const axle = i < 2 ? this.rig.front : this.rig.rear;
      const hub = new THREE.Group();
      hub.name = `wheel-${i}`;
      const spin = wheelTemplate.clone();
      spin.name = `spin-${i}`;
      const knuckle = (side < 0 ? knucklePort : knuckleStbd).clone();
      knuckle.name = `knuckle-${i}`;
      hub.add(spin, knuckle);

      const lowerFore = mk(armGeo, steel, `lower-fore-${i}`);
      const lowerAft = mk(armGeo, steel, `lower-aft-${i}`);
      const upperFore = mk(armGeo, steel, `upper-fore-${i}`);
      const upperAft = mk(armGeo, steel, `upper-aft-${i}`);
      const halfShaft = mk(shaftGeo, dark, `half-shaft-${i}`);
      const shockBody = mk(shockBodyGeo, metal, `shock-body-${i}`);
      const shockRod = mk(shockRodGeo, chrome, `shock-rod-${i}`);
      const coilSpring = mk(coilGeo, trim, `coil-spring-${i}`);

      this.group.add(hub, lowerFore, lowerAft, upperFore, upperAft, halfShaft, shockBody, shockRod, coilSpring);
      this.legs.push({ hub, spin, knuckle, lowerFore, lowerAft, upperFore, upperAft, halfShaft, shockBody, shockRod, coilSpring, side, axle });
    });
  }

  /** A soft dark patch on the ground, for views without shadows. */
  private blot(s: BoatSpec): THREE.Mesh {
    const p: number[] = [], c: number[] = [], N = 28, y = -rideOf(s) + 0.1;
    const pt = (i: number, k: number, a: number) => {
      const t = (i / N) * Math.PI * 2;
      p.push(Math.sin(t) * (s.beam / 2 + 0.5) * k, y, Math.cos(t) * (s.length / 2) * k);
      c.push(0, 0, 0, a);
    };
    for (let i = 0; i < N; i++) {
      p.push(0, y, 0); c.push(0, 0, 0, 0.55);
      pt(i, 0.75, 0.5); pt(i + 1, 0.75, 0.5);
      pt(i, 0.75, 0.5); pt(i, 1.25, 0); pt(i + 1, 1.25, 0);
      pt(i, 0.75, 0.5); pt(i + 1, 1.25, 0); pt(i + 1, 0.75, 0.5);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
    const m = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, fog: false,
    });
    this.mats.push(m);
    const q = new THREE.Mesh(g, m);
    q.name = 'ground-shadow';
    q.renderOrder = 22;
    return q;
  }

  // Scratch vectors reused every frame (zero per-frame allocations)
  private d = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private p0 = new THREE.Vector3();
  private p1 = new THREE.Vector3();
  private p2 = new THREE.Vector3();

  private placeBetween(obj: THREE.Object3D, start: THREE.Vector3, end: THREE.Vector3, rScale = 1) {
    this.d.copy(end).sub(start);
    const L = this.d.length();
    obj.position.copy(start);
    if (L > 1e-5) {
      this.d.multiplyScalar(1 / L);
      obj.quaternion.setFromUnitVectors(UP_AXIS, this.d);
    } else {
      obj.quaternion.identity();
    }
    obj.scale.set(rScale, Math.max(L, 1e-4), rScale);
  }

  update(w: Wheels, _dt: number) {
    const t = Math.max(0, Math.min(1, w.down));
    const k = t * t * (3 - 2 * t);
    const ride = rideOf(this.spec);
    this.group.visible = t > 0;
    if (this.shade) this.shade.visible = w.on && !w.air;
    if (t <= 0) return;

    // Retract subframe cleanly toward interior stowY (strictly inside hull & below every cockpit sole)
    const subScaleY = 0.25 + 0.75 * k;
    const stowY = this.rig.stowY;
    const subYOf = (y: number) => stowY + (y - stowY) * subScaleY;
    this.subframe.position.set(0, stowY * (1 - subScaleY), 0);
    this.subframe.scale.set(1, subScaleY, 1);

    const hubScale = 0.22 + 0.78 * k;
    const armR = 0.45 + 0.55 * k;

    wheelAt(this.spec).forEach(([x, f], i) => {
      const l = this.legs[i];
      const ax = l.axle;
      const z = -f;
      const wheelX = Math.abs(x);
      const out = l.side * (ax.stowX + (wheelX - ax.stowX) * k);
      const targetY = -ride + TYRE + w.give[i] * k;
      const hubY = stowY + (targetY - stowY) * k;
      const steer = -w.steer * (i < 2 ? 1 : -1) * k;

      l.hub.position.set(out, hubY, z);
      l.hub.scale.setScalar(hubScale);
      l.hub.rotation.y = steer;
      l.spin.rotation.x = -w.rolled / TYRE;

      // Exact steered knuckle ball-joint positions in WheelSet.group coordinates
      const cosS = Math.cos(steer), sinS = Math.sin(steer);
      const lx = -l.side * KNUCKLE_IN * hubScale;
      const kx = out + lx * cosS;
      const kz = z - lx * sinS;
      const kyLo = hubY + LOWER_BJ_Y * hubScale;
      const kyHi = hubY + UPPER_BJ_Y * hubScale;

      // Lower V-wishbone (fore + aft struts from subframe clevises to lower knuckle ball-joint)
      const loY = subYOf(ax.lowerY);
      this.b.set(kx, kyLo, kz);
      this.a.set(l.side * ax.lowerX, loY, z - ax.armSpread);
      this.placeBetween(l.lowerFore, this.a, this.b, armR);
      this.a.set(l.side * ax.lowerX, loY, z + ax.armSpread);
      this.placeBetween(l.lowerAft, this.a, this.b, armR);

      // Upper V-wishbone (fore + aft struts from upper subframe tower to upper knuckle ball-joint)
      const hiY = subYOf(ax.upperY);
      const hiSp = ax.armSpread * 0.84;
      this.b.set(kx, kyHi, kz);
      this.a.set(l.side * ax.upperX, hiY, z - hiSp);
      this.placeBetween(l.upperFore, this.a, this.b, armR * 0.90);
      this.a.set(l.side * ax.upperX, hiY, z + hiSp);
      this.placeBetween(l.upperAft, this.a, this.b, armR * 0.90);

      // Articulated drive half-shaft / CV axle from subframe output flange to hub center
      this.a.set(l.side * ax.diffX, subYOf(ax.diffY), z);
      this.b.set(kx, hubY, kz);
      this.placeBetween(l.halfShaft, this.a, this.b, armR);

      // Hydraulic coilover shock strut: lower wishbone mount up to upper hull-embedded shock tower
      this.p0.set(l.side * ax.shockX, subYOf(ax.shockY), z); // Upper mount inside hull
      const loMidX = l.side * ax.lowerX;
      this.p1.set(
        loMidX + (kx - loMidX) * SHOCK_ARM_T,
        loY + (kyLo - loY) * SHOCK_ARM_T + 0.055 * hubScale,
        z + (kz - z) * SHOCK_ARM_T,
      ); // Lower mount on lower wishbone

      // Upper brushed-steel shock body spans top 58% down from hull mount
      this.p2.copy(this.p0).lerp(this.p1, 0.58);
      this.placeBetween(l.shockBody, this.p0, this.p2, armR);

      // Gleaming chrome piston rod telescopes from lower arm mount deep into shock body
      this.p2.copy(this.p1).lerp(this.p0, 0.65);
      this.placeBetween(l.shockRod, this.p1, this.p2, armR);

      // Accent-colored coilover spring wraps the exposed lower-mid section and compresses with bumps
      this.a.copy(this.p0).lerp(this.p1, 0.36);
      this.b.copy(this.p0).lerp(this.p1, 0.86);
      this.placeBetween(l.coilSpring, this.a, this.b, armR);
    });
  }

  dispose() {
    this.group.removeFromParent();
    const seen = new Set<THREE.BufferGeometry>(this.sharedGeos);
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) seen.add(o.geometry);
    });
    for (const g of seen) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
