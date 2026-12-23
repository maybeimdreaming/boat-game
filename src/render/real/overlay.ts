// What the self-driving system shows you: its path, what it tracks, where it will stop and what it senses up close.
import * as THREE from 'three';
import { U } from './atmosphere.ts';
import { WAVE_GLSL, WAVE_HEAD, uWave4 } from './ocean.ts';

export const uOver = { uEx: { value: 1 }, uTime: { value: 0 } };
const HEAD = WAVE_HEAD;
const lit = (o: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o, uniforms: { ...U, ...uWave4, ...uOver, ...o.uniforms } });

/** A band of light laid on the moving water. */
export class Ribbon {
  readonly mesh: THREE.Mesh; readonly color = new THREE.Color(0x2f7bff); private max: number; private p: Float32Array; private a: Float32Array; private g = new THREE.BufferGeometry();
  constructor(max: number, order: number, solid: boolean) {
    this.max = max; this.p = new Float32Array(max * 5 * 3); this.a = new Float32Array(max * 5 * 3); const ix: number[] = []; for (let i = 0; i < max - 1; i++) for (let k = 0; k < 4; k++) { const a = i * 5 + k; ix.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
    this.g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('aA', new THREE.BufferAttribute(this.a, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setIndex(ix);
    const m = lit({ uniforms: { uC: { value: this.color }, uFlow: { value: 0 } }, vertexShader: `${HEAD} attribute vec3 aA; varying vec3 vA; void main() { vec2 q = vec2(position.x, -position.z); float dist = distance(q, vec2(cameraPosition.x, -cameraPosition.z)), h = 0.0; vec2 n = vec2(0.0); ${WAVE_GLSL} vA = aA; vec4 vp = viewMatrix * vec4(position.x, h * 0.6 + 0.30 + dist * 0.0022, position.z, 1.0); vp.xyz *= 0.95; /* same pixel, slightly nearer, so wave crests never cut into it */ gl_Position = projectionMatrix * vp; }`,
      fragmentShader: `uniform vec3 uC; uniform float uEx, uFlow; varying vec3 vA; void main() { float x = abs(vA.x), e = fwidth(vA.x) * 1.5, body = smoothstep(1.0, 1.0 - max(e, 0.08), x);
        ${solid ? 'float w = smoothstep(0.6, 1.0, sin((vA.y - uFlow) * 0.12)); vec3 c = uC * (0.86 + 0.10 * w); float a = vA.z * body * 0.90;' : 'float ds = smoothstep(0.02, 0.08, fract(vA.y / 16.0)) * smoothstep(0.62, 0.56, fract(vA.y / 16.0)); vec3 c = uC * 1.15; float a = vA.z * body * ds;'}
        gl_FragColor = vec4(c * 1.35 / uEx, clamp(a, 0.0, 1.0)); }` });
    this.mesh = new THREE.Mesh(this.g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
  }
  /** pts: [x, y, halfWidth, alpha]. `s0` keeps the pattern fixed to the water; `flow` slides it forward. */
  set(pts: number[][], s0: number, flow: number) {
    const n = Math.min(pts.length, this.max); let s = s0; for (let i = 0; i < n; i++) { const [x, y, w, al] = pts[i], p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)], L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / L, ny = -(q[0] - p[0]) / L; if (i) s += Math.hypot(x - p[0], y - p[1]); for (let k = 0; k < 5; k++) { const v = k / 2 - 1, o = (i * 5 + k) * 3; this.p[o] = x + nx * w * v; this.p[o + 1] = 0; this.p[o + 2] = -(y + ny * w * v); this.a[o] = v; this.a[o + 1] = s; this.a[o + 2] = al; } }
    this.g.setDrawRange(0, Math.max(0, n - 1) * 24); this.g.attributes.position.needsUpdate = this.g.attributes.aA.needsUpdate = true; this.mesh.visible = n > 1; (this.mesh.material as THREE.ShaderMaterial).uniforms.uFlow.value = flow % 1100;
  }
}

export const D = { Ring: 0, Track: 1, Berth: 2, Wake: 3, Circle: 4, Ahead: 5, Glow: 6, Arrow: 7, Pin: 8 } as const;
/** Flat markings on the water, all in one draw call. */
export class Decals {
  readonly mesh: THREE.InstancedMesh; private n = 0; private col: THREE.InstancedBufferAttribute; private inf: THREE.InstancedBufferAttribute; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private max: number;
  constructor(max: number) {
    this.max = max; const g = new THREE.PlaneGeometry(1, 1, 18, 18).rotateX(-Math.PI / 2); this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.inf = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('aC', this.col); g.setAttribute('aI', this.inf);
    const mat = lit({ vertexShader: `${HEAD} attribute vec4 aC, aI; varying vec4 vC, vI; varying vec2 vU; void main() { vC = aC; vI = aI; vU = vec2(position.x, -position.z) * 2.0; vec4 w = instanceMatrix * vec4(position, 1.0); vec2 q = vec2(w.x, -w.z); float dist = distance(w.xz, cameraPosition.xz), h = 0.0; vec2 n = vec2(0.0); ${WAVE_GLSL} w.y = h + 0.25 + dist * 0.0022; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uEx, uTime; uniform sampler2D uNoise; uniform vec3 uAmb, uSunC, uKey; varying vec4 vC, vI; varying vec2 vU;
        float rr(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
        void main() { vec2 sz = vI.yz; float a = 0.0, k = vI.x; vec3 c = vC.rgb * 1.3 / uEx; vec2 p = vU * sz * 0.5;
          if (k < 0.5) { float d = rr(p, sz * 0.5 - 0.6, min(sz.x, sz.y) * 0.45), e = fwidth(d); a = smoothstep(0.34 + e, 0.10, abs(d)) + 0.20 * smoothstep(0.0, -min(sz.x, 14.0) * 0.4, -abs(d)) * step(d, 0.0) + 0.10 * step(d, 0.0); }
          else if (k < 1.5) { float y = vU.y * 0.5 + 0.5; a = (1.0 - y) * smoothstep(1.0, 0.55, abs(vU.x)) * smoothstep(0.0, 0.08, y) * 0.55; }
          else if (k < 2.5) { float d = rr(p, sz * 0.5 - 1.0, 1.4), sw = fract(uTime * 0.35), y = vU.y * 0.5 + 0.5; a = smoothstep(0.30, 0.06, abs(d)) + step(d, 0.0) * (0.16 + 0.5 * smoothstep(0.10, 0.0, abs(y - sw)) + 0.12 * step(0.5, fract((p.x + p.y) * 0.5 - uTime * 0.4))); }
          else if (k < 3.5) { float y = 0.5 - vU.y * 0.5, w = 0.10 + 0.55 * y, n = texture2D(uNoise, p / 23.0).b, arm = smoothstep(0.10, 0.0, abs(abs(vU.x) - w) - 0.02) * 0.7, core = smoothstep(w, 0.0, abs(vU.x)) * exp(-y * 3.2); a = (arm * exp(-y * 1.9) + core) * smoothstep(0.35, 0.75, n + 0.25) * smoothstep(1.0, 0.8, y); c = (uAmb * 1.2 + uSunC * max(uKey.y, 0.0) * 0.4) * 0.85; }
          else if (k > 7.5) { float r = length(vU), e = fwidth(r), p = fract(uTime * 0.7); a = smoothstep(0.30 + e, 0.30, r) + smoothstep(0.09, 0.0, abs(r - (0.34 + 0.6 * p))) * (1.0 - p); }
          else if (k > 6.5) { vec2 q = vU + vec2(0.0, 0.12 * sin(uTime * 2.6)); float d = abs(q.y - 0.42 + abs(q.x) * 0.72), e = fwidth(d); a = smoothstep(0.23 + e, 0.23 - e, d) * step(abs(q.x), 0.86); c *= 0.86 + 0.24 * smoothstep(-0.2, 0.2, q.x); }
          else if (k > 5.5) { a = pow(max(0.0, 1.0 - length(vU * vec2(1.0, 1.0))), 1.7); }
          else if (k > 4.5) { float y = vU.y * 0.5 + 0.5, w = mix(0.62, 1.0, y); a = smoothstep(w, w - 0.35, abs(vU.x)) * smoothstep(0.0, 0.12, y) * pow(1.0 - y, 1.2) * 0.75; }
          else { float r = length(vU), e = fwidth(r), t = 0.7 / sz.x; a = smoothstep(t + e * 1.5, t * 0.3, abs(r - 0.985)) * (0.45 + 0.55 * step(0.5, fract(atan(vU.y, vU.x) * 15.0 / 3.1416))) + 0.035 * step(r, 0.985); }
          gl_FragColor = vec4(c, clamp(a, 0.0, 1.0) * vC.a); }` });
    this.mesh = new THREE.InstancedMesh(g, mat, max); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  begin() { this.n = 0; }
  put(kind: number, x: number, y: number, h: number, w: number, l: number, c: THREE.Color, a: number) { if (this.n >= this.max || a < 0.01) return; const i = this.n++; this.m.compose(new THREE.Vector3(x, 0, -y), this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -h), new THREE.Vector3(w, 1, l)); this.mesh.setMatrixAt(i, this.m); this.col.setXYZW(i, c.r, c.g, c.b, a); this.inf.setXYZW(i, kind, w, l, 0); }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = this.col.needsUpdate = this.inf.needsUpdate = true; this.mesh.visible = this.n > 0; }
}

/** Soft points for spray and close-range sensing. */
export class Dots {
  readonly pts: THREE.Points; private p: Float32Array; private c: Float32Array; private g = new THREE.BufferGeometry(); n = 0; private max: number; readonly px = { value: 900 };
  constructor(max: number, light: boolean) {
    this.max = max; this.p = new Float32Array(max * 4); this.c = new Float32Array(max * 4); this.g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3)); this.g.setAttribute('aP', new THREE.BufferAttribute(this.p, 4).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('aC', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Points(this.g, lit({ uniforms: { uPx: this.px }, vertexShader: 'uniform float uPx; attribute vec4 aP, aC; varying vec4 vC; void main() { vec4 p = viewMatrix * vec4(aP.xyz, 1.0); vC = aC; gl_PointSize = clamp(aP.w * uPx / max(-p.z, 0.5), 1.0, 220.0); gl_Position = projectionMatrix * p; }', fragmentShader: light ? 'uniform float uEx; varying vec4 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb * 0.95 / uEx, vC.a * smoothstep(1.0, 0.55, r)); }' : 'uniform vec3 uAmb, uSunC, uKey; uniform sampler2D uNoise; varying vec4 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, n = texture2D(uNoise, gl_PointCoord * 0.22 + vC.rg).g * 0.6 + texture2D(uNoise, gl_PointCoord * 0.5 + vC.gr).g * 0.4; gl_FragColor = vec4((uAmb * 1.2 + uSunC * (0.12 + max(uKey.y, 0.0) * 0.4)) * 0.9, vC.a * smoothstep(1.0, 0.1, r) * smoothstep(0.34 + vC.b * 0.25, 0.62 + vC.b * 0.2, n)); }' })); this.pts.frustumCulled = false; this.pts.renderOrder = 6;
  }
  begin() { this.n = 0; }
  put(x: number, y: number, z: number, s: number, r: number, g: number, b: number, a: number) { if (this.n >= this.max) return; const i = this.n++ * 4; this.p[i] = x; this.p[i + 1] = y; this.p[i + 2] = z; this.p[i + 3] = s; this.c[i] = r; this.c[i + 1] = g; this.c[i + 2] = b; this.c[i + 3] = a; }
  end() { this.g.setDrawRange(0, this.n); this.g.attributes.aP.needsUpdate = this.g.attributes.aC.needsUpdate = true; this.pts.visible = this.n > 0; }
}

/** Stripes standing over the water where the route turns, running the way it goes. */
export function turnSign(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.42), lit({ depthTest: true, uniforms: { uA: { value: 0 }, uDir: { value: 1 } }, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uEx, uTime, uA, uDir; varying vec2 vU; void main() { float x = uDir > 0.0 ? vU.x : 1.0 - vU.x; float s = x * 4.6 - (1.0 - abs(vU.y * 2.0 - 1.0)) * 0.95 , i = floor(s), f = fract(s), e = fwidth(s); float on = step(0.0, s) * step(s, 3.65); float bar = smoothstep(0.0, e, f) * smoothstep(0.60 + e, 0.60, f) * on; float run = 0.45 + 0.55 * pow(max(0.0, cos((i / 4.0 - uTime * 0.9) * 6.2832)), 2.0); gl_FragColor = vec4(mix(vec3(0.06, 0.34, 1.0), vec3(0.72, 0.88, 1.0), 0.80 * run) * 1.25 / uEx, bar * uA * (0.55 + 0.45 * run)); }` }));
  m.frustumCulled = false; m.renderOrder = 5; m.visible = false; return m;
}

/** A column of light over the destination. */
export function beacon(): THREE.Mesh { const g = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true).translate(0, 0.5, 0), m = new THREE.Mesh(g, lit({ blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(0x2f7bff) }, uA: { value: 1 } }, vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main() { vY = position.y; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(vec3(position.x, 0.0, position.z)); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'uniform vec3 uC; uniform float uEx, uTime, uA; varying float vY; varying vec3 vN; varying vec3 vV; void main() { float e = pow(abs(dot(normalize(vN), normalize(vec3(vV.x, 0.0, vV.z)))), 1.4); gl_FragColor = vec4(uC / uEx, pow(1.0 - vY, 2.2) * e * (0.40 + 0.08 * sin(vY * 40.0 - uTime * 3.0)) * uA); }' })); m.frustumCulled = false; m.renderOrder = 5; return m; }
