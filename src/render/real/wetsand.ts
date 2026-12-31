// Wet sand and curling shore foam (W-04b, active behind ?look=next).
// Synchronised with CoastalSurf (W-04a) via shared swash phase uniforms so beaches dynamically
// soak to a dark mirror gloss as a wave runs up, then drain and lighten as it recedes.

/** Shared uniforms updated each frame from RealView and read by both earth.ts and surf.ts. */
export const uWetSand = {
  /** Simulation time driving shore swash sets. */
  uSwashT: { value: 0 },
  /** Current sea state multiplier (calm ~0.3, moderate ~1.0, heavy ~1.8). */
  uSwashSea: { value: 1 },
};

/** Updates shared swash uniforms once per frame (wraps time safely so long sessions never lose float precision). */
export function updateWetSand(t: number, sea: number) {
  uWetSand.uSwashT.value = t % 4096;
  uWetSand.uSwashSea.value = Math.max(0.15, Math.min(2.4, sea));
}

/**
 * Pure reference model for beach swash soaking & slow drying (used by unit tests to verify the
 * fast-soak / slow-dry envelope and foam edge placement).
 * - `height`: beach elevation above mean water in metres.
 * - `swashReach`: peak run-up height of the current sea state in metres (typically 0.3..0.85 m).
 * - `phase`: swash cycle phase in radians (0..2π).
 */
export function wetSandDryFactor(
  height: number,
  swashReach: number,
  phase: number,
): { swashEdge: number; wet: number; foam: number } {
  const reach = Math.max(0.15, swashReach);
  const s = Math.sin(phase);
  // Rapid run-up, gentler draw-down (asymmetric swash envelope).
  const runup = Math.pow(0.5 + 0.5 * s, 1.55);
  const swashEdge = reach * (0.18 + 0.82 * runup);
  // Wetness memory: instant soak below swashEdge, gradual drying up to peak reach as wave recedes.
  const receding = 0.5 - 0.5 * Math.cos(phase);
  const drainBoost = 0.35 + 0.65 * (1 - receding * 0.55);
  const soak = height <= swashEdge ? 1 : Math.max(0, 1 - (height - swashEdge) / 0.14);
  const memory = height <= reach ? Math.max(0, 1 - (height - swashEdge) / (reach * 0.72 + 0.12)) * drainBoost : 0;
  const wet = Math.max(0, Math.min(1, Math.max(soak, memory)));
  // Curling foam rim clusters along the instantaneous leading swash edge.
  const distEdge = Math.abs(height - swashEdge);
  const foam = distEdge < 0.11 ? (1 - distEdge / 0.11) * (0.45 + 0.55 * runup) : 0;
  return { swashEdge, wet, foam };
}

/** Uniform and working variable declarations injected into earth.ts when ?look=next is enabled. */
export const WETSAND_HEAD = /* glsl */ `
uniform float uSwashT, uSwashSea;
float wsSand, wsFoam;
`;

/**
 * Fragment body injected into earth.ts right before wet darkening (when ?look=next is enabled).
 * Computes animated swash wetting, mirror-gloss wet sand mask (`wsSand`), and curling lacy shore
 * foam lines (`wsFoam`) on gentle sandy beaches using existing `gp`, `hgt`, `gd`, `beach`, `shore`,
 * `n1`, `n2`, `n4`, `t1`, `rag`, and `uNoise` with zero extra texture samplers.
 */
export const WETSAND_BODY = /* glsl */ `
      wsSand = 0.0; wsFoam = 0.0;
      if (beach > 0.08 && hgt < 1.75 && gd < 420.0) {
        float wsFade = beach * (1.0 - smoothstep(140.0, 420.0, gd)) * smoothstep(-0.35, 0.02, hgt);
        float wsSea = clamp(uSwashSea, 0.2, 2.2);
        // Curved along-shore wave sets so swash surges organically instead of in straight stripes.
        float along = texture2D(uNoise, gp / 58.0 + vec2(0.13, 0.29)).r * 6.28318 + (n4 - 0.5) * 2.4;
        float phA = uSwashT * 0.78 - hgt * 2.8 + along;
        float phB = uSwashT * 0.49 - hgt * 1.9 + along * 0.65 + 1.9;
        float surgeA = pow(0.5 + 0.5 * sin(phA), 1.55);
        float surgeB = pow(0.5 + 0.5 * sin(phB), 1.85);
        float surge = max(surgeA, surgeB * 0.84);
        float maxReach = (0.28 + 0.32 * wsSea) * (0.82 + 0.36 * n1);
        float curEdge = maxReach * (0.14 + 0.86 * surge) + (t1.r - 0.5) * 0.12 + rag * 0.06;
        // Fast soak beneath the active swash edge, slow drainage behind the receding sheet.
        float soak = 1.0 - smoothstep(curEdge - 0.04, curEdge + 0.10, hgt);
        float receding = 0.5 - 0.5 * cos(phA);
        float dampZone = (1.0 - smoothstep(maxReach * 0.55, maxReach + 0.22, hgt)) * (0.58 + 0.42 * (1.0 - receding * 0.52));
        float wetMask = max(soak, dampZone) * wsFade;
        gWet = max(gWet, wetMask);
        wsSand = clamp(wetMask * smoothstep(1.35, 0.12, hgt), 0.0, 1.0);
        // Curling lacy foam line at the leading swash lip plus a faint fading high-water strand.
        float lace = smoothstep(0.32, 0.78, texture2D(uNoise, gp / 2.4 + vec2(uSwashT * 0.03, -uSwashT * 0.02)).g * 0.65 + n2 * 0.35);
        float lip = exp(-pow((hgt - curEdge) / 0.055, 2.0)) * (0.35 + 0.65 * surge) * (0.45 + 0.55 * lace);
        float strand = exp(-pow((hgt - maxReach * 0.94) / 0.048, 2.0)) * (0.28 + 0.45 * (1.0 - surge)) * lace * 0.55;
        wsFoam = clamp((lip * 0.82 + strand * 0.48) * wsFade * (1.0 - smoothstep(65.0, 210.0, gd)), 0.0, 0.90);
      }
`;
