// High-dynamic-range frame: multisampled scene, wide soft bloom, film-like tone curve, light grade.
import * as THREE from 'three';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export class Post {
  readonly main: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = []; private ups: THREE.WebGLRenderTarget[] = []; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh; private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private out: THREE.ShaderMaterial; bloom = true;

  constructor(samples: number, levels: number) {
    const o = { type: THREE.HalfFloatType, depthBuffer: false } as const; this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples }); for (let i = 0; i < levels; i++) { this.mips.push(new THREE.WebGLRenderTarget(4, 4, o)); if (i < levels - 1) this.ups.push(new THREE.WebGLRenderTarget(4, 4, o)); }
    const m = (u: Record<string, THREE.IUniform>, fs: string) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: `varying vec2 vUv; ${fs}`, depthTest: false, depthWrite: false });
    this.down = m({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(float x, float y) { vec3 c = min(texture2D(t, vUv + px * vec2(x, y)).rgb, 60.0); return first > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.12) : c; }
      void main() { vec3 a = (s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) * 0.125 + s(0.0, 0.0) * 0.125 + (s(-2.0, 0.0) + s(2.0, 0.0) + s(0.0, -2.0) + s(0.0, 2.0)) * 0.0625 + (s(-2.0, -2.0) + s(2.0, -2.0) + s(-2.0, 2.0) + s(2.0, 2.0)) * 0.03125; if (first > 0.5) { float l = max(a.r, max(a.g, a.b)); a *= smoothstep(0.75, 1.9, l); } gl_FragColor = vec4(a, 1.0); }`);
    this.up = m({ t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t, b; uniform vec2 px; vec3 s(float x, float y) { return texture2D(b, vUv + px * vec2(x, y)).rgb; } void main() { vec3 a = s(0.0, 0.0) * 0.25 + (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, -1.0) + s(0.0, 1.0)) * 0.125 + (s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) * 0.0625; gl_FragColor = vec4(texture2D(t, vUv).rgb + a * 0.9, 1.0); }`);
    this.out = m({ t: { value: null }, b: { value: null }, e: { value: 1 }, k: { value: 0.1 }, time: { value: 0 }, asp: { value: 1 }, sat: { value: 1.08 } }, `uniform sampler2D t, b; uniform float e, k, time, asp, sat;
      // Filmic curve (Hill's ACES fit): keeps colour in bright lights without clipping.
      vec3 aces(vec3 c) { c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0); }
      void main() { vec2 q = vUv - 0.5; vec3 c = texture2D(t, vUv).rgb + texture2D(b, vUv).rgb * k; c *= e * 1.45 * (1.0 - dot(q, q) * 0.62); c = aces(c); float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, sat); c = mix(c, c * c * (3.0 - 2.0 * c), 0.14);
        c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); float n = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.0, vec2(12.9898, 78.233))) * 43758.5453); gl_FragColor = vec4(c + (n - 0.5) / 160.0, 1.0); }`);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.out); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  resize(w: number, h: number) { this.main.setSize(w, h); this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); this.ups.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1)))); }
  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; r.setRenderTarget(to); r.render(this.scene, this.cam); }

  finish(r: THREE.WebGLRenderer, exposure: number, strength: number, time: number) {
    let src = this.main; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i ? 0 : 1; this.pass(r, this.down, m); src = m; });
    for (let i = this.ups.length - 1; i >= 0; i--) { const u = this.up.uniforms; u.t.value = this.mips[i].texture; u.b.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); this.pass(r, this.up, this.ups[i]); src = this.ups[i]; }
    const u = this.out.uniforms; u.t.value = this.main.texture; u.b.value = src.texture; u.e.value = exposure; u.k.value = strength; u.time.value = time; this.pass(r, this.out, null);
  }
}
