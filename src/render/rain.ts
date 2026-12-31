// Falling rain, for both views: streaks in a box that travels with the camera, each wrapped round to the other side as it is left behind.
// Behind ?look=next (W-04d), adds crisp water-surface splash crowns & expanding impact rings around the boat during rain.
import * as THREE from 'three';
import { next } from './look.ts';

const N = 1900, SIZE = new THREE.Vector3(46, 26, 46), SPLASH_N = 420, SPLASH_SPAN = 38;
export class Rain {
  readonly mesh: THREE.LineSegments;
  private splashes: THREE.Points | null = null;
  private clock = 0;
  private u = { uCam: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() }, uFall: { value: new THREE.Vector3(0, -1, 0) }, uA: { value: 0 }, uC: { value: new THREE.Color(0.8, 0.85, 0.9) } };
  private su = { uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uRain: { value: 0 }, uSeaY: { value: 0 }, uC: { value: new THREE.Color(0.85, 0.9, 0.96) } };
  constructor(few = false, withSplashes = next()) {
    const n = few ? N / 2 : N, p = new Float32Array(n * 6), e = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const x = Math.random(), y = Math.random(), z = Math.random(); p.set([x, y, z, x, y, z], i * 6); e[i * 2 + 1] = 0.6 + Math.random() * 0.8; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aE', new THREE.BufferAttribute(e, 1));
    this.mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: `uniform vec3 uCam, uOff, uFall; attribute float aE; varying float vA; const vec3 S = vec3(${SIZE.toArray().map((v) => v.toFixed(1)).join(', ')});
        void main() { vec3 q = mod(position * S + uOff - uCam, S) - S * 0.5; float d = length(q.xz); vec3 w = q + uCam + uFall * aE; vA = (aE > 0.0 ? 0.0 : 1.0) * smoothstep(1.2, 4.0, d) * smoothstep(23.0, 12.0, d); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      fragmentShader: 'uniform vec3 uC; uniform float uA; varying float vA; void main() { gl_FragColor = vec4(uC, vA * uA); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false;

    if (withSplashes) {
      const sn = few ? Math.round(SPLASH_N * 0.55) : SPLASH_N;
      const sp = new Float32Array(sn * 3), seed = new Float32Array(sn * 2);
      for (let i = 0; i < sn; i++) {
        sp[i * 3] = Math.random();
        sp[i * 3 + 1] = 0;
        sp[i * 3 + 2] = Math.random();
        seed[i * 2] = Math.random();
        seed[i * 2 + 1] = 0.75 + Math.random() * 0.65;
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      sg.setAttribute('aSeed', new THREE.BufferAttribute(seed, 2));
      this.splashes = new THREE.Points(sg, new THREE.ShaderMaterial({
        uniforms: this.su,
        transparent: true,
        depthWrite: false,
        vertexShader: `uniform vec3 uCam; uniform float uT, uRain, uSeaY; attribute vec2 aSeed; varying float vAge; varying float vFade;
          void main() {
            float age = fract(uT * (1.85 + aSeed.y * 1.1) + aSeed.x * 9.7);
            vAge = age;
            vec2 off = mod(position.xz * ${SPLASH_SPAN.toFixed(1)} - uCam.xz, ${SPLASH_SPAN.toFixed(1)}) - ${(SPLASH_SPAN * 0.5).toFixed(1)};
            float d = length(off);
            vec3 wp = vec3(uCam.x + off.x, uSeaY + 0.08 + sin(age * 3.14159) * 0.14 * (1.0 - age), uCam.z + off.y);
            vFade = smoothstep(2.2, 5.5, d) * smoothstep(${(SPLASH_SPAN * 0.48).toFixed(1)}, ${(SPLASH_SPAN * 0.24).toFixed(1)}, d) * (1.0 - age) * smoothstep(0.0, 0.10, age) * uRain;
            vec4 mv = viewMatrix * vec4(wp, 1.0);
            gl_PointSize = clamp((10.0 + age * 18.0) / max(-mv.z, 1.5), 1.5, 16.0);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `uniform vec3 uC; varying float vAge; varying float vFade;
          void main() {
            vec2 q = gl_PointCoord - 0.5;
            float r = length(q) * 2.0;
            if (r > 1.0) discard;
            // Crown burst when fresh (vAge < 0.35), expanding ring as it settles.
            float crown = exp(-r * r * 6.5) * smoothstep(0.45, 0.0, vAge);
            float ring = exp(-pow(r - (0.35 + vAge * 0.55), 2.0) * 32.0) * smoothstep(0.08, 0.35, vAge);
            float a = (crown * 0.72 + ring * 0.55) * vFade;
            if (a < 0.01) discard;
            gl_FragColor = vec4(uC, a);
          }`,
      }));
      this.splashes.frustumCulled = false;
      this.splashes.renderOrder = 52;
      this.splashes.visible = false;
      this.mesh.add(this.splashes);
    }
  }
  /** `rain` 0..1, wind in m/s east and north, sky tint `light`, optional HDR `exposure` compensation, and optional `seaY`. */
  update(dt: number, cam: THREE.Vector3, rain: number, wx: number, wy: number, light: number, exposure = 0, seaY = 0) {
    this.mesh.visible = rain > 0.03; if (!this.mesh.visible) { if (this.splashes) this.splashes.visible = false; return; }
    this.clock = (this.clock + dt) % 3600;
    const v = 11, o = this.u.uOff.value, wrapped = (a: number, s: number) => ((a % s) + s) % s;
    o.set(wrapped(o.x + wx * 0.8 * dt, SIZE.x), wrapped(o.y - v * dt, SIZE.y), wrapped(o.z - wy * 0.8 * dt, SIZE.z)); this.u.uFall.value.set(wx * 0.8, -v, -wy * 0.8).multiplyScalar(0.055); this.u.uCam.value.copy(cam); this.u.uA.value = 0.42 * Math.min(1, rain * 1.2);
    const k = exposure > 0 ? light / Math.max(0.35, exposure * 1.45) : light;
    this.u.uC.value.setRGB(0.78 * k, 0.84 * k, 0.92 * k);
    if (this.splashes) {
      this.splashes.visible = rain > 0.12 && cam.y < 26;
      this.su.uCam.value.copy(cam);
      this.su.uT.value = this.clock;
      this.su.uRain.value = Math.min(1, rain * 1.15);
      this.su.uSeaY.value = seaY;
      this.su.uC.value.setRGB(0.86 * k, 0.91 * k, 0.96 * k);
    }
  }
}
