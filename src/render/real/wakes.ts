// A small wave-equation simulation on the GPU that travels with the boat. Every hull inside it pushes water aside,
// which is what draws the bow waves, the V-shaped wakes and the foam trails.
import * as THREE from 'three';

const MAX = 8, SIZE = 400;
export interface Hull { x: number; y: number; h: number; len: number; beam: number; spd: number; id: number }

export class Wakes {
  readonly size = SIZE; readonly origin = new THREE.Vector2(); private n: number; private a: THREE.WebGLRenderTarget; private b: THREE.WebGLRenderTarget; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private mat: THREE.ShaderMaterial; private acc = 0; private last = new Map<number, [number, number, number]>(); private ready = false;

  constructor(n: number) {
    this.n = n; const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false } as const; this.a = new THREE.WebGLRenderTarget(n, n, o); this.b = new THREE.WebGLRenderTarget(n, n, o);
    const v4 = () => Array.from({ length: MAX }, () => new THREE.Vector4());
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uP: { value: null }, uShift: { value: new THREE.Vector2() }, uO: { value: this.origin }, uA: { value: v4() }, uB: { value: v4() }, uC: { value: v4() }, uN: { value: 0 }, uDt: { value: 1 / 60 }, uTx: { value: 1 / n } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `precision highp float; varying vec2 vUv; uniform sampler2D uP; uniform vec2 uShift, uO; uniform vec4 uA[${MAX}], uB[${MAX}], uC[${MAX}]; uniform int uN; uniform float uDt, uTx;
        // Hull footprint: rounded stern, pointed bow. x forward, y starboard, in half-lengths.
        float foot(vec2 p, vec3 pose, vec2 half_) { vec2 d = p - pose.xy; float s = sin(pose.z), c = cos(pose.z); vec2 l = vec2(dot(d, vec2(s, c)), dot(d, vec2(c, -s))); float t = l.x / half_.x, w = half_.y * (t > 0.0 ? 1.0 - t * t * 0.95 : 1.0); return smoothstep(1.0, 0.75, abs(t)) * smoothstep(w + 0.9, w - 0.5, abs(l.y)); }
        void main() {
          vec2 u = vUv + uShift; vec4 c = texture2D(uP, u); if (any(lessThan(u, vec2(0.0))) || any(greaterThan(u, vec2(1.0)))) c = vec4(0.0);
          float e = texture2D(uP, u + vec2(uTx, 0.0)).r, w = texture2D(uP, u - vec2(uTx, 0.0)).r, n = texture2D(uP, u + vec2(0.0, uTx)).r, s = texture2D(uP, u - vec2(0.0, uTx)).r;
          float dx = ${SIZE.toFixed(1)} * uTx, lap = (e + w + n + s - 4.0 * c.r) / (dx * dx); c.g = (c.g + lap * 24.0 * uDt) * exp(-uDt * 0.34); c.r = (c.r + c.g * uDt) * exp(-uDt * 0.12);
          float foam = c.b * 0.86 + 0.035 * (texture2D(uP, u + vec2(uTx, 0.0)).b + texture2D(uP, u - vec2(uTx, 0.0)).b + texture2D(uP, u + vec2(0.0, uTx)).b + texture2D(uP, u - vec2(0.0, uTx)).b); foam *= exp(-uDt * 0.21);
          vec2 p = uO + (vUv - 0.5) * ${SIZE.toFixed(1)};
          for (int i = 0; i < ${MAX}; i++) { if (i >= uN) break; vec4 A = uA[i], B = uB[i], C = uC[i]; vec2 h = C.xy; if (distance(p, A.xy) > h.x + 14.0) continue;
            float m = foot(p, A.xyz, h), m0 = foot(p, B.xyz, h), sp = A.w; c.r += (m0 - m) * min(0.42, 0.06 + sp * 0.036) * C.z;
            vec2 d = p - A.xy; float sn = sin(A.z), cs = cos(A.z); vec2 l = vec2(dot(d, vec2(sn, cs)), dot(d, vec2(cs, -sn))); float k = clamp(sp / 9.0, 0.0, 1.0);
            foam += uDt * k * k * 5.0 * smoothstep(h.y * 1.15, 0.2, abs(l.y)) * smoothstep(3.2, 0.0, abs(l.x + h.x * 0.98));
            float side = abs(l.y) - h.y * clamp(1.0 - pow(max(l.x / h.x, 0.0), 2.0), 0.0, 1.0); foam += uDt * k * k * 3.2 * smoothstep(1.0, 0.0, abs(side - 0.35)) * smoothstep(h.x, h.x * 0.55, abs(l.x)); }
          vec2 q = abs(vUv - 0.5) * 2.0; float edge = smoothstep(1.0, 0.86, max(q.x, q.y)); gl_FragColor = vec4(clamp(c.r, -2.0, 2.0) * edge, clamp(c.g, -9.0, 9.0) * edge, clamp(foam, 0.0, 1.05) * edge, 1.0); }`,
      depthTest: false, depthWrite: false,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); q.frustumCulled = false; this.scene.add(q);
  }
  get texture() { return this.a.texture; }

  step(r: THREE.WebGLRenderer, dt: number, cx: number, cy: number, hulls: Hull[]) {
    this.acc += dt; let steps = Math.min(4, Math.floor(this.acc * 60)); if (steps < 1) return; this.acc = steps === 4 ? 0 : this.acc - steps / 60; const u = this.mat.uniforms, px = SIZE / this.n, prev = r.getRenderTarget(), list = hulls.slice(0, MAX); u.uN.value = list.length;
    if (!this.ready) { this.ready = true; this.origin.set(cx, cy); for (const t of [this.a, this.b]) { r.setRenderTarget(t); r.setClearColor(0, 0); r.clear(); } }
    const ox = Math.round(cx / px) * px, oy = Math.round(cy / px) * px; let sx = (ox - this.origin.x) / SIZE, sy = (oy - this.origin.y) / SIZE; this.origin.set(ox, oy);
    const from = list.map((h) => { const p = this.last.get(h.id); return p && Math.hypot(p[0] - h.x, p[1] - h.y) < 60 ? p : ([h.x, h.y, h.h] as [number, number, number]); });
    for (let k = 1; k <= steps; k++) {
      list.forEach((h, i) => { const p = from[i], a = (k - 1) / steps, b = k / steps, dh = Math.atan2(Math.sin(h.h - p[2]), Math.cos(h.h - p[2])); u.uB.value[i].set(p[0] + (h.x - p[0]) * a, p[1] + (h.y - p[1]) * a, p[2] + dh * a, 0); u.uA.value[i].set(p[0] + (h.x - p[0]) * b, p[1] + (h.y - p[1]) * b, p[2] + dh * b, h.spd); u.uC.value[i].set(h.len / 2, h.beam / 2, h.len > 100 ? 1.6 : 1, 0); });
      u.uP.value = this.a.texture; u.uShift.value.set(sx, sy); sx = sy = 0; r.setRenderTarget(this.b); r.render(this.scene, this.cam); [this.a, this.b] = [this.b, this.a];
    }
    this.last.clear(); for (const h of list) this.last.set(h.id, [h.x, h.y, h.h]); r.setRenderTarget(prev);
  }
}
