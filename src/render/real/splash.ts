// Sheets of water thrown aside by the bow. Every strand leaves the hull where it meets the sea, flies outward under
// gravity and tears into droplets on the way down.
import * as THREE from 'three';
import type { BoatSpec } from '../../sim/boats.ts';
import { next } from '../look.ts';
import { U } from './atmosphere.ts';

export class Splash {
  readonly mesh: THREE.Mesh; private u: Record<string, THREE.IUniform>; private k = 0; private lenScale = 1; private flowA = 0; private flowB = 0; private flowR = 0; private readonly heft = next() ? 1.4 : 1;
  constructor() {
    const NU = 56, NV = 10, pos: number[] = [], ix: number[] = [];
    for (const s of [1, -1]) { const o = pos.length / 3; for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) pos.push(i / NU, j / NV, s); for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = o + i * (NV + 1) + j; ix.push(a, a + 1, a + NV + 1, a + 1, a + NV + 2, a + NV + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix);
    this.u = { ...U, uS: { value: 0 }, uK: { value: 0 }, uE: { value: 3 }, uSlam: { value: 0 }, uFlow: { value: new THREE.Vector3() }, uScale: { value: new THREE.Vector2(1, 1) }, uCat: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: `uniform float uS, uK, uE, uSlam, uCat; uniform vec3 uFlow; uniform vec2 uScale; uniform sampler2D uNoise; varying vec3 vA, vV; varying float vSd, vF;
        void main() { float aft = position.x * 8.6 * uScale.x, x = uE - aft, hLen = (uCat > 0.5 ? 6.6 : 6.2 * uScale.x), t = x / hLen;
          float taper = t > 0.0 ? 1.0 - pow(min(t, 1.0), 2.5) : 1.0;
          float w = uCat > 0.5 ? 1.96 + 0.64 * taper : 1.93 * uScale.y * taper;
          float e = exp(-aft * 0.42) * smoothstep(0.0, 0.16, position.x);
          float wob = textureLod(uNoise, vec2(aft * 0.045 + uFlow.x, position.z * 0.3 + 0.4), 0.0).r, pw = uK * (0.45 + 0.9 * wob);
          float out_ = pw * (0.7 + 2.3 * e + uSlam * 1.7), up = pw * (0.55 + 2.5 * e + uSlam * 1.5), T = up / 4.905 + 0.10, tm = position.y * T;
          vec3 p = vec3(position.z * (w + out_ * tm), 0.03 + up * tm - 4.905 * tm * tm, -x + uS * 0.42 * tm); vA = vec3(aft - uS * 0.58 * tm, position.y, e); vSd = position.z; vF = aft; vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uK, uS, uSlam; uniform vec3 uFlow, uAmb, uSunC, uKey; uniform sampler2D uNoise; varying vec3 vA, vV; varying float vSd, vF;
        void main() { vec2 q = vec2(vA.x * 0.13 + uFlow.y, vA.y * 0.10 - uFlow.z + vSd * 0.21);
          float n = texture2D(uNoise, q).r * 0.40 + texture2D(uNoise, q * vec2(2.7, 1.9) + 0.3).g * 0.34 + texture2D(uNoise, q * vec2(8.1, 4.3) + 0.7).r * 0.26;
          vec3 cx = cross(dFdx(vV), dFdy(vV)); float cl = length(cx), vl = length(vV), face = cl > 1e-6 && vl > 1e-6 ? abs(dot(cx / cl, vV / vl)) : 0.0, th = mix(0.22, 0.74, pow(vA.y, 0.7)) - 0.18 * uSlam;
          float a = smoothstep(0.02, 0.42, face) * smoothstep(th, th + 0.22, n + 0.14) * smoothstep(1.0, 0.72, vA.y) * (0.30 + 0.70 * min(vA.z * 1.8, 1.0)) * clamp(uK * 1.1, 0.0, 1.0) * smoothstep(0.0, 1.5, vF + (n - 0.5) * 1.6) * mix(0.72, 1.0, smoothstep(0.0, 0.25, vA.y));
          vec3 c = (uAmb * 1.25 + uSunC * (0.14 + max(uKey.y, 0.0) * 0.42)) * mix(0.60, 0.95, smoothstep(0.35, 0.8, n)); gl_FragColor = vec4(c, clamp(a, 0.0, 0.92)); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 52;
  }
  /** Adapts the bow spray sheet to the active boat's hull dimensions and catamaran twin pontoons. */
  setBoat(spec: BoatSpec) {
    this.lenScale = spec.length / 12.5;
    (this.u.uScale.value as THREE.Vector2).set(this.lenScale, spec.beam / 4.0);
    this.u.uCat.value = spec.id === 'catamaran' ? 1 : 0;
  }
  /** `bow` is how deep the forward panels sit in the water. */
  update(dt: number, _clock: number, sp: number, bow: number, slam: number) {
    const want = Math.min(1.2, Math.max(0, Math.min(1.1, (sp - 2.4) / 8.5)) * Math.max(0.68, Math.min(1.3, bow / 0.30)) + slam * 0.35); this.k += (want - this.k) * (1 - Math.exp(-dt * (want > this.k ? 14 : 4)));
    this.flowA = (this.flowA + dt * sp * 0.035) % 1;
    this.flowB = (this.flowB + dt * sp * 0.11) % 1;
    this.flowR = (this.flowR + dt * 1.9 * 0.22) % 1;
    this.u.uK.value = this.k * this.heft; this.u.uS.value = sp; this.u.uE.value += ((5.3 - Math.max(0, Math.min(1, (sp - 4) / 7)) * 2.2 + Math.min(0.8, slam)) * this.lenScale - this.u.uE.value) * (1 - Math.exp(-dt * 3)); this.u.uSlam.value = Math.min(0.7, slam); (this.u.uFlow.value as THREE.Vector3).set(this.flowA, this.flowB, this.flowR); this.mesh.visible = this.k > 0.02;
  }
}

/** Droplets and puffs of mist. Each one is drawn out along its flight, as a camera sees it, and thins away with distance. */
export class Drops {
  readonly pts: THREE.Mesh; readonly px = { value: 900 }; n = 0; private wasN = 0; private max: number; private a: Float32Array; private b: Float32Array; private c: Float32Array; private g = new THREE.InstancedBufferGeometry(); private v = { value: new THREE.Vector3() };
  constructor(max: number) {
    const fresh = next();
    this.max = max; this.a = new Float32Array(max * 4); this.b = new Float32Array(max * 3); this.c = new Float32Array(max * 3); this.g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); this.g.setIndex([0, 1, 2, 0, 2, 3]);
    this.g.setAttribute('aP', new THREE.InstancedBufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('aV', new THREE.InstancedBufferAttribute(this.b, 3).setUsage(THREE.DynamicDrawUsage)); this.g.setAttribute('aC', new THREE.InstancedBufferAttribute(this.c, 3).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Mesh(this.g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U, uPx: this.px, uV: this.v },
      vertexShader: `uniform float uPx; uniform vec3 uV; attribute vec4 aP; attribute vec3 aV, aC; varying vec2 vU; varying vec4 vC;${fresh ? ' varying float vWy;' : ''}
        void main() { vec4 p = viewMatrix * vec4(aP.xyz, 1.0); float z = max(-p.z, 0.4), fine = step(aP.w, 0.3), s = aP.w * mix(0.62, 1.35, fine); vec2 v = (viewMatrix * vec4(aV - uV, 0.0)).xy * 0.026 * fine; float l = length(v); vec2 d = l > 1e-4 ? v / l : vec2(0.0, 1.0);
          float w = s * uPx / z, m = max(w, 0.75), k = w / m; /* thinner than a pixel: keep a pixel and let it fade instead */ s *= m / max(w, 1e-4); l *= 0.8; p.xy += d * position.y * (s + l * 0.5) + vec2(-d.y, d.x) * position.x * s; vU = position.xy;${fresh ? ' vWy = aP.y + position.y * s * 0.85;' : ''} vC = vec4(aC.xy, fine, aC.z * k * mix(1.0, k, fine) * smoothstep(260.0, 60.0, z) ); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform vec3 uAmb, uSunC, uKey; uniform sampler2D uNoise; varying vec2 vU; varying vec4 vC;${fresh ? ' varying float vWy;' : ''}
        void main() { float r = length(vU), a; if (vC.z > 0.5) { /* a shred of water already broken into beads */ a = 0.0; for (int i = 0; i < 3; i++) { float k = 2.0 + float(i) * 1.7; vec2 g = vU * vec2(k, k * 0.8) + vC.xy * 19.0 + float(i) * 3.7, c = floor(g); vec4 q = texture2D(uNoise, (c + 0.5) / 256.0 + vC.yx * 0.5); a += smoothstep(0.10 + 0.34 * q.a * q.a, 0.04, length(fract(g) - 0.5 + (vec2(q.a, fract(q.a * 7.3)) - 0.5) * 0.45)) * step(0.35, fract(q.a * 13.7)); } a = min(a, 1.0) * smoothstep(1.0, 0.45, r); } else { float n = texture2D(uNoise, vU * 0.11 + vC.xy).g * 0.55 + texture2D(uNoise, vU * 0.27 + vC.yx).g * 0.45; a = smoothstep(1.0, 0.0, r); a *= a * smoothstep(0.20, 0.85, n + 0.10) * 0.75;${fresh ? ' a *= smoothstep(-0.08, 0.48, vWy) * smoothstep(0.95, 0.32, r);' : ''} }${fresh ? ' if (a < 0.004) discard;' : ''} gl_FragColor = vec4(uAmb * 0.95 + uSunC * (0.10 + max(uKey.y, 0.0) * 0.26), a * vC.w); }` })); this.pts.frustumCulled = false; this.pts.renderOrder = 53;
  }
  /** `vx, vy, vz` is what the camera is moving at, so spray that keeps pace with the boat is not smeared. */
  begin(vx: number, vy: number, vz: number) { this.n = 0; this.v.value.set(vx, vy, vz); }
  put(x: number, y: number, z: number, s: number, vx: number, vy: number, vz: number, r: number, g: number, a: number) { if (this.n >= this.max) return; const i = this.n++, i4 = i * 4, i3 = i * 3; this.a[i4] = x; this.a[i4 + 1] = y; this.a[i4 + 2] = z; this.a[i4 + 3] = s; this.b[i3] = vx; this.b[i3 + 1] = vy; this.b[i3 + 2] = vz; this.c[i3] = r; this.c[i3 + 1] = g; this.c[i3 + 2] = a; }
  end() { this.g.instanceCount = this.n; if (this.n > 0 || this.wasN > 0) for (const k of ['aP', 'aV', 'aC']) this.g.attributes[k].needsUpdate = true; this.wasN = this.n; this.pts.visible = this.n > 0; }
}
