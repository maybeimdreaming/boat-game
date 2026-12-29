// Mist (L-02a, ?look=next): low over the water at dawn, thicker in fog and among trees, and lit by the sun where the sun gets in.
// On Full it is marched at a quarter of the picture's size from what the finishing passes know of depth, so hills, trunks and piers
// cut shafts in it. Balanced has no depth to go by and works out a plain layer of it in air() (skyglsl.ts) from the same numbers.
import * as THREE from 'three';
import { clamp } from '../../sim/world.ts';
import { ease } from '../dive.ts';
import { uCover } from './ground.ts';
import { uLand } from './land-piers.ts';
import { SKY_GLSL, U } from './skyglsl.ts';
import { sunMaps } from './sunmaps.ts';

/** How thick the mist is, as the light it takes away in each metre: low over water and fields, and under trees. `alt` is the sun's height in degrees. */
export function mistiness(hour: number, alt: number, fog: number, rain: number, wind: number): { low: number; wood: number } {
  const dawn = hour < 12 ? ease(-9, -1, alt) * ease(26, 8, alt) : ease(-6, 0, alt) * ease(9, 3, alt) * 0.3, still = 1 - 0.6 * ease(3, 9, wind), night = ease(-4, -14, alt);
  return { low: (0.00012 + 0.0034 * dawn + 0.0003 * night) * still + 0.0035 * clamp(fog, 0, 1), wood: (0.0015 + 0.0090 * dawn + 0.0006 * night) * (0.5 + 0.5 * still) + 0.006 * clamp(fog, 0, 1) + 0.003 * clamp(rain, 0, 1) };
}
/** Height in metres over which the low layer thins to about a third. */
export const DEEP = 11;
const STEPS = 16, REACH = 2600;

export class Mist {
  /** Light added in rgb, and how much of what lies behind still shows in a. */ readonly out: THREE.WebGLRenderTarget; private raw: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; private march: THREE.ShaderMaterial; private soft: THREE.ShaderMaterial;

  constructor(depth: THREE.Texture, lumps: THREE.Texture) {
    const o = { type: THREE.HalfFloatType, depthBuffer: false } as const; this.raw = new THREE.WebGLRenderTarget(4, 4, o); this.out = new THREE.WebGLRenderTarget(4, 4, o);
    const m = (uniforms: Record<string, THREE.IUniform>, body: string) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: body });
    this.march = m({ ...U, uDepth: { value: depth }, uLumps: { value: lumps }, uCover, uSize: uLand.uSize, uBack: { value: new THREE.Matrix4() } }, `${sunMaps() ? '#define SUNMAPS\n' : ''}precision highp sampler3D; varying vec2 vUv; uniform sampler2D uDepth, uCover; uniform sampler3D uLumps; uniform mat4 uBack; uniform vec2 uSize;\n${SKY_GLSL}
      // Trees around a point, and how far it is above their crowns.
      float wood(vec3 p) { if (uShadeO.w <= 0.0) return 0.0; vec2 u = shadeUv(p.xz), e = abs(u - 0.5); float edge = smoothstep(0.5, 0.40, max(e.x, e.y)); if (edge <= 0.0) return 0.0; float t = textureLod(uCover, vec2(p.x / (2.0 * uSize.x) + 0.5, 0.5 + p.z / (2.0 * uSize.y)), 1.0).r; if (t < 0.02) return 0.0; return t * edge * exp(-max(p.y - textureLod(uTop, u, 3.0).r, 0.0) / 7.0); }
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
        gl_FragColor = vec4(s, T); }`);
    this.soft = m({ t: { value: this.raw.texture }, d: { value: depth }, px: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D t, d; uniform vec2 px; float lin(vec2 u) { return 1.0 / max(1.0 - textureLod(d, u, 0.0).r, 1e-6); }
      void main() { float z = lin(vUv), n = 0.0; vec4 s = vec4(0.0); for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 u = vUv + vec2(float(x), float(y)) * px; float q = abs(lin(u) / z - 1.0), w = exp(-float(x * x + y * y) * 0.22) / (1.0 + q * q * 400.0); s += textureLod(t, u, 0.0) * w; n += w; } gl_FragColor = s / n; }`);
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
