// Lays flat patches and ribbons of road over the ground, and the paint that main roads and small streets have in common, so that no seam shows
// where one meets the other. `src/sim/kerbs.ts` says where the kerbs run.
import * as THREE from 'three';
import type { Patch } from '../../sim/kerbs.ts';
import { SURFACES, stack } from './surfaces.ts';
import type { Stack, SurfaceName } from './surfaces.ts';
import { whole } from '../chores.ts';
import type { Work } from '../chores.ts';

/** Photographed PBR surfaces packed into a single 2-sampler array pair (`uRoadC`, `uRoadD`) shared by main roads and small streets. */
export const ROAD_SURFACES = ['tarmac', 'paving', 'concrete'] as const satisfies readonly SurfaceName[];
/** Cached `DataArrayTexture` stack for `ROAD_SURFACES` (only 2 WebGL2 samplers total). */
export const roadStack = (): Stack => stack(ROAD_SURFACES);

const rdF = (n: number) => n.toFixed(4);
const rdSizes = `float[3](${ROAD_SURFACES.map((n) => rdF(1 / SURFACES[n].m[0])).join(', ')})`;
const rdMeans = `vec3[3](${ROAD_SURFACES.map((n) => `vec3(${SURFACES[n].mean.map(rdF).join(', ')})`).join(', ')})`;

/** Reusable GLSL header for photographed PBR roads, sidewalks, kerbstones, tyre tracks, tar cracks and storm grates (`?look=next`, Balanced/Full). */
export const ROAD_PBR_HEAD = /* glsl */ `
#define ROAD_PBR 1
uniform sampler2DArray uRoadC, uRoadD;
uniform float uRoadK;
const float rdSize[3] = ${rdSizes};
const vec3 rdMean[3] = ${rdMeans};
vec3 roadN = vec3(0.0);
vec3 roadFlatN = vec3(0.0, 1.0, 0.0);
float roadR = 0.88;
float roadRut = 0.0;
float roadCrack = 0.0;
float roadPaint = 0.0;
float roadPbrK = 0.0;
float roadAsph = 0.0;

// Dual rotated-offset textureGrad lookup to kill tiling repetition while keeping sharp close-up micro-detail.
void rdTap(int L, vec2 p, vec2 dx, vec2 dy, float tv, out vec4 c, out vec2 n) {
  const mat2 R = mat2(0.80, 0.60, -0.60, 0.80);
  float i = floor(tv), g = fract(tv);
  vec2 p1 = p + sin(vec2(3.1, 7.3) * i);
  vec2 p2 = R * p + sin(vec2(3.1, 7.3) * (i + 1.0));
  vec4 c1 = textureGrad(uRoadC, vec3(p1, float(L)), dx, dy);
  vec4 c2 = textureGrad(uRoadC, vec3(p2, float(L)), R * dx, R * dy);
  vec2 n1 = textureGrad(uRoadD, vec3(p1, float(L)), dx, dy).xy * 2.0 - 1.0;
  vec2 n2 = (textureGrad(uRoadD, vec3(p2, float(L)), R * dx, R * dy).xy * 2.0 - 1.0) * R;
  float m = smoothstep(0.18, 0.82, g - 0.35 * dot(c1.rgb - c2.rgb, vec3(1.0)));
  c = mix(c1, c2, m);
  n = mix(n1, n2, m);
}

// Tri-scale rotated tarmac (layer 0): crisp 1 m aggregate close-up, 3.6 m mid undulation, 11 m macro tonal variation.
void rdTarmac(vec2 wp, vec2 dx, vec2 dy, float camD, out vec3 modCol, out vec3 fineRgb, out float rough, out vec2 nrm) {
  float fineK = smoothstep(95.0, 18.0, camD);
  float midK = smoothstep(260.0, 50.0, camD);
  float macK = smoothstep(600.0, 120.0, camD);
  float tv = texture2D(uNoise, wp * 0.047 + 0.19).r * 6.0;
  vec4 cF = vec4(rdMean[0], 0.86); vec2 nF = vec2(0.0);
  if (fineK > 0.005) rdTap(0, wp * rdSize[0], dx * rdSize[0], dy * rdSize[0], tv, cF, nF);
  const mat2 R2 = mat2(0.60, 0.80, -0.80, 0.60);
  float s2 = rdSize[0] / 3.6;
  vec4 cM = vec4(rdMean[0], 0.86); vec2 nM = vec2(0.0);
  if (midK > 0.005) {
    vec2 q2 = R2 * wp * s2 + vec2(0.31, 0.73);
    cM = textureGrad(uRoadC, vec3(q2, 0.0), R2 * dx * s2, R2 * dy * s2);
    nM = (textureGrad(uRoadD, vec3(q2, 0.0), R2 * dx * s2, R2 * dy * s2).xy * 2.0 - 1.0) * R2;
  }
  const mat2 R3 = mat2(-0.80, 0.60, -0.60, -0.80);
  float s3 = rdSize[0] / 11.0;
  vec4 cB = vec4(rdMean[0], 0.86); vec2 nB = vec2(0.0);
  if (macK > 0.005) {
    vec2 q3 = R3 * wp * s3 + vec2(0.67, 0.19);
    cB = textureGrad(uRoadC, vec3(q3, 0.0), R3 * dx * s3, R3 * dy * s3);
    nB = (textureGrad(uRoadD, vec3(q3, 0.0), R3 * dx * s3, R3 * dy * s3).xy * 2.0 - 1.0) * R3;
  }
  vec3 rF = clamp(cF.rgb / rdMean[0], 0.46, 1.85);
  vec3 rM = clamp(cM.rgb / rdMean[0], 0.64, 1.48);
  vec3 rB = clamp(cB.rgb / rdMean[0], 0.74, 1.32);
  modCol = mix(vec3(1.0), rF, fineK * 0.92) * mix(vec3(1.0), rM, midK * 0.40) * mix(vec3(1.0), rB, macK * 0.26);
  fineRgb = cF.rgb;
  rough = mix(0.86, clamp(cF.a * 1.04, 0.56, 0.95), fineK * 0.85);
  rough = mix(rough, clamp(cM.a * 1.02, 0.60, 0.95), midK * 0.25 * (1.0 - fineK));
  nrm = nF * (1.15 * fineK) + nM * (0.40 * midK) + nB * (0.15 * macK);
}

// World-space XZ unit vector from a scalar field's screen-space derivatives (dFdx, dFdy).
vec2 rdDirW(vec2 fD, vec2 px, vec2 py, float det, float flat_) {
  if (abs(det) < 1e-7 || flat_ < 0.35) return vec2(0.0);
  vec2 g = vec2(py.y * fD.x - px.y * fD.y, -py.x * fD.x + px.x * fD.y) / det;
  float l = length(g);
  return l > 1e-5 ? g / l : vec2(0.0);
}
`;

export interface RoadPbrOpts {
  /** GLSL float expression: 1 on sidewalk/kerb, 0 on road/median. */
  pave: string;
  /** GLSL float expression: metres outward from kerb edge (>= 0 on sidewalk, < 0 on road). */
  kerbOut: string;
  /** GLSL float expression: metres along the road/street. */
  along: string;
  /** GLSL float expression: unsigned lateral distance across the road (`u = abs(vR.x)`). */
  laneU: string;
  /** GLSL float expression: metres to nearest junction / crossing (0 inside junction). */
  junc: string;
  /** Optional GLSL float expression: 1 where tarmac/sidewalk PBR applies, 0 on courts/dirt paths. Defaults to `'1.0'`. */
  mask?: string;
  /** Optional GLSL float expression: metres from road point to nearest kerb (`> 0` on tarmac, `0` at kerb). Defaults to `'max(-(kerbOut), 0.0)'`. */
  gutterGap?: string;
  /** Optional GLSL float expression: signed lateral coordinate (`vR.x`) for staggering curb storm grates. Defaults to `'vR.x'`. */
  sideSign?: string;
  /** Optional GLSL float expression: distance in metres from nearest tyre track centre. Defaults to a standard 2-lane track. */
  wheelTrack?: string;
  /** Optional GLSL float expression: 0..1 painted road marking mask. Defaults to brightness-based detection. */
  paintMask?: string;
  /** Optional GLSL float expression: screen-space derivative across road (`fw`/`fu`). Defaults to `'max(fwidth(vR.x), 0.02)'`. */
  fw?: string;
  /** Optional GLSL float expression: screen-space derivative along road (`fs`). Defaults to `'max(fwidth(vR.y), 0.02)'`. */
  fs?: string;
  /** Optional GLSL float expression: 6 m noise sample (`n`). Defaults to `'n'`. */
  noiseN?: string;
  /** Optional GLSL float expression: 61 m noise sample (`m`). Defaults to `'m'`. */
  noiseM?: string;
  /** Optional GLSL float expression: 0..1 planted median mask on wide boulevards. Defaults to `'0.0'`. */
  median?: string;
  /** Optional GLSL float expression: metres inward from median curb edge (`tip - u`). Defaults to `'0.0'`. */
  medianIn?: string;
  /** Optional GLSL float expression: 0..1 turf mask inside median (1 turf, 0 mulch/soil). Defaults to `'0.0'`. */
  medianGrass?: string;
}

/** Generates the fragment GLSL block that upgrades `c` and populates `roadN`, `roadR`, `roadRut`, `roadCrack`, `roadPaint`, `roadPbrK`, `roadAsph`. */
export function roadPbrFrag(
  paveExpr: string,
  kerbOutExpr: string,
  alongExpr: string,
  laneUExpr: string,
  juncExpr: string,
  opts: Omit<RoadPbrOpts, 'pave' | 'kerbOut' | 'along' | 'laneU' | 'junc'> = {},
): string {
  const mask = opts.mask ?? '1.0';
  const gutterGap = opts.gutterGap ?? `max(-(${kerbOutExpr}), 0.0)`;
  const sideSign = opts.sideSign ?? 'vR.x';
  const wheelTrack = opts.wheelTrack ?? `abs(abs((${laneUExpr}) - max(((${laneUExpr}) + (${gutterGap})) * 0.5, 1.8)) - 0.77)`;
  const paintMask = opts.paintMask ?? 'smoothstep(0.24, 0.48, max(c.r, c.g))';
  const fw = opts.fw ?? 'max(fwidth(vR.x), 0.02)';
  const fs = opts.fs ?? 'max(fwidth(vR.y), 0.02)';
  const noiseN = opts.noiseN ?? 'n';
  const noiseM = opts.noiseM ?? 'm';
  const median = opts.median ?? '0.0';
  const medianIn = opts.medianIn ?? '0.0';
  const medianGrass = opts.medianGrass ?? '0.0';

  return /* glsl */ `{
  vec2 rpDx = dFdx(vWp.xz), rpDy = dFdy(vWp.xz);
  vec3 rpGeoN = cross(dFdx(vWp), dFdy(vWp));
  float rpFlat = abs(rpGeoN.y) / max(length(rpGeoN), 1e-6);
  float rpPave = (${paveExpr});
  float rpKerbOut = (${kerbOutExpr});
  float rpAlong = (${alongExpr});
  float rpU = (${laneUExpr});
  float rpJunc = (${juncExpr});
  float rpMask = (${mask});
  float rpGap = (${gutterGap});
  float rpSign = (${sideSign});
  float rpWheelD = (${wheelTrack});
  float rpFw = (${fw});
  float rpFs = (${fs});
  float rpN = (${noiseN});
  float rpM = (${noiseM});
  float rpMed = (${median});
  float rpMedIn = (${medianIn});
  float rpMedGrass = (${medianGrass});
  vec2 rpOutD = vec2(dFdx(rpKerbOut), dFdy(rpKerbOut));
  vec2 rpMedD = vec2(dFdx(rpMedIn), dFdy(rpMedIn));
  float rpDet = rpDx.x * rpDy.y - rpDx.y * rpDy.x;
  float rpPaintIn = (${paintMask});
  float rpCamD = distance(cameraPosition, vWp);
  float rpDetail = 1.0 - smoothstep(0.05, 0.34, max(rpFw, rpFs));

  roadN = vec3(0.0);
  roadR = 0.88;
  roadRut = 0.0;
  roadCrack = 0.0;
  roadPaint = 0.0;
  roadAsph = (1.0 - rpPave) * (1.0 - rpMed) * rpMask;
  roadPbrK = uRoadK * rpMask;

  if (roadPbrK > 0.005) {
    vec2 wOut = rdDirW(rpOutD, rpDx, rpDy, rpDet, rpFlat);
    vec2 wAlong = vec2(-wOut.y, wOut.x);

    if (rpMed > 0.01) {
      // Planted boulevard median: chamfered granite kerbstone lip + textured mulch/soil & turf grain.
      float medKerb = smoothstep(0.24 + rpFw, 0.24 - rpFw, rpMedIn);
      float medFine = smoothstep(95.0, 18.0, rpCamD);
      const mat2 RM = mat2(0.80, 0.60, -0.60, 0.80);
      vec2 qC = RM * vWp.xz * rdSize[2];
      vec4 cC = textureGrad(uRoadC, vec3(qC, 2.0), RM * rpDx * rdSize[2], RM * rpDy * rdSize[2]);
      vec2 nC = (textureGrad(uRoadD, vec3(qC, 2.0), RM * rpDx * rdSize[2], RM * rpDy * rdSize[2]).xy * 2.0 - 1.0) * RM;
      vec3 cRatio = clamp(cC.rgb / rdMean[2], 0.55, 1.65);
      float kerbJoint = (1.0 - smoothstep(0.008, 0.018 + rpFs, abs(mod(rpAlong + 0.6, 1.2) - 0.6))) * rpDetail;
      vec3 kerbCol = vec3(0.43, 0.42, 0.40) * (0.84 + 0.28 * rpN) * mix(vec3(1.0), cRatio, medFine * 0.85);
      float mChamfer = smoothstep(0.0, 0.032, rpMedIn) * smoothstep(0.095, 0.032, rpMedIn) * rpDetail;
      kerbCol *= 1.0 - 0.42 * kerbJoint - 0.44 * smoothstep(0.042 + rpFw, 0.0, rpMedIn);
      kerbCol += vec3(0.042, 0.040, 0.038) * mChamfer;
      vec2 wMedIn = rdDirW(rpMedD, rpDx, rpDy, rpDet, rpFlat);
      vec2 kerbN = nC * (0.72 * medFine) - wMedIn * (0.48 * mChamfer);
      float kerbR = mix(clamp(cC.a * 0.78, 0.52, 0.72), 0.48, mChamfer);

      // Inner mulch/soil bed and lush planted turf strip (with organic edge).
      float gGrain = texture2D(uNoise, vWp.xz * 2.7).g;
      float gFine = texture2D(uNoise, vWp.xz * 6.9 + 0.37).r;
      vec4 cT = textureGrad(uRoadC, vec3(vWp.xz * rdSize[0] * 1.35, 0.0), rpDx * rdSize[0] * 1.35, rpDy * rdSize[0] * 1.35);
      vec2 nT = textureGrad(uRoadD, vec3(vWp.xz * rdSize[0] * 1.35, 0.0), rpDx * rdSize[0] * 1.35, rpDy * rdSize[0] * 1.35).xy * 2.0 - 1.0;
      float tVar = clamp(dot(cT.rgb / rdMean[0], vec3(0.33)), 0.55, 1.55);
      vec3 mulch = mix(vec3(0.115, 0.068, 0.040), vec3(0.215, 0.128, 0.075), clamp(0.45 * rpN + 0.35 * gGrain + 0.20 * gFine, 0.0, 1.0)) * mix(1.0, tVar, medFine * 0.55);
      vec3 turf = mix(vec3(0.052, 0.092, 0.025), vec3(0.118, 0.158, 0.046), clamp(0.50 * rpN + 0.30 * gGrain + 0.20 * rpM, 0.0, 1.0)) * (0.82 + 0.36 * gFine);
      float grassMix = smoothstep(0.25, 0.75, rpMedGrass + (gGrain - 0.5) * 0.28);
      vec3 bedCol = mix(mulch, turf, grassMix);
      bedCol *= 0.70 + 0.30 * smoothstep(0.24, 0.48, rpMedIn);
      vec2 bedN = nT * (mix(0.88, 0.52, grassMix) * medFine);
      float bedR = mix(0.94, 0.91, grassMix);

      vec3 medCol = mix(bedCol, kerbCol, medKerb);
      vec2 medN2 = mix(bedN, kerbN, medKerb);
      c = mix(c, medCol, rpMed);
      roadN = vec3(medN2.x, 0.0, medN2.y) * rpMed;
      roadR = mix(0.88, mix(bedR, kerbR, medKerb), rpMed);
    } else if (rpPave > 0.5) {
      // Sidewalks (layer 1 paving + layer 2 concrete blend) & chamfered granite kerbstone (layer 2 concrete).
      float fineS = smoothstep(95.0, 18.0, rpCamD);
      float midS = smoothstep(260.0, 50.0, rpCamD);
      vec2 slabG = vec2(rpKerbOut, rpAlong) / vec2(0.9, 1.35);
      vec2 slabCell = floor(slabG);
      vec4 slabH = texture2D(uNoise, (slabCell + 0.5) / 64.0);
      vec2 slabF = fract(slabG) - 0.5;
      vec2 slabA = abs(slabF);

      vec2 pUv = vWp.xz * rdSize[1] + slabH.rg * 0.37;
      vec4 cP = vec4(rdMean[1], 0.82); vec2 nP = vec2(0.0);
      if (fineS > 0.005) {
        cP = textureGrad(uRoadC, vec3(pUv, 1.0), rpDx * rdSize[1], rpDy * rdSize[1]);
        nP = textureGrad(uRoadD, vec3(pUv, 1.0), rpDx * rdSize[1], rpDy * rdSize[1]).xy * 2.0 - 1.0;
      }
      const mat2 RC = mat2(0.60, 0.80, -0.80, 0.60);
      vec2 cUv = RC * vWp.xz * rdSize[2] + slabH.ba * 0.25;
      vec4 cC = vec4(rdMean[2], 0.80); vec2 nC = vec2(0.0);
      if (midS > 0.005) {
        cC = textureGrad(uRoadC, vec3(cUv, 2.0), RC * rpDx * rdSize[2], RC * rpDy * rdSize[2]);
        nC = (textureGrad(uRoadD, vec3(cUv, 2.0), RC * rpDx * rdSize[2], RC * rpDy * rdSize[2]).xy * 2.0 - 1.0) * RC;
      }

      vec3 pRatio = clamp(cP.rgb / rdMean[1], 0.54, 1.68);
      vec3 cRatio = clamp(cC.rgb / rdMean[2], 0.58, 1.58);
      vec3 slabMod = mix(vec3(1.0), mix(pRatio, cRatio, 0.28), fineS * 0.86) * mix(vec3(1.0), cRatio, midS * 0.26 * (1.0 - fineS));

      float jFade = smoothstep(0.65, 0.08, max(rpFw, rpFs));
      float jx = smoothstep(0.5 - 0.017 - rpFw, 0.5, slabA.x) * jFade;
      float jy = smoothstep(0.5 - 0.013 - rpFs, 0.5, slabA.y) * jFade;
      float joint = max(jx, jy);
      // Subtle normal bevel dipping into the expansion joint on either side of the seam.
      float bvx = smoothstep(0.5 - 0.045 - rpFw, 0.5 - 0.014, slabA.x) * (1.0 - jx) * sign(slabF.x) * rpDetail;
      float bvy = smoothstep(0.5 - 0.036 - rpFs, 0.5 - 0.011, slabA.y) * (1.0 - jy) * sign(slabF.y) * rpDetail;

      vec3 slabCol = c * slabMod * (0.94 + 0.12 * slabH.a);
      slabCol *= 1.0 - 0.30 * joint * rpDetail;
      // Faint outer-edge grime / moss near grass borders (excludes 900+ m junction corner slab offset).
      float outerEdge = smoothstep(1.15, 2.15, rpKerbOut) * smoothstep(20.0, 12.0, rpKerbOut);
      float mossK = outerEdge * smoothstep(0.42, 0.82, rpN * 0.65 + slabH.g * 0.35) * (0.28 + 0.72 * joint);
      slabCol = mix(slabCol, vec3(0.11, 0.135, 0.065) * (0.75 + 0.5 * rpN), mossK * 0.42);
      float slabR = clamp(mix(cP.a, cC.a, 0.30) + (slabH.b - 0.5) * 0.15, 0.62, 0.94);
      slabR = mix(slabR, 0.95, joint * 0.85);
      vec2 slabN = nP * (0.78 * fineS) + nC * (0.30 * midS) + (wOut * bvx + wAlong * bvy) * 0.28;

      // Chamfered granite kerbstone along kerbOut < 0.24 m (layer 2 concrete normal + chamfer highlight + gutter drop AO).
      float kerbK = smoothstep(0.24 + rpFw, 0.24 - rpFw, rpKerbOut);
      float kJoint = (1.0 - smoothstep(0.008, 0.018 + rpFs, abs(mod(rpAlong + 0.6, 1.2) - 0.6))) * rpDetail;
      float kChamfer = smoothstep(0.0, 0.032, rpKerbOut) * smoothstep(0.095, 0.032, rpKerbOut) * rpDetail;
      float kFleck = texture2D(uNoise, vWp.xz * 7.8).g;
      vec3 kerbCol = vec3(0.435, 0.425, 0.405) * (0.82 + 0.30 * rpN) * mix(vec3(1.0), cRatio, midS * 0.85) * (0.93 + 0.14 * kFleck);
      kerbCol *= 1.0 - 0.44 * kJoint;
      kerbCol += vec3(0.045, 0.043, 0.040) * kChamfer;
      kerbCol *= 1.0 - 0.46 * smoothstep(0.045 + rpFw, 0.0, rpKerbOut);
      float kerbR = mix(clamp(cC.a * 0.78, 0.52, 0.72), 0.46, kChamfer);
      kerbR = mix(kerbR, 0.94, kJoint);
      vec2 kerbN = nC * (0.75 * midS) - wOut * (0.48 * kChamfer);

      c = mix(slabCol, kerbCol, kerbK);
      vec2 pvN = mix(slabN, kerbN, kerbK);
      roadN = vec3(pvN.x, 0.0, pvN.y);
      roadR = mix(slabR, kerbR, kerbK);
    } else {
      // Asphalt road surface (layer 0 tarmac): tri-scale photographed aggregate + wheel tracks + tar cracks + weathered paint + gutter & storm grates.
      vec3 tMod, tFineRgb; float tRough; vec2 tNrm;
      rdTarmac(vWp.xz, rpDx, rpDy, rpCamD, tMod, tFineRgb, tRough, tNrm);
      float fineA = smoothstep(95.0, 18.0, rpCamD);

      // Tyre-polished wheel tracks along lanes (fades cleanly inside junctions).
      float rutWear = 0.72 + 0.28 * texture2D(uNoise, vWp.xz * 0.033 + 0.51).g;
      float rut = (1.0 - smoothstep(0.08, 0.44, rpWheelD)) * smoothstep(0.5, 4.5, rpJunc) * rutWear;
      roadRut = rut;

      // Subtle tar-sealed sinuous longitudinal & alligator cracks in aged patches.
      float ageZone = smoothstep(0.46, 0.74, texture2D(uNoise, vWp.xz * 0.017 + vec2(0.13, 0.41)).r);
      float warp = (texture2D(uNoise, vec2(rpAlong * 0.085, rpU * 0.14) + 0.27).g - 0.5) * 1.45 + (texture2D(uNoise, vWp.xz * 0.37).r - 0.5) * 0.26;
      float ridge = abs(fract((rpU + warp) * 0.40) - 0.5) * 2.0;
      float fwC = max(rpFw * 0.75, 0.008);
      float longCrack = (1.0 - smoothstep(0.010, 0.025 + fwC, ridge)) * ageZone;
      float alliZone = smoothstep(0.62, 0.84, texture2D(uNoise, vWp.xz * 0.029 + 0.63).g);
      float cA = abs(texture2D(uNoise, vWp.xz * 0.31 + vec2(warp * 0.14)).g - 0.5);
      float cB = abs(texture2D(uNoise, mat2(0.60, 0.80, -0.80, 0.60) * vWp.xz * 0.47).r - 0.5);
      float alli = (1.0 - smoothstep(0.007, 0.022 + fwC * 0.4, min(cA, cB))) * alliZone * 0.75;
      float crack = clamp(max(longCrack, alli), 0.0, 1.0) * rpDetail * smoothstep(55.0, 14.0, rpCamD);
      roadCrack = crack;

      // Apply photographed tarmac aggregate albedo & tyre darkening.
      vec3 baseTarm = tarmacOf(rpN, rpM);
      vec3 rawTarm = mix(baseTarm * tMod, tFineRgb * (0.76 + 0.48 * rpM) * mix(vec3(1.0), tMod, 0.35), fineA * 0.30);
      rawTarm *= 1.0 - 0.14 * rut;

      // Weathered road-paint masking: aggregate grain subtly peeks through paint, especially across wheel tracks.
      roadPaint = clamp(rpPaintIn, 0.0, 1.0);
      float aggLuma = dot(tFineRgb / rdMean[0], vec3(0.33));
      float paintWear = clamp(0.14 + 0.36 * rut + 0.16 * (1.0 - rpN), 0.0, 0.62) * smoothstep(0.28, 0.86, aggLuma * 0.65 + (1.0 - tRough) * 0.35);
      vec3 paintedCol = c * mix(vec3(1.0), clamp(tMod, 0.72, 1.24), fineA * 0.45);
      paintedCol = mix(paintedCol, rawTarm, paintWear * 0.56 * rpDetail);
      c = mix(rawTarm, paintedCol, roadPaint);

      // Roughness: shoulders/centerline ~0.88 -> tyre-polished wheel ruts ~0.56..0.70, paint ~0.64..0.74.
      float asphR = mix(clamp(tRough + 0.04, 0.82, 0.93), clamp(tRough * 0.67, 0.55, 0.69), rut);
      asphR = mix(asphR, mix(0.73, 0.59, rut), roadPaint * 0.85);
      vec2 asphN = tNrm * mix(1.0, 0.76, rut) * mix(1.0, 0.58, roadPaint);

      // Glossy tar-sealed cracks (low roughness ~0.28 + subtle depressed tar-bead normal).
      c = mix(c, vec3(0.016, 0.017, 0.021), crack * 0.82);
      asphR = mix(asphR, 0.28, crack * 0.88);
      vec2 crackDip = (wOut * sin(ridge * 95.0) + wAlong * (cA - cB) * 6.0) * (0.22 * crack);
      asphN = asphN * (1.0 - 0.65 * crack) + crackDip;

      // Gutter dirt, kerb-edge ambient occlusion, and periodic cast-iron curb storm-drain grates.
      float jClear = smoothstep(2.5, 6.5, rpJunc);
      float gutterK = smoothstep(0.85, 0.0, rpGap) * jClear;
      vec3 silt = vec3(0.105, 0.098, 0.086) * (0.72 + 0.52 * rpN);
      c = mix(c, silt, gutterK * 0.32 * (0.45 + 0.55 * rpN) * (1.0 - roadPaint * 0.7));
      c *= 1.0 - 0.32 * smoothstep(0.18 + rpFw, 0.0, rpGap) * jClear;
      asphR = mix(asphR, 0.92, gutterK * 0.35);

      vec2 grate = vec2(rpGap - 0.28, mod(rpAlong + 9.0 + step(0.0, rpSign) * 5.0, 18.0) - 9.0);
      float rim = max(abs(grate.x) - 0.19, abs(grate.y) - 0.38);
      float inGrate = rpDetail * step(5.0, rpJunc) * (1.0 - smoothstep(-rpFw, rpFw, rim));
      if (inGrate > 0.005) {
        float slotPhase = fract(grate.y * 12.0);
        float slots = step(0.40, slotPhase) * step(rim, -0.035) * step(0.018, abs(grate.x));
        float barEdge = (1.0 - slots) * step(rim, -0.035) * sin(slotPhase * 15.7079);
        vec3 iron = vec3(0.068, 0.060, 0.054) * (0.85 + 0.30 * rpN);
        c = mix(c, mix(iron, vec3(0.006, 0.007, 0.008), slots), inGrate);
        asphR = mix(asphR, mix(0.40, 0.95, slots), inGrate);
        asphN = mix(asphN, wAlong * (0.38 * barEdge) - wOut * (0.28 * sign(grate.x) * step(-0.04, rim)), inGrate);
      }

      roadN = vec3(asphN.x, 0.0, asphN.y);
      roadR = asphR;
    }
  }
}`;
}

/** Injects the photographed PBR road & sidewalk kit (`ROAD_SURFACES`) into a road or street shader (`?look=next`, Balanced/Full). Safe regardless of call order relative to `StreetFinish.patch()`. */
export function dressRoadShader(
  s: { fragmentShader: string; uniforms: Record<string, THREE.IUniform> },
  opts: RoadPbrOpts,
): void {
  const pics = roadStack();
  s.uniforms.uRoadC = pics.map;
  s.uniforms.uRoadD = pics.detail;
  s.uniforms.uRoadK = pics.have;
  const body = roadPbrFrag(opts.pave, opts.kerbOut, opts.along, opts.laneU, opts.junc, opts);
  const anchor = s.fragmentShader.includes('/*ROAD_WET_BEGIN*/') ? '/*ROAD_WET_BEGIN*/' : 'diffuseColor.rgb = c;';
  const headAnchor = s.fragmentShader.includes('void main()') ? 'void main()' : '#include <common>';
  s.fragmentShader = s.fragmentShader
    .replace(headAnchor, headAnchor === 'void main()' ? `${ROAD_PBR_HEAD}\nvoid main()` : `#include <common>\n${ROAD_PBR_HEAD}`)
    .replace(anchor, `${body}\n${anchor}`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, roadR, roadPbrK);`)
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>\nroadFlatN = normal;\nif (roadPbrK > 0.005) { normal = normalize(normal + mat3(viewMatrix) * roadN * roadPbrK); }`,
    )
    .replace(
      '#include <lights_physical_fragment>',
      `#include <lights_physical_fragment>\nmaterial.specularF90 = mix(1.0, 0.16, roadPbrK * smoothstep(0.42, 0.88, roughnessFactor) * (1.0 - metalnessFactor));`,
    );
}

/** For fragment shaders: tarmac, and paving slabs with a kerb. `noise` is `uNoise`, `out_` metres out from the kerb, `along` metres along it, `n` and `m` noise at 6 and 61 m. */
export const PAINT = /* glsl */ `
  vec3 tarmacOf(float n, float m) { return mix(vec3(0.058, 0.060, 0.066), vec3(0.115, 0.113, 0.110), m) * (0.72 + 0.55 * n); }
  vec3 slabsOf(sampler2D noise, float out_, float along, float fu, float fs, float n, float m) {
    vec2 g = vec2(out_, along) / vec2(0.9, 1.35), f = abs(fract(g) - 0.5); float joint = max(smoothstep(0.5 - 0.018 - fu, 0.5, f.x), smoothstep(0.5 - 0.014 - fs, 0.5, f.y)) * smoothstep(0.7, 0.1, max(fu, fs)), slab = texture2D(noise, (floor(g) + 0.5) / 64.0).a;
    vec3 c = mix(vec3(0.25, 0.245, 0.23), vec3(0.34, 0.33, 0.305), m) * (0.80 + 0.32 * n) * (0.92 + 0.14 * slab) * (1.0 - 0.35 * joint);
    c = mix(c, vec3(0.44, 0.43, 0.41) * (0.8 + 0.3 * n), smoothstep(0.24 + fu, 0.24, out_)); return c * (1.0 - 0.4 * smoothstep(0.03 + fu, 0.0, out_)); }`;

/** Something to lay: a corner with whatever else goes with it, spread evenly between corners. */
export interface Spot { x: number; y: number; v: number[] }
/** How far the ground may stand out above a flat piece of road, or fall away under it, before the piece is split. */
const BULGE = 0.045, HOLLOW = 0.16, SMALL = 2.4;
/** One mesh of road: everything put in it is split until it follows the ground. */
export class Bed {
  readonly p: number[] = []; readonly v: number[][]; readonly ix: number[] = []; private sizes: number[]; private high: (x: number, y: number) => number; private mids = new Map<string, number>(); private base: number[] = [];
  /** `sizes` are the numbers in each attribute that goes with a corner, `high` the height of the road. */
  constructor(sizes: number[], high: (x: number, y: number) => number) { this.sizes = sizes; this.v = sizes.map(() => []); this.high = high; }
  private put(x: number, y: number, h: number, lift: number, v: number[]): number { this.p.push(x, h + lift, -y); this.base.push(h); let o = 0; this.sizes.forEach((n, i) => { for (let k = 0; k < n; k++) this.v[i].push(v[o++]); }); return this.p.length / 3 - 1; }
  /** The corner halfway along an edge, if the road has to bend there. */
  private half(a: number, b: number, lift: number): number {
    const id = a < b ? `${a},${b}` : `${b},${a}`, had = this.mids.get(id); if (had !== undefined) return had; const [A, B] = a < b ? [a, b] : [b, a], P = this.p, ax = P[3 * A], ay = -P[3 * A + 2], bx = P[3 * B], by = -P[3 * B + 2], L = Math.hypot(bx - ax, by - ay); let split = false, mid = 0;
    if (L > SMALL) for (const t of L > 9 ? [0.5, 0.25, 0.75] : [0.5]) { const h = this.high(ax + (bx - ax) * t, ay + (by - ay) * t), d = h - this.base[A] - (this.base[B] - this.base[A]) * t; if (t === 0.5) mid = h; if (d > BULGE || d < -HOLLOW) { split = true; break; } } if (!split) { this.mids.set(id, -1); return -1; }
    const v: number[] = []; this.sizes.forEach((n, i) => { for (let k = 0; k < n; k++) v.push((this.v[i][A * n + k] + this.v[i][B * n + k]) / 2); }); const m = this.put((ax + bx) / 2, (ay + by) / 2, mid, lift, v); this.mids.set(id, m); return m;
  }
  private tri(a: number, b: number, c: number, lift: number, deep = 0) {
    const u = deep > 5 ? -1 : this.half(a, b, lift), v = deep > 5 ? -1 : this.half(b, c, lift), w = deep > 5 ? -1 : this.half(c, a, lift), go = (x: number, y: number, z: number) => this.tri(x, y, z, lift, deep + 1); if (u < 0 && v < 0 && w < 0) { this.ix.push(a, b, c); return; }
    if (u >= 0 && v >= 0 && w >= 0) { go(a, u, w); go(u, b, v); go(w, v, c); go(u, v, w); } else if (u >= 0 && v >= 0) { go(u, b, v); go(a, u, v); go(a, v, c); } else if (v >= 0 && w >= 0) { go(v, c, w); go(b, v, w); go(b, w, a); } else if (w >= 0 && u >= 0) { go(w, a, u); go(c, w, u); go(c, u, b); } else if (u >= 0) { go(a, u, c); go(u, b, c); } else if (v >= 0) { go(b, v, a); go(v, c, a); } else { go(c, w, b); go(w, a, b); }
  }
  /** Lays corners, and triangles of three of them each. Any way round will do. */
  *laying(s: Spot[], tris: number[], lift: number): Work<void> { this.mids.clear(); const id = s.map((q) => this.put(q.x, q.y, this.high(q.x, q.y), lift, q.v)); for (let i = 0; i < tris.length; i += 3) { if (i % 120 === 117) yield; const [a, b, c] = [s[tris[i]], s[tris[i + 1]], s[tris[i + 2]]], up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); if (Math.abs(up) < 1e-7) continue; this.tri(id[tris[i]], id[up > 0 ? tris[i + 1] : tris[i + 2]], id[up > 0 ? tris[i + 2] : tris[i + 1]], lift); } }
  /** Rows of corners, one after another, all as long. */
  ribbon(rows: Spot[][], lift: number) { whole(this.ribboning(rows, lift)); }
  *ribboning(rows: Spot[][], lift: number): Work<void> { const n = rows[0].length, t: number[] = []; for (let r = 0; r + 1 < rows.length; r++) for (let k = 0; k + 1 < n; k++) { const b = r * n + k; t.push(b, b + 1, b + n, b + 1, b + n + 1, b + n); } yield* this.laying(rows.flat(), t, lift); }
  /** A patch with holes in it. */
  patch(q: Patch, lift: number, v: (x: number, y: number) => number[]) { whole(this.patching(q, lift, v)); }
  *patching(q: Patch, lift: number, v: (x: number, y: number) => number[]): Work<void> { const pts = (p: number[]) => Array.from({ length: p.length / 2 }, (_, i) => new THREE.Vector2(p[2 * i], p[2 * i + 1])), rim = pts(q.rim), holes = q.holes.map(pts), f = THREE.ShapeUtils.triangulateShape(rim, holes); yield; yield* this.laying([...rim, ...holes.flat()].map((a) => ({ x: a.x, y: a.y, v: v(a.x, a.y) })), f.flat(), lift); }
}
