// Cinematic regional colour grading (F-01a, F-01b) and smooth eye adaptation (F-01c), active behind ?look=next.
// Applied inside Post.out with zero extra render passes or texture allocations.
// The shadow colour (F-01d) multiplies. It used to be added to linear light, where 0.012 is already 28 of 255 on screen, so every
// dark thing in every place came out navy. Multiplied, black stays black, red paint stays red, and only greys lean.
import * as THREE from 'three';

export interface GradePreset {
  id: 'foghorn' | 'flamingo' | 'great-leaks' | 'empire-harbor';
  /** What the shadows lean to: multiplies dark colours, and leaves their brightness alone. 1, 1, 1 is no lean. */
  shade: readonly [number, number, number];
  /** Highlight colour multiplier (white-balance & atmosphere character). */
  gain: readonly [number, number, number];
  /** Base saturation target (replaces flat 1.16 when ?look=next is enabled). */
  sat: number;
  /** Filmic S-curve contrast strength. */
  contrast: number;
}

/** Four signature cinema colour grades tailored to each place's atmosphere and palette. */
export const GRADE_PRESETS: Record<GradePreset['id'], GradePreset> = {
  // Foghorn Bay: cool Pacific slate-teal shadow depth, subtle warm coastal sunlight.
  foghorn: {
    id: 'foghorn',
    shade: [0.95, 1.01, 1.06],
    gain: [1.03, 1.01, 0.98],
    sat: 1.18,
    contrast: 0.21,
  },
  // Flamingo Coast: sun-drenched tropical warmth, airy aqua shadows, crisp ivory highlights.
  flamingo: {
    id: 'flamingo',
    shade: [0.98, 1.03, 1.02],
    gain: [1.05, 1.02, 0.97],
    sat: 1.24,
    contrast: 0.19,
  },
  // The Great Leaks: crisp inland clarity, clean sapphire shadows, neutral sunlit highlights.
  'great-leaks': {
    id: 'great-leaks',
    shade: [0.96, 1.00, 1.07],
    gain: [1.01, 1.02, 1.03],
    sat: 1.19,
    contrast: 0.20,
  },
  // Empire Harbor: moody cinema slate shadows, warm amber urban highlights, steel-blue depth.
  'empire-harbor': {
    id: 'empire-harbor',
    shade: [0.97, 0.99, 1.08],
    gain: [1.04, 1.00, 0.96],
    sat: 1.15,
    contrast: 0.24,
  },
};

export interface GradeState {
  shade: [number, number, number];
  gain: [number, number, number];
  sat: number;
  contrast: number;
}

/** Shared uniforms read by Post.out when ?look=next is enabled. */
export const uGrade = {
  uGradeShade: { value: new THREE.Vector3(1, 1, 1) },
  uGradeGain: { value: new THREE.Vector3(1, 1, 1) },
  uGradeCon: { value: 0.14 },
};

/**
 * Computes the regional filmic colour grade modulated cleanly by sun altitude (golden hour / night)
 * and weather (`murk` and `rain` shift toward moody storm teal-slate and richer contrast).
 */
export function gradeFor(
  placeId: string | undefined,
  sunAltDeg: number,
  murk: number,
  rain: number,
): GradeState {
  const key = (placeId && placeId in GRADE_PRESETS ? placeId : 'foghorn') as GradePreset['id'];
  const p = GRADE_PRESETS[key];
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  // Golden hour peaks softly around sun altitude -2..+14 deg
  const golden = clamp01(1 - Math.abs(sunAltDeg - 5) / 13) * (1 - clamp01(murk * 0.85));
  const night = clamp01((2 - sunAltDeg) / 9);
  const storm = clamp01(Math.max(rain * 0.95, murk * 0.55));

  const shade: [number, number, number] = [
    p.shade[0] - 0.03 * storm - 0.02 * night + 0.03 * golden,
    p.shade[1] - 0.01 * night + 0.005 * golden,
    p.shade[2] + 0.03 * storm + 0.03 * night - 0.03 * golden,
  ];
  const gain: [number, number, number] = [
    p.gain[0] + 0.045 * golden - 0.055 * storm - 0.02 * night,
    p.gain[1] + 0.012 * golden - 0.025 * storm - 0.01 * night,
    p.gain[2] - 0.045 * golden + 0.035 * storm + 0.03 * night,
  ];
  const sat = p.sat + 0.05 * golden - 0.14 * storm - 0.04 * night;
  const contrast = p.contrast + 0.04 * golden + 0.06 * storm - 0.02 * night;
  return { shade, gain, sat, contrast };
}

/** The grade in the last pass. `c` is linear light after the film curve, 0 to 1. `gradePixel` below is the same sum: change both. */
export const GRADE_GLSL = `uniform vec3 uGradeShade, uGradeGain; uniform float uGradeCon;
      vec3 grade(vec3 c, float sat) { const vec3 W = vec3(0.2126, 0.7152, 0.0722); c = min(c * uGradeGain, 1.0);
        float d = 1.0 - sqrt(dot(c, W)); c *= mix(vec3(1.0), uGradeShade / dot(uGradeShade, W), d * d);
        c = clamp(mix(vec3(dot(c, W)), c, sat), 0.0, 1.0); return mix(c, c * c * (3.0 - 2.0 * c), uGradeCon); }`;

/** What `GRADE_GLSL` does to one colour, for the tests. */
export function gradePixel(rgb: readonly [number, number, number], g: GradeState): [number, number, number] {
  const W = [0.2126, 0.7152, 0.0722], lum = (v: readonly number[]) => v[0] * W[0] + v[1] * W[1] + v[2] * W[2];
  let c = rgb.map((v, i) => Math.min(v * g.gain[i], 1));
  const d = (1 - Math.sqrt(lum(c))) ** 2, n = lum(g.shade);
  c = c.map((v, i) => v * (1 + (g.shade[i] / n - 1) * d));
  const l = lum(c);
  return c.map((v) => Math.max(0, Math.min(1, l + (v - l) * g.sat))).map((v) => v + (v * v * (3 - 2 * v) - v) * g.contrast) as [number, number, number];
}

/** Applies the computed regional colour grade to shared Post.out uniforms. */
export function applyGrade(g: GradeState) {
  uGrade.uGradeShade.value.set(g.shade[0], g.shade[1], g.shade[2]);
  uGrade.uGradeGain.value.set(g.gain[0], g.gain[1], g.gain[2]);
  uGrade.uGradeCon.value = g.contrast;
}

/**
 * Smooth temporal eye-adaptation multiplier (F-01c) between bright sun glare, overcast squalls,
 * shaded marina canopies, and night harbor lights — bounded cleanly so it never pumps while turning.
 */
export class EyeAdapt {
  value = 1.0;

  /**
   * Advances eye adaptation smoothly over `dt` seconds.
   * - `sunAltDeg`: sun elevation in degrees.
   * - `sunGlare`: dot(cameraForward, sunDir) clamped to 0..1 (looking into bright sun stops exposure down gently).
   * - `murk`: overcast cloud cover 0..1.
   * - `rain`: rainfall intensity 0..1.
   * - `shaded`: 0..1 when under a marina canopy or dense shoreline shade.
   */
  update(
    dt: number,
    sunAltDeg: number,
    sunGlare: number,
    murk: number,
    rain: number,
    shaded = 0,
    instant = false,
  ): number {
    const day = Math.max(0, Math.min(1, (sunAltDeg + 2) / 14));
    // Looking toward low bright sun stops down softly; shaded marinas or dark rain storms open up slightly
    const glareStop = Math.pow(Math.max(0, Math.min(1, sunGlare)), 2.2) * day * (1 - murk * 0.75) * 0.13;
    const shadeOpen = Math.max(0, Math.min(1, shaded)) * 0.08;
    const stormBalance = Math.max(0, Math.min(1, rain)) * 0.04;
    const target = Math.max(0.84, Math.min(1.16, 1.0 - glareStop + shadeOpen - stormBalance));
    if (instant || dt <= 0) {
      this.value = target;
      return this.value;
    }
    // Faster adaptation to bright glare, gentler recovery back into shade (prevents pumping)
    const tau = target < this.value ? 0.85 : 2.1;
    this.value += (target - this.value) * (1 - Math.exp(-Math.min(dt, 0.25) / tau));
    return this.value;
  }
}
