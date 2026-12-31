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
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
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

          float gentle = 1.0 - smoothstep(0.06, 0.24, slope);
          float exposed = smoothstep(0.08, 0.42, sh);
          // Shoaling breaker crest lift driven by depth contours (vDep) so rollers wrap naturally around curved bays without world-coord aliasing.
          float bPhase = uSwashT * 1.15 - dep * 3.8;
          float bWave = pow(max(0.0, sin(bPhase)), 2.5);
          float bBand = smoothstep(0.20, 0.85, dep) * (1.0 - smoothstep(1.85, 2.85, dep));
          float lift = bWave * bBand * gentle * (0.35 + 0.65 * exposed) * clamp(uSwashSea, 0.35, 2.0) * 0.26;

          // Seamless vertical placement: clears Ocean chop in breaking band, glides cleanly above sand in swash.
          float y = dep > 0.12 ? h + lift + 0.10 : max(h + 0.06, z + 0.048);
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
          if (vFade < 0.004 || vSlope > 0.24 || vDep > 3.10 || vDep < -0.78) discard;
          float gentle = 1.0 - smoothstep(0.06, 0.23, vSlope);
          float exposed = smoothstep(0.08, 0.42, vShel);
          float seaK = clamp(uSwashSea, 0.35, 2.1);

          vec2 sDir = normalize(vShoreDir + 1e-5);
          // Curved along-shore wave phase so rollers peel organically along beaches rather than breaking in rigid lines.
          float alongN = texture2D(uNoise, vQ / 64.0 + vec2(0.13, 0.29)).r * 6.28318;
          float fineN = texture2D(uNoise, vQ / 14.0).g;
          vec2 scroll = sDir * (uSurfT * 1.15);

          // Cellular bubble lace from shared foam sheet (two rotated scales).
          vec2 f1 = texture2D(uFoamT, (vQ - scroll * 0.45) / 8.8).rg;
          vec2 f2 = texture2D(uFoamT, (mat2(0.42, 0.91, -0.91, 0.42) * (vQ - scroll * 0.75)) / 3.1 + 0.23).rg;
          float lace = clamp((f1.r * 0.58 + f2.r * 0.42 - 0.14) * 1.48, 0.0, 1.0);
          float fineLace = clamp(f2.g * 0.65 + f1.g * 0.35, 0.0, 1.0);

          // 1. Sculpted outer & mid breaking rollers: crisp tumbling lip, translucent aqua curl ahead, lacy undertow streaks behind.
          float ph1 = uSwashT * 1.15 - vDep * 4.4 + alongN * 0.62 + (fineN - 0.5) * 0.85;
          float ph2 = uSwashT * 0.72 - vDep * 2.8 + alongN * 0.45 + 2.1;
          float s1 = sin(ph1), s2 = sin(ph2);
          float crest1 = pow(max(0.0, s1), 8.5);
          float curl1 = pow(max(0.0, sin(ph1 + 0.32)), 4.0) * (1.0 - crest1);
          float trail1 = smoothstep(0.32, 0.92, sin(ph1 - 0.62)) * pow(smoothstep(0.28, 0.82, lace), 1.45);
          float crest2 = pow(max(0.0, s2), 9.0);
          float trail2 = smoothstep(0.36, 0.94, sin(ph2 - 0.55)) * pow(smoothstep(0.32, 0.84, lace), 1.6);
          float breakerBand = smoothstep(0.24, 0.78, vDep) * (1.0 - smoothstep(1.80, 2.85, vDep));
          float whiteRoll = (crest1 * (0.95 + 0.35 * fineLace) + trail1 * 0.46 + crest2 * 0.75 + trail2 * 0.32)
            * breakerBand * (0.35 + 0.65 * exposed) * smoothstep(0.15, 0.75, seaK);
          float aquaCurl = curl1 * breakerBand * (0.35 + 0.65 * exposed) * smoothstep(0.2, 0.8, seaK) * 0.45;

          // 2. Inner surf bore washing through 0.02..1.05 m shallows.
          float boreBand = smoothstep(-0.06, 0.22, vDep) * (1.0 - smoothstep(0.62, 1.24, vDep));
          float boreWave = pow(0.5 + 0.5 * sin(ph1 + 0.95), 3.0);
          float boreFoam = boreBand * boreWave * smoothstep(0.28, 0.80, lace + 0.20 * fineN) * (0.42 + 0.58 * exposed);

          // 3. Thin translucent swash sheet running up onto wet sand (synced to wetsand.ts).
          float hgt = -vDep;
          float swPhA = uSwashT * 0.78 - hgt * 2.8 + alongN;
          float swPhB = uSwashT * 0.49 - hgt * 1.9 + alongN * 0.65 + 1.9;
          float surge = max(pow(0.5 + 0.5 * sin(swPhA), 1.55), pow(0.5 + 0.5 * sin(swPhB), 1.85) * 0.84);
          float maxReach = (0.28 + 0.32 * seaK) * (0.84 + 0.32 * fineN);
          float curEdge = maxReach * (0.14 + 0.86 * surge);
          float sheetMask = (1.0 - smoothstep(curEdge - 0.04, curEdge + 0.08, hgt)) * smoothstep(0.55, 0.02, vDep);
          float lipLine = exp(-pow((hgt - curEdge) / 0.065, 2.0)) * (0.50 + 0.50 * surge) * (0.52 + 0.48 * fineLace);
          float swashSheet = sheetMask * pow(smoothstep(0.28, 0.84, lace), 1.35) * (0.20 + 0.44 * surge);
          float swashFoam = (swashSheet + lipLine * 0.98) * (0.48 + 0.52 * exposed);

          // Combine aerated whitewater, backlit translucent aqua curl, and clean open troughs between sets.
          float rawFoam = whiteRoll * 1.05 + aquaCurl + boreFoam * 0.74 + swashFoam * 0.92;
          float foamA = clamp(rawFoam * smoothstep(0.05, 0.24, rawFoam) * gentle * vFade, 0.0, 0.96);
          if (foamA < 0.008) discard;

          // Physically grounded lighting: backlit translucent turquoise in curling lips, bright aerated white at tumbling crests.
          float sunK = smoothstep(-0.04, 0.22, uKey.y);
          float crestLit = clamp(0.45 + 0.60 * sunK + vLift * 2.2, 0.0, 1.45);
          float whiteMix = clamp((whiteRoll * 1.15 + lipLine * 1.1 + fineLace * 0.22) / max(rawFoam, 0.08), 0.0, 1.0);
          vec3 aerated = mix(vec3(0.32, 0.72, 0.74), vec3(0.97, 0.99, 1.0), smoothstep(0.18, 0.88, whiteMix));
          vec3 col = aerated * (uAmb * 0.88 + uSunC * (0.14 + 0.32 * crestLit));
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
