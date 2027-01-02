// One material for a whole vessel. Colour, gloss, metal, lacquer and light are stored per vertex, so any amount of
// detail costs a single draw call. Also the running-light halos, which obey the arcs the rules of the road give them.
import * as THREE from 'three';
import { U, air, byWater } from './atmosphere.ts';
import type { P3 } from './shapes.ts';
import { next } from '../look.ts';
import { yarn } from './sock-knit.ts';
import { light } from '../level.ts';
import { whole } from '../chores.ts';
import type { Work } from '../chores.ts';

/** What a surface does beyond plain colour. 1-6 glow with the matching entry of uGlow. */
export const S = { plain: 0, accent: 1, warm: 2, red: 3, green: 4, white: 5, spare: 6, window: 7, teak: 8, hide: 9, solar: 10, gel: 11, sail: 12, deck: 13, knit: 14 } as const;
/** Colour, roughness, metalness, clear lacquer, special behaviour. */
export interface Finish { c: number; r: number; m?: number; k?: number; s?: number }

export class Fused {
  protected parts: { f: Finish; g: THREE.BufferGeometry }[] = [];
  add(f: Finish, ...g: (THREE.BufferGeometry | THREE.BufferGeometry[])[]) { for (const q of g.flat()) this.parts.push({ f, g: q }); return this; }
  get empty() { return !this.parts.length; }
  geometry() { return whole(this.weld()); }
  /** The same in steps. */
  *weld(): Work<THREE.BufferGeometry> {
    let nv = 0, ni = 0; for (const { g } of this.parts) { const c = g.attributes.position.count; nv += c; ni += g.index ? g.index.count : c; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3), mat = new Float32Array(nv * 4), c = new THREE.Color();
    // Halve index bandwidth on smaller models. WebGL reserves index 0xffff for primitive restart.
    const ix = nv <= 0xffff ? new Uint16Array(ni) : new Uint32Array(ni);
    let v = 0, i = 0, rest = 0; yield;
    for (const { f, g } of this.parts) {
      if (v - rest > 6000) { rest = v; yield; }
      const n = g.attributes.position.count; pos.set(g.attributes.position.array, v * 3); nor.set(g.attributes.normal.array, v * 3); if (g.attributes.uv) uv.set(g.attributes.uv.array, v * 2); c.set(f.c); const { r = 0.5, m = 0, k = 0, s = 0 } = f;
      for (let j = v; j < v + n; j++) { col[j * 3] = c.r; col[j * 3 + 1] = c.g; col[j * 3 + 2] = c.b; mat[j * 4] = r; mat[j * 4 + 1] = m; mat[j * 4 + 2] = k; mat[j * 4 + 3] = s; }
      if (g.index) { const a = g.index.array; for (let j = 0; j < a.length; j++) ix[i++] = a[j] + v; } else for (let j = 0; j < n; j++) ix[i++] = v + j; v += n;
    }
    const q = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3], ['aM', mat, 4]] as const) q.setAttribute(k, new THREE.BufferAttribute(a, n)); q.setIndex(new THREE.BufferAttribute(ix, 1)); return q;
  }
  build(m: THREE.Material, shadow = true) { const q = new THREE.Mesh(this.geometry(), m); q.castShadow = q.receiveShadow = shadow; return q; }
}

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> };
const HEAD_V = '#include <common>\nattribute vec4 aM; varying vec4 vM; varying vec2 vT;', HEAD_F = '#include <common>\nvarying vec4 vM; varying vec2 vT; uniform vec3 uGlow[7]; uniform sampler2D uTeak;';
// Twin lines of contrasting thread on each leather rib, fading before the individual stitches alias.
const STITCHING = /* glsl */ `
    float thread = vT.y * 85.0;
    float stitch = 1.0 - smoothstep(0.009, 0.009 + max(e.x, 0.002), abs(f.x - 0.78));
    stitch *= (1.0 - smoothstep(0.2, 0.7, fwidth(thread))) * (1.0 - smoothstep(0.22, 0.33, abs(fract(thread) - 0.5)));
    stitch *= 1.0 - smoothstep(0.035, 0.12, e.x);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.78, 0.55), stitch * 0.47);`;
const BODY = (night: string, sun: string, leatherDetail: boolean) => /* glsl */ `#include <metalnessmap_fragment>
  roughnessFactor = vM.x; metalnessFactor = vM.y; int kind = int(vM.w + 0.5);
  if (kind > 0 && kind < 7) totalEmissiveRadiance += uGlow[kind];
  else if (kind == 7) { vec2 f = fract(vT), w = floor(vT), e = max(fwidth(vT), 1e-3); float near = 1.0 - smoothstep(0.25, 0.8, e.x), fr = max(smoothstep(0.90 - e.x, 0.90, f.x), max(smoothstep(0.24 + e.y, 0.24, f.y), smoothstep(0.84 - e.y, 0.84, f.y))) * step(0.001, vT.x * vT.x + vT.y * vT.y); fr = mix(0.35 * step(0.001, vT.x * vT.x), fr, near);
    float on = fract(sin(dot(w, vec2(12.9, 78.2))) * 43758.5), glass = 1.0 - fr; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.81, 0.80), fr); roughnessFactor = mix(roughnessFactor, 0.4, fr); totalEmissiveRadiance += mix(vec3(1.0, 0.72, 0.42), vec3(0.85, 0.92, 1.0), step(0.86, on)) * ${night} * (0.14 + (0.35 + 0.8 * fract(on * 7.3)) * step(0.35, on)) * glass; }
  else if (kind == 8) {
    vec4 plank = texture2D(uTeak, vT);
    diffuseColor.rgb = plank.rgb * vColor.rgb;
    roughnessFactor = plank.a;
  }
  else if (kind == 9) {
    vec2 q = vT / vec2(0.17, 0.62), f = abs(fract(q) - 0.5) * 2.0, e = fwidth(q) * 2.0;
    float fade = 1.0 - smoothstep(0.25, 0.9, e.x);
    float a = smoothstep(0.84 - e.x, 1.0, f.x), b = smoothstep(0.955 - e.y, 1.0, f.y);
    diffuseColor.rgb *= 1.0 - (0.34 * a * a + 0.10 * f.x * f.x) * fade - 0.34 * b * (1.0 - smoothstep(0.3, 1.0, e.y));${leatherDetail ? STITCHING : ''}
  }
  else if (kind == 10) { vec2 q = vT / 0.156, f = abs(fract(q) - 0.5) * 2.0, e = fwidth(q) * 2.0; float cut = step(1.72, f.x + f.y), l = max(smoothstep(0.985 - e.x * 1.5, 0.985, f.x), smoothstep(0.985 - e.y * 1.5, 0.985, f.y)), bus = smoothstep(0.03 + e.y, 0.03, abs(f.y - 0.45)); float fade = 1.0 - smoothstep(0.3, 1.0, max(e.x, e.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.19, 0.23), max(max(l, cut) * 0.55, bus * 0.22) * fade); }
  else if (kind == 12) { float e = fwidth(vT.y * 6.0), f = abs(fract(vT.y * 6.0 - vT.x * 0.5) - 0.5) * 2.0; diffuseColor.rgb *= 1.0 - 0.13 * smoothstep(0.95 - e * 1.5, 0.97, f) * (1.0 - smoothstep(0.3, 1.0, e)); totalEmissiveRadiance += (${sun} * 0.045 + ${night} * 0.03) * diffuseColor.rgb; }
  else if (kind == 13) { vec2 f = abs(fract(vT / 0.05) - 0.5) * 2.0; float e = max(fwidth(vT.x), fwidth(vT.y)) / 0.05; diffuseColor.rgb *= 1.0 - 0.16 * step(0.55, max(f.x, f.y)) * (1.0 - smoothstep(0.3, 1.0, e)); }
  else if (kind == 14) { vec2 w = fwidth(vT); float s = abs(fract(vT.y) - 0.5) * 2.0, r = abs(fract(vT.x + s * 0.55) - 0.5) * 2.0, fade = 1.0 - smoothstep(0.35, 1.0, max(w.x, w.y)); diffuseColor.rgb *= 1.0 - fade * (0.42 * smoothstep(0.55, 1.0, r) + 0.30 * smoothstep(0.72, 1.0, s)) + 0.10 * fade; }`;

/** Lays window cells over a block: one pane every `w` metres, one row every `h`. */
export function panes(g: THREE.BufferGeometry, w: number, h: number, y0 = 0): THREE.BufferGeometry { const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, n = q.attributes.normal, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i += 3) { const ax = Math.abs(n.getX(i) + n.getX(i + 1) + n.getX(i + 2)), az = Math.abs(n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2)), ay = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2)); if (ay > 2.75) continue; for (let k = i; k < i + 3; k++) { uv[k * 2] = 50.5 + (ax > az ? p.getZ(k) : p.getX(k) + 7) / w; uv[k * 2 + 1] = (p.getY(k) - y0) / h + 20; } } q.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return q; }
export const glowSet = () => Array.from({ length: 7 }, () => new THREE.Vector3());
const patch = (s: Shader, glow: THREE.Vector3[], teak: THREE.Texture | null, night: string, sun: string) => {
  s.uniforms.uGlow = { value: glow }; s.uniforms.uTeak = { value: teak }; s.uniforms.uNight = U.uNight;
  s.vertexShader = s.vertexShader.replace('#include <common>', HEAD_V).replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = aM; vT = uv;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', HEAD_F).replace('#include <metalnessmap_fragment>', BODY(night, sun, !!teak && !light()) + (light() ? '\n  gloss = vM.z;' : ''));
};
/** The player's boat: lacquer over colour, with the sea shimmering in it. */
export function yachtFinish(glow: THREE.Vector3[], teak: THREE.Texture): THREE.MeshPhysicalMaterial {
  if (light()) { return air(new THREE.MeshPhysicalMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'yacht', (s) => patch(s as never, glow, teak, 'uNight', 'uSunC')); }
  const m = byWater(new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.03, side: THREE.DoubleSide, shadowSide: THREE.BackSide })), base = m.onBeforeCompile;
  m.onBeforeCompile = (q, r) => { base.call(m, q, r); patch(q as never, glow, teak, 'uNight', 'uSunC'); q.fragmentShader = q.fragmentShader.replace('uniform sampler2D uTeak;', 'uniform sampler2D uTeak; uniform float uNight;')
    // Gelcoat mirrors a moving sea, so the horizon in it wavers.
    .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
      if (kind == 11) { vec2 g = vec2(vWat.x + vWat.z, vWat.y * 3.2); float w0 = texture2D(uNoise, g * 0.085 + uT * vec2(0.013, 0.021)).r - 0.5, w1 = texture2D(uNoise, g * 0.21 - uT * vec2(0.017, 0.03)).r - 0.5; clearcoatNormal = normalize(clearcoatNormal + (viewMatrix * vec4(0.0, w0 * 0.24 + w1 * 0.13, 0.0, 0.0)).xyz); }`);
    // The hull's own smooth normal, not one from screen derivatives, which turn grainy far from the origin; and no water light on the furniture.
    q.fragmentShader = q.fragmentShader.replace('vec3 _wc = cross(dFdx(vWat), dFdy(vWat)); float _wl = length(_wc); vec3 wn = _wl > 1e-6 ? _wc / _wl : vec3(0.0, 1.0, 0.0);', 'vec3 wn = inverseTransformDirection(normal, viewMatrix);').replace('float up = max(vWat.y, 0.0),', 'float up = max(vWat.y, 0.0) + (kind == 11 ? 0.0 : 2.0),');
    q.fragmentShader = q.fragmentShader.replace('#include <lights_physical_fragment>', THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoat = clearcoat;', 'material.clearcoat = clearcoat * vM.z;')); };
  m.customProgramCacheKey = () => 'yacht-finish'; return m;
}
let shared: THREE.MeshStandardMaterial | null = null; const sharedGlow = glowSet();
/** Everyone else's boat. */
export function vesselFinish(): THREE.MeshStandardMaterial { return (shared ??= air(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'fused', (s) => { patch(s as never, sharedGlow, null, 'uNight', 'uSunC'); if (next()) {
    yarn(s);
    // Chest to hips blend (figure.B). Move the layers together before skinning.
    s.uniforms.uClothTime = U.uT;
    s.vertexShader = 'uniform float uClothTime;\n' + s.vertexShader.replace('#include <skinning_vertex>', `
      #ifdef USE_SKINNING
        if (skinIndex.x == 1.0 && skinIndex.y == 0.0) {
          float loose = 1.0 - smoothstep(0.90, 1.20, position.y);
          float phase = position.y * 22.0 + position.x * 9.0 - uClothTime * 3.1;
          transformed.z += loose * (0.0035 * sin(phase) + 0.0015 * sin(phase * 1.7 + position.z * 8.0));
        }
      #endif
      #include <skinning_vertex>`);
  } })); }

/** A lamp: where it is, its colour, which way it faces and how wide an arc it covers (degrees either side; 180 is all round). */
export interface Lamp { p: P3; c: number; face?: number; arc?: number; size?: number }
export const PORT = 0xff2412, STBD = 0x12ff62, LAMP = 0xfff2dc;
/** The lights the law asks for: red and green ahead to just abaft the beam, white over the rest. */
export const running = (x: number, y: number, z: number, mast: P3 | null, stern: P3, size: number): Lamp[] => [{ p: [-x, y, z], c: PORT, face: -56.25, arc: 56.25, size }, { p: [x, y, z], c: STBD, face: 56.25, arc: 56.25, size }, ...(mast ? [{ p: mast, c: LAMP, face: 0, arc: 112.5, size: size * 1.15 }] : []), { p: stern, c: LAMP, face: 180, arc: 67.5, size }];
let halo: THREE.ShaderMaterial | null = null; const uPx = { value: 700 };
export function halos(l: Lamp[]): THREE.Points {
  halo ??= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx, uNight: U.uNight },
    vertexShader: `uniform float uPx, uNight; attribute vec3 aC; attribute vec3 aF; varying vec3 vC; void main() { vec4 w = modelMatrix * vec4(position, 1.0), p = viewMatrix * w; vec3 e = (vec4(cameraPosition - w.xyz, 0.0) * modelMatrix).xyz; float a = atan(e.x, -e.z) - aF.x, off = abs(atan(sin(a), cos(a))), d = max(-p.z, 0.5); vC = aC * uNight * (1.0 - smoothstep(aF.y, aF.y + 0.09, off)); float s = aF.z * uPx / d; vC *= mix(0.8, 1.6, smoothstep(9.0, 3.0, s)); p.xyz *= 1.0 - min(0.02, 0.3 / d); gl_Position = projectionMatrix * p; gl_PointSize = clamp(s, 3.5, 90.0); if (vC.r + vC.g + vC.b < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
    fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * (2.6 * exp(-r * r * 34.0) + 0.34 * exp(-r * r * 5.0)) * smoothstep(1.0, 0.7, r), 1.0); }' });
  const g = new THREE.BufferGeometry(), c = new THREE.Color(), D = Math.PI / 180; g.setAttribute('position', new THREE.Float32BufferAttribute(l.flatMap((q) => q.p), 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(l.flatMap((q) => { c.set(q.c); return [c.r, c.g, c.b]; }), 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(l.flatMap((q) => [(q.face ?? 0) * D, (q.arc ?? 180) * D, q.size ?? 0.8]), 3));
  const m = new THREE.Points(g, halo); m.renderOrder = 7; m.onBeforeRender = (r, _s, cam) => { const t = r.getRenderTarget(), h = t ? t.height : r.domElement.height; uPx.value = h * 0.5 * (cam as THREE.PerspectiveCamera).projectionMatrix.elements[5]; halo!.uniformsNeedUpdate = true; }; return m;
}
/** Halos and lit windows only matter after sunset. */
export function duskFall(night: number, clock: number) { if (halo) halo.visible = night > 0.02; const g = sharedGlow, k = 0.25 + 0.75 * night; g[S.accent].set(0.05, 0.2, 0.9); g[S.warm].set(1, 0.62, 0.3).multiplyScalar(0.12 + night * 2.2); g[S.red].set(1, 0.05, 0.03).multiplyScalar(0.3 + 6 * k); g[S.green].set(0.04, 1, 0.35).multiplyScalar(0.25 + 4 * k); g[S.white].set(1, 0.95, 0.85).multiplyScalar(0.3 + 6.5 * night); g[S.spare].set(1, 0.7, 0.2).multiplyScalar(0.2 + 5 * night * (Math.sin(clock * 5) > 0 ? 1 : 0.1)); }
