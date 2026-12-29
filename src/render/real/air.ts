// What makes an ordinary material belong in this world: haze, shade, and light off the water. Every new material goes through air() or byWater().
import { CARS_GLSL, carShade, uCars } from './carshade.ts';
import * as THREE from 'three';
import { SHADE_GLSL, shaded, uShade } from './shade.ts';
import { sunMaps } from './sunmaps.ts';
import { light } from '../level.ts';
import { lean } from './lean.ts';
import { lampsHead, lampLight, lamplit, uLamps } from './lamps.ts';
import { BOUNCE_APPLY, BOUNCE_HEAD, bounced, uBounce } from './bounce.ts';
import { SKY_GLSL, U } from './skyglsl.ts';

/** Main roads draw their lamps' pools themselves once they are too far off to be worked out: in white, where the painted ones are amber. */
const FAR_POOLS = '(vec3(1.0, 1.28, 1.75) * (uNight * (1.0 - lampNear(vWp))))';

/** Adds the shared haze and the shade of clouds, land and buildings (and optionally more shader code) to a built-in material. `lift` is how far above the shade map, in metres, a surface must be thought of so that it doesn't shade itself. */
export function air<T extends THREE.Material>(m: T, key = '', patch?: (s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) => void, lift = 1): T {
  m.onBeforeCompile = (s) => {
    if (light()) { lean(s as never); patch?.(s as never); return; }
    Object.assign(s.uniforms, U); const lamps = lamplit() && s.fragmentShader.includes('#include <lights_fragment_end>'), own = key === 'road', cars = lamps && carShade() && (own || key === 'town-wet'), bnc = bounced() && s.fragmentShader.includes('#include <lights_fragment_begin>') && s.fragmentShader.includes('#include <aomap_fragment>'); if (lamps) Object.assign(s.uniforms, uLamps); if (cars) Object.assign(s.uniforms, uCars); if (bnc) Object.assign(s.uniforms, uBounce);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvec4 wA = vec4(transformed, 1.0);\n#ifdef USE_BATCHING\nwA = batchingMatrix * wA;\n#endif\n#ifdef USE_INSTANCING\nwA = instanceMatrix * wA;\n#endif\nvWp = (modelMatrix * wA).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `${sunMaps() ? '#define SUNMAPS\n' : ''}${lamps ? `#define STREETLIT ${own ? FAR_POOLS : '0.0'}\n` : ''}#include <common>\nvarying vec3 vWp;\n${lamps ? lampsHead() : ''}${cars ? CARS_GLSL : ''}${SKY_GLSL}${bnc ? BOUNCE_HEAD : ''}`).replace('#include <fog_fragment>', 'gl_FragColor.rgb = air(gl_FragColor.rgb, vWp);');
    s.fragmentShader = shaded(s.fragmentShader, `sunThrough(vWp) * landSun(vWp, inverseTransformDirection(normal, viewMatrix), ${lift.toFixed(1)})`, 'skyOpen(vWp, inverseTransformDirection(normal, viewMatrix))');
    if (bnc) s.fragmentShader = s.fragmentShader.replace('reflectedLight.indirectDiffuse *= skyK; reflectedLight.indirectSpecular *= skyK;', `reflectedLight.indirectDiffuse *= skyK; reflectedLight.indirectSpecular *= skyK;\n${BOUNCE_APPLY}`);
    if (lamps) s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `${lampLight(own, /^(leafy|tree|growing)/.test(key), cars)}#include <lights_fragment_end>`);
    patch?.(s as never);
  };
  m.customProgramCacheKey = () => `${light() ? 'lean' : sunMaps() ? 'sun' : 'air'}${lamplit() ? '-lamps' : ''}${bounced() ? '-bnc' : ''}-${key}`; return m;
}

/** Sunlight bouncing off the water onto anything standing beside it, and a dark wet band at the waterline. */
export function byWater<T extends THREE.Material>(m: T, k = 1): T {
  if (light()) return air(m, 'water');
  m.onBeforeCompile = (q) => { q.uniforms.uT = U.uT; q.uniforms.uKey = U.uKey; q.uniforms.uSunC = U.uSunC; q.uniforms.uNoise = U.uNoise; Object.assign(q.uniforms, uShade, uLamps); const lamps = lamplit() && q.fragmentShader.includes('#include <lights_fragment_end>');
    q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWat;').replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 wq = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwq = instanceMatrix * wq;\n#endif\nvWat = (modelMatrix * wq).xyz; }');
    q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWat; uniform float uT; uniform vec3 uKey, uSunC; uniform sampler2D uNoise;\n' + (lamps ? lampsHead() : '') + SHADE_GLSL).replace('#include <opaque_fragment>', `{ vec3 _wc = cross(dFdx(vWat), dFdy(vWat)); float _wl = length(_wc); vec3 wn = _wl > 1e-6 ? _wc / _wl : vec3(0.0, 1.0, 0.0); float up = max(vWat.y, 0.0), face = clamp(1.0 - abs(wn.y) * 1.1, 0.0, 1.0); vec2 p = vWat.xz * 0.10 + wn.xz * vWat.y * 0.11 + vec2(0.0, vWat.y * 0.05); float a = texture2D(uNoise, p + uT * vec2(0.011, 0.007)).r, b = texture2D(uNoise, p * 1.27 - uT * vec2(0.008, 0.012) + 0.37).r; float a2 = texture2D(uNoise, p * 2.3 + uT * vec2(-0.017, 0.012)).r, b2 = texture2D(uNoise, p * 2.9 + uT * vec2(0.013, -0.015) + 0.6).r; float c = pow(clamp(1.0 - abs(a - b) * 4.0, 0.0, 1.0), 2.0) * 0.6 + pow(clamp(1.0 - abs(a2 - b2) * 4.5, 0.0, 1.0), 2.0) * 0.6;
      outgoingLight *= 1.0 - 0.34 * smoothstep(0.42, 0.10, vWat.y + (a - 0.5) * 0.35); outgoingLight += diffuseColor.rgb * uSunC * smoothstep(0.02, 0.30, uKey.y) * c * face * exp(-up * 0.85) * ${(0.095 * k).toFixed(3)}; }\n#include <opaque_fragment>`); q.fragmentShader = shaded(q.fragmentShader, 'landSun(vWat, vec3(0.0), 1.0)', '1.0'); if (lamps) q.fragmentShader = q.fragmentShader.replace('#include <lights_fragment_end>', `{ vec3 vWp = vWat;${lampLight(false, false)}}\n#include <lights_fragment_end>`); };
  m.customProgramCacheKey = () => `water${k}${lamplit() ? '-lamps' : ''}`; return m;
}
