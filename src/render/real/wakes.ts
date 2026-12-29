// The water around the boat, simulated on the GPU as real deep-water waves: each hull presses down with its own weight,
// and the surface answers. Long waves travel faster than short ones, which is what folds a wake into its V shape.
import * as THREE from 'three';
import { next } from '../look.ts';
import { U } from './atmosphere.ts';

const MAX = 8, SIZE = 480, F1 = SIZE.toFixed(1);
/** Weights that turn differences at doubling scales into the deep-water restoring force (fitted to within 13% from 2 m to 140 m waves). */
const FIT: Record<number, number[]> = { 768: [0.617, 0.7729, 1.3814, 2.6811, 5.8645, 9.5388, 28.7149], 384: [0.6144, 0.7886, 1.3179, 2.9396, 4.7678, 14.3489] };
export interface Hull { x: number; y: number; h: number; len: number; beam: number; spd: number; id: number; slam?: number }

export class Wakes {
  readonly size = SIZE; readonly origin = new THREE.Vector2(); private n: number; private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private mat: THREE.ShaderMaterial; private acc = 0; private last = new Map<number, [number, number, number]>(); private ready = false;

  constructor(r: THREE.WebGLRenderer, n: 768 | 384) {
    const fine = n > 400 && r.extensions.has('EXT_color_buffer_float') && r.extensions.has('OES_texture_float_linear');
    this.n = n; const o = { type: fine ? THREE.FloatType : THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false } as const; this.a = new THREE.WebGLRenderTarget(n, n, o); this.b = new THREE.WebGLRenderTarget(n, n, o);
    const v4 = () => Array.from({ length: MAX }, () => new THREE.Vector4()), dx = SIZE / n;
    const force = FIT[n].map((w, i) => { const h = 2 ** i, k = (w * dx) / (dx * h) ** 2, s = (x: number, y: number) => `textureLod(uP, u + vec2(${(x * h).toFixed(1)}, ${(y * h).toFixed(1)}) * uTx, ${i}.0)`;
      return `{ vec4 e = ${s(1, 0)}, w = ${s(-1, 0)}, n = ${s(0, 1)}, s = ${s(0, -1)}, m = ${i ? s(0, 0) : 'c'}; f += ${k.toFixed(6)} * dot(4.0 * m - e - w - n - s, vec4(1.0, 0.0, 0.0, 1.0));${i ? '' : ' visc = e.g + w.g + n.g + s.g - 4.0 * c.g; spread = (e.b + w.b + n.b + s.b) * 0.25; g = vec2(e.r - w.r, n.r - s.r);'} }`; }).join('\n');
    /** `?look=next`: a thicker, wider wash that takes longer to break up, and more white water thrown off the shoulders. */ const more = next(), rot = more ? '(0.030 + 0.30 * foam * foam)' : '(0.040 + 0.50 * foam * foam)', broad = more ? 1.3 : 1;
    // Channels: height, vertical speed, foam, and how deep hulls press here.
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uP: { value: null }, uShift: { value: new THREE.Vector2() }, uO: { value: this.origin }, uA: { value: v4() }, uC: { value: v4() }, uN: { value: 0 }, uDt: { value: 1 / 30 }, uTx: { value: 1 / n }, uNoise: U.uNoise, uT: U.uT },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D uP; uniform vec2 uShift, uO; uniform vec4 uA[${MAX}], uC[${MAX}]; uniform int uN; uniform float uDt, uTx, uT; uniform sampler2D uNoise;
        // Hull footprint: square stern, pointed bow. l is x forward, y starboard.
        float foot(vec2 l, vec2 half_) { float t = l.x / half_.x, w = half_.y * (t > 0.0 ? 1.0 - t * t * 0.95 : 1.0); return smoothstep(1.0, 0.80, abs(t)) * smoothstep(w + 0.5, w - 0.5, abs(l.y)); }
        void main() {
          vec2 u = vUv + uShift, g; vec4 c = textureLod(uP, u, 0.0); float f = 0.0, visc = 0.0, spread = 0.0;
          ${force}
          if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) { c = vec4(0.0); f = visc = spread = 0.0; g = vec2(0.0); }
          c.g = (c.g - 9.81 * f * uDt + visc * 0.022) * exp(-uDt * 0.045); c.r = (c.r + c.g * uDt) * exp(-uDt * 0.03);
          // Foam: thick white water breaks up fast, thin streaks linger for a long time.
          float foam = mix(c.b, spread, 0.035); foam *= exp(-uDt * ${rot}); float steep = length(g) / (2.0 * ${F1} * uTx); foam += uDt * 2.2 * smoothstep(0.24, 0.55, steep) * (1.0 - foam);
          vec2 p = uO + (vUv - 0.5) * ${F1}; float press = 0.0;
          for (int i = 0; i < ${MAX}; i++) { if (i >= uN) break; vec4 A = uA[i], C = uC[i]; vec2 h = C.xy, d = p - A.xy; if (dot(d, d) > (h.x + 14.0) * (h.x + 14.0)) continue;
            float sn = sin(A.z), cs = cos(A.z), sp = A.w, k = clamp(sp / 9.0, 0.0, 1.0); vec2 l = vec2(dot(d, vec2(sn, cs)), dot(d, vec2(cs, -sn)));
            press = max(press, foot(l, h) * C.z);
            // The screws leave ropes of froth: each streak keeps its place across the wake, so it draws out into long lines astern.
            float str = textureLod(uNoise, vec2(l.y * 0.105 + 0.31, uT * 0.035 + float(i) * 0.37), 0.0).r * 0.6 + textureLod(uNoise, vec2(l.y * 0.031, uT * 0.31 + float(i) * 0.7), 0.0).g * 0.4, rope = (abs(l.y) - h.y * 0.42) / (h.y * 0.34), jets = exp(-rope * rope);
            float wash = (0.16 + 0.95 * pow(k, 0.8)) * smoothstep(0.06, 0.22, k) * mix(jets, 1.0, 0.35 + 0.5 * k) * smoothstep(0.20, 0.62, str + 0.10 + 0.25 * k) * smoothstep(h.y * (1.0 + 0.25 * k) * ${broad.toFixed(2)}, h.y * 0.55, abs(l.y)) * smoothstep(1.7, 0.2, abs(l.x + h.x + 0.9));
            float bow = clamp(l.x / h.x, 0.0, 1.0), side = abs(l.y) - h.y * (1.0 - pow(bow, 2.0)), peel = k * k * smoothstep(0.9, 0.0, abs(side - 0.35 - 0.5 * k) / ${broad.toFixed(2)}) * smoothstep(h.x * 0.80, h.x * 0.15, abs(l.x)) * (0.35 + 0.75 * str);
            foam += (max(foam, max(wash, peel)) - foam) * (1.0 - exp(-uDt * 13.0));
            foam += uDt * C.w * 9.0 * smoothstep(2.6, 0.4, abs(side - 0.8)) * smoothstep(-0.1, 0.35, l.x / h.x) * smoothstep(1.1, 0.8, l.x / h.x); }
          vec2 q = abs(vUv - 0.5) * 2.0; float edge = smoothstep(1.0, 0.90, max(q.x, q.y)); gl_FragColor = vec4(clamp(c.r, -2.5, 2.5) * edge, clamp(c.g, -9.0, 9.0) * edge, clamp(foam, 0.0, 1.05) * edge, press); }`,
      depthTest: false, depthWrite: false,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false; this.scene.add(q);
  }
  /** After the graphics card has lost everything: the water starts flat. */
  renew() { this.ready = false; this.last.clear(); }
  get texture() { return this.a.texture; }
  /** Whether a point is well inside the simulated patch. */
  holds(x: number, y: number) { return Math.max(Math.abs(x - this.origin.x), Math.abs(y - this.origin.y)) < SIZE * 0.44; }

  step(r: THREE.WebGLRenderer, dt: number, cx: number, cy: number, hulls: Hull[]) {
    this.acc += dt; let steps = Math.min(3, Math.floor(this.acc * 30)); if (steps < 1) return; this.acc = steps === 3 ? 0 : this.acc - steps / 30; const u = this.mat.uniforms, px = SIZE / this.n, prev = r.getRenderTarget(), list = hulls.slice(0, MAX); u.uN.value = list.length;
    const ox = Math.round(cx / px) * px, oy = Math.round(cy / px) * px;
    if (!this.ready) { this.ready = true; this.origin.set(ox, oy); for (const t of [this.a, this.b]) { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); } }
    let sx = (ox - this.origin.x) / SIZE, sy = (oy - this.origin.y) / SIZE; this.origin.set(ox, oy);
    const from = list.map((h) => { const p = this.last.get(h.id); return p && Math.hypot(p[0] - h.x, p[1] - h.y) < 60 ? p : ([h.x, h.y, h.h] as [number, number, number]); });
    for (let k = 1; k <= steps; k++) {
      list.forEach((h, i) => { const p = from[i], b = k / steps, dh = Math.atan2(Math.sin(h.h - p[2]), Math.cos(h.h - p[2])); u.uA.value[i].set(p[0] + (h.x - p[0]) * b, p[1] + (h.y - p[1]) * b, p[2] + dh * b, h.spd); u.uC.value[i].set(h.len / 2, h.beam / 2, h.len > 100 ? 1.7 : h.len > 24 ? 0.75 : h.len > 6 ? 0.34 + 0.34 * Math.min(1, Math.max(0, (h.spd - 2) / 6)) : 0.1, h.slam ?? 0); });
      u.uP.value = this.a.texture; u.uShift.value.set(sx, sy); sx = sy = 0; r.setRenderTarget(this.b); r.render(this.scene, this.cam); [this.a, this.b] = [this.b, this.a];
    }
    this.last.clear(); for (const h of list) this.last.set(h.id, [h.x, h.y, h.h]); r.setRenderTarget(prev);
  }
}
