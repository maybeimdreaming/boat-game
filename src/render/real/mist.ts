// Mist (L-02a): low over the water at dawn, thicker in fog and among trees, and lit by the sun where the sun gets in.
// On Full it is marched at a quarter of the picture's size from what the finishing passes know of depth, so hills, trunks and piers
// cut shafts in it. Balanced has no depth to go by and works out a plain layer of it in air() (skyglsl.ts) from the same numbers.
import * as THREE from 'three';
import { clamp } from '../../sim/world.ts';
import { ease } from '../dive.ts';
import { next } from '../look.ts';
import { uCover } from './ground.ts';
import { uLand } from './land-piers.ts';
import { SKY_GLSL, U } from './skyglsl.ts';
import { sunMaps } from './sunmaps.ts';

/** How thick the mist is, as the light it takes away in each metre: low over water and fields, and under trees. `alt` is the sun's height in degrees. */
export function mistiness(hour: number, alt: number, fog: number, rain: number, wind: number): { low: number; wood: number } {
  const dawn = hour < 12 ? ease(-9, -1, alt) * ease(26, 8, alt) : ease(-6, 0, alt) * ease(9, 3, alt) * 0.3, still = 1 - 0.6 * ease(3, 9, wind), night = ease(-4, -14, alt);
  const low = (0.00012 + 0.0034 * dawn + 0.0003 * night) * still + 0.0035 * clamp(fog, 0, 1);
  if (next()) {
    const morningWood = hour < 12 ? ease(-8, -1, alt) * ease(42, 14, alt) : ease(-6, 0, alt) * ease(14, 4, alt) * 0.35;
    return { low, wood: (0.0022 + 0.0145 * morningWood + 0.0006 * night) * (0.5 + 0.5 * still) + 0.0075 * clamp(fog, 0, 1) + 0.0035 * clamp(rain, 0, 1) };
  }
  return { low, wood: (0.0015 + 0.0090 * dawn + 0.0006 * night) * (0.5 + 0.5 * still) + 0.006 * clamp(fog, 0, 1) + 0.003 * clamp(rain, 0, 1) };
}
/** Height in metres over which the low layer thins to about a third. */
export const DEEP = 11;
const STEPS = 16, REACH = 2600;
const NEAR_STEPS = 20, FAR_STEPS = 6, NEAR_REACH = 220;

export class Mist {
  /** Light added in rgb, and how much of what lies behind still shows in a. */ readonly out: THREE.WebGLRenderTarget; private raw: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; private march: THREE.ShaderMaterial; private soft: THREE.ShaderMaterial;

  constructor(depth: THREE.Texture, lumps: THREE.Texture) {
    const o = { type: THREE.HalfFloatType, depthBuffer: false } as const; this.raw = new THREE.WebGLRenderTarget(4, 4, o); this.out = new THREE.WebGLRenderTarget(4, 4, o);
    const m = (uniforms: Record<string, THREE.IUniform>, body: string) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: body });
    const shafts = next(), head = `${sunMaps() ? '#define SUNMAPS\n' : ''}precision highp sampler3D; varying vec2 vUv; uniform sampler2D uDepth, uCover; uniform sampler3D uLumps; uniform mat4 uBack; uniform vec2 uSize;\n${SKY_GLSL}
      // Trees around a point, and how far it is above their crowns.
      float wood(vec3 p) { if (uShadeO.w <= 0.0) return 0.0; vec2 u = shadeUv(p.xz), e = abs(u - 0.5); float edge = smoothstep(0.5, 0.40, max(e.x, e.y)); if (edge <= 0.0) return 0.0; float t = textureLod(uCover, vec2(p.x / (2.0 * uSize.x) + 0.5, 0.5 + p.z / (2.0 * uSize.y)), 1.0).r; if (t < 0.02) return 0.0; return t * edge * exp(-max(p.y - textureLod(uTop, u, 3.0).r, 0.0) / 7.0); }`;
    const marchBody = shafts
      ? `${head}
      // Dual-lobe Henyey-Greenstein Mie phase for warm forward-scattered sun shafts.
      float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.56637 * pow(max(1.0 + g2 - 2.0 * g * c, 1e-3), 1.5)); }
      // Sample both sun shadow cascades (0: fine 0..68 m, 1: wide 0..300 m) with smooth handoff to landShade.
      float sunIn(vec3 p) {
      #ifdef SUNMAPS
        if (uSunOn > 0.0) {
          vec3 a = (uSunM[0] * vec4(p, 1.0)).xyz; vec2 ea = abs(a.xy - 0.5);
          float ka = smoothstep(0.495, 0.44, max(ea.x, ea.y)) * step(0.0, a.z) * step(a.z, 1.0);
          if (ka > 0.99) { float s0 = texture(uSunMap, vec3(a.x * 0.5, a.y, a.z)); return uSunOn > 0.99 ? s0 : mix(landShade(p, vec3(0.0), 0.5), s0, uSunOn); }
          vec3 b = (uSunM[1] * vec4(p, 1.0)).xyz; vec2 eb = abs(b.xy - 0.5);
          float kb = smoothstep(0.495, 0.40, max(eb.x, eb.y)) * step(0.0, b.z) * step(b.z, 1.0);
          if (ka > 0.0 || kb > 0.0) {
            float s1 = kb > 0.0 ? texture(uSunMap, vec3((b.x + 1.0) * 0.5, b.y, b.z)) : 1.0;
            float sm = ka > 0.0 ? mix(s1, texture(uSunMap, vec3(a.x * 0.5, a.y, a.z)), ka) : s1;
            float w = uSunOn * max(ka, kb);
            return w > 0.99 ? sm : mix(landShade(p, vec3(0.0), 0.5), sm, w);
          }
        }
      #endif
        return landShade(p, vec3(0.0), 0.5); }
      void main() { vec4 f = uBack * vec4(vUv * 2.0 - 1.0, textureLod(uDepth, vUv, 0.0).r * 2.0 - 1.0, 1.0); vec3 v = f.xyz / f.w - cameraPosition; float L = length(v); v /= max(L, 1e-3); float D = min(L, ${REACH}.0), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (v.y > 0.0) D = min(D, max(0.0, 170.0 - cameraPosition.y) / max(v.y, 1e-4) + 1.0);
        float cs = dot(v, uKey), sunUp = smoothstep(-0.02, 0.06, uKey.y), lowSun = 1.0 - smoothstep(0.08, 0.62, uKey.y), phase = 0.62 * hg(cs, 0.76) + 0.38 * hg(cs, 0.30);
        float T = 1.0, was = 0.0, nearD = min(D, ${NEAR_REACH}.0), sunTh = sunThrough(cameraPosition + v * min(D, 300.0)); vec3 s = vec3(0.0), sky = skyBase(normalize(vec3(v.x, 0.10, v.z))) * 0.82 + uAmb * 0.10;
        vec3 beam = uSunC * (0.045 + phase * mix(0.45, 1.05, lowSun)) * sunUp * sunTh;
        for (int i = 0; i < ${NEAR_STEPS + FAR_STEPS}; i++) {
          if (i == ${NEAR_STEPS} && D <= ${NEAR_REACH}.0) break;
          float t; if (i < ${NEAR_STEPS}) { float a = (float(i) + 1.0) / ${NEAR_STEPS}.0; t = nearD * (0.25 * a + 0.75 * a * a); } else { float b = float(i - ${NEAR_STEPS - 1}) / ${FAR_STEPS}.0; t = ${NEAR_REACH}.0 + (D - ${NEAR_REACH}.0) * b * b; }
          float ds = t - was, m = was + ds * j; was = t; vec3 p = cameraPosition + v * m; float up = max(p.y, 0.0);
          float thin = exp(-up / uMist.z), w = uMist.y > 0.0 && m < 1400.0 ? wood(p) : 0.0, kWood = uMist.y * w, kBase = uMist.x * thin + kWood; if (kBase < 1e-6) continue;
          float woodFrac = kWood / kBase;
          float n = textureLod(uLumps, p / vec3(310.0, 74.0, 310.0) + uT * vec3(0.0021, 0.0004, 0.0006), 0.0).b * 0.65 + textureLod(uLumps, p / vec3(97.0, 31.0, 97.0) + uT * vec3(0.004, -0.001, 0.0013), 1.0).r * 0.35;
          float k0 = kBase * mix(mix(0.15, 0.52, woodFrac), mix(1.9, 1.75, woodFrac), smoothstep(0.24, 0.70, n)), fadeIn = mix(smoothstep(3.0, 22.0, m), smoothstep(2.0, 6.0, m), woodFrac), k = k0 * fadeIn;
          float lit = sunIn(p), e = exp(-k * ds), shaftE = 1.0 - exp(-max(k * ds, k0 * mix(smoothstep(2.0, 10.0, m), smoothstep(1.5, 5.0, m), woodFrac) * ds * lit));
          vec3 wBeam = beam * (1.0 + woodFrac * mix(0.65, 1.45, lowSun)) + uSunC * vec3(1.06, 0.94, 0.72) * (0.075 * woodFrac * sunUp * sunTh * mix(0.45, 1.0, lowSun) * (0.4 + 0.6 * max(cs, 0.0)));
          vec3 amb = sky * mix(1.0, mix(0.58, 1.0, lit), sunUp * smoothstep(300.0, 120.0, m));
          s += T * ((1.0 - e) * amb + shaftE * wBeam * lit); T *= e; if (T < 0.01) break; }
        gl_FragColor = vec4(s, T); }`
      : `${head}
      float sunIn(vec3 p) {
      #ifdef SUNMAPS
        if (uSunOn > 0.0) { vec3 a = (uSunM[0] * vec4(p, 1.0)).xyz, b = (uSunM[1] * vec4(p, 1.0)).xyz; vec2 ea = abs(a.xy - 0.5), eb = abs(b.xy - 0.5); bool fine = max(ea.x, ea.y) < 0.49; if (fine || max(eb.x, eb.y) < 0.49) { vec3 q = fine ? a : b; return texture(uSunMap, vec3((q.x + (fine ? 0.0 : 1.0)) * 0.5, q.yz)); } }
      #endif
        return landShade(p, vec3(0.0), 0.5); }
      void main() { vec4 f = uBack * vec4(vUv * 2.0 - 1.0, textureLod(uDepth, vUv, 0.0).r * 2.0 - 1.0, 1.0); vec3 v = f.xyz / f.w - cameraPosition; float L = length(v); v /= max(L, 1e-3); float D = min(L, ${REACH}.0), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (v.y > 0.0) D = min(D, max(0.0, 170.0 - cameraPosition.y) / max(v.y, 1e-4) + 1.0);
        float cs = dot(v, uKey), T = 1.0, was = 0.0; vec3 s = vec3(0.0), sky = skyBase(normalize(vec3(v.x, 0.10, v.z))) * 0.82 + uAmb * 0.10, beam = uSunC * (0.030 + 0.19 * pow(max(0.5 + 0.5 * cs, 0.0), 5.0) + 0.34 * pow(max(cs, 0.0), 24.0)) * smoothstep(-0.02, 0.06, uKey.y) * sunThrough(cameraPosition + v * min(D, 300.0));
        for (int i = 0; i < ${STEPS}; i++) { float a = (float(i) + 1.0) / ${STEPS}.0, t = D * a * a, ds = t - was, m = was + ds * j; was = t; vec3 p = cameraPosition + v * m; float up = max(p.y, 0.0);
          float thin = exp(-up / uMist.z), w = uMist.y > 0.0 && m < 1400.0 ? wood(p) : 0.0, k = uMist.x * thin + uMist.y * w; if (k < 1e-6) continue;
          float n = textureLod(uLumps, p / vec3(310.0, 74.0, 310.0) + uT * vec3(0.0021, 0.0004, 0.0006), 0.0).b * 0.65 + textureLod(uLumps, p / vec3(97.0, 31.0, 97.0) + uT * vec3(0.004, -0.001, 0.0013), 1.0).r * 0.35; k *= mix(0.15, 1.9, smoothstep(0.24, 0.70, n)) * smoothstep(3.0, 26.0, m);
          float e = exp(-k * ds); s += T * (1.0 - e) * (sky + beam * sunIn(p)); T *= e; }
        gl_FragColor = vec4(s, T); }`;
    const softBody = shafts
      ? `varying vec2 vUv; uniform sampler2D t, d; uniform vec2 px; float lin(vec2 u) { return 1.0 / max(1.0 - textureLod(d, u, 0.0).r, 1e-6); }
      void main() { float z = lin(vUv), n = 0.0; vec4 s = vec4(0.0); for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 u = vUv + vec2(float(x), float(y)) * px; float zn = lin(u), q = abs(zn - z) / max(min(zn, z), 1e-5), w = exp(-float(x * x + y * y) * 0.22 - q * q * 180.0); s += textureLod(t, u, 0.0) * w; n += w; } gl_FragColor = s / n; }`
      : `varying vec2 vUv; uniform sampler2D t, d; uniform vec2 px; float lin(vec2 u) { return 1.0 / max(1.0 - textureLod(d, u, 0.0).r, 1e-6); }
      void main() { float z = lin(vUv), n = 0.0; vec4 s = vec4(0.0); for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 u = vUv + vec2(float(x), float(y)) * px; float q = abs(lin(u) / z - 1.0), w = exp(-float(x * x + y * y) * 0.22) / (1.0 + q * q * 400.0); s += textureLod(t, u, 0.0) * w; n += w; } gl_FragColor = s / n; }`;
    this.march = m({ ...U, uDepth: { value: depth }, uLumps: { value: lumps }, uCover, uSize: uLand.uSize, uBack: { value: new THREE.Matrix4() } }, marchBody);
    this.soft = m({ t: { value: this.raw.texture }, d: { value: depth }, px: { value: new THREE.Vector2() } }, softBody);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.march); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  resize(w: number, h: number) { const W = Math.max(2, w >> 2), H = Math.max(2, h >> 2); this.raw.setSize(W, H); this.out.setSize(W, H); (this.soft.uniforms.px.value as THREE.Vector2).set(1 / W, 1 / H); }
  /** Starts compiling ahead of the first frame. */
  warm(r: THREE.WebGLRenderer) { for (const m of [this.march, this.soft]) { this.quad.material = m; r.compile(this.scene, this.cam); } }
  draw(r: THREE.WebGLRenderer, eye: THREE.PerspectiveCamera) {
    this.cam.position.copy(eye.position); this.cam.updateMatrixWorld(); /* the shader asks where the camera is */ (this.march.uniforms.uBack.value as THREE.Matrix4).multiplyMatrices(eye.matrixWorld, eye.projectionMatrixInverse);
    this.quad.material = this.march; r.setRenderTarget(this.raw); r.render(this.scene, this.cam); this.quad.material = this.soft; r.setRenderTarget(this.out); r.render(this.scene, this.cam);
  }
}
