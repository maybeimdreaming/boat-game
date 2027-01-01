// Lush sun-dappled redwood forest floor shader upgrade (active behind ?look=next).
// Zero extra draw calls and zero extra texture samplers: reuses `uNoise` already bound in `earth.ts`
// to layer redwood needle litter, rich dark humus, organic emerald moss blotches, scattered fallen
// twigs/bark flecks, micro-bump (`eBump`), and warm morning/afternoon dappled canopy sunlight pools.

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Smooth deterministic 2D value noise in [0, 1] for pure-TS forest floor evaluation. */
function valueNoise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const h = (px: number, py: number): number => {
    const s = Math.sin(px * 127.1 + py * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const a = h(ix, iy);
  const b = h(ix + 1, iy);
  const c = h(ix, iy + 1);
  const d = h(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/**
 * Pure TypeScript reference model for dappled canopy sunlight pools on the forest floor.
 * - `x`, `y`: world ground coordinates in metres.
 * - `sunAlt`: sine of sun elevation (`uSun.y` in `[-1, 1]`; `<= 0.04` is night/below horizon,
 *   `0.20..0.75` is morning/afternoon sun).
 * Returns a sunlight pool intensity in `[0, 1]` (`0` = deep cool canopy shade or night,
 * `1` = warm sunlit forest clearing pool).
 */
export function forestDapple(x: number, y: number, sunAlt: number): number {
  const sunAmt = smoothstep(0.04, 0.24, sunAlt);
  if (sunAmt <= 0) return 0;
  // Project canopy crown & bough openings along sun slant onto the ground plane.
  const slant = 1 / Math.max(sunAlt, 0.22);
  const sx = x + slant * 8.5;
  const sy = y + slant * 5.2;
  const gapCrown = valueNoise2(sx / 11.5 + 2.1, sy / 11.5 + 6.3);
  const rx = 0.8 * (x + slant * 5.5) + 0.6 * (y + slant * 3.4);
  const ry = -0.6 * (x + slant * 5.5) + 0.8 * (y + slant * 3.4);
  const gapBough = valueNoise2(rx / 4.1 + 7.3, ry / 4.1 + 1.4);
  const pool = smoothstep(0.46, 0.72, gapCrown * 0.58 + gapBough * 0.42);
  return clamp01(pool * sunAmt);
}

/**
 * Fragment shader block injected into `earth.ts` inside `EARTH_BODY` right before wet darkening
 * (`col *= mix(vec3(1.0), vec3(0.42, 0.45, 0.42), gWet); diffuseColor.rgb = max(col, 0.0);`).
 * Reuses ONLY existing `uNoise` and already-declared `earth.ts` / `SKY_GLSL` variables:
 * `wood`, `gd`, `dry`, `gWet`, `gp`, `slope`, `n1`, `n2`, `n4`, `rag`, `col`, `eBump`, `eRough`,
 * `uNoise`, `uSun`, `uSunC`, `uNight`, `uLook`.
 */
export const FOREST_FLOOR_GLSL = /* glsl */ `
      if (wood > 0.15 && gd < 220.0) {
        float ffDist = 1.0 - smoothstep(115.0, 220.0, gd);
        float ffClose = 1.0 - smoothstep(18.0, 75.0, gd);
        float ffMask = smoothstep(0.15, 0.65, wood) * dry * (1.0 - gWet) * ffDist;
        if (ffMask > 0.005) {
          // Multi-scale organic sampling via existing uNoise (0 extra samplers, large non-repeating wavelengths).
          vec4 ffM = texture2D(uNoise, mat2(0.86, 0.51, -0.51, 0.86) * gp / 29.0 + vec2(0.17, 0.43));
          vec4 ffF = texture2D(uNoise, mat2(0.62, -0.78, 0.78, 0.62) * gp / 13.7 + vec2(0.53, 0.19));
          vec4 ffG = texture2D(uNoise, mat2(-0.74, 0.67, -0.67, -0.74) * gp / 5.9 + vec2(0.31, 0.77));

          // 1. Rich dark humus + layered cinnamon-russet redwood needle litter.
          vec3 ffHumus = vec3(0.036, 0.025, 0.017) * (0.72 + 0.56 * ffF.r);
          vec3 ffNeedle = mix(vec3(0.115, 0.056, 0.028), vec3(0.185, 0.095, 0.044), clamp(ffM.r * 0.45 + ffF.g * 0.35 + ffG.r * 0.20, 0.0, 1.0));
          float ffLitter = smoothstep(0.28, 0.76, ffM.g * 0.55 + n2 * 0.30 + ffF.r * 0.15);
          vec3 ffBase = mix(ffHumus, ffNeedle, ffLitter);

          // 2. Organic emerald moss blotches on damper gentle forest ground (smooth .r/.g channels only — avoids uNoise.b Voronoi cell grid).
          float ffMossField = n1 * 0.36 + ffM.r * 0.38 + ffF.g * 0.26 + (rag - 0.10) * 0.18;
          float ffMoss = smoothstep(0.49, 0.70, ffMossField) * (1.0 - smoothstep(0.16, 0.34, slope));
          vec3 ffMossCol = mix(vec3(0.032, 0.076, 0.022), vec3(0.092, 0.162, 0.038), smoothstep(0.24, 0.80, ffF.r * 0.58 + ffG.g * 0.42));
          ffMossCol = mix(ffMossCol, vec3(0.068, 0.134, 0.036) * (0.76 + 0.48 * ffG.g), uLook * 0.45);
          ffBase = mix(ffBase, ffMossCol, ffMoss * 0.88);

          // 3. Scattered fallen twigs and shredded redwood bark flecks up close (organic smooth noise only).
          float ffTwig = smoothstep(0.70, 0.88, ffG.g * 0.62 + ffF.r * 0.38) * smoothstep(0.45, 0.72, ffG.r) * (1.0 - ffMoss * 0.75) * ffClose;
          float ffBark = smoothstep(0.66, 0.85, ffF.g * 0.55 + ffG.r * 0.45) * (1.0 - ffMoss * 0.65) * ffClose;
          ffBase = mix(ffBase, vec3(0.22, 0.165, 0.115), ffTwig * 0.72);
          ffBase = mix(ffBase, vec3(0.135, 0.062, 0.034), ffBark * 0.48);

          col = mix(col, ffBase * (0.85 + 0.30 * n4), ffMask * 0.86);

          // 4. Micro-bump normal relief & damp humus vs dry needle vs velvety moss roughness.
          vec2 ffMicroN = (ffG.rg - 0.5) * 0.38 + (ffF.rg - 0.5) * 0.24;
          float ffRelief = (0.28 + 0.32 * ffClose) * ffMask;
          eBump += vec3(ffMicroN.x, 0.0, ffMicroN.y) * ffRelief * (1.0 - 0.35 * ffMoss) + vec3((ffM.r - 0.5) * 0.16, 0.0, (ffM.g - 0.5) * 0.16) * ffMask;
          eRough = mix(eRough, mix(mix(0.74, 0.94, ffLitter), 0.97, ffMoss), ffMask * 0.85);

          // 5. Dappled morning/afternoon canopy sunlight pools contrasting against deep cool shade.
          float ffSunAmt = smoothstep(0.04, 0.24, uSun.y) * (1.0 - uNight);
          if (ffSunAmt > 0.005) {
            vec2 ffShift = uSun.xz / max(uSun.y, 0.22);
            float ffGap1 = texture2D(uNoise, (gp + ffShift * 14.0) / 27.0 + vec2(0.21, 0.63)).r;
            float ffGap2 = texture2D(uNoise, mat2(0.8, 0.6, -0.6, 0.8) * (gp + ffShift * 9.0) / 14.3 + vec2(0.73, 0.14)).g;
            float ffPool = smoothstep(0.45, 0.72, ffGap1 * 0.58 + ffGap2 * 0.42);
            vec3 ffSunTint = uSunC / max(max(uSunC.r, max(uSunC.g, uSunC.b)), 0.01);
            vec3 ffDapple = mix(vec3(0.58, 0.64, 0.72), vec3(1.24, 1.16, 0.98) + ffSunTint * 0.58, ffPool);
            col *= mix(vec3(1.0), ffDapple, ffMask * ffSunAmt * 0.78);
          }
        }
      }`;
