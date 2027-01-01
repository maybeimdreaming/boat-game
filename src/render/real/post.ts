// High-dynamic-range frame: multisampled scene, wide soft bloom, film-like tone curve, light grade.
import * as THREE from 'three';

import { U } from './skyglsl.ts';
import { Corners, LAY } from './corners.ts';
import { next, old } from '../look.ts';
import { uGrade } from './grade.ts';
import type { Mist } from './mist.ts';
import { MotionGuard } from './motion.ts';
import { TAA } from './taa.ts';

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export class Post {
  readonly main: THREE.WebGLRenderTarget; readonly taa = new TAA(); readonly motion = new MotionGuard(); private mips: THREE.WebGLRenderTarget[] = []; private ups: THREE.WebGLRenderTarget[] = []; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad: THREE.Mesh; private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private out: THREE.ShaderMaterial; private ao: THREE.WebGLRenderTarget | null = null; private aoB: THREE.WebGLRenderTarget | null = null; private occ!: THREE.ShaderMaterial; private soft!: THREE.ShaderMaterial; private rays: THREE.WebGLRenderTarget | null = null; private beam!: THREE.ShaderMaterial; private sunAt = new THREE.Vector4(); /** The wider shade in corners, in place of the old. */ private shade: Corners | null = null; /** Hangs mist in the picture, where there is depth to go by. */ mist: Mist | null = null; private blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);

  constructor(samples: number, levels: number, corners: boolean) {
    const fine = corners && !old(); // the new shade and mist need to know how far off things are
    const o = { type: THREE.HalfFloatType, depthBuffer: false } as const; this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, resolveDepthBuffer: corners, storeMultisampledDepthBuffer: corners }); for (let i = 0; i < levels; i++) { this.mips.push(new THREE.WebGLRenderTarget(4, 4, o)); if (i < levels - 1) this.ups.push(new THREE.WebGLRenderTarget(4, 4, o)); }
    const fresh = next();
    const m = (u: Record<string, THREE.IUniform>, fs: string) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: `varying vec2 vUv; ${fs}`, depthTest: false, depthWrite: false });
    this.down = m({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(float x, float y) { vec3 c = texture2D(t, vUv + px * vec2(x, y)).rgb; c = vec3(c.r == c.r ? c.r : 0.0, c.g == c.g ? c.g : 0.0, c.b == c.b ? c.b : 0.0); c = max(vec3(0.0), min(c, 60.0)); return first > 0.5 ? c / (1.0 + max(c.r, max(c.g, c.b)) * 0.12) : c; }
      void main() { vec3 a = (s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) * 0.125 + s(0.0, 0.0) * 0.125 + (s(-2.0, 0.0) + s(2.0, 0.0) + s(0.0, -2.0) + s(0.0, 2.0)) * 0.0625 + (s(-2.0, -2.0) + s(2.0, -2.0) + s(-2.0, 2.0) + s(2.0, 2.0)) * 0.03125; if (first > 0.5) { float l = max(a.r, max(a.g, a.b)); a *= smoothstep(${fresh ? '0.68, 1.65' : '0.75, 1.9'}, l); } gl_FragColor = vec4(a, 1.0); }`);
    this.up = m({ t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t, b; uniform vec2 px; vec3 s(float x, float y) { return texture2D(b, vUv + px * vec2(x, y)).rgb; } void main() { vec3 a = s(0.0, 0.0) * 0.25 + (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, -1.0) + s(0.0, 1.0)) * 0.125 + (s(-1.0, -1.0) + s(1.0, -1.0) + s(-1.0, 1.0) + s(1.0, 1.0)) * 0.0625; gl_FragColor = vec4(texture2D(t, vUv).rgb + a * 0.9, 1.0); }`);
    this.out = m({ t: { value: null }, b: { value: null }, e: { value: 1 }, k: { value: 0.1 }, asp: { value: 1 }, sat: { value: 1.16 }, mist: { value: null }, os: { value: new THREE.Vector2(1, 1) }, md: { value: null }, ms: { value: new THREE.Vector2(1, 1) }, mk: { value: 0 }, o: { value: null }, ok: { value: corners ? 1 : 0 }, tx: { value: new THREE.Vector2() }, g: { value: this.blank }, gc: { value: new THREE.Vector3() }, ...(fresh ? uGrade : {}) }, `${fine ? `${LAY} uniform sampler2D mist; uniform vec2 ms, os; uniform float mk;` : ''}${fresh ? ' uniform vec3 uGradeLift, uGradeGain; uniform float uGradeCon;' : ''} uniform sampler2D t, b, o, g; uniform vec3 gc; uniform float ok; uniform float e, k, asp, sat; uniform vec2 tx; float lm(vec3 c) { float l = dot(c * e, vec3(0.25, 0.6, 0.15)); return l / (1.0 + l); }
      // Filmic curve (Hill's ACES fit): keeps colour in bright lights without clipping.
      vec3 aces(vec3 c) { c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c; c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081); return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0); }
      void main() { vec2 q = vUv - 0.5; vec3 c = texture2D(t, vUv).rgb;
        // Brings out fine detail that drawing and scaling have softened, without ringing round strong edges.
        {
          vec2 dx = vec2(tx.x, 0.0), dy = vec2(0.0, tx.y);
          float m = lm(c), n = lm(texture2D(t, vUv + dy).rgb), s = lm(texture2D(t, vUv - dy).rgb);
          float r = lm(texture2D(t, vUv + dx).rgb), l = lm(texture2D(t, vUv - dx).rgb);
          float lo = min(m, min(min(n, s), min(l, r))), hi = max(m, max(max(n, s), max(l, r)));
          float gain = 0.8 * smoothstep(0.005, 0.05, m) * (1.0 - smoothstep(0.12, 0.46, hi - lo));
          float detail = (m - (n + s + l + r) * 0.25) * gain;
          float limit = min(0.02 * m, (hi - lo) * 0.1);
          c *= 1.0 + clamp(detail, lo - m - limit, hi - m + limit) / max(m, 1e-3);
        }
        if (ok > 0.5) { float a = ${fine ? 'lay(o, os, vUv).r' : 'texture2D(o, vUv).r'};${fresh ? ' a = pow(clamp(a, 0.0, 1.0), 1.10);' : ''} c *= mix(vec3(a), vec3(1.0), (1.0 - a) * vec3(${fresh ? '0.06, 0.10, 0.16' : '0.10, 0.16, 0.24'})); }${fine ? ' if (mk > 0.5) { vec4 a = lay(mist, ms, vUv); c = c * a.a + a.rgb; }' : ''} c += texture2D(b, vUv).rgb * k + gc * texture2D(g, vUv).r; c *= e * 1.45 * (1.0 - dot(q, q) * 0.42); c = aces(c);${fresh ? ' c = clamp(c * uGradeGain + uGradeLift * (1.0 - c) * (1.0 - c), 0.0, 1.0);' : ''} float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, sat); c = mix(c, c * c * (3.0 - 2.0 * c), ${fresh ? 'uGradeCon' : '0.14'});
        c = mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0); }`);
    // Soft shadow where surfaces meet: compares each point with its neighbourhood in the depth buffer, near the camera only.
    if (corners) {
      this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); this.ao = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, depthBuffer: false }); this.aoB = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, depthBuffer: false });
      this.occ = m({ d: { value: this.main.depthTexture }, pi: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, f: { value: 1 } }, `uniform sampler2D d; uniform mat4 pi; uniform vec2 px; uniform float f; vec3 P(vec2 u) { vec4 v = pi * vec4(u * 2.0 - 1.0, texture2D(d, u).r * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
        void main() { vec3 p = P(vUv); float z = -p.z; if (z > 95.0) { gl_FragColor = vec4(1.0); return; }
          vec3 a = P(vUv + vec2(px.x, 0.0)) - p, b = p - P(vUv - vec2(px.x, 0.0)), c = P(vUv + vec2(0.0, px.y)) - p, e = p - P(vUv - vec2(0.0, px.y)); vec3 cr = cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(e.z) ? c : e); float cl = length(cr); vec3 n = cl > 1e-6 ? cr / cl : vec3(0.0, 0.0, 1.0);
          vec2 g = mod(gl_FragCoord.xy, 4.0); float t0 = (g.x * 4.0 + g.y) * 0.3927 + mod(g.x + g.y, 2.0) * 1.3, o = 0.0;
          for (int i = 0; i < 12; i++) { float r = (float(i) + 0.6) / 12.0, t = t0 + float(i) * 2.3999, R = mix(0.35, 1.25, step(6.0, float(i))); vec2 q = vec2(cos(t), sin(t)) * r * min(R * f / z, 0.16) * vec2(px.x / px.y, 1.0); vec3 v = P(vUv + q) - p; float L = dot(v, v); o += max(0.0, dot(v, n) - 0.012 - z * 0.0012) / (L + 0.03) * (1.0 - smoothstep(R * R * 0.4, R * R * 2.2, L)) * R; }
          gl_FragColor = vec4(mix(clamp(1.0 - o / 12.0 * 1.25, 0.0, 1.0), 1.0, smoothstep(45.0, 95.0, z)), 0.0, 0.0, 1.0); }`);
      // Depth-aware bilateral blur: smooths AO without leaking dark halos across foreground edges onto sky or distant water.
      this.soft = m({ t: { value: null }, d: { value: this.main.depthTexture }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t, d; uniform vec2 px;
        float lin(vec2 u) { return 1.0 / max(1.0 - texture2D(d, u).r, 1e-4); }
        void main() { float z0 = lin(vUv), a0 = texture2D(t, vUv).r, acc = a0 * 0.4, wsum = 0.4;
          for (int i = 0; i < 4; i++) { vec2 o = vec2(i == 0 || i == 2 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0) * px; vec2 u = vUv + o; float zn = lin(u), dz = abs(zn - z0) / (0.04 * z0 + 0.08), w = exp(-dz * dz); acc += texture2D(t, u).r * w; wsum += w; }
          gl_FragColor = vec4(acc / wsum, 0.0, 0.0, 1.0); }`);
    }
    // Shafts of light: how much open, bright sky lies between each point and a low sun. What stands in the way leaves a dark streak.
    this.blank.needsUpdate = true; if (corners) { this.rays = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false });
      this.beam = m({ d: { value: this.main.depthTexture }, c: { value: null }, s: { value: this.sunAt } }, `uniform sampler2D d, c; uniform vec4 s; void main() { vec2 v = s.xy - vUv, a = v * vec2(s.z, 1.0); float r = length(a), j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), o = 0.0; v *= min(1.0, 0.62 / max(r, 1e-3));
        for (int i = 0; i < 20; i++) { vec2 u = vUv + v * (float(i) + j) / 20.0; vec2 e = step(abs(u - 0.5), vec2(0.5)); vec3 q = textureLod(c, u, 0.0).rgb; o += mix(0.4, step(0.99999, textureLod(d, u, 0.0).r) * clamp(dot(q, vec3(0.3, 0.5, 0.2)) * 0.6, 0.0, 1.0), e.x * e.y); }
        o = smoothstep(0.05, 0.75, o / 20.0); gl_FragColor = vec4(o * exp(-r * r * 2.6) * s.w, 0.0, 0.0, 1.0); }`); }
    if (fine) { this.shade = new Corners(this.main.depthTexture!); this.out.uniforms.md.value = this.main.depthTexture; } this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.out); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  /** Bloom and shafts of light, and the shade in corners: skipped altogether when off. */ glow = true; corners = true;
  /** How many times each edge is sampled. */
  smooth(n: number) { if (this.main.samples === n) return; this.main.samples = n; this.main.dispose(); }
  resize(w: number, h: number) {
    const W = Math.max(2, Math.round(w)), H = Math.max(2, Math.round(h));
    if (this.main.width === W && this.main.height === H) return;
    this.main.setSize(W, H); this.taa.resize(W, H); this.mist?.resize(W, H); this.shade?.resize(W, H); this.rays?.setSize(Math.max(2, W >> 2), Math.max(2, H >> 2)); for (const t of [this.ao, this.aoB]) t?.setSize(Math.max(2, W >> 1), Math.max(2, H >> 1));
    // Wide glow needs less resolution than the scene. Cap its first level at 720p worth of pixels.
    const scale = Math.min(0.5, Math.sqrt(1280 * 720 / (W * H)));
    const bw = Math.floor(W * scale), bh = Math.floor(H * scale);
    for (const chain of [this.mips, this.ups]) {
      chain.forEach((m, i) => m.setSize(Math.max(2, bw >> i), Math.max(2, bh >> i)));
    }
  }
  /** Starts compiling every step ahead of the first frame. */
  warm(r: THREE.WebGLRenderer) { this.taa.warm(r); this.mist?.warm(r); this.shade?.warm(r); for (const m of [this.beam, this.occ, this.soft, this.down, this.up, this.out]) if (m) { this.quad.material = m; r.setRenderTarget(m === this.out ? null : this.main); r.compile(this.scene, this.cam); } r.setRenderTarget(null); }
  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; r.setRenderTarget(to); r.render(this.scene, this.cam); }

  private at = new THREE.Vector3(); private at2 = new THREE.Vector3();
  /** Where the sun is and what colour its shafts are. Nothing is drawn while `k` is 0 or it is well out of the picture. */
  shafts(cam: THREE.PerspectiveCamera, sun: THREE.Vector3, colour: THREE.Vector3, k: number) {
    const p = this.at.copy(sun).multiplyScalar(1000).add(cam.position), ahead = this.at2.copy(p).applyMatrix4(cam.matrixWorldInverse).z < 0; p.project(cam); const x = p.x / 2 + 0.5, y = p.y / 2 + 0.5, off = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)); this.sunAt.set(x, y, cam.aspect, ahead ? k * Math.min(1, Math.max(0, (1.1 - off) / 0.5)) : 0); (this.out.uniforms.gc.value as THREE.Vector3).copy(colour).multiplyScalar(this.sunAt.w > 0.004 && this.rays ? 1 : 0);
  }
  /** Sets regional filmic saturation (F-01a/b, behind ?look=next). */
  setSat(s: number) { this.out.uniforms.sat.value = s; }
  finish(r: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera, exposure: number, strength: number, _time: number) {
    this.out.uniforms.ok.value = this.ao && this.corners ? 1 : 0; if (this.shade && this.corners) { this.shade.draw(r, cam); this.out.uniforms.o.value = this.shade.out.texture; this.out.uniforms.os.value.set(this.shade.out.width, this.shade.out.height); } else if (this.ao && this.aoB && this.corners) { const u = this.occ.uniforms, x = 1 / this.ao.width, y = 1 / this.ao.height; u.pi.value = cam.projectionMatrixInverse; u.px.value.set(x, y); u.f.value = cam.projectionMatrix.elements[5] / 2; this.pass(r, this.occ, this.ao); this.soft.uniforms.t.value = this.ao.texture; this.soft.uniforms.px.value.set(x, y); this.pass(r, this.soft, this.aoB); this.out.uniforms.o.value = this.aoB.texture; }
    { const u = this.out.uniforms, m = this.mist; u.mk.value = 0; if (m && (U.uMist.value.x > 0 || U.uMist.value.y > 0)) { m.draw(r, cam); u.mk.value = 1; u.mist.value = m.out.texture; u.ms.value.set(m.out.width, m.out.height); } }
    const colorTex = this.taa.resolve(r, cam, this.main.texture, this.main.depthTexture, this.motion);
    if (!this.glow) { const u = this.out.uniforms; u.gc.value.set(0, 0, 0); u.tx.value.set(1 / this.main.width, 1 / this.main.height); u.t.value = colorTex; u.b.value = this.blank; u.e.value = exposure; u.k.value = 0; this.pass(r, this.out, null); return; }
    let srcTex = colorTex, srcW = this.main.width, srcH = this.main.height; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = srcTex; u.px.value.set(0.5 / m.width, 0.5 / m.height); u.first.value = i ? 0 : 1; this.pass(r, this.down, m); srcTex = m.texture; srcW = m.width; srcH = m.height; });
    if (this.rays && (this.out.uniforms.gc.value as THREE.Vector3).x > 0) { this.beam.uniforms.c.value = colorTex; this.pass(r, this.beam, this.rays); this.out.uniforms.g.value = this.rays.texture; }
    for (let i = this.ups.length - 1; i >= 0; i--) { const u = this.up.uniforms; u.t.value = this.mips[i].texture; u.b.value = srcTex; u.px.value.set(1 / srcW, 1 / srcH); this.pass(r, this.up, this.ups[i]); srcTex = this.ups[i].texture; srcW = this.ups[i].width; srcH = this.ups[i].height; }
    const u = this.out.uniforms; u.tx.value.set(1 / this.main.width, 1 / this.main.height); u.t.value = colorTex; u.b.value = srcTex; u.e.value = exposure; u.k.value = strength; this.pass(r, this.out, null);
  }
}
