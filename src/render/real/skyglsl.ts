// The sky as the shaders know it: what they are told about sun, cloud and haze, and the one function that says what colour the sky is.
import * as THREE from 'three';
import { COVER_GLSL } from './clouds.ts';
import { next } from '../look.ts';
import { SHADE_GLSL, uShade } from './shade.ts';

export const U = {
  ...uShade,
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Vector3() }, uZen: { value: new THREE.Vector3() }, uHor: { value: new THREE.Vector3() }, uHorS: { value: new THREE.Vector3() }, uAmb: { value: new THREE.Vector3() }, uCl: { value: new THREE.Vector3() }, uCd: { value: new THREE.Vector3() },
  uHaze: { value: 0 }, uStars: { value: 0 }, uGlowK: { value: 1 }, uNight: { value: 0 }, uT: { value: 0 }, uNoise: { value: null as THREE.Texture | null }, uSkyA: { value: null as THREE.Texture | null }, uSkyB: { value: null as THREE.Texture | null }, uSkyK: { value: 0 }, uCloudLod: { value: 0.4 }, uDisc: { value: 1 }, uKey: { value: new THREE.Vector3(0, 1, 0) }, uFog: { value: 0 }, uBank: { value: new THREE.Vector4() }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uTurn: { value: new THREE.Matrix3() }, uMurk: { value: 0 }, /** The town's lights seen together: where, how wide and how many (nightglow.ts). */ uTown: { value: new THREE.Vector4(0, 0, 3000, 0) }, /** Mist: how thick over the water, how thick among trees, how deep, and 1 where air() has to see to it (mist.ts). */ uMist: { value: new THREE.Vector4(0, 0, 11, 0) }, /** What the camera is looking at, and how wide a view of it trees near the line to it leave open. 0 for no such view. */ uSee: { value: new THREE.Vector4() }, /** 0 for a cool bay's colours and buildings, 1 for a warm coast's. */ uLook: { value: 0 },
};

export const SKY_GLSL = (next() ? '\n#define NEXTSKY\n' : '') + /* glsl */ `
uniform vec3 uSun, uSunC, uZen, uHor, uHorS, uAmb, uCl, uCd, uKey, uMoon; uniform mat3 uTurn; uniform vec4 uBank; uniform float uLook, uFog, uHaze, uStars, uGlowK, uNight, uT, uDisc; uniform sampler2D uNoise, uSkyA, uSkyB; uniform float uSkyK, uCloudLod;
${COVER_GLSL}
${SHADE_GLSL}
// Painted lamp light in a material's own pattern. air() turns it off where real lamps light things (lamps.ts).
#ifndef STREETLIT
#define STREETLIT uNight
#endif
// How much sun reaches a point between the clouds.
float sunThrough(vec3 p) { float up = smoothstep(0.10, 0.34, uKey.y); if (up < 0.01) return 1.0; vec2 q = p.xz + uKey.xz * (1400.0 / uKey.y); return 1.0 - 0.62 * up * cloudCover(q) * (1.0 - uNight); }
#ifdef NEXTSKY
uniform vec4 uTown, uMist;
// Haze lit by a town below it: a low dome, wide and faint from its streets, narrower and set on the horizon from far off.
vec3 townHaze(vec3 d) { float on = uTown.w * uNight; if (on < 0.004) return vec3(0.0); vec2 v = uTown.xy - cameraPosition.xz; float L = length(v), far = L / uTown.z, s = dot(normalize(d.xz + 1e-5), v / max(L, 1.0)), h = max(d.y, 0.0);
  float wide = mix(1.0, exp((s - 1.0) * (0.6 + 1.5 * far)), smoothstep(0.2, 1.2, far)); return vec3(0.042, 0.026, 0.015) * on * wide * (0.75 * exp(-h * (4.0 + 1.6 * far)) + 0.25 * exp(-h * 1.6)) / (1.0 + 0.10 * far * far) * (1.0 + 0.8 * uMurk); }
#endif
vec3 skyBase(vec3 d) {
  float h = max(d.y, 0.0), s = dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5)) * 0.5 + 0.5, m = max(dot(d, uSun), 0.0);
  vec3 c = mix(mix(uHor, uHorS, s * s * s * exp(-h * 2.2)), uZen, 1.0 - exp(-h * 3.4));
#ifdef NEXTSKY
  c += townHaze(d);
#endif
  return c + uHorS * uGlowK * (pow(m, 6.0) * 0.16 + pow(m, 48.0) * 0.5) * exp(-h * 1.2);
}
// The marched clouds: rgb already weighted by cover, and cover in w. Higher lod blurs them, as rough water does.
vec4 clouds(vec3 d, float lod) {
  if (d.y < 0.004) return vec4(0.0);
  vec2 u = vec2(atan(d.x, d.z) * 0.15915494 + 0.5, sqrt(d.y)); vec4 k = mix(textureLod(uSkyA, u, max(lod, uCloudLod)), textureLod(uSkyB, u, max(lod, uCloudLod)), uSkyK);
#ifdef NEXTSKY
  // The light is worked out where the clouds are marched. What is added here is only the finest tearing at their edges.
  if (lod < 1.0) { vec2 p = d.xz / (d.y + 0.16); float n = texture2D(uNoise, p * 0.9).g * 0.6 + texture2D(uNoise, p * 2.7).g * 0.4 - 0.5, a = clamp(k.b + n * 1.1 * k.b * (1.0 - k.b), 0.0, 1.0); k *= a / max(k.b, 1e-3); }
  vec3 lamps = vec3(0.0); if (uTown.w * uNight > 0.004) { vec2 v = cameraPosition.xz + d.xz * (950.0 / (d.y + 0.03)) - uTown.xy; lamps = vec3(0.080, 0.046, 0.023) * uTown.w * uNight * exp(-dot(v, v) / (uTown.z * uTown.z * 1.7)) * (k.b * 0.45 + k.g * 0.55); }
  return vec4(uCl * k.r * 1.25 + uCd * k.g + lamps, k.b) * smoothstep(0.004, 0.10, d.y);
#endif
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
#ifdef NEXTSKY
    // Two sheets of stars fixed to the turning sky: the ones people know by name, and the fine dust of faint ones, thickest along the Milky Way.
    vec3 e = uTurn * d, a = abs(e); vec2 face = a.y > max(a.x, a.z) ? e.xz / a.y + step(0.0, -e.y) * 11.0 : a.x > a.z ? e.yz / a.x + 3.0 : e.xy / a.z + 7.0;
    float lat = dot(e, vec3(0.411, 0.752, -0.515)); vec2 along = vec2(atan(dot(e, vec3(0.911, -0.339, 0.232)), dot(e, vec3(-0.0002, -0.5646, -0.825))) * 0.15915494, lat);
    vec2 w1 = textureLod(uNoise, along * vec2(1.0, 0.26) + 0.17, 1.0).rg, w2 = textureLod(uNoise, along * vec2(4.0, 0.72) + 0.61, 0.0).rg; float bent = lat + (w1.r - 0.5) * 0.10, arm = exp2(-bent * bent * 34.0), core = exp2(-bent * bent * 160.0) * (0.35 + 0.65 * smoothstep(0.30, 0.75, textureLod(uNoise, along * vec2(1.0, 0.0) + 0.4, 3.0).r));
    float dust = smoothstep(0.30, 0.68, w1.r * 0.5 + w2.r * 0.34 + w2.g * 0.16 + 0.22 * exp2(-pow(bent + 0.018, 2.0) * 900.0)) * arm;
    vec3 starlight = (vec3(0.021, 0.024, 0.034) * arm * (0.35 + 0.9 * w2.r) + vec3(0.050, 0.041, 0.034) * core) * (1.0 - 0.88 * dust);
    { vec2 g = face * 120.0; vec4 r = textureLod(uNoise, (floor(g) + 0.5) / 256.0, 0.0); vec2 q = fract(g) - 0.5 - (r.rg - 0.5) * 0.5; float dd = dot(q, q), m = pow(fract(r.a * 57.0), 7.0), low = 1.0 - smoothstep(0.05, 0.5, d.y);
      float tw = 1.0 + (0.10 + 0.55 * low) * sin(uT * (3.0 + 5.0 * r.b) + r.a * 900.0) * sin(uT * 1.7 + r.a * 400.0); vec3 tint = mix(vec3(1.0, 0.80, 0.62), vec3(0.74, 0.86, 1.0), smoothstep(0.25, 0.7, r.b));
      starlight += step(0.968, r.a) * tint * tw * ((0.10 + 7.5 * m) * exp2(-dd * 150.0) + 0.42 * m * exp2(-dd * 20.0)); }
    { vec2 g = face * 330.0 + 0.5; vec4 r = textureLod(uNoise, (floor(g) + 0.5) / 256.0, 0.0); vec2 q = fract(g) - 0.5 - (r.gr - 0.5) * 0.4; float small = length(fwidth(d)) * 330.0; /* too fine for the picture, they would only sparkle as it turns */ if (small < 1.1) starlight += step(0.972 - 0.17 * arm * (1.0 - dust), r.a) * vec3(0.86, 0.91, 1.0) * exp2(-dot(q, q) * 24.0) * (0.025 + 0.13 * pow(fract(r.a * 91.0), 3.0)) * smoothstep(1.1, 0.5, small); }
#else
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
#endif
#ifdef NEXTSKY
    // Nothing that bright shows through more than a thin veil.
    starlight *= (1.0 - k.a) * (1.0 - k.a);
#endif
    c += starlight * uStars * smoothstep(0.0, 0.25, d.y);
    float md = max(dot(d, uMoon), 0.0);
#ifdef NEXTSKY
    c += vec3(0.62, 0.70, 0.86) * (pow(md, 9000.0) * 0.55 + pow(md, 900.0) * 0.13 + pow(md, 60.0) * 0.030 + pow(md, 8.0) * 0.010) * uStars * (1.0 - 0.6 * k.a);
#else
    c += vec3(0.55, 0.65, 0.85) * (pow(md, 900.0) * 0.35 + pow(md, 30.0) * 0.035) * uStars;
#endif
    if (md > 0.99987) {
      // The relief moves with the moon, independent of the direction of the camera.
      vec3 east = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0)));
      vec2 uv = vec2(dot(d, east), dot(d, cross(east, uMoon))) * 76.7;
      float limb = sqrt(max(0.0, 1.0 - dot(uv, uv)));
      vec2 rock = textureLod(uNoise, uv * 0.13 / (0.7 + limb) + 0.51, 0.0).rg;
      float maria = smoothstep(0.35, 0.68, rock.r + 0.13 * (rock.g - 0.5));
      vec3 lunar = mix(vec3(1.0, 0.68, 0.39), vec3(0.92, 0.95, 1.0), smoothstep(0.0, 0.32, d.y));
#ifdef NEXTSKY
      c = mix(c, lunar * (0.9 + 0.8 * limb) * (0.62 + maria * 0.86), smoothstep(0.99990, 0.99993, md) * uStars * smoothstep(0.55, 0.0, k.a));
#else
      c = mix(c, lunar * (0.62 + limb) * (0.68 + maria * 0.72), smoothstep(0.99990, 0.99993, md) * uStars);
#endif
    }
  }
#ifdef NEXTSKY
  float veil = (1.0 - k.a) * (1.0 - k.a); c += uSunC * (9.0 * smoothstep(0.99986, 0.99994, disc) * veil * veil + 0.55 * pow(disc, 2600.0) * veil + 0.10 * pow(disc, 260.0)) * uDisc; return c * (1.0 - k.a) + k.rgb;
#endif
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
#ifdef NEXTSKY
// The low mist as one even layer, for graphics levels that don't march it.
vec4 lowMist(vec3 v, float L) { float b = 1.0 / uMist.z, l = min(L, 2600.0), y = v.y * l * b, od = uMist.x * l * exp(-max(cameraPosition.y, 0.0) * b) * (abs(y) > 1e-3 ? (1.0 - exp(-y)) / y : 1.0), cs = dot(v, uKey);
  return vec4(skyBase(normalize(vec3(v.x, 0.10, v.z))) * 0.82 + uAmb * 0.10 + uSunC * (0.022 + 0.13 * pow(max(0.5 + 0.5 * cs, 0.0), 5.0)) * smoothstep(-0.02, 0.06, uKey.y), 1.0 - exp(-od)); }
#endif
vec3 air(vec3 c, vec3 p) {
  vec3 v = p - cameraPosition; float L = length(v); v /= max(L, 1e-3); float b = 1.0 / 240.0, y = v.y * L * b;
  float od = uHaze * L * exp(-max(cameraPosition.y, 0.0) * b) * (abs(y) > 1e-3 ? (1.0 - exp(-y)) / y : 1.0);
#ifdef NEXTSKY
  if (uMist.w > 0.5) { vec4 lm = lowMist(v, L); c = mix(c, lm.rgb, lm.a); }
#endif
  vec4 fb = fogBank(cameraPosition, v, L); c = mix(c, fb.rgb, fb.a); return mix(c, skyBase(normalize(vec3(v.x, max(v.y, 0.0) + 0.015, v.z))), 1.0 - exp(-od));
}
`;
