// Sheets of water thrown aside by the bow. Every strand leaves the hull where it meets the sea, flies outward under
// gravity and tears into droplets on the way down.
import * as THREE from 'three';
import { U } from './atmosphere.ts';

export class Splash {
  readonly mesh: THREE.Mesh; private u: Record<string, THREE.IUniform>; private k = 0;
  constructor() {
    const NU = 56, NV = 10, pos: number[] = [], ix: number[] = [];
    for (const s of [1, -1]) { const o = pos.length / 3; for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) pos.push(i / NU, j / NV, s); for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = o + i * (NV + 1) + j; ix.push(a, a + 1, a + NV + 1, a + 1, a + NV + 2, a + NV + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix);
    this.u = { ...U, uS: { value: 0 }, uK: { value: 0 }, uE: { value: 3 }, uSlam: { value: 0 }, uClock: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: `uniform float uS, uK, uE, uSlam, uClock; uniform sampler2D uNoise; varying vec3 vA, vV; varying float vSd, vF;
        void main() { float aft = position.x * 8.6, x = uE - aft, t = x / 6.2, w = 1.93 * (t > 0.0 ? 1.0 - pow(min(t, 1.0), 2.5) : 1.0), e = exp(-aft * 0.42) * smoothstep(0.0, 0.16, position.x);
          float wob = textureLod(uNoise, vec2(aft * 0.045 + uClock * uS * 0.035, position.z * 0.3 + 0.4), 0.0).r, pw = uK * (0.45 + 0.9 * wob);
          float out_ = pw * (0.7 + 2.3 * e + uSlam * 1.7), up = pw * (0.55 + 2.5 * e + uSlam * 1.5), T = up / 4.905 + 0.10, tm = position.y * T;
          vec3 p = vec3(position.z * (w + out_ * tm), 0.03 + up * tm - 4.905 * tm * tm, -x + uS * 0.42 * tm); vA = vec3(aft - uS * 0.58 * tm, position.y, e); vSd = position.z; vF = aft; vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uK, uS, uClock, uSlam; uniform vec3 uAmb, uSunC, uKey; uniform sampler2D uNoise; varying vec3 vA, vV; varying float vSd, vF;
        void main() { float s = vA.x + uClock * uS * 0.0, r = uClock * 1.9; vec2 q = vec2(s * 0.13 + uClock * uS * 0.11, vA.y * 0.10 - r * 0.22 + vSd * 0.21);
          float n = texture2D(uNoise, q).r * 0.40 + texture2D(uNoise, q * vec2(2.7, 1.9) + 0.3).g * 0.34 + texture2D(uNoise, q * vec2(8.1, 4.3) + 0.7).r * 0.26, face = abs(dot(normalize(cross(dFdx(vV), dFdy(vV))), normalize(vV))), th = mix(0.22, 0.74, pow(vA.y, 0.7)) - 0.18 * uSlam;
          float a = smoothstep(0.02, 0.42, face) * smoothstep(th, th + 0.22, n + 0.14) * smoothstep(1.0, 0.72, vA.y) * (0.30 + 0.70 * min(vA.z * 1.8, 1.0)) * clamp(uK * 1.1, 0.0, 1.0) * smoothstep(0.0, 1.5, vF + (n - 0.5) * 1.6) * mix(0.72, 1.0, smoothstep(0.0, 0.25, vA.y));
          vec3 c = (uAmb * 1.25 + uSunC * (0.14 + max(uKey.y, 0.0) * 0.42)) * mix(0.60, 0.95, smoothstep(0.35, 0.8, n)); gl_FragColor = vec4(c, clamp(a, 0.0, 0.92)); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 52;
  }
  /** `bow` is how deep the forward panels sit in the water. */
  update(dt: number, clock: number, sp: number, bow: number, slam: number) {
    const want = Math.min(1.2, Math.max(0, Math.min(1.1, (sp - 2.4) / 8.5)) * Math.max(0.25, Math.min(1.3, bow / 0.30)) + slam * 0.35); this.k += (want - this.k) * (1 - Math.exp(-dt * (want > this.k ? 14 : 4)));
    this.u.uK.value = this.k; this.u.uS.value = sp; this.u.uE.value += (5.3 - Math.max(0, Math.min(1, (sp - 4) / 7)) * 2.2 + Math.min(0.8, slam) - this.u.uE.value) * (1 - Math.exp(-dt * 3)); this.u.uSlam.value = Math.min(0.7, slam); this.u.uClock.value = clock % 1000; this.mesh.visible = this.k > 0.02;
  }
}
