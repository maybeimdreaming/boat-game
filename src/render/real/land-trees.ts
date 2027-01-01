// Climate-aware planting palettes, species distribution, and boulevard avenue trees (N-04e, active behind ?look=next).
import type * as THREE from 'three';
import { PLACES } from '../../places.ts';
import { grow, palm } from './treekit.ts';
import type { Fine } from './treekit.ts';

export type ClimateId = 'pacific' | 'tropical' | 'freshwater' | 'estuary';
export type BoulevardKind = 'palm' | 'broadleaf' | 'cypress' | 'maple';
export type SpeciesIndex = 0 | 1 | 2 | 3;

export interface ClimatePlanting {
  readonly id: ClimateId;
  /** True only for warm subtropical/tropical coasts (Flamingo Coast). */
  readonly warm: boolean;
  /** Tree form planted in waterfront boulevard medians and promenades. */
  readonly boulevardKind: BoulevardKind;
  /** Linear RGB foliage tint multiplier for boulevard/avenue median trees. */
  readonly boulevardTint: readonly [number, number, number];
  /**
   * Four species definitions `[h0, h1, wide, hue, sat, lit]` matching `land.ts`:
   * - cool (`warm === false`): 0 cypress/oak, 1 redwood/tall specimen, 2 broadleaf/maple/plane, 3 pine
   * - warm (`warm === true`):  0 royal palm, 1 banyan, 2 sea grape, 3 mangrove
   */
  readonly sizes: readonly (readonly [number, number, number, number, number, number])[];
  /** Climate-specific species selector replacing the generic inline ternary in `land.ts`. */
  readonly pickSpecies: (coverCode: number, height: number, groveNoise: number, rand: () => number) => SpeciesIndex;
  /** Linear RGB endpoints for ferns and understory bushes in `undergrowth.ts`. */
  readonly undergrowthTint: {
    fernA: [number, number, number];
    fernB: [number, number, number];
    bushA: [number, number, number];
    bushB: [number, number, number];
  };
}

/** Four regional planting profiles matching the four game climates. */
export const CLIMATE_PLANTINGS: Readonly<Record<ClimateId, ClimatePlanting>> = {
  // Foghorn Bay: towering deep emerald-pine coastal redwoods, wind-shorn Monterey cypress, and misty coastal greens.
  pacific: {
    id: 'pacific',
    warm: false,
    boulevardKind: 'cypress',
    boulevardTint: [0.044, 0.078, 0.038],
    sizes: [
      [7, 8, 1.12, 0.285, 0.27, 0.068],     // 0: Monterey cypress
      [15, 19, 0.94, 0.295, 0.32, 0.060],   // 1: Coastal redwood
      [5.5, 6.5, 1.06, 0.255, 0.30, 0.078], // 2: Coastal live oak / broadleaf
      [10.5, 13.5, 0.95, 0.305, 0.29, 0.062], // 3: Monterey pine
    ],
    pickSpecies(coverCode, height, groveNoise, rand) {
      if (coverCode === 1 || coverCode === 5) {
        const u = rand();
        return u < 0.74 ? 2 : u < 0.94 ? 0 : 3;
      }
      if (coverCode === 6) {
        if (groveNoise > 0.55) return 1;
        if (height < 20 && groveNoise < -0.1) return 0;
        return groveNoise > -0.25 ? 3 : 2;
      }
      if (height < 16) {
        if (groveNoise < 0.15) return 0;
        return groveNoise < 0.85 ? 3 : 2;
      }
      if (groveNoise > 0.55 || (height > 32 && groveNoise > 0.15)) return 1;
      if (groveNoise > -0.25) return 3;
      return groveNoise > -0.95 ? 0 : 2;
    },
    undergrowthTint: {
      fernA: [0.042, 0.086, 0.028],
      fernB: [0.078, 0.120, 0.040],
      bushA: [0.054, 0.082, 0.032],
      bushB: [0.116, 0.124, 0.058],
    },
  },

  // Flamingo Coast: tall royal palms, wide shady banyans, sea grapes, and coastal mangroves in rich subtropical greens.
  tropical: {
    id: 'tropical',
    warm: true,
    boulevardKind: 'palm',
    boulevardTint: [0.055, 0.084, 0.024],
    sizes: [
      [8.5, 9.5, 0.96, 0.232, 0.44, 0.064], // 0: Royal palm
      [9.5, 8.5, 1.38, 0.272, 0.38, 0.062], // 1: Spreading banyan
      [5, 5.5, 1.16, 0.252, 0.40, 0.074],   // 2: Sea grape
      [4, 4.5, 1.52, 0.290, 0.42, 0.056],   // 3: Coastal mangrove
    ],
    pickSpecies(coverCode, height, groveNoise, rand) {
      if (coverCode === 2) {
        if (height < 1.8 || rand() < 0.34) return 3;
        return groveNoise > 0.85 ? 1 : 2;
      }
      if (coverCode === 3) return rand() < 0.48 ? 0 : 2;
      if (coverCode === 6) {
        if (groveNoise > 0.35) return 1;
        return rand() < 0.52 ? 0 : 2;
      }
      if (coverCode === 4 && height < 1.5) return 3;
      const u = rand();
      return u < 0.64 ? 0 : u < 0.90 ? 2 : 1;
    },
    undergrowthTint: {
      fernA: [0.048, 0.106, 0.022],
      fernB: [0.096, 0.145, 0.032],
      bushA: [0.056, 0.098, 0.024],
      bushB: [0.132, 0.148, 0.046],
    },
  },

  // The Great Leaks: crisp northern pines and spruces mixed with early-autumn amber/russet/olive-gold maples and oaks.
  freshwater: {
    id: 'freshwater',
    warm: false,
    boulevardKind: 'maple',
    boulevardTint: [0.105, 0.076, 0.032],
    sizes: [
      [6.5, 7.5, 1.08, 0.145, 0.34, 0.076], // 0: Lakeside oak / olive-gold canopy
      [12, 14, 0.92, 0.330, 0.30, 0.058],   // 1: Tall northern spruce
      [6, 7.5, 1.12, 0.095, 0.42, 0.082],   // 2: Lakeside sugar maple (early-autumn amber/russet)
      [10, 12, 0.96, 0.315, 0.29, 0.062],   // 3: Northern white/jack pine
    ],
    pickSpecies(coverCode, height, groveNoise, rand) {
      if (coverCode === 1 || coverCode === 5) {
        const u = rand();
        return u < 0.64 ? 2 : u < 0.88 ? 0 : 3;
      }
      if (coverCode === 6) {
        if (groveNoise > 0.6) return 3;
        if (groveNoise > 0.15) return 0;
        return groveNoise > -0.55 ? 2 : 1;
      }
      if ((coverCode === 3 || coverCode === 4) && height < 8) {
        const u = rand();
        return u < 0.45 ? 2 : u < 0.78 ? 3 : 0;
      }
      if (height > 18 && groveNoise > 0.45) return 1;
      if (groveNoise > 0.1) return 3;
      return groveNoise > -0.55 ? 2 : 0;
    },
    undergrowthTint: {
      fernA: [0.058, 0.086, 0.024],
      fernB: [0.112, 0.116, 0.034],
      bushA: [0.074, 0.078, 0.028],
      bushB: [0.148, 0.108, 0.042],
    },
  },

  // Empire Harbor: stately Atlantic urban park oaks, elms, and London planes plus hardy coastal pines — zero palms.
  estuary: {
    id: 'estuary',
    warm: false,
    boulevardKind: 'broadleaf',
    boulevardTint: [0.056, 0.092, 0.034],
    sizes: [
      [8.5, 9.5, 1.16, 0.258, 0.32, 0.076], // 0: Spreading park oak / elm
      [11.5, 13, 0.98, 0.280, 0.28, 0.068], // 1: Tall park tulip poplar / spire specimen
      [7, 8.5, 1.14, 0.242, 0.34, 0.084],   // 2: London plane / urban avenue broadleaf
      [9, 11, 0.96, 0.298, 0.26, 0.064],    // 3: Hardy Atlantic coastal pine
    ],
    pickSpecies(coverCode, height, groveNoise, rand) {
      if (coverCode === 1 || coverCode === 5) {
        return rand() < 0.82 ? 2 : 0;
      }
      if (coverCode === 6) {
        if (groveNoise > 1.05) return 1;
        if (groveNoise < -1.05) return 3;
        return groveNoise > -0.15 ? 2 : 0;
      }
      if (coverCode === 3 || coverCode === 4) {
        if (height < 10 && groveNoise > 0.45) return 3;
        return rand() < 0.62 ? 2 : 0;
      }
      if (height > 26 && groveNoise > 0.65) return 3;
      if (groveNoise > 0.85) return 1;
      return groveNoise > -0.2 ? 2 : 0;
    },
    undergrowthTint: {
      fernA: [0.046, 0.092, 0.026],
      fernB: [0.086, 0.128, 0.038],
      bushA: [0.052, 0.088, 0.030],
      bushB: [0.112, 0.130, 0.052],
    },
  },
};

function isClimateId(v: string | undefined): v is ClimateId {
  return v === 'pacific' || v === 'tropical' || v === 'freshwater' || v === 'estuary';
}

/** Resolves a place's climate planting profile from `placeId` (`places.json`), falling back to `look`. */
export function climateForPlace(placeId?: string, look?: string): ClimatePlanting {
  if (placeId) {
    if (isClimateId(placeId)) return CLIMATE_PLANTINGS[placeId];
    const info = PLACES.find((p) => p.id === placeId);
    if (isClimateId(info?.water)) return CLIMATE_PLANTINGS[info.water];
    if (placeId === 'flamingo') return CLIMATE_PLANTINGS.tropical;
    if (placeId === 'great-leaks') return CLIMATE_PLANTINGS.freshwater;
    if (placeId === 'empire-harbor') return CLIMATE_PLANTINGS.estuary;
    if (placeId === 'foghorn' || placeId === 'test-cove') return CLIMATE_PLANTINGS.pacific;
  }
  return look === 'tropic' ? CLIMATE_PLANTINGS.tropical : CLIMATE_PLANTINGS.pacific;
}

/**
 * Builds a single unit-height boulevard/median tree geometry matching `climate.boulevardKind`
 * with the exact `position`, `normal`, `uv`, and `aL` attributes expected by `leafyMaterial()`.
 */
export function boulevardTreeGeometry(climate: ClimatePlanting, low: boolean): THREE.BufferGeometry {
  const fine: Fine = low ? 0 : 1;
  let g: THREE.BufferGeometry;
  if (climate.boulevardKind === 'palm') {
    g = palm(fine);
  } else {
    const cool = grow(false, fine);
    const keep = climate.boulevardKind === 'cypress' ? 0 : 2;
    g = cool[keep];
    cool.forEach((part, idx) => {
      if (idx !== keep) part.dispose();
    });
    if (climate.boulevardKind === 'cypress') g.scale(0.84, 0.95, 0.84);
    else if (climate.boulevardKind === 'maple') g.scale(0.88, 0.92, 0.88);
    else g.scale(0.85, 0.90, 0.85);
  }
  g.computeBoundingSphere();
  return g;
}
