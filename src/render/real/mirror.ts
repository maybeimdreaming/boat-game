// What wet streets mirror (L-03d in docs/GRAPHICS-PLAN.md), waiting behind `?look=next`. A small copy of the last picture is kept, with how
// far off everything in it is. A wet road follows the mirrored ray through it until it meets something: a parked car, a lamp, a lit
// window ten floors up. What the picture doesn't show can't be mirrored this way, and there the shop lights of `wetstreet.ts` stand in.
import * as THREE from 'three';
import { drawing } from '../level.ts';
import { next } from '../look.ts';

/** Whether streets mirror what is near. Only Full keeps the copy. */
export const mirrors = (): boolean => next() && drawing.level === 'full';
const none = new THREE.DataTexture(new Uint8Array(4), 1, 1); none.needsUpdate = true;
export const uMirror = { uMirT: { value: none as THREE.Texture }, uMirM: { value: new THREE.Matrix4() }, /** One when there is a copy to look in. */ uMirOn: { value: 0 } };

const STEPS = 14, GROW = 1.56;
/** For the head of a shader. `mirrored()` gives what the ray from `p` along `r` meets, and in w how sure that is. `blur` is the spread of the mirrored light, as a slope. */
export const MIRROR_GLSL = /* glsl */ `uniform sampler2D uMirT; uniform mat4 uMirM; uniform float uMirOn;
vec4 mirrored(vec3 p, vec3 r, float blur) {
  if (uMirOn < 0.5) return vec4(0.0);
  vec2 size = vec2(textureSize(uMirT, 0)); float t0 = 0.0, t = 0.3; vec3 u = vec3(0.0); bool met = false;
  for (int i = 0; i < ${STEPS}; i++) {
    vec4 c = uMirM * vec4(p + r * t, 1.0); if (c.w <= 0.2) break; u = vec3(c.xy / c.w * 0.5 + 0.5, c.w); if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break;
    float far_ = texelFetch(uMirT, ivec2(u.xy * size), 0).a, over = u.z - far_; if (over > 0.0 && over < 0.7 + 1.6 * (t - t0)) { met = true; break; }
    t0 = t; t *= ${GROW}; if (t > 150.0) break;
  }
  if (!met) return vec4(0.0);
  float a = t0, b = t; for (int i = 0; i < 6; i++) { float m = 0.5 * (a + b); vec4 c = uMirM * vec4(p + r * m, 1.0); vec2 q = c.xy / c.w * 0.5 + 0.5; if (c.w > texelFetch(uMirT, ivec2(q * size), 0).a) { b = m; u = vec3(q, c.w); } else a = m; }
  // The blur is an angle: it grows with the way the light has come, and is far longer up and down than sideways.
  float wide = blur * b * size.y / max(u.z, 0.5), lod = clamp(log2(1.0 + wide * 0.55), 0.0, 5.0); vec3 sum = vec3(0.0); float w = 0.0;
  for (int i = -1; i <= 1; i++) { float k = exp(-0.35 * float(i * i)); vec2 q = u.xy + vec2(0.0, float(i) * wide * 1.5 / size.y); if (q.y < 0.0 || q.y > 1.0) continue; sum += k * textureLod(uMirT, q, lod).rgb; w += k; }
  // Something that isn't really where the ray ended counts for little.
  float gap_ = u.z - texelFetch(uMirT, ivec2(u.xy * size), 0).a; w = max(w, 1e-3); float sure = 1.0 - smoothstep(0.15 + 0.02 * b, 0.5 + 0.10 * b, gap_);
  vec2 e = smoothstep(vec2(0.0), vec2(0.07, 0.05), u.xy) * smoothstep(vec2(1.0), vec2(0.93, 0.96), u.xy);
  return vec4(sum / w, sure * e.x * e.y * (1.0 - smoothstep(70.0, 140.0, b)));
}
`;

/** Keeps the last picture, at half its size, with its distances in the fourth channel. */
export class Mirror {
  private rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private scene = new THREE.Scene(); private mat: THREE.ShaderMaterial;
  constructor() {
    this.mat = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, d: { value: null }, n: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', depthTest: false, depthWrite: false,
      // Of the four points under each new one the nearest counts, so thin things keep their place.
      fragmentShader: 'varying vec2 vUv; uniform sampler2D t, d; uniform vec2 n; float at(vec2 o) { return texture2D(d, vUv + o / vec2(textureSize(d, 0))).r; } void main() { float z = min(min(at(vec2(-0.5)), at(vec2(0.5))), min(at(vec2(0.5, -0.5)), at(vec2(-0.5, 0.5)))) * 2.0 - 1.0; vec3 c = texture2D(t, vUv).rgb; c = vec3(c.r == c.r ? c.r : 0.0, c.g == c.g ? c.g : 0.0, c.b == c.b ? c.b : 0.0); gl_FragColor = vec4(clamp(c, 0.0, 9.0), z > 0.99999 ? 6.0e4 : min(5.0e4, 2.0 * n.x * n.y / (n.y + n.x - z * (n.y - n.x)))); }' });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false; this.scene.add(q);
  }
  /** Copies a finished picture. While `on` is false nothing is drawn, and nothing is mirrored. */
  take(r: THREE.WebGLRenderer, from: THREE.WebGLRenderTarget, cam: THREE.PerspectiveCamera, on: boolean) {
    if (!on || !from.depthTexture) { uMirror.uMirOn.value = 0; return; }
    const w = Math.max(2, from.width >> 1), h = Math.max(2, from.height >> 1); if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    const u = this.mat.uniforms; u.t.value = from.texture; u.d.value = from.depthTexture; u.n.value.set(cam.near, cam.far); const was = r.getRenderTarget(); r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(was);
    uMirror.uMirT.value = this.rt.texture; uMirror.uMirM.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); uMirror.uMirOn.value = 1;
  }
  dispose() { uMirror.uMirOn.value = 0; uMirror.uMirT.value = none; this.rt.dispose(); this.mat.dispose(); (this.scene.children[0] as THREE.Mesh).geometry.dispose(); }
}
