// Falling rain, for both views: streaks in a box that travels with the camera, each wrapped round to the other side as it is left behind.
import * as THREE from 'three';

const N = 1900, SIZE = new THREE.Vector3(46, 26, 46);
export class Rain {
  readonly mesh: THREE.LineSegments; private u = { uCam: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() }, uFall: { value: new THREE.Vector3(0, -1, 0) }, uA: { value: 0 }, uC: { value: new THREE.Color(0.8, 0.85, 0.9) } };
  constructor(few = false) {
    const n = few ? N / 2 : N, p = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 0.6 + Math.random() * 0.8; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 1));
    this.mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: `uniform vec3 uCam, uOff, uFall; attribute float aE; varying float vA; const vec3 S = vec3(${SIZE.toArray().map((v) => v.toFixed(1)).join(', ')});
        void main() { vec3 q = mod(position * S + uOff - uCam, S) - S * 0.5; float d = length(q.xz); vec3 w = q + uCam + uFall * aE; vA = (aE > 0.0 ? 0.0 : 1.0) * smoothstep(1.2, 4.0, d) * smoothstep(23.0, 12.0, d); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      fragmentShader: 'uniform vec3 uC; uniform float uA; varying float vA; void main() { gl_FragColor = vec4(uC, vA * uA); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false;
  }
  /** `rain` 0..1, wind in m/s east and north, sky tint `light`, and optional HDR `exposure` compensation for Reality View. */
  update(dt: number, cam: THREE.Vector3, rain: number, wx: number, wy: number, light: number, exposure = 0) {
    this.mesh.visible = rain > 0.03; if (!this.mesh.visible) return; const v = 11, o = this.u.uOff.value, wrapped = (a: number, s: number) => ((a % s) + s) % s;
    o.set(wrapped(o.x + wx * 0.8 * dt, SIZE.x), wrapped(o.y - v * dt, SIZE.y), wrapped(o.z - wy * 0.8 * dt, SIZE.z)); this.u.uFall.value.set(wx * 0.8, -v, -wy * 0.8).multiplyScalar(0.055); this.u.uCam.value.copy(cam); this.u.uA.value = 0.42 * Math.min(1, rain * 1.2);
    const k = exposure > 0 ? light / Math.max(0.35, exposure * 1.45) : light;
    this.u.uC.value.setRGB(0.78 * k, 0.84 * k, 0.92 * k);
  }
}
