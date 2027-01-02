// The sea for the light level. It rises and falls with exactly the waves the hull feels, but everything else is worked out
// from two or three look-ups a pixel: small ripples, how deep and clear the water is, the sky on it, and foam along the shore.
import * as THREE from 'three';
import type { BoatSpec } from '../../sim/boats.ts';
import type { World } from '../../sim/world.ts';
import { U } from './atmosphere.ts';
import { drawing } from '../level.ts';
import { next } from '../look.ts';
import { HAZE_VERT, LEAN_GLSL, HAZE_HEAD } from './lean.ts';
import { BOW_GLSL, CUT_GLSL, HULL_GLSL, WAVE_GLSL, WAVE_HEAD, seaGeometry, seaMaps, uWave4, waterPaletteFor } from './ocean.ts';
import type { Ocean } from './ocean.ts';

/** What the view asks of a sea, whichever one it is. */
export type Sea = Pick<Ocean, 'mesh' | 'dry' | 'still' | 'every' | 'setHull' | 'resize' | 'hideInReflection' | 'update' | 'reflect'>;
export const LIGHT_SEA = { rings: 54, seg: 84 };
const TRAIL = 40, STEP = 3.2, LIFETIME = 14;

/** Small ripples, for a machine with time to spare: without them the water near the boat looks out of focus. */
const FINE = ` + (texture2D(uNoise, mat2(0.966, 0.259, -0.259, 0.966) * q / 2.35 + uSimT * vec2(0.07, -0.05)).rg + texture2D(uNoise, mat2(0.5, -0.866, 0.866, 0.5) * q.yx / 3.9 - uSimT * vec2(0.04, 0.06)).gr - 1.0) * (0.20 + 0.34 * wind) * (1.0 - smoothstep(12.0, 75.0, L)) * 0.5`;
/** Pulls the ripples about a little from place to place, so that no rows of them show far off. */
const WANDER = ' + 9.0 * sin(vQ.yx / 43.0 + 1.7 * sin(vQ / 71.0)) + 21.0 * sin(vQ.yx / vec2(131.0, 117.0) + 2.0)';

export class LightSea implements Sea {
  /** She is up on land, so the water keeps its place where she would be. */ dry = false;
  readonly mesh: THREE.Mesh; still = true; every = 1; private mat: THREE.ShaderMaterial; private uni: Record<string, THREE.IUniform>;
  /** Where the stern has been, newest first: position, speed and simulation time. */ private been: number[][] = []; private wake: THREE.Mesh; private wp = new Float32Array((TRAIL + 1) * 3 * 3); private wa = new Float32Array((TRAIL + 1) * 3 * 3); private len = 12.5; private beam = 4;

  constructor(w: World, maxTex?: number) {
    const crisp = drawing.crisp, fresh = next(), pal = waterPaletteFor(w.meta.id);
    const tex = seaMaps(w, 4, maxTex), g = seaGeometry(LIGHT_SEA.rings, LIGHT_SEA.seg);
    const share = this.uni = {
      ...U, ...uWave4,
      uSimT: { value: 0 }, uRain: { value: 0 }, uO: { value: new THREE.Vector2() }, uZ: { value: tex },
      uShip: { value: new THREE.Vector4() }, uAcc: { value: new THREE.Vector3() }, uAtt: { value: new THREE.Vector3() },
      uHullScale: { value: new THREE.Vector2(1, 1) }, uHullMode: { value: 0 }, uDrift: { value: new THREE.Vector4() },
      ...(fresh ? {
        uWShallow: { value: new THREE.Vector3(...pal.shallow) },
        uWSilt: { value: new THREE.Vector3(...pal.silt) },
        uWDeep: { value: new THREE.Vector3(...pal.deep) },
        uWAbsorb: { value: new THREE.Vector3(...pal.absorb) },
        uWGlow: { value: new THREE.Vector3(...pal.glow) },
        uWBed: { value: pal.bedLimit },
        uWHarbor: { value: pal.harborDark },
      } : {}),
    };
    this.mat = new THREE.ShaderMaterial({ uniforms: share,
      vertexShader: `${HAZE_HEAD} ${WAVE_HEAD} uniform vec2 uO; uniform vec4 uShip; varying vec2 vQ, vS; varying float vD, vW, vH; varying vec3 vP; varying vec4 vHz; ${BOW_GLSL}
        void main() { vec2 q = uO + vec2(position.x, -position.z); float dist = length(position.xz), h = 0.0; vec2 n = vec2(0.0);
          ${WAVE_GLSL}
          vQ = q; vD = dist; vW = sea; vS = n; vH = h; if (dist < 16.0 * max(uHullScale.x, 1.0)) { float sn = sin(uShip.z), cs = cos(uShip.z); h += bowWave(vec2(position.x * sn - position.z * cs, position.x * cs + position.z * sn), uShip.w); }
          vec4 wp = modelMatrix * vec4(position.x, h, position.z, 1.0); vec3 vWp = wp.xyz; vP = vWp; ${HAZE_VERT} gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `varying vec2 vQ, vS; varying float vD, vW, vH; varying vec3 vP; varying vec4 vHz; uniform sampler2D uZ; uniform vec2 uHalf, uHullScale; uniform float uSimT, uHullMode, uRain; uniform vec4 uShip, uDrift; uniform vec3 uAcc, uAtt; ${fresh ? 'uniform vec3 uWShallow, uWSilt, uWDeep, uWAbsorb, uWGlow; uniform float uWBed, uWHarbor;' : ''} ${LEAN_GLSL}
        ${HULL_GLSL}
        void main() {
          ${CUT_GLSL}
          float dep = max(vP.y - texture2D(uZ, vec2(vQ.x / (2.0 * uHalf.x) + 0.5, 0.5 - vQ.y / (2.0 * uHalf.y))).r, 0.0), wind = min(vW, 1.3) * 0.72 + 0.20; ${fresh ? 'float harbor = 1.0 - smoothstep(0.18, 0.62, vW); wind *= mix(1.0, 0.62, harbor);' : ''} vec3 V = cameraPosition - vP; float L = length(V); V /= L;
          // Two sheets of ripples sliding over each other, turned so that their repeats never line up. Far off they blur to flat by themselves, and count as roughness instead.
          vec2 q = vQ${WANDER}; vec4 a = texture2D(uNoise, mat2(0.819, 0.574, -0.574, 0.819) * q / 21.0 + uDrift.xy), b = texture2D(uNoise, mat2(0.342, -0.940, 0.940, 0.342) * q / 7.3 + uDrift.zw);
          // Rain roughens the short waves and broadens the sun's reflection.
          vec2 rip = (a.rg + b.gr - 1.0) * (wind + 0.32 * uRain) * 0.36${crisp ? FINE : ''}${fresh ? ' + (b.rg - 0.5) * uRain * 0.14 * (1.0 - smoothstep(20.0, 120.0, L))' : ''}, sl = vS + rip; float far = smoothstep(30.0, 500.0, L);
          vec3 N = normalize(vec3(-sl.x, 1.0, sl.y)); float nv = clamp(dot(N, V), 0.02, 1.0), f1 = 1.0 - nv, f2 = f1 * f1, F = (0.02 + 0.98 * f2 * f2 * f1) * (1.0 - 0.42 * far * wind);
          vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02 + 0.24 * wind * far; vec3 sky = skyBase(normalize(R)); float ny = max(uKey.y, 0.0); vec3 light = uAmb * 1.1 + uSunC * ny * 0.50;
          // Colour from within, as in the full sea: green where it is shallow, blue in the channels, and the bottom showing through.
          float silt = texture2D(uNoise, vQ / 2300.0).r; ${fresh
            ? 'vec3 green = mix(uWShallow, uWSilt, silt), blue = uWDeep; vec3 body = mix(green, blue, (1.0 - exp(-dep * 0.085)) * (1.0 - 0.22 * silt)) * mix(1.0, uWHarbor, harbor * 0.55) * light * clamp(0.35 + 0.65 * dot(N, uKey) / max(uKey.y, 0.30), 0.45, 1.7);'
            : 'vec3 green = uLook > 0.5 ? mix(vec3(0.010, 0.088, 0.092), vec3(0.020, 0.102, 0.094), silt) : mix(vec3(0.015, 0.042, 0.046), vec3(0.031, 0.056, 0.047), silt), blue = uLook > 0.5 ? vec3(0.0035, 0.030, 0.062) : vec3(0.0070, 0.0215, 0.0375); vec3 body = mix(green, blue, (1.0 - exp(-dep * 0.085)) * (1.0 - 0.22 * silt)) * light * clamp(0.35 + 0.65 * dot(N, uKey) / max(uKey.y, 0.30), 0.45, 1.7);'}
          float rim = max(-dot(V.xz, uKey.xz), 0.0);
          body += ${fresh ? 'uWGlow * 0.48' : 'vec3(0.006, 0.09, 0.08)'} * uSunC * rim * rim * clamp(vH, 0.0, 0.7) * smoothstep(0.0, 0.12, ny);
          float bedLimit = ${fresh ? 'uWBed' : 'mix(4.0, 13.0, uLook)'};
          if (dep < bedLimit) { vec3 T = exp(-dep * (1.0 + 0.6 / max(nv, 0.3)) * ${fresh ? 'uWAbsorb' : 'mix(vec3(1.15, 0.60, 0.72), vec3(0.62, 0.115, 0.125), uLook)'});
            T *= 1.0 - smoothstep(bedLimit * 0.72, bedLimit, dep);
            float web = smoothstep(0.56, 0.96, a.b * 0.62 + b.b * 0.53) * smoothstep(0.05, 0.7, dep) * smoothstep(0.1, 0.4, ny); body = mix(body, mix(vec3(0.215, 0.185, 0.13), vec3(0.38, 0.34, 0.255), uLook) * (0.72 + 0.5 * b.g) * (light + uSunC * web * 0.42), T); }
          vec3 H = normalize(V + uKey); float nh = max(dot(N, H), 0.0), tight = mix(420.0 - 135.0 * uRain, 90.0, far); vec3 c = mix(body, sky, F) + uSunC * pow(nh, tight) * (0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0)) * tight * 0.028 * smoothstep(0.0, 0.05, uKey.y) * mix(1.0, 0.5, uNight);
          float foam = smoothstep(0.62, 1.1, vH / (0.62 * max(vW, 0.05)) + (a.r - 0.5) * 1.9) * smoothstep(0.55, 1.05, vW) * 0.55; if (dep < 2.2) { float ph = dep * 5.5 + uSimT * 0.55 + a.r * 7.0; foam = max(foam, max(smoothstep(0.55, 0.0, dep + 0.10 * sin(uSimT * 0.55 + a.r * 7.0)) * 0.75, pow(0.5 + 0.5 * sin(ph), 7.0) * smoothstep(1.7, 0.25, dep) * 0.45 * b.g * 1.6)); }
          c = mix(c, uAmb * 0.80 + uSunC * (0.04 + ny * 0.175), clamp(foam * (0.45 + b.b), 0.0, 0.9)); if (vD < 60.0) { vec2 st = sl0 + vec2(7.8 * uHullScale.x, 0.0); c += (exp(-dot(st * vec2(0.62, 1.0), st * vec2(0.62, 1.0)) * 0.16) * 0.34 + exp(-max(length(ls / vec2(2.6, 1.0)) - 2.4, 0.0) * 0.9) * 0.10) * vec3(0.12, 0.75, 0.90) * mix(dot(uAcc, vec3(0.33)), 1.0, 0.0) * (0.4 + a.r); }
          if (vD < 12.0 * hMax) { vec2 sh = uKey.xz / max(uKey.y, 0.25) * vec2(1.0, -1.0) * 1.5; vec2 s1 = sl0 + vec2(dot(sh, vec2(sn, cs)), dot(sh, vec2(cs, -sn))); c *= 1.0 - max(0.45 * hull(sl0, 0.8), 0.34 * (1.0 - uNight) * (1.0 - uMurk) * hull(s1, 0.7)) * (1.0 - smoothstep(8.0 * hMax, 12.0 * hMax, vD)); } gl_FragColor = vec4(mix(c, vHz.rgb, vHz.a), 1.0); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 50;
    // The wake: a band laid where she has been, white behind the screws and spreading to two arms.
    const wg = new THREE.BufferGeometry(), wi: number[] = []; wg.setAttribute('position', new THREE.BufferAttribute(this.wp, 3).setUsage(THREE.DynamicDrawUsage)); wg.setAttribute('aW', new THREE.BufferAttribute(this.wa, 3).setUsage(THREE.DynamicDrawUsage)); for (let i = 0; i < TRAIL; i++) for (let k = 0; k < 2; k++) { const p = i * 3 + k; wi.push(p, p + 1, p + 3, p + 1, p + 4, p + 3); } wg.setIndex(wi);
    this.wake = new THREE.Mesh(wg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: share,
      vertexShader: `${WAVE_HEAD} uniform vec2 uO; attribute vec3 aW; varying vec3 vA; varying vec2 vQ; void main() { vec2 q = uO + vec2(position.x, -position.z); vQ = q; vA = aW; float dist = length(position.xz), h = 0.0; vec2 n = vec2(0.0); ${WAVE_GLSL} vec4 p = viewMatrix * modelMatrix * vec4(position.x, h + 0.06 + dist * 0.002, position.z, 1.0); p.xyz *= 0.99; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying vec3 vA; varying vec2 vQ; uniform vec3 uAmb, uSunC, uKey; uniform sampler2D uNoise; uniform float uHullMode; uniform vec4 uDrift;
      void main() {
        float x = abs(vA.x), y = vA.y;
        float n = texture2D(uNoise, vQ / 9.0 + uDrift.xy).b * 0.6 + texture2D(uNoise, vQ / 31.0).r * 0.5;
        float w = mix(0.42, 0.20, min(y * 2.5, 1.0)), screw = uHullMode * 0.60 / (1.0 + 4.5 * y);
        float core = (1.0 - smoothstep(w * 0.35, w, abs(x - screw))) * exp(-y * 2.6), arm = (1.0 - smoothstep(0.0, 0.13, abs(x - 0.80))) * exp(-y * 1.7) * 0.75;
        gl_FragColor = vec4(uAmb * 0.95 + uSunC * (0.05 + max(uKey.y, 0.0) * 0.20), clamp((core + arm) * smoothstep(0.30, 0.78, n + core * 0.24) * vA.z * 1.1, 0.0, 0.84) * (1.0 - smoothstep(0.75, 1.0, y))); }` })); this.wake.frustumCulled = false; this.wake.renderOrder = 51; this.mesh.add(this.wake);
  }
  setHull(s: BoatSpec) { this.len = s.length; this.beam = s.beam; (this.uni.uHullScale.value as THREE.Vector2).set(s.length / 12.5, s.beam / 4); this.uni.uHullMode.value = s.id === 'catamaran' ? 1 : 0; }
  resize() { /* nothing is mirrored */ } hideInReflection() { /* nothing is mirrored */ } reflect() { /* nothing is mirrored */ }
  update(x: number, y: number, h: number, t: number, _wk: unknown, _wn: number, acc: THREE.Color, att: [number, number, number], speed: number, rain = 0) {
    const u = this.uni, w1 = (v: number) => ((v % 1) + 1) % 1; this.mesh.position.set(x, 0, -y); u.uO.value.set(x, y); u.uSimT.value = t % 3600; u.uRain.value = rain; u.uShip.value.set(this.dry ? x + 1e5 : x, y, h, speed); u.uAtt.value.set(...att); u.uAcc.value.set(acc.r, acc.g, acc.b); u.uDrift.value.set(w1(t * 0.021), w1(-t * 0.013), w1(-t * 0.034), w1(t * 0.047));
    this.trail(x, y, h, speed, t);
  }
  private trail(x: number, y: number, h: number, speed: number, t: number) {
    const b = this.been, sx = x - Math.sin(h) * this.len * 0.42, sy = y - Math.cos(h) * this.len * 0.42;
    if (this.dry) { b.length = 0; this.wake.visible = false; return; }
    if (b.length && (t < b[0][3] || Math.hypot(b[0][0] - sx, b[0][1] - sy) > 60)) b.length = 0;
    while (b.length && t - b[b.length - 1][3] >= LIFETIME) b.pop();
    const stern = [sx, sy, speed, t];
    if (!b.length || Math.hypot(b[0][0] - sx, b[0][1] - sy) > STEP) {
      b.unshift(stern);
      if (b.length > TRAIL) b.pop();
    }
    // Age foam in simulation time so it dissipates at anchor and freezes on pause.
    this.wake.visible = speed > 1.2 || b.some((p) => p[2] > 1.2);
    if (!this.wake.visible) return;
    const P = this.wp, A = this.wa, n = b.length;
    let dx = Math.sin(h), dy = Math.cos(h), k = 0, far = 0;
    for (let i = 0; i <= n; i++) {
      const p = i ? b[i - 1] : stern, q = b[Math.min(n - 1, i)];
      const ex = p[0] - q[0], ey = p[1] - q[1], L = Math.hypot(ex, ey);
      if (i && L > 0.5) { dx = ex / L; dy = ey / L; }
      const half = this.beam * 0.62 + far * 0.115;
      const a = Math.min(1, Math.max(0, (p[2] - 1.2) / 6)) * (1 - (t - p[3]) / LIFETIME) ** 2;
      for (const s of [-1, 0, 1]) {
        P[k * 3] = p[0] + dy * half * s - x; P[k * 3 + 1] = 0; P[k * 3 + 2] = -(p[1] - dx * half * s - y);
        A[k * 3] = s; A[k * 3 + 1] = far / (TRAIL * STEP); A[k * 3 + 2] = a; k++;
      }
      far += L;
    }
    const g = this.wake.geometry;
    g.setDrawRange(0, n * 12);
    g.attributes.position.needsUpdate = g.attributes.aW.needsUpdate = true;
  }
}
