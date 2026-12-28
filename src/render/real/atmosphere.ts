// Sky, light and haze. One GLSL sky function colours the dome, the water's reflections and the distance haze,
// so everything agrees at any time of day.
import * as THREE from 'three';
import { clamp } from '../../sim/world.ts';
import { moonAt, sunAt } from '../view.ts';
import { COVER_GLSL, Clouds } from './clouds.ts';
import { noiseTexture } from './textures.ts';
import { SHADE_GLSL, shaded, uShade } from './shade.ts';
import { light } from '../level.ts';
import { LEAN_GLSL, lean } from './lean.ts';

type V3 = [number, number, number];
interface Key { zen: V3; hor: V3; horS: V3; sun: V3; amb: V3; gnd: V3; cl: V3; cd: V3; haze: number; exp: number; stars: number; glow: number; env: number }
// Keyed by sun altitude in degrees. Linear light.
const KEYS: [number, Key][] = [
  [-16, { zen: [0.006, 0.010, 0.028], hor: [0.030, 0.038, 0.070], horS: [0.050, 0.050, 0.078], sun: [0.20, 0.27, 0.42], amb: [0.045, 0.062, 0.115], gnd: [0.02, 0.022, 0.03], cl: [0.050, 0.056, 0.085], cd: [0.016, 0.020, 0.036], haze: 0.75, exp: 1.75, stars: 1, glow: 0.25, env: 1.5 }],
  [-6, { zen: [0.018, 0.036, 0.128], hor: [0.105, 0.098, 0.205], horS: [0.74, 0.235, 0.105], sun: [0.0, 0.0, 0.0], amb: [0.11, 0.13, 0.23], gnd: [0.035, 0.032, 0.045], cl: [0.30, 0.15, 0.17], cd: [0.055, 0.055, 0.095], haze: 0.8, exp: 1.5, stars: 0.45, glow: 0.6, env: 1.35 }],
  [-1, { zen: [0.052, 0.104, 0.315], hor: [0.35, 0.225, 0.355], horS: [1.95, 0.64, 0.20], sun: [1.4, 0.44, 0.12], amb: [0.24, 0.24, 0.36], gnd: [0.07, 0.055, 0.06], cl: [1.40, 0.45, 0.25], cd: [0.18, 0.13, 0.235], haze: 0.9, exp: 1.18, stars: 0.05, glow: 1, env: 1.15 }],
  [5, { zen: [0.035, 0.102, 0.369], hor: [0.47, 0.26, 0.36], horS: [2.40, 0.72, 0.175], sun: [6.2, 3.0, 1.12], amb: [0.34, 0.41, 0.62], gnd: [0.13, 0.10, 0.09], cl: [2.05, 1.05, 0.52], cd: [0.35, 0.30, 0.41], haze: 0.72, exp: 0.88, stars: 0, glow: 1, env: 1 }],
  [18, { zen: [0.026, 0.132, 0.475], hor: [0.54, 0.69, 0.87], horS: [1.02, 0.95, 0.82], sun: [6.2, 4.9, 3.5], amb: [0.52, 0.56, 0.68], gnd: [0.23, 0.21, 0.18], cl: [1.55, 1.42, 1.25], cd: [0.50, 0.56, 0.66], haze: 0.5, exp: 0.84, stars: 0, glow: 0.6, env: 1 }],
  [48, { zen: [0.012, 0.096, 0.39], hor: [0.42, 0.68, 0.98], horS: [0.56, 0.76, 0.98], sun: [7.4, 6.7, 5.7], amb: [0.62, 0.66, 0.74], gnd: [0.30, 0.29, 0.26], cl: [1.85, 1.85, 1.82], cd: [0.62, 0.72, 0.88], haze: 0.30, exp: 0.84, stars: 0, glow: 0.35, env: 1 }],
];

export const U = {
  ...uShade,
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Vector3() }, uZen: { value: new THREE.Vector3() }, uHor: { value: new THREE.Vector3() }, uHorS: { value: new THREE.Vector3() }, uAmb: { value: new THREE.Vector3() }, uCl: { value: new THREE.Vector3() }, uCd: { value: new THREE.Vector3() },
  uHaze: { value: 0 }, uStars: { value: 0 }, uGlowK: { value: 1 }, uNight: { value: 0 }, uT: { value: 0 }, uNoise: { value: null as THREE.Texture | null }, uSkyA: { value: null as THREE.Texture | null }, uSkyB: { value: null as THREE.Texture | null }, uSkyK: { value: 0 }, uCloudLod: { value: 0.4 }, uDisc: { value: 1 }, uKey: { value: new THREE.Vector3(0, 1, 0) }, uFog: { value: 0 }, uBank: { value: new THREE.Vector4() }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uTurn: { value: new THREE.Matrix3() }, uMurk: { value: 0 }, /** What the camera is looking at, and how wide a view of it trees near the line to it leave open. 0 for no such view. */ uSee: { value: new THREE.Vector4() }, /** 0 for a cool bay's colours and buildings, 1 for a warm coast's. */ uLook: { value: 0 },
};

export const SKY_GLSL = /* glsl */ `
uniform vec3 uSun, uSunC, uZen, uHor, uHorS, uAmb, uCl, uCd, uKey, uMoon; uniform mat3 uTurn; uniform vec4 uBank; uniform float uLook, uFog, uHaze, uStars, uGlowK, uNight, uT, uDisc; uniform sampler2D uNoise, uSkyA, uSkyB; uniform float uSkyK, uCloudLod;
${COVER_GLSL}
${SHADE_GLSL}
// How much sun reaches a point between the clouds.
float sunThrough(vec3 p) { float up = smoothstep(0.10, 0.34, uKey.y); if (up < 0.01) return 1.0; vec2 q = p.xz + uKey.xz * (1400.0 / uKey.y); return 1.0 - 0.62 * up * cloudCover(q) * (1.0 - uNight); }
vec3 skyBase(vec3 d) {
  float h = max(d.y, 0.0), s = dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5)) * 0.5 + 0.5, m = max(dot(d, uSun), 0.0);
  vec3 c = mix(mix(uHor, uHorS, s * s * s * exp(-h * 4.1)), uZen, 1.0 - exp(-h * 6.8));
  return c + uHorS * uGlowK * (pow(m, 6.0) * 0.16 + pow(m, 48.0) * 0.5) * exp(-h * 1.2);
}
// The marched clouds: rgb already weighted by cover, and cover in w. Higher lod blurs them, as rough water does.
vec4 clouds(vec3 d, float lod) {
  if (d.y < 0.004) return vec4(0.0);
  vec2 u = vec2(atan(d.x, d.z) * 0.15915494 + 0.5, sqrt(d.y)); vec4 k = mix(textureLod(uSkyA, u, max(lod, uCloudLod)), textureLod(uSkyB, u, max(lod, uCloudLod)), uSkyK);
  if (lod < 1.0) { vec2 p = d.xz / (d.y + 0.22); float n = texture2D(uNoise, p * 0.62).g + texture2D(uNoise, p * 1.7).g * 0.6 - 0.8, a = clamp(k.b + n * 0.75 * k.b * (1.0 - k.b), 0.0, 1.0); k *= a / max(k.b, 1e-3); }
  float m = max(dot(d, uSun), 0.0), thin = 1.0 - k.b; vec3 c = uCl * k.r * (1.12 + 0.55 * (1.0 - smoothstep(0.0, 0.30, uSun.y)) + 1.6 * pow(m, 9.0) * (0.35 + thin) + 2.2 * pow(m, 60.0) * thin) + uCd * k.g;
  float f = smoothstep(0.004, 0.10, d.y); return vec4(c, k.b) * f;
}
vec3 skyFull(vec3 d) {
  vec3 c = skyBase(d); vec4 k = clouds(d, 0.0);
  float sd = dot(d, uSun), disc = max(sd, 0.0);
  // The earth's shadow and the rose band just above it rise opposite the setting sun.
  float twilight = (1.0 - smoothstep(0.0, 0.19, abs(uSun.y + 0.045))) * (1.0 - uMurk);
  float belt = (d.y + uSun.y - 0.055) * 11.0;
  c += twilight * (0.5 - 0.5 * sd) * exp2(-belt * belt) * vec3(0.16, 0.041, 0.034);
  if (uStars > 0.01 && d.y > 0.0) {
    // A sky-fixed noise lookup keeps stars sharp even where the grid crosses a mip boundary.
    vec3 e = uTurn * d, a = abs(e);
    vec2 g = (a.y > max(a.x, a.z) ? e.xz / a.y + step(0.0, -e.y) * 11.0 : a.x > a.z ? e.yz / a.x + 3.0 : e.xy / a.z + 7.0) * 150.0;
    vec4 r = textureLod(uNoise, (floor(g) + 0.5) / 256.0, 0.0);
    float tw = 0.86 + 0.14 * sin(uT * 2.0 + r.a * 900.0);
    vec2 delta = fract(g) - 0.5 - (r.rg - 0.5) * 0.6;
    float star = step(0.955, r.a) * exp2(-dot(delta, delta) * 96.0) * (0.12 + 1.9 * pow(fract(r.a * 57.0), 4.0)) * tw;
    vec3 starlight = mix(vec3(1.0, 0.76, 0.55), vec3(0.67, 0.82, 1.0), r.b) * star;
    if (uCloudLod < 1.0) {
      // Two scales of interstellar dust interrupt a narrow band on the rotating celestial sphere.
      vec2 dust = textureLod(uNoise, e.xy * 0.57 + e.z * vec2(0.24, -0.42), 0.7).rg;
      float lat = dot(e, vec3(0.411, 0.752, -0.515)) + (dust.x - 0.5) * 0.14;
      float band = exp2(-lat * lat * 39.0) * (0.4 + 0.6 * dust.y);
      float lane = smoothstep(0.0, 0.045, abs(lat + 0.05 * (dust.y - 0.5)));
      starlight += vec3(0.026, 0.031, 0.046) * band * (0.27 + lane) * (0.25 + dust.x);
    }
    c += starlight * uStars * smoothstep(0.0, 0.25, d.y);
    float md = max(dot(d, uMoon), 0.0);
    c += vec3(0.55, 0.65, 0.85) * (pow(md, 900.0) * 0.35 + pow(md, 30.0) * 0.035) * uStars;
    if (md > 0.99987) {
      // The relief moves with the moon, independent of the direction of the camera.
      vec3 east = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0)));
      vec2 uv = vec2(dot(d, east), dot(d, cross(east, uMoon))) * 76.7;
      float limb = sqrt(max(0.0, 1.0 - dot(uv, uv)));
      vec2 rock = textureLod(uNoise, uv * 0.13 / (0.7 + limb) + 0.51, 0.0).rg;
      float maria = smoothstep(0.35, 0.68, rock.r + 0.13 * (rock.g - 0.5));
      vec3 lunar = mix(vec3(1.0, 0.68, 0.39), vec3(0.92, 0.95, 1.0), smoothstep(0.0, 0.32, d.y));
      c = mix(c, lunar * (0.62 + limb) * (0.68 + maria * 0.72), smoothstep(0.99990, 0.99993, md) * uStars);
    }
  }
  c += uSunC * (9.0 * smoothstep(0.99986, 0.99994, disc) + 0.55 * pow(disc, 2600.0) + 0.10 * pow(disc, 260.0)) * uDisc;
  // Strong forward scattering along thin edges, extinguished in dense cloud.
  vec3 rim = uSunC * uDisc * (k.a * (1.0 - k.a)) * pow(disc, 36.0) * 0.78;
  return c * (1.0 - k.a) + k.rgb + rim;
}
// How clear the air is all the way out along a direction. The haze lies low, so in fog the sky goes first at the horizon, and towers fade into it.
float clearSky(vec3 d) { return exp(-uHaze * 240.0 * smoothstep(0.0004, 0.0026, uHaze) / max(d.y, 0.02)); } // thin haze leaves the clouds alone
// The summer fog bank: a low layer that lies off the coast, pours in through a gap in it and thins out over the water behind. uBank says where (Meta.fogbank).
float bank(vec3 p) { float west = min(1.0, smoothstep(uBank.x, uBank.y, p.x) * smoothstep(uBank.w, uBank.w * 0.4, abs(-p.z - uBank.z)) + smoothstep(uBank.y - 700.0, uBank.y - 2900.0, p.x)); if (west < 0.01) return 0.0;
  float n = texture2D(uNoise, p.xz / 5200.0 + uT * vec2(0.0011, 0.0002)).r * 0.65 + texture2D(uNoise, p.xz / 1500.0 + uT * vec2(0.0021, 0.0)).r * 0.35, top = 18.0 + 135.0 * n * west; return west * smoothstep(top + 28.0, top - 22.0, p.y) * smoothstep(0.22, 0.55, n + west * 0.25); }
vec4 fogBank(vec3 ro, vec3 v, float L) {
  if (uFog < 0.01 || min(ro.x, ro.x + v.x * L) > uBank.x) return vec4(0.0);
  float a = 0.0, b = L; if (v.x < -1e-4) a = max(0.0, (uBank.x - ro.x) / v.x); if (v.y > 1e-4) b = min(b, (190.0 - ro.y) / v.y); if (v.x < -1e-4) b = min(b, (uBank.y - 4600.0 - ro.x) / v.x); if (b <= a) return vec4(0.0);
  float od = 0.0, st = (b - a) / 6.0; for (int i = 0; i < 6; i++) od += bank(ro + v * (a + st * (float(i) + 0.5))); od *= st * 0.0019 * uFog;
  float s = pow(max(dot(v, uSun), 0.0), 4.0); return vec4(mix(uCd, uCl, 0.42 + 0.3 * smoothstep(-0.02, 0.2, uSun.y)) * 0.86 + uCl * s * 0.55 + vec3(1.0, 0.6, 0.3) * uNight * 0.02, 1.0 - exp(-od)); }
vec3 air(vec3 c, vec3 p) {
  vec3 v = p - cameraPosition; float L = length(v); v /= max(L, 1e-3); float b = 1.0 / 240.0, y = v.y * L * b;
  float od = uHaze * L * exp(-max(cameraPosition.y, 0.0) * b) * (abs(y) > 1e-3 ? (1.0 - exp(-y)) / y : 1.0);
  vec4 fb = fogBank(cameraPosition, v, L); c = mix(c, fb.rgb, fb.a); return mix(c, skyBase(normalize(vec3(v.x, max(v.y, 0.0) + 0.015, v.z))), 1.0 - exp(-od));
}
`;

/** Adds the shared haze and the shade of clouds, land and buildings (and optionally more shader code) to a built-in material. `lift` is how far above the shade map, in metres, a surface must be thought of so that it doesn't shade itself. */
export function air<T extends THREE.Material>(m: T, key = '', patch?: (s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) => void, lift = 1): T {
  m.onBeforeCompile = (s) => {
    if (light()) { lean(s as never); patch?.(s as never); return; }
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wA = vec4(transformed, 1.0);\n#ifdef USE_BATCHING\nwA = batchingMatrix * wA;\n#endif\n#ifdef USE_INSTANCING\nwA = instanceMatrix * wA;\n#endif\nvWp = (modelMatrix * wA).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp;\n${SKY_GLSL}`).replace('#include <fog_fragment>', 'gl_FragColor.rgb = air(gl_FragColor.rgb, vWp);');
    s.fragmentShader = shaded(s.fragmentShader, `sunThrough(vWp) * landSun(vWp, inverseTransformDirection(normal, viewMatrix), ${lift.toFixed(1)})`, 'skyOpen(vWp, inverseTransformDirection(normal, viewMatrix))');
    patch?.(s as never);
  };
  m.customProgramCacheKey = () => `${light() ? 'lean' : 'air'}-${key}`; return m;
}

/** PMREM environment map rebuild thresholds; throttled under high time acceleration so 10x/20x speed never hitches. */
export function pmremPolicy(rate: number): { hourDelta: number; murkDelta: number; minMs: number } {
  if (rate > 2) {
    const k = Math.min(rate, 20) / 2;
    return {
      hourDelta: 0.018 * Math.min(8, 1.5 + k * 0.65),
      murkDelta: 0.12,
      minMs: Math.round(clamp(700 + k * 180, 900, 2500)),
    };
  }
  return { hourDelta: 0.018, murkDelta: 0.05, minMs: 140 };
}

/** The sky for the light level: the same colours, sun, moon and stars, with flat clouds painted from the noise picture. */
function paintedSky(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform mat3 uTurn; ${LEAN_GLSL} void main() { vec3 d = normalize(vD), c = skyBase(normalize(vec3(d.x, max(d.y, 0.0) + 0.015, d.z)));
      if (d.y > 0.004) { float clear = exp(-uHaze * 240.0 * smoothstep(0.0004, 0.0026, uHaze) / max(d.y, 0.02)), cover = 0.0; vec2 p = d.xz / (d.y + 0.11) + uT * vec2(0.0016, 0.0003); float a = texture2D(uNoise, p * 0.090 + 0.13).r, n = a * 0.36 + texture2D(uNoise, p * 0.254).r * 0.40 + texture2D(uNoise, p * 0.65).g * 0.24;
        cover = smoothstep(0.425 - 0.36 * uMurk, 0.63 - 0.30 * uMurk, n) * smoothstep(0.004, 0.13, d.y); float lit = clamp(0.62 + (a - texture2D(uNoise, (p + uKey.xz * 0.45) * 0.090 + 0.13).r) * 1.9 - cover * 0.22, 0.0, 1.0);
        if (uStars > 0.01) { vec3 e = uTurn * d, q = abs(e); vec2 g = (q.y > max(q.x, q.z) ? e.xz / q.y + step(0.0, -e.y) * 11.0 : q.x > q.z ? e.yz / q.x + 3.0 : e.xy / q.z + 7.0) * 150.0, f = fract(g) - 0.5; vec4 r = textureLod(uNoise, (floor(g) + 0.5) / 256.0, 0.0); c += step(0.965, r.a) * mix(vec3(1.0, 0.79, 0.61), vec3(0.72, 0.84, 1.0), r.b) * (1.0 - smoothstep(0.0, 0.22, length(f - (r.rg - 0.5) * 0.5))) * (0.15 + 1.7 * pow(fract(r.a * 57.0), 4.0)) * uStars * smoothstep(0.0, 0.25, d.y); float md = max(dot(d, uMoon), 0.0); c = mix(c + vec3(0.55, 0.65, 0.85) * pow(md, 600.0) * 0.4 * uStars, vec3(1.7, 1.75, 1.8), smoothstep(0.99990, 0.99993, md) * uStars); }
        float sd = max(dot(d, uSun), 0.0); c += uSunC * (9.0 * smoothstep(0.99986, 0.99994, sd) + 0.55 * pow(sd, 2600.0) + 0.10 * pow(sd, 260.0)) * uDisc; vec3 bank = mix(uCd * 0.58, uCl, lit * lit);
        vec3 fringe = (uCl + uSunC * 0.38) * (1.0 - cover) * (0.42 + 2.5 * pow(sd, 12.0));
        c = mix(c, bank + fringe, cover * 0.95 * clear); }
      gl_FragColor = vec4(mix(c, uAmb * vec3(0.03, 0.10, 0.13), (1.0 - smoothstep(-0.08, -0.03, d.y))), 1.0); }` })); m.frustumCulled = false; m.renderOrder = 100; return m;
}

const POLE = new THREE.Vector3(0, Math.sin(0.6602), -Math.cos(0.6602));
export class Atmosphere {
  readonly dome: THREE.Mesh; readonly sun = new THREE.DirectionalLight(0xffffff, 1); readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  exposure = 1; hour = 18.4; private to = 18.4; private pm: THREE.PMREMGenerator | null = null; private envScene = new THREE.Scene(); private env: THREE.WebGLRenderTarget | null = null; private envAt = -99; private envHour = -1; private envAlt = 99; envK = 1; alt = 0; private r: THREE.WebGLRenderer; private clouds: Clouds | null = null; private fresh = true; private turn = new THREE.Matrix4();

  constructor(r: THREE.WebGLRenderer, low = false) { this.r = r; U.uCloudLod.value = low ? 1.0 : 0.4;
    U.uNoise.value ??= noiseTexture(); if (light()) { this.dome = paintedSky(); return; } this.clouds = new Clouds(r, U, low);
    const vs = 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }';
    const mat = (body: string) => new THREE.ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: `varying vec3 vD; ${SKY_GLSL}\n void main() { vec3 d = normalize(vD); ${body} }`, side: THREE.BackSide, depthWrite: false, depthTest: true });
    const g = new THREE.SphereGeometry(1, 48, 24); this.dome = new THREE.Mesh(g, mat('vec3 c = d.y < 0.0 ? skyBase(vec3(d.x, 0.0, d.z)) : mix(skyBase(normalize(vec3(d.x, d.y + 0.015, d.z))), skyFull(d), clearSky(d)); vec4 fb = fogBank(cameraPosition, d, 12000.0); c = mix(c, uAmb * vec3(0.03, 0.10, 0.13), (1.0 - smoothstep(-0.08, -0.03, d.y))); gl_FragColor = vec4(mix(c, fb.rgb, fb.a * 0.8), 1.0);')); this.dome.frustumCulled = false; this.dome.renderOrder = 100;
    // The reflection probe sees sky above and dark water below.
    const e = new THREE.Mesh(g, mat('vec3 s = skyBase(d); vec4 k = clouds(d, 1.0) * clearSky(d); s = s * (1.0 - k.a) + k.rgb; vec3 w = skyBase(normalize(vec3(d.x, 0.25, d.z))) * 0.22 + uAmb * vec3(0.01, 0.035, 0.05); gl_FragColor = vec4(mix(w, s, smoothstep(-0.03, 0.03, d.y)), 1.0);')); e.frustumCulled = false; this.envScene.add(e); this.pm = new THREE.PMREMGenerator(r);
  }
  /** 0 under a fair sky to 1 beneath solid grey, how far anyone can see in metres, and a flash of lightning dying away. */
  murk = 0; sight = Infinity; bolt = 0; private envMurk = 0; private grey = new THREE.Vector3();
  /** Takes the colour and most of the sun out of the sky as cloud closes in, and brings the haze up to where the weather puts it. */
  private overcast() {
    const g = this.murk; U.uMurk.value = g; U.uHaze.value = Math.max(U.uHaze.value, 3.2 / this.sight); if (g > 0.005) {
      const h = U.uHor.value, l = h.x * 0.25 + h.y * 0.5 + h.z * 0.25; for (const [u, k] of [[U.uHor, 0.82], [U.uHorS, 0.86], [U.uZen, 0.60]] as const) u.value.lerp(this.grey.set(l * 0.96, l, l * 1.05).multiplyScalar(k), g * 0.9);
      U.uCl.value.multiplyScalar(1 - 0.5 * g); U.uCd.value.multiplyScalar(1 - 0.3 * g); U.uSunC.value.multiplyScalar(1 - 0.62 * g); U.uAmb.value.multiplyScalar(1 - 0.12 * g); U.uGlowK.value *= 1 - g; U.uDisc.value *= Math.max(0, 1 - g * 1.4); U.uStars.value *= Math.max(0, 1 - g * 1.4); this.exposure *= 1 + 0.12 * g; }
  }
  setHour(h: number, instant = false) { this.to = h; if (instant) this.hour = h; }
  get target() { return this.to; }

  update(dt: number, t: number, scene: THREE.Scene, rate = 1) {
    const d = ((this.to - this.hour + 36) % 24) - 12; this.hour = (this.hour + (Math.abs(d) < 0.002 ? d : d * (1 - Math.exp(-dt * 1.6))) + 24) % 24; /* the short way round midnight */ U.uT.value = t;
    const [e, up, n] = sunAt(this.hour), alt = (Math.asin(up) * 180) / Math.PI; this.alt = alt; let i = 0; while (i < KEYS.length - 2 && alt > KEYS[i + 1][0]) i++;
    const [a0, a] = KEYS[i], [b0, b] = KEYS[i + 1]; let k = clamp((alt - a0) / (b0 - a0), 0, 1); k = k * k * (3 - 2 * k); const mix = (x: number, y: number) => x + (y - x) * k, set = (u: { value: THREE.Vector3 }, x: V3, y: V3) => u.value.set(mix(x[0], y[0]), mix(x[1], y[1]), mix(x[2], y[2]));
    U.uSun.value.set(e, up, -n).normalize(); set(U.uSunC, a.sun, b.sun); set(U.uZen, a.zen, b.zen); set(U.uHor, a.hor, b.hor); set(U.uHorS, a.horS, b.horS); set(U.uAmb, a.amb, b.amb); set(U.uCl, a.cl, b.cl); set(U.uCd, a.cd, b.cd);
    U.uHaze.value = mix(a.haze, b.haze) / 9000; U.uStars.value = mix(a.stars, b.stars); U.uGlowK.value = mix(a.glow, b.glow); U.uNight.value = clamp((4 - alt) / 7, 0, 1); U.uDisc.value = clamp((alt + 1.2) / 1.5, 0, 1); this.exposure = mix(a.exp, b.exp); this.envK = mix(a.env, b.env); this.overcast();
    { const m = moonAt(this.hour); U.uMoon.value.set(m[0], m[1], -m[2]).normalize(); this.turn.makeRotationAxis(POLE, (this.hour / 24) * Math.PI * 2); U.uTurn.value.setFromMatrix4(this.turn); } // the stars wheel about the pole
    // The key light is the sun until it sets, then the moon.
    if (alt > -5) U.uKey.value.copy(U.uSun.value).setY(Math.max(0.035, U.uSun.value.y)).normalize(); else U.uKey.value.copy(U.uMoon.value).setY(Math.max(0.12, U.uMoon.value.y)).normalize();
    const s = U.uSunC.value, m = Math.max(s.x, s.y, s.z, 1e-4); this.sun.color.setRGB(s.x / m, s.y / m, s.z / m); this.sun.intensity = m * 0.9; const am = U.uAmb.value; this.hemi.color.setRGB(am.x, am.y, am.z); this.hemi.groundColor.setRGB(mix(a.gnd[0], b.gnd[0]), mix(a.gnd[1], b.gnd[1]), mix(a.gnd[2], b.gnd[2])); this.hemi.intensity = 1.1 + 0.55 * clamp(alt / 25, 0, 1); if (this.bolt > 0.01) { this.exposure *= 1 + this.bolt * (0.5 + 2.2 * U.uNight.value); this.hemi.intensity += this.bolt * 3; this.bolt *= Math.exp(-dt * 7); }
    const e0 = this.sun.target.position; if (!this.clouds || !this.pm) { this.hemi.intensity *= 1.7; return; } /* no light from a mirrored sky at the light level, so the plain sky light makes up for it */ this.clouds.update(this.r, e0.x, e0.z, this.fresh, rate); this.fresh = false;
    const now = performance.now(), deepNight = alt < -16 && this.envAlt < -16, pol = pmremPolicy(rate);
    const dHour = this.envHour < 0 ? 24 : Math.abs(((this.hour - this.envHour + 36) % 24) - 12);
    if ((!this.env || (!deepNight && dHour > pol.hourDelta) || Math.abs(this.murk - this.envMurk) > pol.murkDelta) && now - this.envAt > pol.minMs) { const old = this.env; this.env = this.pm.fromScene(this.envScene, 0.01, 0.1, 10); scene.environment = this.env.texture; old?.dispose(); this.envAt = now; this.envHour = this.hour; this.envMurk = this.murk; this.envAlt = alt; }
  }
}

/** Sunlight bouncing off the water onto anything standing beside it, and a dark wet band at the waterline. */
export function byWater<T extends THREE.Material>(m: T, k = 1): T {
  if (light()) return air(m, 'water');
  m.onBeforeCompile = (q) => { q.uniforms.uT = U.uT; q.uniforms.uKey = U.uKey; q.uniforms.uSunC = U.uSunC; q.uniforms.uNoise = U.uNoise; Object.assign(q.uniforms, uShade);
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWat;').replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 wq = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwq = instanceMatrix * wq;\n#endif\nvWat = (modelMatrix * wq).xyz; }');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWat; uniform float uT; uniform vec3 uKey, uSunC; uniform sampler2D uNoise;\n' + SHADE_GLSL).replace('#include <opaque_fragment>', `{ vec3 _wc = cross(dFdx(vWat), dFdy(vWat)); float _wl = length(_wc); vec3 wn = _wl > 1e-6 ? _wc / _wl : vec3(0.0, 1.0, 0.0); float up = max(vWat.y, 0.0), face = clamp(1.0 - abs(wn.y) * 1.1, 0.0, 1.0); vec2 p = vWat.xz * 0.10 + wn.xz * vWat.y * 0.11 + vec2(0.0, vWat.y * 0.05); float a = texture2D(uNoise, p + uT * vec2(0.011, 0.007)).r, b = texture2D(uNoise, p * 1.27 - uT * vec2(0.008, 0.012) + 0.37).r; float a2 = texture2D(uNoise, p * 2.3 + uT * vec2(-0.017, 0.012)).r, b2 = texture2D(uNoise, p * 2.9 + uT * vec2(0.013, -0.015) + 0.6).r; float c = pow(clamp(1.0 - abs(a - b) * 4.0, 0.0, 1.0), 2.0) * 0.6 + pow(clamp(1.0 - abs(a2 - b2) * 4.5, 0.0, 1.0), 2.0) * 0.6;
      outgoingLight *= 1.0 - 0.34 * smoothstep(0.42, 0.10, vWat.y + (a - 0.5) * 0.35); outgoingLight += diffuseColor.rgb * uSunC * smoothstep(0.02, 0.30, uKey.y) * c * face * exp(-up * 0.85) * ${(0.095 * k).toFixed(3)}; }\n#include <opaque_fragment>`); q.fragmentShader = shaded(q.fragmentShader, 'landSun(vWat, vec3(0.0), 1.0)', '1.0'); };
  m.customProgramCacheKey = () => `water${k}`; return m;
}
