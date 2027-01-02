// Shaders for the light level. Every built-in material keeps its colours and patterns but is lit far more simply: one sun, one
// sky, haze worked out per corner instead of per pixel, a plain mirrored sky on shiny things, and no maps of shade, cloud or
// reflections to look up. The picture goes straight to the screen, so the film-like tone curve is part of each shader.
import * as THREE from 'three';
import { next } from '../look.ts';
import { U } from './atmosphere.ts';

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> };
/** The sky's colour in any direction, without clouds. Corners need it for the haze, and pixels for what shines. */
const SKY = /* glsl */ `uniform vec3 uSun, uZen, uHor, uHorS; uniform float uHaze, uGlowK;
vec3 skyBase(vec3 d) { float h = max(d.y, 0.0), s = dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5)) * 0.5 + 0.5, m = max(dot(d, uSun), 0.0), m2 = m * m, m8 = m2 * m2 * m2 * m2; return mix(mix(uHor, uHorS, s * s * s * exp(-h * 2.2)), uZen, 1.0 - exp(-h * 3.4)) + uHorS * uGlowK * (m8 * 0.14 + m8 * m8 * m8 * 0.25) * exp(-h * 1.2); }
`;
/** What patches of the full shaders may ask for, without the clouds, shade maps and fog bank behind it. */
export const LEAN_GLSL = `${SKY}\nuniform vec3 uSunC, uAmb, uCl, uCd, uKey, uMoon; uniform float uLook, uStars, uNight, uT, uDisc, uMurk; uniform sampler2D uNoise;\n#define STREETLIT uNight\n`;
/** Haze from the camera to `vWp`: its colour, and in w how much of it there is. */
export const HAZE_HEAD = SKY, HAZE_VERT = /* glsl */ `{ vec3 hv = vWp - cameraPosition; float hl = length(hv); hv /= max(hl, 1e-3); float hy = hv.y * hl / 240.0; vHz = vec4(skyBase(normalize(vec3(hv.x, max(hv.y, 0.0) + 0.015, hv.z))), 1.0 - exp(-uHaze * hl * exp(-max(cameraPosition.y, 0.0) / 240.0) * (abs(hy) > 1e-3 ? (1.0 - exp(-hy)) / hy : 1.0))); }`;

const FRAG = `#undef STANDARD\n#undef PHYSICAL\n#undef USE_CLEARCOAT\n#undef USE_SHEEN\n${THREE.ShaderLib.lambert.fragmentShader}`
  .replace('#include <common>', '#include <common>\nuniform float roughness, metalness; varying vec3 vWp; varying vec4 vHz;')
  // The hooks that the full materials' patches hang on, in the same order as there.
  .replace('#include <normal_fragment_begin>', 'float gloss = 0.0;\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <normal_fragment_begin>')
  .replace('#include <lights_lambert_fragment>', 'vec3 mirrorC = mix(vec3(0.045), diffuseColor.rgb, metalnessFactor); diffuseColor.rgb *= 1.0 - metalnessFactor;\n#include <lights_lambert_fragment>')
  .replace('#include <envmap_fragment>', `float shine = max(gloss, 1.0 - roughnessFactor * 1.3); if (shine > 0.02) { vec3 gv = normalize(vViewPosition), gr = inverseTransformDirection(reflect(-gv, normal), viewMatrix); float gf = 1.0 - max(dot(gv, normal), 0.0), g2 = gf * gf, up = gr.y; vec3 gs = up > 0.0 ? mix(uHor, uZen, 1.0 - exp(-up * 3.4)) : uHor * 0.30 * (1.0 + up) + uAmb * 0.06; outgoingLight += shine * (mirrorC + (1.0 - mirrorC) * g2 * g2 * gf) * (gs + uSunC * pow(max(dot(gr, uKey), 0.0), 24.0 + 200.0 * shine) * 1.6); }`)
  .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vHz.rgb, vHz.a);\n#include <tonemapping_fragment>').replace('#include <fog_fragment>', '');
const FRAG_NEXT = `#undef STANDARD\n#undef PHYSICAL\n#undef USE_CLEARCOAT\n#undef USE_SHEEN\n${THREE.ShaderLib.lambert.fragmentShader}`
  .replace('#include <common>', '#include <common>\nuniform float roughness, metalness; varying vec3 vWp; varying vec4 vHz;')
  .replace('#include <normal_fragment_begin>', 'float gloss = 0.0;\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <normal_fragment_begin>')
  .replace('#include <lights_lambert_fragment>', 'vec3 mirrorC = mix(vec3(0.045), diffuseColor.rgb, metalnessFactor); diffuseColor.rgb *= 1.0 - metalnessFactor;\n#include <lights_lambert_fragment>\n{ vec3 nw = normalize(inverseTransformDirection(normal, viewMatrix)); float hemi = clamp(nw.y * 0.5 + 0.5, 0.0, 1.0); float wBounce = (1.0 - hemi) * exp(-max(vWp.y, 0.0) * 0.14) * (1.0 - uNight * 0.75); reflectedLight.indirectDiffuse *= mix(vec3(0.76, 0.80, 0.84), vec3(1.08, 1.04, 0.98), hemi); reflectedLight.indirectDiffuse += diffuseColor.rgb * (uHor * 0.055 + uSunC * 0.012 * max(uKey.y, 0.0)) * wBounce; }')
  .replace('#include <envmap_fragment>', `float shine = max(gloss, 1.0 - roughnessFactor * 1.3); if (shine > 0.02) { vec3 gv = normalize(vViewPosition), gr = inverseTransformDirection(reflect(-gv, normal), viewMatrix); float gf = 1.0 - max(dot(gv, normal), 0.0), g2 = gf * gf, up = gr.y; vec3 gs = up > 0.0 ? skyBase(normalize(gr)) : mix(uHor * 0.34, uHor * 0.16 + uAmb * 0.06, clamp(-up, 0.0, 1.0)); outgoingLight += shine * (mirrorC + (1.0 - mirrorC) * g2 * g2 * gf) * (gs + uSunC * pow(max(dot(gr, uKey), 0.0), 28.0 + 220.0 * shine) * 1.65); }`)
  .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vHz.rgb, vHz.a);\n#include <tonemapping_fragment>').replace('#include <fog_fragment>', '');
/** Turns a detailed built-in material's shader into the light one. Patches made for the full shader still fit afterwards. */
export function lean(s: Shader) {
  Object.assign(s.uniforms, U);
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec4 vHz;\n${SKY}`).replace('#include <project_vertex>', `#include <project_vertex>\nvec4 wA = vec4(transformed, 1.0);\n#ifdef USE_BATCHING\nwA = batchingMatrix * wA;\n#endif\n#ifdef USE_INSTANCING\nwA = instanceMatrix * wA;\n#endif\nvWp = (modelMatrix * wA).xyz;\n${HAZE_VERT}`);
  // Lamps and lines give off their own colour, so they only need the haze.
  if (!s.fragmentShader.includes('<lights_fragment_begin>')) { s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec4 vHz;\n${LEAN_GLSL}`).replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, vHz.rgb, vHz.a);\n#include <tonemapping_fragment>').replace('#include <fog_fragment>', ''); return; }
  s.fragmentShader = (next() ? FRAG_NEXT : FRAG).replace('varying vec4 vHz;', `varying vec4 vHz;\n${LEAN_GLSL}`);
}

/** Hill's fit of the film curve with the grade the full picture gets afterwards, for shaders that draw straight to the screen. */
const FILM = 'vec3 CustomToneMapping( vec3 c ) { c *= toneMappingExposure * 1.40; c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); c = clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0); c = max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.16), 0.0); return mix(c, c * c * (3.0 - 2.0 * c), 0.14); }';
const ours = (r: unknown) => (r as THREE.WebGLRenderer | undefined)?.toneMapping === THREE.CustomToneMapping;
let on = false;
/** Makes every material that the view's renderer compiles from now on a light one, whoever made it. Other pictures on the page have other tone curves and are left alone. */
export function goLean() {
  if (on) return; on = true; const C = THREE.ShaderChunk as Record<string, string>; C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', FILM);
  THREE.MeshStandardMaterial.prototype.onBeforeCompile = function (s, r) { if (ours(r)) lean(s as never); };
  THREE.ShaderMaterial.prototype.onBeforeCompile = function (s, r) { if (ours(r)) s.fragmentShader = toScreen(s.fragmentShader); };
}
/** Ends a whole shader the way the built-in ones end, for the ones that count on the picture being finished later. */
export function toScreen(f: string): string { if (!f.includes('gl_FragColor') || f.includes('<tonemapping_fragment>')) return f; const k = f.lastIndexOf('}'); return `${f.slice(0, k)}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}`; }
/** Starts and ends drawing with the light level's tone curve. The simple view shares the renderer and brings its own. */
export function curve(r: THREE.WebGLRenderer, exposure: number | null) { r.toneMapping = exposure === null ? THREE.NoToneMapping : THREE.CustomToneMapping; if (exposure !== null) r.toneMappingExposure = exposure; }
