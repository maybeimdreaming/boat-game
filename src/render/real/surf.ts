// Coastal surf, breaking shore rollers, and swash sheets (W-04a, active behind ?look=next).
// Rides the exact WAVE_GLSL surface height offshore and smoothly runs up gentle sandy beaches,
// synchronised with wetsand.ts (W-04b) so sea, surf, swash, and wet sand form one seamless strip.
import * as THREE from 'three';
import { SKY_GLSL, U } from './atmosphere.ts';
import { Ocean, WAVE_GLSL, WAVE_HEAD, uWave4 } from './ocean.ts';
import { foamTexture } from './textures.ts';
import { uWetSand } from './wetsand.ts';

/**
 * Pure reference metrics for where coastal surf breaks and where swash runs up a beach.
 * - `dep`: water depth in metres (positive offshore, negative up on the dry beach slope).
 * - `slope`: terrain slope magnitude (gentle sand ~0.01..0.09, steep cliff > 0.25).
 * - `shelter`: wave exposure factor in 0..1 (0.1 sheltered harbor, 1.0 open ocean).
 */
export function surfZoneMetrics(
  dep: number,
  slope: number,
  shelter: number,
): { breaker: number; swash: number; active: number } {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const ss = (a: number, b: number, x: number) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const gentle = 1 - ss(0.05, 0.21, slope);
  const exposed = ss(0.14, 0.52, shelter);
  // Breaking rollers peak in 0.5..2.3 m water on gentle exposed shores.
  const breaker = ss(0.18, 0.65, dep) * (1 - ss(1.9, 3.1, dep)) * gentle * exposed;
  // Swash sheet runs across the waterline from ~0.45 m depth up to ~0.65 m elevation.
  const swash = ss(-0.72, -0.22, dep) * (1 - ss(0.22, 0.72, dep)) * gentle * (0.28 + 0.72 * exposed);
  const active = clamp01(Math.max(breaker, swash));
  return { breaker, swash, active };
}

/** Local camera-centered surf & swash overlay mesh (1 draw call; skipped on Light and when ?look=next is off). */
export class CoastalSurf {
  readonly mesh: THREE.Mesh;
  readonly span = 280;
  readonly seg: number;
  private readonly step: number;
  private readonly mat: THREE.ShaderMaterial;
  private disposed = false;

  constructor(ocean: Ocean, full: boolean) {
    this.seg = full ? 84 : 52;
    this.step = this.span / this.seg;
    const geo = new THREE.PlaneGeometry(this.span, this.span, this.seg, this.seg);
    geo.rotateX(-Math.PI / 2);

    const oceanFoam = (ocean.mesh.material as THREE.ShaderMaterial).uniforms.uFoamT?.value as THREE.Texture | undefined;
    const foamT = oceanFoam ?? foamTexture(full ? 8 : 4);

    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      uniforms: {
        ...U,
        ...uWave4,
        ...uWetSand,
        uO: { value: new THREE.Vector2() },
        uZ: { value: ocean.depthTex },
        uFoamT: { value: foamT },
        uSurfT: { value: 0 },
      },
      vertexShader: /* glsl */ `
        ${WAVE_HEAD}
        uniform vec2 uO;
        uniform sampler2D uZ;
        uniform float uSwashT, uSwashSea;
        varying vec2 vQ, vShoreDir;
        varying vec3 vP;
        varying float vDep, vSlope, vShel, vFade, vLift;

        float bedAt(vec2 q) {
          vec2 u = vec2(q.x / (2.0 * uHalf.x) + 0.5, 0.5 - q.y / (2.0 * uHalf.y));
          return textureLod(uZ, clamp(u, vec2(0.001), vec2(0.999)), 0.0).r;
        }

        void main() {
          vec2 q = uO + vec2(position.x, -position.z);
          float dist = length(position.xz);
          float z = bedAt(q);
          // 4-tap finite difference gives onshore unit vector (pointing up the beach) and local slope.
          float dZ = 4.0;
          vec2 gZ = vec2(bedAt(q + vec2(dZ, 0.0)) - bedAt(q - vec2(dZ, 0.0)), bedAt(q + vec2(0.0, dZ)) - bedAt(q - vec2(0.0, dZ))) / (2.0 * dZ);
          float slope = length(gZ);
          vec2 shoreDir = slope > 1e-4 ? gZ / slope : vec2(0.0, 1.0);

          float h = 0.0;
          vec2 n = vec2(0.0);
          ${WAVE_GLSL}
          float sh = shel(q);
          float dep = h - z;

          float gentle = 1.0 - smoothstep(0.05, 0.22, slope);
          float exposed = smoothstep(0.14, 0.55, sh);
          // Shoaling breaker crest lift: pitches slightly up as depth falls through 2.4..0.55 m.
          float sCoord = dot(q, shoreDir);
          float bPhase = uSwashT * 0.78 - sCoord * 0.34;
          float bWave = pow(max(0.0, sin(bPhase)), 3.0);
          float bBand = smoothstep(0.32, 0.95, dep) * (1.0 - smoothstep(1.85, 2.95, dep));
          float lift = bWave * bBand * gentle * exposed * clamp(uSwashSea, 0.25, 2.0) * 0.22;

          // Seamless vertical placement: exact WAVE_GLSL height offshore, gliding just above sand in swash.
          float y = dep > 0.10 ? h + lift + 0.022 : max(h + 0.022, z + 0.038);
          vec4 wp = modelMatrix * vec4(position.x, y, position.z, 1.0);
          vQ = q;
          vP = wp.xyz;
          vDep = dep;
          vSlope = slope;
          vShel = sh;
          vShoreDir = shoreDir;
          vLift = lift;
          vFade = smoothstep(138.0, 102.0, dist);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform sampler2D uFoamT;
        uniform float uSurfT, uSwashT, uSwashSea;
        varying vec2 vQ, vShoreDir;
        varying vec3 vP;
        varying float vDep, vSlope, vShel, vFade, vLift;
        ${SKY_GLSL}

        void main() {
          if (vFade < 0.004 || vSlope > 0.23 || vDep > 3.35 || vDep < -0.78) discard;
          float gentle = 1.0 - smoothstep(0.05, 0.21, vSlope);
          float exposed = smoothstep(0.14, 0.52, vShel);
          float seaK = clamp(uSwashSea, 0.25, 2.1);

          vec2 sDir = normalize(vShoreDir + 1e-5);
          vec2 aDir = vec2(-sDir.y, sDir.x);
          float sCoord = dot(vQ, sDir);
          float aCoord = dot(vQ, aDir);

          // Curved along-shore wave phase so rollers peel along beaches rather than breaking as straight bars.
          float alongN = texture2D(uNoise, vQ / 58.0 + vec2(0.13, 0.29)).r * 6.28318;
          float fineN = texture2D(uNoise, vQ / 13.5).g;
          vec2 scroll = sDir * (uSurfT * 1.15);

          // Cellular bubble lace from shared foam sheet (two rotated scales).
          vec2 f1 = texture2D(uFoamT, (vQ - scroll * 0.55) / 8.8).rg;
          vec2 f2 = texture2D(uFoamT, (mat2(0.42, 0.91, -0.91, 0.42) * (vQ - scroll * 0.85)) / 3.1 + 0.23).rg;
          float lace = clamp((f1.r * 0.58 + f2.r * 0.42 - 0.14) * 1.42, 0.0, 1.0);
          float fineLace = clamp(f2.g * 0.65 + f1.g * 0.35, 0.0, 1.0);

          // 1. Outer & mid breaking rollers (dep 0.35..2.85 m on exposed beaches).
          float ph1 = uSwashT * 0.78 - sCoord * 0.34 + alongN * 0.72 + (fineN - 0.5) * 1.4;
          float ph2 = uSwashT * 0.49 - sCoord * 0.23 + alongN * 0.48 + 2.1;
          float crest1 = pow(max(0.0, sin(ph1)), 4.0);
          float trail1 = smoothstep(0.10, 0.85, sin(ph1 - 0.65)) * (0.45 + 0.55 * lace);
          float crest2 = pow(max(0.0, sin(ph2)), 4.5);
          float breakerBand = smoothstep(0.24, 0.75, vDep) * (1.0 - smoothstep(1.85, 3.05, vDep));
          float breakerFoam = (crest1 * (0.65 + 0.55 * lace) + trail1 * 0.42 + crest2 * 0.55 * lace)
            * breakerBand * exposed * smoothstep(0.18, 0.85, seaK);

          // 2. Inner surf bore washing through 0.05..0.95 m shallows.
          float boreBand = smoothstep(-0.04, 0.28, vDep) * (1.0 - smoothstep(0.62, 1.35, vDep));
          float boreWave = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(ph1 + 0.9), 2.0);
          float boreFoam = boreBand * boreWave * smoothstep(0.24, 0.78, lace + 0.22 * fineN) * (0.30 + 0.70 * exposed);

          // 3. Thin translucent swash sheet running up onto wet sand (synced to wetsand.ts).
          float hgt = -vDep;
          float swPhA = uSwashT * 0.78 - hgt * 2.8 + alongN;
          float swPhB = uSwashT * 0.49 - hgt * 1.9 + alongN * 0.65 + 1.9;
          float surge = max(pow(0.5 + 0.5 * sin(swPhA), 1.55), pow(0.5 + 0.5 * sin(swPhB), 1.85) * 0.84);
          float maxReach = (0.28 + 0.32 * seaK) * (0.84 + 0.32 * fineN);
          float curEdge = maxReach * (0.14 + 0.86 * surge);
          float sheetMask = (1.0 - smoothstep(curEdge - 0.04, curEdge + 0.07, hgt)) * smoothstep(0.55, 0.04, vDep);
          float lipLine = exp(-pow((hgt - curEdge) / 0.065, 2.0)) * (0.45 + 0.55 * surge) * (0.48 + 0.52 * fineLace);
          float swashSheet = sheetMask * (0.16 + 0.34 * lace) * (0.35 + 0.65 * surge);
          float swashFoam = (swashSheet + lipLine * 0.92) * (0.35 + 0.65 * exposed);

          // Combine aerated whitewater and soft translucent bore film.
          float foamA = clamp((breakerFoam * 0.95 + boreFoam * 0.72 + swashFoam * 0.88) * gentle * vFade, 0.0, 0.94);
          if (foamA < 0.008) discard;

          // Physically grounded lighting: soft ambient sky + warm sun key + crest highlight, fogged by air().
          float sunK = smoothstep(-0.04, 0.22, uKey.y);
          float crestLit = clamp(0.42 + 0.58 * sunK + vLift * 1.8, 0.0, 1.35);
          vec3 aerated = mix(vec3(0.74, 0.89, 0.91), vec3(0.97, 0.99, 1.0), clamp(breakerFoam * 0.85 + lipLine * 0.9 + fineLace * 0.3, 0.0, 1.0));
          vec3 col = aerated * (uAmb * 0.86 + uSunC * (0.14 + 0.30 * crestLit));
          // Subtle dusk/night visibility clamp so surf stays softly luminous in moonlight without glowing neon.
          col = air(col, vP);
          gl_FragColor = vec4(col, foamA);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 51;
  }

  /** Snaps the local surf patch around the camera and updates animation time. */
  update(camX: number, camY: number, t: number) {
    if (this.disposed) return;
    const sx = Math.round(camX / this.step) * this.step;
    const sy = Math.round(camY / this.step) * this.step;
    this.mat.uniforms.uO.value.set(sx, sy);
    this.mat.uniforms.uSurfT.value = t % 4096;
    this.mesh.position.set(sx, 0, -sy);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
