// What the self-driving system shows you: its path, what it tracks, where it will stop and what it senses up close.
import * as THREE from 'three';
import { U } from './atmosphere.ts';
import { WAVE_GLSL, WAVE_HEAD, uWave4 } from './ocean.ts';
import { round } from './shapes.ts';

export const uOver = { uEx: { value: 1 }, uTime: { value: 0 } };
const HEAD = WAVE_HEAD;
const lit = (o: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o, uniforms: { ...U, ...uWave4, ...uOver, ...o.uniforms } });

const SPREAD = 1.9; // how much wider than the band its soft glow reaches
/** A band of light laid on the moving water: rounded through turns, brighter at its rims, with a slow pulse running the way it goes. */
export class Ribbon {
  readonly mesh: THREE.Mesh; readonly color = new THREE.Color(0x2f7bff); private max: number; private solid: boolean; private p: Float32Array; private a: Float32Array; private x: Float32Array; private y: Float32Array; private g = new THREE.BufferGeometry();
  constructor(max: number, order: number, solid: boolean) {
    this.max = max; this.solid = solid; this.x = new Float32Array(max); this.y = new Float32Array(max); this.p = new Float32Array(max * 5 * 3); this.a = new Float32Array(max * 5 * 4); const ix: number[] = []; for (let i = 0; i < max - 1; i++) for (let k = 0; k < 4; k++) { const a = i * 5 + k; ix.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
    this.g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('aA', new THREE.BufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage)); this.g.setIndex(ix);
    const m = lit({ uniforms: { uC: { value: this.color }, uFlow: { value: 0 } }, vertexShader: `${HEAD} attribute vec4 aA; varying vec4 vA; void main() { vec2 q = vec2(position.x, -position.z); float dist = distance(q, vec2(cameraPosition.x, -cameraPosition.z)), h = 0.0; vec2 n = vec2(0.0); ${WAVE_GLSL} vA = aA; vec4 vp = viewMatrix * vec4(position.x, (position.y > 0.01 ? position.y : h * 0.6) + 0.30 + dist * 0.0022, position.z, 1.0); vp.xyz *= 0.95; /* same pixel, slightly nearer, so wave crests never cut into it */ gl_Position = projectionMatrix * vp; }`,
      fragmentShader: `uniform vec3 uC; uniform float uEx, uFlow; varying vec4 vA; void main() {
        ${solid ? `float x = abs(vA.x) * ${SPREAD.toFixed(2)}, e = max(fwidth(x), 0.02), body = smoothstep(1.0 + e, 1.0 - e, x), rim = smoothstep(0.52, 0.97, x) * body, line = smoothstep(0.90 - e, 0.95, x) * body, halo = pow(clamp((${SPREAD.toFixed(2)} - x) / ${(SPREAD - 1).toFixed(2)}, 0.0, 1.0), 2.4) * (1.0 - body);
        float run = pow(max(0.0, 0.5 + 0.5 * sin((vA.y - uFlow - x * 3.2) * 0.224)), 7.0) * (1.0 - 0.75 * vA.w), grey = 1.0 - clamp((max(uC.r, max(uC.g, uC.b)) - min(uC.r, min(uC.g, uC.b))) * 1.6, 0.0, 1.0);
        vec3 hot = mix(vec3(0.20, 0.62, 1.0), vec3(0.85), grey), c = mix(uC * (1.0 - 0.18 * vA.w), hot, clamp(rim * 0.30 + line * 0.55 + run * 0.42 * body, 0.0, 1.0));
        float a = vA.z * (body * (0.50 + 0.16 * rim + 0.26 * line + 0.18 * run) + halo * 0.30);` : `float x = abs(vA.x), e = fwidth(vA.x) * 1.5, body = smoothstep(1.0, 1.0 - max(e, 0.30), x), y = fract(vA.y / 16.0), ey = fwidth(vA.y) / 16.0, ds = smoothstep(0.0, 0.05 + ey, y) * smoothstep(0.58, 0.50 - ey, y); vec3 c = mix(uC, vec3(0.25, 0.62, 1.0), 0.35) * 1.15; float a = vA.z * body * ds;`}
        gl_FragColor = vec4(c * 1.35 / uEx, clamp(a, 0.0, 1.0)); }` });
    this.mesh = new THREE.Mesh(this.g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
  }
  /** pts: [x, y, halfWidth, alpha], and how high the ground is where it runs along a road. `s0` keeps the pattern fixed to the water; `flow` slides it forward. */
  set(pts: number[][], s0: number, flow: number) {
    const n = Math.min(pts.length, this.max), X = this.x, Y = this.y; let s = s0; for (let i = 0; i < n; i++) { X[i] = pts[i][0]; Y[i] = pts[i][1]; }
    round(X, Y, n, this.solid ? 9 : 3); // no angular corners between planned points
    for (let i = 0; i < n; i++) {
      const j = Math.max(0, i - 1), q = Math.min(n - 1, i + 1), dx = X[q] - X[j], dy = Y[q] - Y[j], L = Math.sqrt(dx * dx + dy * dy) || 1, nx = dy / L, ny = -dx / L, ax = X[i] - X[j], ay = Y[i] - Y[j], bx = X[q] - X[i], by = Y[q] - Y[i], on = Math.sqrt(ax * ax + ay * ay), turn = (ax * by - ay * bx) / ((on * Math.sqrt(bx * bx + by * by) || 1) * L * 0.5); if (i) s += on;
      const end = this.solid ? Math.min(1, (n - 1 - i) / 14) : 1, w0 = pts[i][2] * (this.solid ? SPREAD : 1), bend = Math.min(1, Math.abs(turn) * 14); // turn is one over the radius
      for (let k = 0; k < 5; k++) { const v = k / 2 - 1, o = i * 5 + k, w = v * turn < 0 ? Math.min(w0, 0.9 / Math.max(1e-6, Math.abs(turn))) : w0; this.p[o * 3] = X[i] + nx * w * v; this.p[o * 3 + 1] = pts[i][4] ?? 0; this.p[o * 3 + 2] = -(Y[i] + ny * w * v); this.a[o * 4] = v; this.a[o * 4 + 1] = s; this.a[o * 4 + 2] = pts[i][3] * end * end * (3 - 2 * end); this.a[o * 4 + 3] = bend; }
    }
    this.g.setDrawRange(0, Math.max(0, n - 1) * 24); this.g.attributes.position.needsUpdate = this.g.attributes.aA.needsUpdate = true; this.mesh.visible = n > 1; (this.mesh.material as THREE.ShaderMaterial).uniforms.uFlow.value = flow % 1122.05;
  }
}

export const D = { Ring: 0, Track: 1, Berth: 2, Wake: 3, Circle: 4, Ahead: 5, Glow: 6, Arrow: 7, Pin: 8 } as const;
const UP_Y = new THREE.Vector3(0, 1, 0);
/** Flat markings on the water, all in one draw call. */
export class Decals {
  readonly mesh: THREE.InstancedMesh; private n = 0; private wasN = 0; private col: THREE.InstancedBufferAttribute; private inf: THREE.InstancedBufferAttribute; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private pos = new THREE.Vector3(); private scl = new THREE.Vector3(); private max: number;
  constructor(max: number) {
    this.max = max; const g = new THREE.PlaneGeometry(1, 1, 18, 18).rotateX(-Math.PI / 2); this.col = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.inf = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); g.setAttribute('aC', this.col); g.setAttribute('aI', this.inf);
    const mat = lit({ vertexShader: `${HEAD} attribute vec4 aC, aI; varying vec4 vC, vI; varying vec2 vU, vP; void main() { vC = aC; vI = aI; vU = vec2(position.x, -position.z) * 2.0; vec4 w = instanceMatrix * vec4(position, 1.0); vec2 q = vP = vec2(w.x, -w.z); float dist = distance(w.xz, cameraPosition.xz), h = 0.0; vec2 n = vec2(0.0); ${WAVE_GLSL} w.y = h + 0.25 + dist * 0.0022; vec4 vp = viewMatrix * w; vp.xyz *= 0.985; /* never half drowned by a crest */ gl_Position = projectionMatrix * vp; }`,
      fragmentShader: `uniform float uEx, uTime; uniform sampler2D uNoise; uniform vec3 uAmb, uSunC, uKey; varying vec4 vC, vI; varying vec2 vU, vP;
        float rr(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
        void main() { vec2 sz = vI.yz; float a = 0.0, k = vI.x; vec3 c = vC.rgb * 1.3 / uEx; vec2 p = vU * sz * 0.5;
          if (k < 0.5) { // Something tracked: light corners joined by a hairline, glowing softly inward.
            float d = rr(p, sz * 0.5 - 0.5, min(sz.x, sz.y) * 0.30), e = max(fwidth(d), 0.02), t = max(0.055, e * 0.75); vec2 c2 = sz * 0.5 - abs(p); float cn = smoothstep(1.0, 0.55, max(c2.x / (sz.x * 0.34), c2.y / (sz.y * 0.20))), ln = smoothstep(t + e, t - e * 0.2, abs(d)), th = smoothstep(t * 2.0 + e, t * 1.7, abs(d + t));
            a = max(ln * 0.42, th * cn) + step(d, 0.0) * (0.04 + 0.22 * exp(d * 1.1)); }
          else if (k < 1.5) { // Where it will be: arrowheads running along its course, fading with time.
            float y = vU.y * 0.5 + 0.5, x = abs(vU.x), pp = max(sz.x * 0.75, 3.0), f = fract((p.y + abs(p.x) * 0.9) / pp - uTime * 0.7), ef = min(fwidth(p.y) / pp * 1.5, 0.3), ch = smoothstep(0.0, 0.06 + ef, f) * smoothstep(0.42 + ef, 0.36, f); a = pow(max(1.0 - y, 0.0), 1.15) * smoothstep(0.0, 0.05, y) * (smoothstep(1.0, 0.80, x) * (0.16 + 0.52 * ch) + smoothstep(0.82, 0.94, x) * smoothstep(1.0, 0.96, x) * 0.25); }
          else if (k < 2.5) { // The berth: a ghost of the boat lying in it, brackets that breathe, and light sweeping in.
            float tt = p.y / (sz.y * 0.5 - 0.9), w = (sz.x * 0.5 - 0.8) * sqrt(max(0.0, 1.0 - pow(max(0.0, (tt - 0.02) / 0.98), 2.4))), hd = max(abs(p.x) - w, (abs(tt) - 1.0) * 4.0), eh = max(fwidth(hd), 0.02), in_ = smoothstep(eh, -eh, hd), y = vU.y * 0.5 + 0.5, sw = fract(uTime * 0.42), br = 0.5 + 0.5 * sin(uTime * 2.4);
            float d = rr(p, sz * 0.5 - 0.15 - 0.35 * br, 0.9), e = max(fwidth(d), 0.02); vec2 c2 = sz * 0.5 - 0.35 * br - abs(p); float cn = step(max(c2.x / (sz.x * 0.30), c2.y / (sz.y * 0.16)), 1.0);
            a = in_ * (0.13 + 0.26 * exp(hd * 1.6) + 0.42 * smoothstep(0.20, 0.0, abs(y - sw)) * (1.0 - sw)) + smoothstep(0.10 + eh, 0.06, abs(hd)) * 0.75 + smoothstep(0.17 + e, 0.10, abs(d)) * cn; c = mix(c, c + vec3(0.10, 0.28, 0.10), smoothstep(0.2, 0.0, abs(hd))); }
          else if (k < 3.5) { float y = 0.5 - vU.y * 0.5, w = 0.10 + 0.55 * y, n = texture2D(uNoise, p / 23.0).b, arm = smoothstep(0.10, 0.0, abs(abs(vU.x) - w) - 0.02) * 0.7, core = smoothstep(w, 0.0, abs(vU.x)) * exp(-y * 3.2); a = (arm * exp(-y * 1.9) + core) * smoothstep(0.35, 0.75, n + 0.25) * smoothstep(1.0, 0.8, y); c = (uAmb * 1.2 + uSunC * max(uKey.y, 0.0) * 0.4) * 0.85; }
          else if (k > 7.5) { float r = length(vU), e = fwidth(r), p = fract(uTime * 0.7); a = smoothstep(0.30 + e, 0.30, r) + smoothstep(0.09, 0.0, abs(r - (0.34 + 0.6 * p))) * (1.0 - p); }
          else if (k > 6.5) { vec2 q = vU + vec2(0.0, 0.12 * sin(uTime * 2.6)); float d = abs(q.y - 0.42 + abs(q.x) * 0.72), e = fwidth(d); a = smoothstep(0.23 + e, 0.23 - e, d) * step(abs(q.x), 0.86); c *= 0.86 + 0.24 * smoothstep(-0.2, 0.2, q.x); }
          else if (k > 4.5) { // Lamplight on the water, white ahead or red astern: a pool with no edge, that every ripple breaks up into glints and gaps.
            float y = vU.y * 0.5 + 0.5, x = abs(vU.x); bool red = k > 5.5; float pool = red ? pow(max(0.0, 1.0 - length(vU)), 2.0) : exp(-pow(x / mix(0.30, 0.62, y), 2.0) * 1.6) * smoothstep(1.0, 0.7, x) * smoothstep(0.0, 0.16, y) * pow(max(1.0 - y, 0.0), 1.6);
            vec2 to = normalize(vP - vec2(cameraPosition.x, -cameraPosition.z)), q = vec2(dot(vP, vec2(-to.y, to.x)), dot(vP, to) * 0.45); // glints lie across the way you look
            float n1 = texture2D(uNoise, q / 5.1 + vec2(0.021, 0.043) * uTime).g, n2 = texture2D(uNoise, q / 2.3 - vec2(0.037, 0.061) * uTime).r, n3 = texture2D(uNoise, q / 17.0 + 0.013 * uTime).b, w = smoothstep(9.0, 2.0, fwidth(q.y) * 12.0);
            float rip = n1 * 0.45 + n2 * 0.35 + n3 * 0.2, glint = mix(0.35, smoothstep(0.50, 0.68, rip), w); a = pool * (0.06 + 0.24 * smoothstep(0.35, 0.65, rip) + 0.95 * glint); }
          else { float r = length(vU), e = fwidth(r), t = 0.7 / sz.x; a = smoothstep(t + e * 1.5, t * 0.3, abs(r - 0.985)) * (0.45 + 0.55 * step(0.5, fract(atan(vU.y, vU.x) * 15.0 / 3.1416))) + 0.035 * step(r, 0.985); }
          gl_FragColor = vec4(c, clamp(a, 0.0, 1.0) * vC.a); }` });
    this.mesh = new THREE.InstancedMesh(g, mat, max); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
  }
  begin() { this.n = 0; }
  put(kind: number, x: number, y: number, h: number, w: number, l: number, c: THREE.Color, a: number) { if (this.n >= this.max || a < 0.01) return; const i = this.n++; this.m.compose(this.pos.set(x, 0, -y), this.q.setFromAxisAngle(UP_Y, -h), this.scl.set(w, 1, l)); this.mesh.setMatrixAt(i, this.m); this.col.setXYZW(i, c.r, c.g, c.b, a); this.inf.setXYZW(i, kind, w, l, 0); }
  end() { this.mesh.count = this.n; if (this.n > 0 || this.wasN > 0) this.mesh.instanceMatrix.needsUpdate = this.col.needsUpdate = this.inf.needsUpdate = true; this.wasN = this.n; this.mesh.visible = this.n > 0; }
}

/** Soft points for spray and close-range sensing. */
export class Dots {
  readonly pts: THREE.Points; private p: Float32Array; private c: Float32Array; private g = new THREE.BufferGeometry(); n = 0; private wasN = 0; private max: number; readonly px = { value: 900 };
  constructor(max: number, light: boolean, earth = false) {
    this.max = max; this.p = new Float32Array(max * 4); this.c = new Float32Array(max * 4); this.g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(max * 3), 3)); this.g.setAttribute('aP', new THREE.BufferAttribute(this.p, 4).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('aC', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Points(this.g, lit({ uniforms: { uPx: this.px }, vertexShader: 'uniform float uPx; attribute vec4 aP, aC; varying vec4 vC; void main() { vec4 p = viewMatrix * vec4(aP.xyz, 1.0); vC = aC; gl_PointSize = clamp(aP.w * uPx / max(-p.z, 0.5), 1.0, 220.0); gl_Position = projectionMatrix * p; }', fragmentShader: light ? 'uniform float uEx; varying vec4 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb * 0.95 / uEx, vC.a * smoothstep(1.0, 0.55, r)); }' : `uniform vec3 uAmb, uSunC, uKey; uniform sampler2D uNoise; varying vec4 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0, n = texture2D(uNoise, gl_PointCoord * 0.22 + vC.rg).g * 0.6 + texture2D(uNoise, gl_PointCoord * 0.5 + vC.gr).g * 0.4; gl_FragColor = vec4((uAmb * 1.2 + uSunC * (0.12 + max(uKey.y, 0.0) * 0.4)) * 0.9${earth ? ' * vec3(0.62, 0.50, 0.36)' : ''}, vC.a * smoothstep(1.0, 0.1, r) * smoothstep(0.34 + vC.b * 0.25, 0.62 + vC.b * 0.2, n)); }` })); this.pts.frustumCulled = false; this.pts.renderOrder = 6;
  }
  begin() { this.n = 0; }
  put(x: number, y: number, z: number, s: number, r: number, g: number, b: number, a: number) { if (this.n >= this.max) return; const i = this.n++ * 4; this.p[i] = x; this.p[i + 1] = y; this.p[i + 2] = z; this.p[i + 3] = s; this.c[i] = r; this.c[i + 1] = g; this.c[i + 2] = b; this.c[i + 3] = a; }
  end() { this.g.setDrawRange(0, this.n); if (this.n > 0 || this.wasN > 0) this.g.attributes.aP.needsUpdate = this.g.attributes.aC.needsUpdate = true; this.wasN = this.n; this.pts.visible = this.n > 0; }
}

/** Stripes standing over the water where the route turns, running the way it goes. */
export function turnSign(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.42), lit({ depthTest: true, uniforms: { uA: { value: 0 }, uDir: { value: 1 } }, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uEx, uTime, uA, uDir; varying vec2 vU; void main() { float x = uDir > 0.0 ? vU.x : 1.0 - vU.x; float s = x * 4.6 - (1.0 - abs(vU.y * 2.0 - 1.0)) * 0.95 , i = floor(s), f = fract(s), e = fwidth(s); float on = step(0.0, s) * step(s, 3.65); float bar = smoothstep(0.0, e, f) * smoothstep(0.60 + e, 0.60, f) * on; float run = 0.45 + 0.55 * pow(max(0.0, cos((i / 4.0 - uTime * 0.9) * 6.2832)), 2.0); gl_FragColor = vec4(mix(vec3(0.06, 0.34, 1.0), vec3(0.72, 0.88, 1.0), 0.80 * run) * 1.25 / uEx, bar * uA * (0.55 + 0.45 * run)); }` }));
  m.frustumCulled = false; m.renderOrder = 5; m.visible = false; return m;
}

/** A column of light over the destination. */
export function beacon(): THREE.Mesh { const g = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true).translate(0, 0.5, 0), m = new THREE.Mesh(g, lit({ blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(0x2f7bff) }, uA: { value: 1 } }, vertexShader: 'varying float vY; varying vec3 vN; varying vec3 vV; void main() { vY = position.y; vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(vec3(position.x, 0.0, position.z)); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: 'uniform vec3 uC; uniform float uEx, uTime, uA; varying float vY; varying vec3 vN; varying vec3 vV; void main() { float e = pow(abs(dot(normalize(vN), normalize(vec3(vV.x, 0.0, vV.z)))), 1.4); gl_FragColor = vec4(uC / uEx, pow(max(1.0 - vY, 0.0), 2.2) * e * (0.40 + 0.08 * sin(vY * 40.0 - uTime * 3.0)) * uA); }' })); m.frustumCulled = false; m.renderOrder = 5; return m; }
