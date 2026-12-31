// The small waves the hull is too big to feel. Three tiles of real dispersing waves are drawn every frame, each holding
// slopes and squared slopes, so when a tile shrinks to a pixel the lost detail comes back as roughness, not as blur.
import * as THREE from 'three';
import { rng } from '../../sim/traffic.ts';
import { next } from '../look.ts';

export const TILES = [4.3, 26.7, 163] as const;
/** How each tile is turned, so their repeats never line up. */
export const TURN = [0.62, -0.41, 0.17, -0.93] as const;
/** Steepness each tile adds (mean square slope), and the range of waves in it, in cycles per tile. */
const MSS = [0.0150, 0.0115, 0.0042], BAND: [number, number][] = [[4, 58], [4, 30], [4, 24]];

/** Tileable periodic expanding raindrop rings synthesized directly into o0 (W-04d, behind ?look=next). */
const RAIN_RINGS_GLSL = /* glsl */ `
vec2 rainRings(vec2 uv, float t, float rain) {
  if (rain <= 0.02) return vec2(0.0);
  vec2 acc = vec2(0.0);
  for (int l = 0; l < 3; l++) {
    float cells = l == 0 ? 9.0 : l == 1 ? 14.0 : 20.0;
    vec2 p = uv * cells;
    vec2 base = floor(p);
    for (int oy = -1; oy <= 1; oy++) {
      for (int ox = -1; ox <= 1; ox++) {
        vec2 cid = mod(base + vec2(float(ox), float(oy)), cells);
        vec3 h = fract(sin(vec3(dot(cid, vec2(127.1, 311.7)), dot(cid, vec2(269.5, 183.3)), dot(cid, vec2(419.2, 371.9))) + float(l) * 19.7) * 43758.5453);
        float age = fract(t * (1.45 + h.z * 0.95) + h.x * 7.3);
        float rad = age * 0.40;
        vec2 ctr = base + vec2(float(ox), float(oy)) + 0.16 + h.xy * 0.68;
        vec2 dp = p - ctr;
        float d = length(dp);
        float dr = d - rad;
        float env = exp(-dr * dr * 290.0) * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.06, age);
        float wave = sin(dr * 42.0) * env;
        acc += (dp / max(d, 0.015)) * wave;
      }
    }
  }
  return acc * (0.105 * rain);
}`;

export interface Ripple { k: number; s: number; a: number; o: number; p: number; x: number; y: number }
export class Ripples {
  readonly rt: THREE.WebGLRenderTarget; readonly w: Ripple[] = []; /** Where each wave is now, in `w` of each vector. */ get phases() { return this.mat.uniforms.uW as { value: THREE.Vector4[] }; } private mat: THREE.ShaderMaterial; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private lastT = NaN; private lastRain = -1; private fresh: boolean;

  constructor(n: number, waves: number, aniso: number, fresh = next()) {
    this.fresh = fresh;
    const R = rng(41), P2 = Math.PI * 2; this.rt = new THREE.WebGLRenderTarget(n, n, { count: 3, type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso, depthBuffer: false });
    TILES.forEach((L, t) => {
      const list: typeof this.w = [], [lo, top] = BAND[t], hi = n < 512 ? top * 0.62 : top /* a small tile can't hold the finest waves: they would show as a weave */, used = new Set<string>(); let sum = 0;
      for (let i = 0, guard = 0; i < waves && guard < 4000; guard++) {
        // Even steps in log wavelength, spread about the wind; the shortest waves run every which way.
        const f = (i + R()) / waves, m = lo * Math.pow(hi / lo, f), a = (R() + R() + R() - 1.5) * (t === 0 ? 1.5 : t === 1 ? 1.2 : 0.95) + 0.04, x = Math.round(Math.cos(a) * m), y = Math.round(Math.sin(a) * m), key = `${x},${y}`; if ((!x && !y) || used.has(key)) continue; used.add(key); i++;
        const k = (P2 * Math.hypot(x, y)) / L, amp = 0.6 + R() * 0.8; sum += (amp * amp) / 2; list.push({ k, s: amp, a: 0, o: Math.sqrt(9.81 * k + 7.4e-5 * k ** 3), p: R() * P2, x: x * P2, y: y * P2 });
      }
      const g = Math.sqrt(MSS[t] / sum); for (const w of list) { w.s *= g; this.w.push(w); }
    });
    const N = waves, one = (t: number) => {
      let s2 = 0; for (let i = 0; i < N; i++) { const w = this.w[t * N + i]; s2 += (w.s / Math.hypot(w.x, w.y)) ** 2 / 2; }
      const rainAdd = fresh && t === 0 ? ' s += rainRings(vUv, uT, uRain);' : '';
      return `{ vec2 s = vec2(0.0); float h = 0.0; for (int i = ${t * N}; i < ${(t + 1) * N}; i++) { vec4 w = uW[i]; vec3 d = uD[i]; float p = dot(w.xy, vUv) + w.w; s += d.xy * cos(p); h += sin(p) * d.z; } s *= exp(clamp(h * ${(0.34 / Math.sqrt(s2)).toFixed(4)}, -1.0, 1.0));${rainAdd} o${t} = vec4(s, s * s); }`;
    };
    const uD = this.w.map((w) => { const inv = 1 / Math.hypot(w.x, w.y); return new THREE.Vector3(w.x * inv * w.s, w.y * inv * w.s, w.s * inv); });
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uW: { value: this.w.map((w) => new THREE.Vector4(w.x, w.y, w.s, w.p)) }, uD: { value: uD }, ...(fresh ? { uT: { value: 0 }, uRain: { value: 0 } } : {}) }, vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `precision highp float; in vec2 vUv; uniform vec4 uW[${N * 3}]; uniform vec3 uD[${N * 3}];${fresh ? ' uniform float uT, uRain;' : ''} layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2;${fresh ? RAIN_RINGS_GLSL : ''} void main() { ${[0, 1, 2].map(one).join('\n')} }` });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false; this.scene.add(q);
  }
  /** After the graphics card has lost everything: draws them again even if the clock stands still. */
  renew() { this.lastT = NaN; this.lastRain = -1; }
  update(r: THREE.WebGLRenderer, t: number, rain = 0) {
    const rq = this.fresh ? Math.round(rain * 50) / 50 : 0;
    if (t === this.lastT && rq === this.lastRain) return; this.lastT = t; this.lastRain = rq;
    if (this.fresh) { this.mat.uniforms.uT.value = t % 3600; this.mat.uniforms.uRain.value = rq; }
    const u = this.mat.uniforms.uW.value as THREE.Vector4[], P2 = Math.PI * 2; this.w.forEach((w, i) => { u[i].w = (w.p - ((w.o * t) % P2)) % P2; });
    const prev = r.getRenderTarget(); r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(prev);
  }
}
