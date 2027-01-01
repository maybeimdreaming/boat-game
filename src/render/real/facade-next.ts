// AAA architectural night skyscraper & facade shader upgrade (active behind ?look=next).
// Eliminates pitch-black #000 tower slabs at night via cool moonlight/skyline ambient bounce +
// warm street-level city-glow uplight, breaks up flat stark white grid windows with crisp mullions,
// Venetian blinds, vertical interior falloff, and a curated architectural palette, and adds warm
// glowing ground-floor lobby & storefront arcades along the bottom 0..5.5 m of tall towers.

export interface WindowPaneSample {
  /** Structural mullion/transom transmission (0 = opaque mullion bar, 1 = clear glass). */
  mullion: number;
  /** Venetian blind / curtain modulation (0.20..1.0; dimmed by slatted bands across upper pane). */
  blind: number;
  /** Interior vertical light falloff (bright ceiling light strip dimming toward lower sill). */
  verticalFalloff: number;
  /** Combined interior brightness modulation (mullion * blind * verticalFalloff * horizontal vignette). */
  intensity: number;
  /** Curated architectural interior colour [r, g, b] in linear-like sRGB-friendly ratios (never flat #FFF). */
  tint: [number, number, number];
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const fract = (v: number): number => v - Math.floor(v);
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const hash1 = (n: number): number => fract(Math.sin(n) * 43758.5453123);

/**
 * Pure TypeScript reference model matching `FACADE_NEXT_WINDOW_GLSL` for unit tests.
 * - `u`: normalized horizontal pane coordinate (`0` left edge .. `1` right edge).
 * - `v`: normalized vertical pane coordinate (`0` bottom sill .. `1` top lintel).
 * - `seed`: deterministic per-room/window seed.
 */
export function windowPanePattern(u: number, v: number, seed: number): WindowPaneSample {
  const pu = clamp01(u);
  const pv = clamp01(v);
  const s1 = hash1(seed * 127.1 + 311.7);
  const s2 = hash1(seed * 269.5 + 183.3);
  const s3 = hash1(seed * 419.2 + 71.9);

  // Mullion subdivisions: 2 or 3 vertical sub-panes + upper clerical transom bar.
  const cols = s3 > 0.45 ? 3 : 2;
  const vDist = Math.abs(fract(pu * cols + 0.5) - 0.5) / cols;
  const inInnerU = pu > 0.1 && pu < 0.9 ? 1 : 0;
  const vBar = (1 - smoothstep(0.014, 0.028, vDist)) * inInnerU;
  const transomY = 0.68 + (s1 > 0.5 ? 0.08 : 0);
  const hBar = 1 - smoothstep(0.018, 0.032, Math.abs(pv - transomY));
  const mullion = clamp01(1 - Math.max(vBar, hBar) * 0.86);

  // Venetian blind horizontal bands drawn partway down from the top lintel on ~62% of rooms.
  const hasBlind = s1 > 0.38 ? 1 : 0;
  const blindDrop = 0.24 + 0.54 * fract(s1 * 4.3);
  const blindBottom = 1 - blindDrop;
  const inBlind = hasBlind * smoothstep(blindBottom - 0.03, blindBottom + 0.02, pv);
  const slats = 10 + Math.floor(s3 * 6);
  const slatWave = 0.5 + 0.5 * Math.cos(pv * Math.PI * 2 * slats);
  const blindRaw = 1 - inBlind + inBlind * (0.24 + 0.34 * slatWave);
  const drape = hasBlind ? 1 : 1 - 0.38 * (1 - smoothstep(0.0, 0.14, Math.min(pu, 1 - pu)));
  const blind = clamp01(blindRaw * drape);

  // Warm-to-cool interior vertical light falloff: bright ceiling luminaire dimming toward sill.
  const ceilStrip = smoothstep(0.55, 0.9, pv) * smoothstep(1.0, 0.92, pv);
  const vertBase = 0.42 + 0.58 * smoothstep(0.0, 0.85, pv) + 0.28 * ceilStrip;
  const desk =
    s2 > 0.45
      ? (1 - smoothstep(0.14, 0.26, pv)) * smoothstep(0.15, 0.35, pu) * smoothstep(0.92, 0.72, pu)
      : 0;
  const verticalFalloff = clamp01((vertBase * (1 - 0.42 * desk)) / 1.28);
  const horizVig = 1 - 0.3 * Math.pow(pu * 2 - 1, 2);
  const intensity = clamp01(mullion * blind * verticalFalloff * horizVig);

  // Curated architectural palette: tungsten amber, soft ivory, cool daylight, golden hospitality, rare accent.
  const base: [number, number, number] =
    s2 < 0.34
      ? [1.0, 0.64, 0.3]
      : s2 < 0.68
        ? [0.98, 0.82, 0.58]
        : s2 < 0.88
          ? [0.76, 0.87, 0.98]
          : s2 < 0.95
            ? [1.0, 0.72, 0.36]
            : s3 < 0.5
              ? [0.52, 0.8, 0.92]
              : [0.96, 0.56, 0.42];
  // Subtle warm-to-cool shift vertically from lower wall bounce up to ceiling fixture.
  const topMix = smoothstep(0.2, 0.88, pv);
  const tint: [number, number, number] = [
    clamp01(base[0] * (1.06 + (0.96 - 1.06) * topMix)),
    clamp01(base[1] * (0.94 + (0.99 - 0.94) * topMix)),
    clamp01(base[2] * (0.82 + (1.05 - 0.82) * topMix)),
  ];

  return { mullion, blind, verticalFalloff, intensity, tint };
}

/**
 * Injected into `facade.ts` inside the wall (`roof <= 0.5`) `else` block right after `glow = ...;`.
 * Uses ONLY variables already in scope in both `low = true` and `low = false` builds, with zero
 * extra samplers and zero extra uniforms:
 * `H`, `id`, `tall`, `low_`, `pane`, `lit`, `glow`, `f`, `c`, `fw`, `lo`, `hi`, `near`, `pd`,
 * `fade`, `bx`, `bay`, `piers`, `k`, `wall`, `tone`, `vB`, `uNight`, `diffuseColor`, `h1`.
 */
export const FACADE_NEXT_WINDOW_GLSL = /* glsl */ `
        {
          // 1. Curated architectural window interiors: mullions, Venetian blinds, vertical light falloff, varied palette.
          vec2 fnSpan = max(hi - lo, vec2(0.05));
          vec2 fnUv = clamp((f - lo) / fnSpan, 0.0, 1.0);
          vec2 fnFw = fw / fnSpan;
          float fnDetail = clamp(1.4 - max(fnFw.x, fnFw.y) * 2.2, 0.0, 1.0) * exp(-pd / 460.0);
          float fnS1 = h1(c * 1.9 + floor(id * 613.0));
          float fnS2 = h1(c * 2.7 + floor(id * 419.0) + 17.3);
          float fnS3 = h1(c * 3.1 + floor(id * 271.0) + 5.1);
          float fnFloor = h1(vec2(c.y, floor(id * 197.0)));

          // Crisp vertical mullion subdivisions + clerical horizontal transom bar.
          float fnCols = fnS3 > 0.45 ? 3.0 : 2.0;
          float fnVDist = abs(fract(fnUv.x * fnCols + 0.5) - 0.5) / fnCols;
          float fnVBar = (1.0 - smoothstep(0.014, 0.014 + fnFw.x * 1.25, fnVDist)) * step(0.10, fnUv.x) * step(fnUv.x, 0.90);
          float fnTransY = 0.68 + 0.08 * step(0.5, k.x);
          float fnHBar = 1.0 - smoothstep(0.018, 0.018 + fnFw.y * 1.25, abs(fnUv.y - fnTransY));
          float fnMullion = 1.0 - clamp(max(fnVBar, fnHBar * (0.65 + 0.35 * tall)), 0.0, 1.0) * 0.86 * fnDetail;

          // Venetian blind horizontal bands pulled partway down from the top lintel.
          float fnHasBlind = step(0.38, fnS1);
          float fnBlindBot = 1.0 - (0.24 + 0.54 * fract(fnS1 * 4.3));
          float fnInBlind = fnHasBlind * smoothstep(fnBlindBot - 0.03, fnBlindBot + 0.02, fnUv.y);
          float fnSlats = 10.0 + floor(fnS3 * 6.0);
          float fnSlatWave = 0.5 + 0.5 * cos(fnUv.y * 6.28318 * fnSlats);
          float fnSlatVis = clamp(1.2 - fnFw.y * fnSlats * 1.8, 0.0, 1.0);
          float fnBlind = mix(1.0, mix(0.36, 0.22 + 0.34 * fnSlatWave, fnSlatVis), fnInBlind);
          float fnDrape = 1.0 - (1.0 - fnHasBlind) * 0.36 * (1.0 - smoothstep(0.0, 0.14, min(fnUv.x, 1.0 - fnUv.x))) * fnDetail;

          // Warm-to-cool interior vertical light falloff (bright ceiling light strip dimming toward sill).
          float fnCeil = smoothstep(0.55, 0.90, fnUv.y) * smoothstep(1.0, 0.92, fnUv.y);
          float fnVert = mix(0.42, 1.0, smoothstep(0.0, 0.85, fnUv.y)) + 0.28 * fnCeil;
          float fnDesk = step(0.45, fnS2) * (1.0 - smoothstep(0.14, 0.26, fnUv.y)) * smoothstep(0.15, 0.35, fnUv.x) * smoothstep(0.92, 0.72, fnUv.x);
          float fnDx = fnUv.x * 2.0 - 1.0;
          float fnHoriz = 1.0 - 0.30 * fnDx * fnDx;
          float fnPat = mix(0.76, fnMullion * fnBlind * fnDrape * fnVert * fnHoriz * (1.0 - 0.42 * fnDesk), clamp(fnDetail + 0.25 * fade, 0.0, 1.0));

          // Curated architectural interior colour palette (breaks up uniform stark white office grids).
          float fnPal = fract(fnS2 * 0.65 + fnFloor * 0.35 + k.z * 0.25);
          vec3 fnRoom = fnPal < 0.34 ? vec3(1.00, 0.64, 0.30)
                      : fnPal < 0.68 ? vec3(0.98, 0.82, 0.58)
                      : fnPal < 0.88 ? vec3(0.76, 0.87, 0.98)
                      : fnPal < 0.95 ? vec3(1.00, 0.72, 0.36)
                      : (fnS3 < 0.5 ? vec3(0.52, 0.80, 0.92) : vec3(0.96, 0.56, 0.42));
          fnRoom *= mix(vec3(1.06, 0.94, 0.82), vec3(0.96, 0.99, 1.05), smoothstep(0.20, 0.88, fnUv.y));

          // Compress excessive roomLight spikes so tone-mapping preserves colour richness instead of clipping to #FFF.
          lit = lit / (1.0 + 0.62 * max(lit - 0.72, 0.0));
          float fnMidTall = smoothstep(14.0, 32.0, H);
          float fnTowerMix = mix(0.65, 1.0, max(tall, fnMidTall));
          glow = mix(glow, fnRoom * (0.34 + 0.58 * tone) * fnPat, fnTowerMix);

          // Subtle night-time spandrel, cornice, and pier relief lift so tower masonry never collapses to #000.
          float fnSpandrel = (1.0 - pane) * smoothstep(0.16, 0.04, f.y) * fade;
          diffuseColor.rgb = mix(diffuseColor.rgb, max(diffuseColor.rgb, wall * 0.80 + vec3(0.025)) * (1.0 + 0.18 * piers + 0.14 * fnSpandrel), max(tall, fnMidTall) * uNight * (1.0 - pane * 0.55));

          // 2. Warm ground-floor lobby & storefront arcades along bottom 0..5.5 m of mid-rise & tall towers.
          float fnTallLobby = step(0.5, tall); // lower buildings keep the shops and windows that trim.ts frames
          if (fnTallLobby > 0.01 && vB.y < 5.8) {
            float fnZone = 1.0 - smoothstep(4.9, 5.7, vB.y);
            float fnArcBay = max(3.0, bay * (bay < 2.4 ? 2.0 : 1.0));
            float fnArcU = fract(bx / fnArcBay);
            float fnArcId = floor(bx / fnArcBay);
            float fnArcFw = fw.x * bay / fnArcBay;
            float fnPier = smoothstep(0.13 + fnArcFw, 0.08, min(fnArcU, 1.0 - fnArcU));
            float fnCornice = smoothstep(4.35, 4.70, vB.y) * (1.0 - smoothstep(5.15, 5.55, vB.y));
            float fnPlinth = 1.0 - smoothstep(0.30, 0.52, vB.y);
            float fnBayGlass = (1.0 - fnPier) * (1.0 - fnPlinth) * (1.0 - fnCornice) * (1.0 - smoothstep(4.30, 4.60, vB.y));
            float fnBaySeed = h1(vec2(fnArcId, floor(id * 331.0)));
            float fnLobbyPane = fnBayGlass * fnZone * fnTallLobby;
            float fnLobbyFrame = max(fnPier, max(fnCornice, fnPlinth)) * fnZone * fnTallLobby;

            // Stone/bronze arcade columns & cornice fascia frame warm inviting lobby bays.
            vec3 fnStone = mix(wall * 1.18, vec3(0.46, 0.40, 0.32), 0.38) * (0.86 + 0.24 * fnCornice);
            diffuseColor.rgb = mix(diffuseColor.rgb, fnStone, fnLobbyFrame * 0.85);
            pane = mix(pane, 0.0, fnLobbyFrame);
            pane = max(pane, fnLobbyPane);
            lobby = vec4(fnArcU * fnArcBay, vB.y - 0.45, fnArcBay, fnLobbyPane);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.030, 0.034, 0.040), fnLobbyPane);

            // Warm architectural lobby glow: bright chandelier/downlight soffit fading warmly toward marble floor.
            float fnLobY = clamp((vB.y - 0.4) / 4.0, 0.0, 1.0);
            float fnLobSoffit = smoothstep(0.50, 0.94, fnLobY);
            float fnLobMull = 1.0 - (1.0 - smoothstep(0.015, 0.015 + fnArcFw * 1.2, abs(fnArcU - 0.5))) * 0.72 * fnDetail;
            vec3 fnLobCol = mix(vec3(1.00, 0.68, 0.32), vec3(1.00, 0.84, 0.54), fnBaySeed * 0.65 + fnLobSoffit * 0.35);
            float fnLobLit = (0.58 + 0.34 * step(0.18, fnBaySeed)) * (0.55 + 0.45 * fnLobSoffit) * fnLobMull;
            lit = mix(lit, fnLobLit, fnLobbyPane);
            glow = mix(glow, fnLobCol * 0.92, fnLobbyPane);
          }
        }`;

/**
 * Injected into `facade.ts` at the end of `#include <emissivemap_fragment>`.
 * Uses ONLY outer-scope variables guaranteed present in `#include <emissivemap_fragment>`:
 * `H`, `id`, `tall`, `roof`, `lit`, `pane`, `vB`, `vWp`, `cameraPosition`, `uNight`, `uAmb`,
 * `uKey`, `diffuseColor`, `totalEmissiveRadiance`.
 */
export const FACADE_NEXT_EMISSIVE_GLSL = /* glsl */ `
      if (uNight > 0.01 && roof < 0.5) {
        vec3 fnWn = normalize(vec3(vTn.z, 1e-5, -vTn.x));
        vec3 fnVv = normalize(vWp - cameraPosition);
        fnWn *= sign(dot(fnWn, -fnVv));
        float fnMoon = 0.44 + 0.56 * max(dot(fnWn, uKey), 0.0);
        float fnHFrac = clamp(vB.y / max(H, 1.0), 0.0, 1.0);
        float fnF = 1.0 - clamp(abs(dot(fnWn, -fnVv)), 0.0, 1.0);
        float fnFres = fnF * fnF * fnF;
        float fnMid = max(tall, smoothstep(14.0, 32.0, H));
        vec3 fnWallBase = max(diffuseColor.rgb, vec3(0.06));

        // Cool moonlight & skyline ambient bounce on upper stone/glass cladding so towers show 3D relief instead of #000.
        vec3 fnSkyBounce = (uAmb * 0.30 + vec3(0.013, 0.014, 0.018)) * fnWallBase * fnMoon * (0.55 + 0.72 * fnMid) * (0.55 + 0.45 * fnHFrac) * (1.0 - pane * 0.32);
        // Subtle cool night-sky glass reflection on unlit panes so dark glazing separates cleanly from masonry piers.
        float fnUnlit = pane * (1.0 - clamp(lit, 0.0, 1.0));
        vec3 fnGlassRefl = mix(vec3(0.0035, 0.0045, 0.0065), vec3(0.020, 0.024, 0.034), fnFres * 0.65 + 0.35 * fnHFrac) * fnUnlit * (0.55 + 0.65 * fnMid) * (0.65 + 0.35 * fnMoon);
        // Warm street-level city-glow uplight washing up lower skyscraper shafts, cornices, and piers.
        vec3 fnCityUp = fnWallBase * vec3(1.00, 0.66, 0.34) * exp(-vB.y * 0.045) * mix(0.05, 0.11, fnMid) * (1.0 - pane * 0.45);
        // Soft architectural crown catch-light along tall skyscraper parapets so silhouettes read against the night sky.
        float fnCrown = tall * smoothstep(4.5, 0.0, abs(H - vB.y - 1.6)) * (0.45 + 0.55 * fnMoon);
        vec3 fnCrownLight = (uAmb * 0.35 + vec3(0.03, 0.034, 0.042)) * fnWallBase * fnCrown * 0.58;

        totalEmissiveRadiance += uNight * (fnSkyBounce + fnGlassRefl + fnCityUp + fnCrownLight);
      }`;
