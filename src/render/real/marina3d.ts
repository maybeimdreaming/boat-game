// 3D Full-Service Marina "garage" boathouse canopies and visibly moored non-active fleet boats.
// Used in both Reality View (PBR + air() haze + warm dusk work lights) and Simple View (clean studio clay).
import * as THREE from 'three';
import { BOATS, boatById } from '../../sim/boats.ts';
import type { BoatId, BoatSpec } from '../../sim/boats.ts';
import type { Berth } from '../../sim/berths.ts';
import { waveHeight } from '../../sim/physics.ts';
import { marinaFleetSlots, stations } from '../../sim/stations.ts';
import type { FleetSlot, Station } from '../../sim/stations.ts';
export type { FleetSlot };
import type { World } from '../../sim/world.ts';
import { clay, ownBoat } from '../models.ts';
import { air } from './atmosphere.ts';
import { dockMaterial } from './docklife.ts';
import { Fused, S, glowSet, halos } from './finish.ts';
import type { Finish, Lamp } from './finish.ts';
import { at, box, cyl } from './shapes.ts';
import { next } from '../look.ts';
import { light } from '../level.ts';
import type { OtherBoat, OtherBoats } from './otherboats.ts';
import { SKIN, skinned } from './steelwork.ts';
import { Yard, corrugated, fittings, furnish, yardSet } from './yardwork.ts';
import type { Fitting, YardFinish, YardSet } from './yardwork.ts';

export const MARINA_CULL_DIST = 1800;
export const FLEET_BOB_DIST = 600;
export const MARINA_CLEAR_HEADROOM = 7.5;
export const MARINA_CANOPY_WIDTH = 14.0;
export const MARINA_CANOPY_LENGTH = 18.0;

export type MarinaStyle = 'real' | 'simple';

export interface DockedFleetBoat {
  spec: BoatSpec;
  group: THREE.Group;
  /** Her new look, once there is one. */ fine?: OtherBoat | null;
  slotIndex: number;
  x: number;
  y: number;
  h: number;
}

export interface MarinaEntry {
  station: Station;
  berth: Berth;
  headroom: number;
  outSign: 1 | -1;
  group: THREE.Group;
  canopyGroup: THREE.Group;
  /** The glow of its lamps, if any. */ lights: THREE.Object3D[];
  fleetGroup: THREE.Group;
  slots: FleetSlot[];
  boats: Map<BoatId, DockedFleetBoat>;
}

const SLIP_HALF_L = MARINA_CANOPY_LENGTH * 0.5; // 9.0 m
const PIER_COL_OFF = 4.5; // pier-side column offset behind berth center (clear of cleats @ 2.95 m & charger @ 3.55 m)
const OUTER_COL_OFF = MARINA_CANOPY_WIDTH - PIER_COL_OFF; // 9.5 m out into open water (14.0 m total span)
const EAVE_Y = 8.12;
const RIDGE_Y = 10.48;
const TRUSS_BOTTOM_Y = 7.60; // >= MARINA_CLEAR_HEADROOM (7.5 m)

/** Returns +1 if (b.ox, b.oy) points toward local +X in the berth's frame (rotation.y = -b.h), else -1. */
function berthOutSign(b: Berth): 1 | -1 {
  return b.ox * Math.cos(b.h) - b.oy * Math.sin(b.h) >= 0 ? 1 : -1;
}

/** Pier deck height beside a berth. */
function pierHeightAt(world: World, b: Berth): number {
  for (const s of world.near(b.x, b.y, 8)) {
    if (s.s.k === 'pier' || s.s.k === 'wall') return s.s.h;
  }
  return 2.0;
}

/** Crisp waterfront "MARINA" / boatyard sign texture (safe no-op fallback in headless Node tests). */
function createMarinaSignTexture(stationName: string): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  if (!g) return null;

  // Deep slate-navy signboard panel with brushed silver border & gold boatyard rule
  g.fillStyle = '#0f1d30';
  g.fillRect(0, 0, 512, 128);

  g.fillStyle = '#162942';
  g.fillRect(10, 10, 492, 108);

  g.strokeStyle = '#cbd5e1';
  g.lineWidth = 4;
  g.strokeRect(8, 8, 496, 112);

  g.fillStyle = '#f59e0b';
  g.fillRect(26, 78, 460, 4);

  // Corner nautical diamond accents
  g.fillStyle = '#f59e0b';
  for (const cx of [42, 470]) {
    g.beginPath();
    g.moveTo(cx, 32);
    g.lineTo(cx + 10, 46);
    g.lineTo(cx, 60);
    g.lineTo(cx - 10, 46);
    g.closePath();
    g.fill();
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f8fafc';
  g.font = '800 48px "Inter Variable", system-ui, -apple-system, sans-serif';
  g.fillText('MARINA', 256, 44);

  const sub = `${stationName.toUpperCase()}  \u00b7  BOATYARD`;
  g.fillStyle = '#93c5fd';
  g.font = '700 18px "Inter Variable", system-ui, -apple-system, sans-serif';
  g.fillText(sub.length > 34 ? 'FULL-SERVICE BOATYARD' : sub, 256, 101);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Merges the 3 outward-facing sign board planes (waterfront fascia + both gable ends) into 1 BufferGeometry. */
function buildSignGeometry(outSign: 1 | -1): THREE.BufferGeometry {
  const xMid = outSign * ((OUTER_COL_OFF - PIER_COL_OFF) * 0.5); // +2.5 * outSign
  const xOuter = outSign * OUTER_COL_OFF;
  const f = new Fused();
  const dummy: Finish = { c: 0xffffff, r: 0.5 };

  // 1. Waterfront fascia sign facing +outSign (open water)
  const frontW = 6.8;
  const frontH = 1.38;
  const front = new THREE.PlaneGeometry(frontW, frontH);
  at(front, xOuter + outSign * 0.52, 8.28, 0, 0, outSign > 0 ? Math.PI / 2 : -Math.PI / 2);
  f.add(dummy, front);

  // 2. Aft gable sign facing +Z
  const gableW = 6.2;
  const gableH = 1.28;
  const aft = new THREE.PlaneGeometry(gableW, gableH);
  at(aft, xMid, 8.95, SLIP_HALF_L + 0.18, 0, 0);
  f.add(dummy, aft);

  // 3. Forward gable sign facing -Z
  const fwd = new THREE.PlaneGeometry(gableW, gableH);
  at(fwd, xMid, 8.95, -(SLIP_HALF_L + 0.18), 0, Math.PI);
  f.add(dummy, fwd);

  return f.geometry();
}

/** Builds the translucent polycarbonate skylight panels spanning the roof ridge as 1 BufferGeometry. */
function buildSkylightGeometry(outSign: 1 | -1): THREE.BufferGeometry {
  const xMid = outSign * ((OUTER_COL_OFF - PIER_COL_OFF) * 0.5);
  const halfSpan = MARINA_CANOPY_WIDTH * 0.5 + 0.55; // 7.55 m per slope horizontally
  const rise = RIDGE_Y - EAVE_Y;
  const slopeAng = Math.atan2(rise, halfSpan);
  const skyRun = 1.45; // horizontal width per side of ridge
  const skySlopeW = skyRun / Math.cos(slopeAng);
  const skyLen = MARINA_CANOPY_LENGTH - 2.35;

  const f = new Fused();
  const dummy: Finish = { c: 0xffffff, r: 0.2 };
  for (const s of [-1, 1]) {
    const cx = xMid + s * (skyRun * 0.5);
    const cy = RIDGE_Y - (skyRun * 0.5) * Math.tan(slopeAng) + 0.08;
    const panel = at(box(skySlopeW, 0.07, skyLen, 0), cx, cy, 0, 0, 0, -s * slopeAng);
    f.add(dummy, panel);
  }
  return f.geometry();
}

/** Builds the complete boatyard steel-truss canopy, pilings, corrugated roof & work light strips in 1 Fused mesh. */
function buildCanopyMain(
  outSign: 1 | -1,
  pierH: number,
  lamps: Lamp[],
  berth: Berth,
  f: Fused | Yard = new Fused(),
  extras: Fitting[] = [],
): Fused | Yard {
  const rich = f instanceof Yard;

  const xPier = -outSign * PIER_COL_OFF;
  const xOuter = outSign * OUTER_COL_OFF;
  const xMid = (xPier + xOuter) * 0.5;
  const colZ = SLIP_HALF_L - 0.7; // ±8.3 m -> 16.6 m center-to-center (15.6 m clear opening on water side!)

  // Boatyard palette
  const roofSlate: YardFinish = { c: 0x334155, r: 0.62, m: 0.32, w: 'steel' };
  const roofRib: YardFinish = { c: 0x263244, r: 0.58, m: 0.36, w: 'steel' };
  const trimSilver: YardFinish = { c: 0xcbd5e1, r: 0.38, m: 0.68, w: 'steel' };
  const steelDark: YardFinish = { c: 0x3b4858, r: 0.48, m: 0.62, w: 'steel' };
  const steelBeam: YardFinish = { c: 0x4b5a6b, r: 0.44, m: 0.65, w: 'steel' };
  const concrete: YardFinish = { c: 0x8b929a, r: 0.90, m: 0.05, w: 'cast' };
  const pilingWood: YardFinish = { c: 0x4a3b2c, r: 0.88, w: 'wood' };
  const bumperBlack: Finish = { c: 0x1a1e24, r: 0.78 };
  const hazardYellow: YardFinish = { c: 0xeab308, r: 0.45, w: 'steel' };
  const signBack: YardFinish = { c: 0x1e293b, r: 0.55, m: 0.35, w: 'steel' };
  const lightHousing: YardFinish = { c: 0x1f2937, r: 0.5, m: 0.5, w: 'steel' };
  const workLight: Finish = { c: 0xffe8b6, r: 0.25, s: S.warm };

  // 1. Pier-side structural columns (4 columns along xPier, grounded into pier & seabed)
  const pierZs = [-colZ, -2.75, 2.75, colZ];
  for (const z of pierZs) {
    // Submerged piling + steel H-column shaft from y = -4.5 m up to eave
    f.add(concrete, at(cyl(0.32, 0.36, pierH + 4.8, 10), xPier, (pierH - 4.2) * 0.5, z));
    f.add(concrete, at(box(0.76, 0.45, 0.76, 0), xPier, pierH + 0.22, z));
    f.add(steelDark, at(box(0.36, EAVE_Y - pierH + 0.1, 0.36, 0), xPier, (EAVE_Y + pierH) * 0.5, z));
    // Knee brace toward slip interior (stays entirely over the pier, x >= pier face)
    const braceLen = Math.hypot(1.15, 1.15);
    f.add(
      steelBeam,
      at(box(0.14, braceLen, 0.14, 0), xPier + outSign * 0.58, TRUSS_BOTTOM_Y - 0.58, z, 0, 0, -outSign * (Math.PI / 4)),
    );
  }

  // Pier-side low safety rail/kickbeam between outer columns (leaves wide walkway at pier edge)
  f.add(trimSilver, at(skinned(box(0.12, 0.14, colZ * 2, 0), SKIN.plain), xPier - outSign * 0.24, pierH + 1.05, 0));

  // 2. Outer water-side dolphin piling clusters ONLY at the two slip ends (z = ±8.3 m)
  // Keeping the entire middle waterfront opening (15.6 m wide) and approach vector (b0.ox, b0.oy) unobstructed!
  for (const z of [-colZ, colZ]) {
    const zSign = z > 0 ? 1 : -1;
    // Main heavy tubular steel dolphin column reaching down to seabed (-5.5 m) and up to eave girder
    f.add(steelDark, at(cyl(0.30, 0.34, EAVE_Y + 5.6, 12), xOuter, (EAVE_Y - 5.4) * 0.5, z));
    // High-visibility marine safety collar & rubber rub-rings near waterline
    f.add(bumperBlack, at(cyl(0.42, 0.42, 1.35, 12), xOuter, 0.75, z));
    f.add(hazardYellow, at(cyl(0.37, 0.37, 0.42, 12), xOuter, 1.85, z));
    f.add(trimSilver, at(cyl(0.38, 0.38, 0.16, 12), xOuter, 2.35, z));

    // Bundled fender dolphin timber pilings on the outer/end flanks (never protruding into slip interior!)
    const offsets: [number, number][] = [
      [outSign * 0.56, zSign * 0.26],
      [outSign * 0.12, zSign * 0.62],
    ];
    for (const [dx, dz] of offsets) {
      f.add(pilingWood, at(cyl(0.19, 0.22, 7.6, 8), xOuter + dx, -0.7, z + dz));
      f.add(bumperBlack, at(cyl(0.23, 0.23, 0.35, 8), xOuter + dx, 2.65, z + dz));
    }

    // Longitudinal gusset knee-brace along Z up to the outer eave truss
    const diagL = Math.hypot(1.05, 1.05);
    f.add(
      steelBeam,
      at(box(0.16, diagL, 0.16, 0), xOuter, TRUSS_BOTTOM_Y - 0.52, z - zSign * 0.52, zSign * (Math.PI / 4), 0, 0),
    );
  }

  // 3. Longitudinal Warren-truss eave girders along BOTH xPier and xOuter (spanning z = -8.3 to +8.3)
  const trussMidY = (TRUSS_BOTTOM_Y + EAVE_Y) * 0.5;
  const trussH = EAVE_Y - TRUSS_BOTTOM_Y;
  const nLongBays = 8;
  const bayLen = (colZ * 2) / nLongBays;
  for (const xLine of [xPier, xOuter]) {
    // Bottom & top chords (bottom chord center at TRUSS_BOTTOM_Y + 0.08 -> bottom at 7.60 m!)
    f.add(steelBeam, at(box(0.28, 0.16, MARINA_CANOPY_LENGTH, 0), xLine, TRUSS_BOTTOM_Y + 0.08, 0));
    f.add(steelBeam, at(box(0.30, 0.18, MARINA_CANOPY_LENGTH, 0), xLine, EAVE_Y, 0));
    for (let i = 0; i <= nLongBays; i++) {
      const bz = -colZ + i * bayLen;
      f.add(steelDark, at(box(0.14, trussH, 0.14, 0), xLine, trussMidY, bz));
      if (i < nLongBays) {
        const mz = bz + bayLen * 0.5;
        const diag = Math.hypot(bayLen, trussH);
        const ang = Math.atan2(bayLen, trussH) * (i % 2 === 0 ? 1 : -1);
        f.add(steelDark, at(box(0.10, diag, 0.10, 0), xLine, trussMidY, mz, ang, 0, 0));
      }
    }
  }

  // 4. Transverse steel-truss gabled roof frames (5 bays along Z, clear headroom >= 7.60 m!)
  const halfSpan = MARINA_CANOPY_WIDTH * 0.5; // 7.0 m between column lines
  const eaveOverhang = 0.55;
  const fullHalfSpan = halfSpan + eaveOverhang; // 7.55 m
  const rise = RIDGE_Y - EAVE_Y;
  const slopeAng = Math.atan2(rise, fullHalfSpan);
  const rafterLen = Math.hypot(halfSpan, rise);
  const trussZs = [-colZ, -colZ * 0.5, 0, colZ * 0.5, colZ];

  for (const z of trussZs) {
    // Horizontal bottom tie chord (bottom at 7.58 m)
    f.add(steelBeam, at(box(MARINA_CANOPY_WIDTH + 0.2, 0.16, 0.18, 0), xMid, TRUSS_BOTTOM_Y + 0.06, z));
    // King post at ridge center
    const kingH = RIDGE_Y - TRUSS_BOTTOM_Y;
    f.add(steelDark, at(box(0.16, kingH, 0.16, 0), xMid, TRUSS_BOTTOM_Y + kingH * 0.5, z));
    // Left & right upper rafters + intermediate web posts & diagonals
    for (const s of [-1, 1]) {
      const rx = xMid + s * (halfSpan * 0.5);
      const ry = (EAVE_Y + RIDGE_Y) * 0.5;
      f.add(steelBeam, at(box(rafterLen, 0.20, 0.18, 0), rx, ry, z, 0, 0, -s * slopeAng));

      // Vertical web struts at 1/3 and 2/3 of half-span
      for (const frac of [0.35, 0.68]) {
        const wx = xMid + s * (halfSpan * frac);
        const topY = RIDGE_Y - (halfSpan * frac) * Math.tan(slopeAng);
        const wh = Math.max(0.3, topY - TRUSS_BOTTOM_Y);
        f.add(steelDark, at(box(0.11, wh, 0.11, 0), wx, TRUSS_BOTTOM_Y + wh * 0.5, z));
      }
      // Diagonal brace from bottom center to mid-rafter
      const dx = halfSpan * 0.35;
      const dy = RIDGE_Y - dx * Math.tan(slopeAng) - TRUSS_BOTTOM_Y;
      const dLen = Math.hypot(dx, dy);
      f.add(
        steelDark,
        at(box(0.10, dLen, 0.10, 0), xMid + s * dx * 0.5, TRUSS_BOTTOM_Y + dy * 0.5, z, 0, 0, -s * Math.atan2(dx, dy)),
      );
    }
  }

  // 5. Gabled corrugated metal roof panels (split around the central ridge skylight) + bright silver trim
  const skyRun = 1.40; // horizontal run reserved for skylight per slope
  const metalRun = fullHalfSpan - skyRun;
  const metalSlopeW = metalRun / Math.cos(slopeAng);
  const metalMidRun = skyRun + metalRun * 0.5;
  const roofLen = MARINA_CANOPY_LENGTH + 0.2;

  for (const s of [-1, 1]) {
    const px = xMid + s * metalMidRun;
    const py = RIDGE_Y - metalMidRun * Math.tan(slopeAng) + 0.08;
    // Main slate corrugated roof deck
    if (rich) { f.add(roofSlate, at(corrugated(metalSlopeW, roofLen), px, py + 0.04, 0, 0, 0, -s * slopeAng)); } else
    f.add(roofSlate, at(box(metalSlopeW, 0.10, roofLen, 0), px, py, 0, 0, 0, -s * slopeAng));

    // Corrugated standing-seam ribs along Z
    if (!rich) for (let rz = -SLIP_HALF_L + 0.45; rz <= SLIP_HALF_L - 0.4; rz += 1.15) {
      f.add(roofRib, at(box(metalSlopeW + 0.02, 0.07, 0.10, 0), px, py + 0.06, rz, 0, 0, -s * slopeAng));
    }

    // Bright galvanized eaves fascia & gutter trim
    const eaveX = xMid + s * fullHalfSpan;
    const eaveEdgeY = RIDGE_Y - fullHalfSpan * Math.tan(slopeAng) + 0.02;
    f.add(trimSilver, at(box(0.14, 0.42, roofLen + 0.12, 0), eaveX, eaveEdgeY - 0.06, 0));

    // Bright skylight curb trim along the skylight edge
    const curbX = xMid + s * skyRun;
    const curbY = RIDGE_Y - skyRun * Math.tan(slopeAng) + 0.10;
    f.add(trimSilver, at(box(0.12, 0.14, MARINA_CANOPY_LENGTH - 1.8, 0), curbX, curbY, 0));

    // Gable rake bargeboards at both ends (z = ±SLIP_HALF_L)
    const rakeLen = Math.hypot(fullHalfSpan, rise);
    const rakeX = xMid + s * (fullHalfSpan * 0.5);
    const rakeY = (EAVE_Y + RIDGE_Y) * 0.5 + 0.08;
    for (const gz of [-SLIP_HALF_L - 0.04, SLIP_HALF_L + 0.04]) {
      f.add(trimSilver, at(box(rakeLen + 0.1, 0.24, 0.14, 0), rakeX, rakeY, gz, 0, 0, -s * slopeAng));
    }
  }

  // Ridge cap along the apex
  f.add(trimSilver, at(box(0.42, 0.14, roofLen + 0.14, 0), xMid, RIDGE_Y + 0.14, 0));

  // Solid gable end cap strips behind the ridge skylight ends (z = ±(SLIP_HALF_L - 0.55))
  for (const gz of [-(SLIP_HALF_L - 0.55), SLIP_HALF_L - 0.55]) {
    for (const s of [-1, 1]) {
      const cx = xMid + s * (skyRun * 0.5);
      const cy = RIDGE_Y - (skyRun * 0.5) * Math.tan(slopeAng) + 0.08;
      f.add(roofSlate, at(box(skyRun / Math.cos(slopeAng), 0.10, 1.15, 0), cx, cy, gz, 0, 0, -s * slopeAng));
    }
  }

  // 6. Backing frames for the 3 MARINA sign boards (waterfront eave + both gable ends)
  f.add(signBack, at(box(0.14, 1.48, 7.0, 0), xOuter + outSign * 0.42, 8.28, 0));
  f.add(trimSilver, at(box(0.18, 0.08, 7.1, 0), xOuter + outSign * 0.43, 9.04, 0));
  f.add(trimSilver, at(box(0.18, 0.08, 7.1, 0), xOuter + outSign * 0.43, 7.52, 0));
  for (const gz of [-SLIP_HALF_L - 0.08, SLIP_HALF_L + 0.08]) {
    f.add(signBack, at(box(6.4, 1.38, 0.14, 0), xMid, 8.95, gz));
  }

  // 7. Warm under-canopy linear work light strips (suspended at y = 7.54 m, bottom >= 7.50 m!)
  const cosH = Math.cos(berth.h);
  const sinH = Math.sin(berth.h);
  const lampXs = [xMid - 3.1, xMid + 3.1];
  const lampZs = [-5.4, -1.8, 1.8, 5.4];
  for (const lx of lampXs) {
    for (const lz of lampZs) {
      f.add(lightHousing, at(box(0.28, 0.08, 2.1, 0), lx, 7.59, lz));
      f.add(workLight, at(box(0.18, 0.04, 1.95, 0), lx, 7.53, lz));
      // Record world-space warm halo point (local (lx, 7.45, lz) rotated by ry = -berth.h)
      const wx = berth.x + lx * cosH - lz * sinH;
      const wz = -berth.y + lx * sinH + lz * cosH;
      lamps.push({ p: [wx, 7.42, wz], c: 0xffd28a, size: 1.55 });
    }
  }

  if (rich) {
    // Base plates and their bolts, bearers under the sheets, gutters with downpipes, a cable along the beam, and what stands on the dock.
    for (const z of pierZs) { f.add(trimSilver, at(skinned(box(0.62, 0.045, 0.62, 0), SKIN.plain), xPier, pierH + 0.47, z)); for (const a of [-1, 1]) for (const b of [-1, 1]) f.add(steelDark, at(cyl(0.028, 0.028, 0.1, 6), xPier + a * 0.24, pierH + 0.52, z + b * 0.24)); f.add(steelBeam, at(box(0.52, 0.03, 0.5, 0), xPier, TRUSS_BOTTOM_Y - 0.02, z)); }
    for (const s of [-1, 1]) for (const run of [0.2, 0.38, 0.56, 0.74, 0.92]) { const d = fullHalfSpan * run; f.add(steelDark, at(skinned(box(0.1, 0.13, roofLen - 0.1, 0), SKIN.welded), xMid + s * d, RIDGE_Y - d * Math.tan(slopeAng) - 0.02, 0, 0, 0, -s * slopeAng)); }
    for (const z of [-colZ, colZ]) f.add(trimSilver, at(cyl(0.05, 0.05, EAVE_Y - pierH - 0.4, 8), xPier - outSign * 0.27, (EAVE_Y + pierH) / 2 + 0.1, z + 0.1), at(cyl(0.05, 0.05, 1.1, 8), xPier - outSign * 0.5, EAVE_Y - 0.12, z + 0.1, 0, 0, outSign * 1.2));
    f.add(lightHousing, at(cyl(0.03, 0.03, colZ * 2, 6), xPier + outSign * 0.17, TRUSS_BOTTOM_Y + 0.24, 0, Math.PI / 2)); for (const lx of lampXs) f.add(lightHousing, at(cyl(0.02, 0.02, 13, 5), lx, 7.66, 0, Math.PI / 2));
    furnish(f, extras, pierH, outSign, workLight);
  }
  return f;
}

/** Builds a lightweight accent trim geometry (sheer boot stripe + mast pennant + dock bumpers) tinted with spec.accentColor. */
function buildBoatAccentGeometry(spec: BoatSpec): THREE.BufferGeometry {
  const f = new Fused();
  const dummy: Finish = { c: 0xffffff, r: 0.4 };
  const halfB = spec.beam * 0.5;
  const len = spec.length;

  // Crisp accent masthead pennant / burgee flag
  const flagY = spec.id === 'runabout' ? 3.15 : spec.id === 'launch' ? 4.92 : spec.id === 'catamaran' ? 3.92 : 4.22;
  const flagZ = spec.id === 'runabout' ? 2.44 : spec.id === 'launch' ? -0.22 : spec.id === 'catamaran' ? -1.95 : 2.52;
  f.add(dummy, at(box(0.03, 0.24, 0.52, 0), 0, flagY, flagZ + 0.24));

  // Accent transom trim band & side mooring fenders
  f.add(dummy, at(box(spec.beam * 0.72, 0.09, 0.08, 0), 0, spec.id === 'runabout' ? 0.85 : 1.05, len * 0.49));
  for (const s of [-1, 1]) {
    for (const z of [-len * 0.22, len * 0.20]) {
      f.add(dummy, at(cyl(0.09, 0.09, 0.46, 8), s * (halfB + 0.04), 0.78, z));
    }
  }
  return f.geometry();
}

interface BoatTemplate {
  spec: BoatSpec;
  bodyMat: THREE.Material;
  accentMat: THREE.Material;
  baseGroup: THREE.Group;
  accentGeo: THREE.BufferGeometry;
}

/** Clones a shared boat template into a lightweight per-marina Group referencing the same geometries & materials. */
function instantiateBoat(tpl: BoatTemplate): THREE.Group {
  const g = new THREE.Group();
  for (const child of tpl.baseGroup.children) {
    if (child instanceof THREE.Mesh) {
      const m = new THREE.Mesh(child.geometry, child.material);
      m.position.copy(child.position);
      m.rotation.copy(child.rotation);
      m.scale.copy(child.scale);
      m.renderOrder = child.renderOrder;
      m.userData.shared = true;
      g.add(m);
    }
  }
  const acc = new THREE.Mesh(tpl.accentGeo, tpl.accentMat);
  acc.userData.shared = true;
  g.add(acc);
  return g;
}

/**
 * Covered boatyard "garage" canopies at every Full-Service Marina plus visibly docked non-active fleet boats.
 * Distance-culled beyond 1800 m and wave-animated within 600 m.
 */
export class MarinaStructures {
  readonly group = new THREE.Group();
  readonly marinas: MarinaEntry[] = [];
  private _activeBoatId: BoatId;
  private style: MarinaStyle;
  private glow = glowSet();
  private canopyMat: THREE.Material;
  /** The real materials, with `?look=next`. */
  private yard: YardSet | null = null;
  private signs: THREE.Mesh[] = [];
  private skylightMat: THREE.Material;
  private glassMat: THREE.Material;
  private deckMat: THREE.Material;
  private templates = new Map<BoatId, BoatTemplate>();
  private ownedGeos: THREE.BufferGeometry[] = [];
  private ownedMats: THREE.Material[] = [];
  private ownedTexs: THREE.Texture[] = [];
  private signMats: THREE.MeshStandardMaterial[] = [];
  private disposed = false;
  private others: OtherBoats | null;

  /** Lets you see the boat under a roof, for a small picture from above. Only in the simple style. */
  seeThrough(on: boolean) {
    if (this.style === 'real') return;
    this.canopyMat.opacity = on ? 0.16 : 1; this.canopyMat.depthWrite = !on; this.skylightMat.opacity = on ? 0.05 : 0.55; for (const s of this.signs) s.visible = !on;
  }
  /** `others`: the finer boats, if there are any to come. The plain ones lie there until then. */
  constructor(world: World, activeBoatId: BoatId = 'yacht', style: MarinaStyle = 'real', others: OtherBoats | null = null) {
    this.others = others;
    this._activeBoatId = boatById(activeBoatId).id;
    this.style = style;

    // Shared canopy & boat materials
    if (style === 'real') {
      this.canopyMat = dockMaterial(this.glow);
      if (next() && !light()) { this.yard = yardSet(this.canopyMat); this.ownedMats.push(...Object.values(this.yard)); }
      this.skylightMat = air(
        new THREE.MeshStandardMaterial({
          color: 0xdbeafe,
          roughness: 0.22,
          metalness: 0.08,
          transparent: true,
          opacity: 0.54,
          side: THREE.DoubleSide,
        }),
        'plain',
      );
      this.glassMat = air(
        new THREE.MeshStandardMaterial({ color: 0x101822, roughness: 0.14, metalness: 0.45, side: THREE.DoubleSide }),
        'plain',
      );
      this.deckMat = air(
        new THREE.MeshStandardMaterial({ color: 0xb89362, roughness: 0.72, metalness: 0.02, side: THREE.DoubleSide }),
        'plain',
      );
    } else {
      this.canopyMat = clay({ vertexColors: true, transparent: true });
      this.skylightMat = new THREE.MeshLambertMaterial({
        color: 0xbfdbfe,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      });
      this.glassMat = clay({ color: 0x22272d });
      this.deckMat = clay({ color: 0xb9aa94 });
    }
    this.ownedMats.push(this.canopyMat, this.skylightMat, this.glassMat, this.deckMat);

    // Build 4 lightweight shared fleet boat templates once (reused across all marinas)
    const wantContact = style === 'simple' && typeof document !== 'undefined';
    for (const spec of BOATS) {
      const bodyMat =
        style === 'real'
          ? air(
              new THREE.MeshStandardMaterial({
                color: spec.hullColor,
                roughness: 0.26,
                metalness: 0.12,
                side: THREE.DoubleSide,
              }),
              'plain',
            )
          : clay({ color: spec.hullColor });
      const accentMat =
        style === 'real'
          ? air(
              new THREE.MeshStandardMaterial({
                color: spec.accentColor,
                roughness: 0.34,
                metalness: 0.18,
                side: THREE.DoubleSide,
              }),
              'plain',
            )
          : clay({ color: spec.accentColor });
      this.ownedMats.push(bodyMat, accentMat);

      const baseGroup = ownBoat(bodyMat, this.glassMat, this.deckMat, wantContact, spec.id);
      const accentGeo = buildBoatAccentGeometry(spec);
      this.ownedGeos.push(accentGeo);
      baseGroup.traverse((o) => {
        if (o instanceof THREE.Mesh && !o.userData.shared) this.ownedGeos.push(o.geometry);
      });
      this.templates.set(spec.id, { spec, bodyMat, accentMat, baseGroup, accentGeo });
    }

    // Build covered boatyard garage + non-active fleet showcase for every full-service marina
    for (const st of stations(world)) {
      if (!st.marina) continue;
      const b0 = st.berths[0];
      if (!b0) continue;

      const outSign = berthOutSign(b0);
      const pierH = pierHeightAt(world, b0);
      const entryGroup = new THREE.Group();
      const canopyGroup = new THREE.Group();
      canopyGroup.position.set(b0.x, 0, -b0.y);
      canopyGroup.rotation.y = -b0.h;

      // 1. Main steel-truss garage & corrugated roof mesh
      const lamps: Lamp[] = [];
      const parts = buildCanopyMain(outSign, pierH, lamps, b0, this.yard ? new Yard(this.yard) : new Fused(), this.yard ? fittings(world, st, outSign) : []);
      for (const mainMesh of parts instanceof Yard ? parts.meshes() : [new THREE.Mesh(parts.geometry(), this.canopyMat)]) {
        this.ownedGeos.push(mainMesh.geometry);
        mainMesh.castShadow = style === 'real';
        mainMesh.receiveShadow = style === 'real';
        canopyGroup.add(mainMesh);
      }

      // 2. Translucent skylight ridge strip mesh
      const skyGeo = buildSkylightGeometry(outSign);
      this.ownedGeos.push(skyGeo);
      const skyMesh = new THREE.Mesh(skyGeo, this.skylightMat);
      canopyGroup.add(skyMesh);

      // 3. Crisp "MARINA" sign board mesh (waterfront fascia + both gables merged into 1 mesh)
      const signTex = createMarinaSignTexture(st.name);
      if (signTex) this.ownedTexs.push(signTex);
      const signGeo = buildSignGeometry(outSign);
      this.ownedGeos.push(signGeo);
      let signMat: THREE.Material;
      if (style === 'real') {
        const sm = air(
          new THREE.MeshStandardMaterial({
            color: signTex ? 0xffffff : 0x1e293b,
            map: signTex,
            emissive: new THREE.Color(signTex ? 0xdbeafe : 0x60a5fa),
            emissiveMap: signTex,
            emissiveIntensity: 0.16,
            roughness: 0.42,
            metalness: 0.1,
          }),
          'plain',
        );
        this.signMats.push(sm);
        signMat = sm;
      } else {
        signMat = new THREE.MeshBasicMaterial({
          color: signTex ? 0xffffff : 0x1e293b,
          map: signTex,
        });
      }
      this.ownedMats.push(signMat);
      const signMesh = new THREE.Mesh(signGeo, signMat);
      canopyGroup.add(signMesh); this.signs.push(signMesh);

      entryGroup.add(canopyGroup);
      const lights: THREE.Object3D[] = [];

      // 4. Optional subtle dusk/night work-light halos in Reality View (Points, 0 extra Mesh draw calls)
      if (style === 'real' && lamps.length) {
        const hPts = halos(lamps);
        this.ownedGeos.push(hPts.geometry);
        entryGroup.add(hPts);
        lights.push(hPts);
      }

      // Docked non-active fleet boats in the marina's other berths (shared single source of truth with sim)
      const slots = marinaFleetSlots(world, st);
      const fleetGroup = new THREE.Group();
      const boats = new Map<BoatId, DockedFleetBoat>();

      let nextSlot = 0;
      for (const spec of BOATS) {
        const tpl = this.templates.get(spec.id)!;
        const boatGroup = instantiateBoat(tpl);
        const isActive = spec.id === this._activeBoatId;
        const slotIdx = isActive ? -1 : nextSlot++;
        const entry: DockedFleetBoat = {
          spec,
          group: boatGroup,
          slotIndex: slotIdx,
          x: b0.x,
          y: b0.y,
          h: b0.h,
        };
        if (slotIdx >= 0 && slotIdx < slots.length) {
          this.placeBoatInSlot(entry, slots[slotIdx]);
          boatGroup.visible = true;
        } else {
          boatGroup.visible = false;
        }
        boats.set(spec.id, entry);
        fleetGroup.add(boatGroup);
      }

      entryGroup.add(fleetGroup);
      this.group.add(entryGroup);

      this.marinas.push({
        station: st,
        berth: b0,
        headroom: TRUSS_BOTTOM_Y,
        outSign,
        group: entryGroup,
        canopyGroup,
        lights,
        fleetGroup,
        slots,
        boats,
      });
    }
  }

  get activeBoatId(): BoatId {
    return this._activeBoatId;
  }

  private placeBoatInSlot(boat: DockedFleetBoat, slot: FleetSlot) {
    // Give wider vessels (e.g. Twinfin 44 at 5.2 m beam) extra outward fender clearance so they never clip the pier.
    const extraOut = Math.max(0, (boat.spec.beam - 4.0) * 0.5) + 0.15;
    boat.x = slot.x + slot.ox * extraOut;
    boat.y = slot.y + slot.oy * extraOut;
    boat.h = slot.h;
    boat.group.position.set(boat.x, 0.03, -boat.y);
    boat.group.rotation.set(0, -boat.h, 0, 'YXZ');
  }

  /** Updates which 3 fleet boats are visibly moored outside every marina whenever the player switches boats. */
  setActiveBoat(id: BoatId) {
    const nextId = boatById(id).id;
    if (nextId === this._activeBoatId) return;
    this._activeBoatId = nextId;

    // Keep exact canonical slot ordering matching `marinaFleetBoats()` in `stations.ts` so 3D hulls & sim collision never diverge.
    for (const m of this.marinas) {
      let idx = 0;
      for (const spec of BOATS) {
        const b = m.boats.get(spec.id);
        if (!b) continue;
        if (spec.id === nextId) {
          b.slotIndex = -1;
          b.group.visible = false;
        } else if (idx < m.slots.length) {
          b.slotIndex = idx;
          this.placeBoatInSlot(b, m.slots[idx]);
          b.group.visible = true;
          idx++;
        } else {
          b.slotIndex = -1;
          b.group.visible = false;
        }
      }
    }
  }

  /** Puts the finer boat, seen from `d` metres away, in the place of the plain one. */
  private refine(b: DockedFleetBoat, slot: FleetSlot, d: number) {
    const side = -slot.ox * Math.cos(slot.h) + slot.oy * Math.sin(slot.h) > 0 ? 1 : -1; // the pier's
    if (!b.fine) {
      b.fine = this.others!.make(b.spec.id, b.spec.hullColor, { side }); if (!b.fine) return;
      b.group.clear(); b.group.add(b.fine.group);
    }
    b.fine.moor(side); b.fine.show(d);
  }

  /** Returns the currently visible docked fleet boat IDs at the named marina. */
  visibleBoatsAt(stationName: string): BoatId[] {
    const m = this.marinas.find((e) => e.station.name === stationName);
    if (!m) return [];
    const out: BoatId[] = [];
    for (const [id, b] of m.boats) {
      if (b.group.visible) out.push(id);
    }
    return out;
  }

  /** Leaves out the canopy at this spot, to see a boat under it from all round. Without a spot, every canopy goes back up. */
  open(x?: number, y?: number) {
    for (const m of this.marinas) {
      const off = x !== undefined && Math.hypot(m.berth.x - x, m.berth.y - y!) < 45;
      m.canopyGroup.visible = !off;
      for (const o of m.lights) o.visible = !off;
    }
  }
  /** The boats on show at marinas near this spot. */
  nearby(x: number, y: number, far: number): DockedFleetBoat[] {
    return this.marinas.flatMap((m) => (Math.hypot(m.berth.x - x, m.berth.y - y) < far ? [...m.boats.values()] : []));
  }

  /** Updates distance culling (> 1800 m), warm dusk/night work lights, and wave bobbing (< 600 m). */
  update(t: number, px: number, py: number, sea: number, night: number) {
    if (this.disposed) return;

    // Warm under-canopy work lights & sign glow at dusk/night
    if (this.style === 'real') {
      this.glow[S.warm].set(1.0, 0.74, 0.40).multiplyScalar(0.10 + night * 1.9);
      const signEmissive = 0.14 + night * 0.56;
      for (let i = 0; i < this.signMats.length; i++) {
        this.signMats[i].emissiveIntensity = signEmissive;
      }
    }

    let anyVisible = false;
    for (let i = 0; i < this.marinas.length; i++) {
      const m = this.marinas[i];
      const dx = m.berth.x - px;
      const dy = m.berth.y - py;
      const dSq = dx * dx + dy * dy;
      const vis = dSq <= MARINA_CULL_DIST * MARINA_CULL_DIST;
      m.group.visible = vis;
      if (!vis) continue;
      anyVisible = true;
      if (this.others?.ready) for (const b of m.boats.values()) if (b.group.visible && b.slotIndex >= 0) this.refine(b, m.slots[b.slotIndex], Math.hypot(b.x - px, b.y - py));

      // Gently animate docked fleet boats bobbing & rolling only when player is within 600 m
      if (dSq <= FLEET_BOB_DIST * FLEET_BOB_DIST) {
        const damp = 0.72;
        for (const b of m.boats.values()) {
          if (!b.group.visible || b.slotIndex < 0) continue;
          const slot = m.slots[b.slotIndex];
          const sEff = sea * slot.shelter;
          const sh = Math.sin(b.h);
          const ch = Math.cos(b.h);
          const halfL = Math.max(2.0, b.spec.length * 0.32);
          const halfB = Math.max(1.5, b.spec.beam * 0.45);
          const z0 = waveHeight(b.x, b.y, t, sEff);
          const zF = waveHeight(b.x + sh * halfL, b.y + ch * halfL, t, sEff);
          const zS = waveHeight(b.x + ch * halfB, b.y - sh * halfB, t, sEff);

          b.group.position.y = z0 * damp + 0.03;
          b.group.rotation.set(
            ((zF - z0) / halfL) * damp,
            -b.h,
            ((z0 - zS) / halfB) * damp + Math.sin(t * 0.85 + slot.phase) * 0.015,
            'YXZ',
          );
        }
      }
    }
    this.group.visible = anyVisible;
  }

  /** Releases all geometries, materials, and canvas textures cleanly. */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMats) m.dispose();
    for (const tex of this.ownedTexs) tex.dispose();
    this.ownedGeos.length = 0;
    this.ownedMats.length = 0;
    this.ownedTexs.length = 0;
    this.signMats.length = 0;
    this.templates.clear();
    this.marinas.length = 0;
    this.group.clear();
  }
}
