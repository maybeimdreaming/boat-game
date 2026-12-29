// Sky, light and haze. One GLSL sky function colours the dome, the water's reflections and the distance haze,
// so everything agrees at any time of day.
import * as THREE from 'three';
import { clamp } from '../../sim/world.ts';
import { moonAt, sunAt } from '../view.ts';
import { Clouds } from './clouds.ts';
import { noiseTexture } from './textures.ts';
import { light } from '../level.ts';
import { next } from '../look.ts';
import { LEAN_GLSL } from './lean.ts';
import { SKY_GLSL, U } from './skyglsl.ts';
import { StormFront } from './storm.ts';
// Many files ask for these here; new ones can go straight to skyglsl.ts and air.ts.
export { SKY_GLSL, U } from './skyglsl.ts';
export { air, byWater } from './air.ts';

type V3 = [number, number, number];
interface Key { zen: V3; hor: V3; horS: V3; sun: V3; amb: V3; gnd: V3; cl: V3; cd: V3; haze: number; exp: number; stars: number; glow: number; env: number }
// Keyed by sun altitude in degrees. Linear light.
const KEYS: [number, Key][] = [
  [-16, { zen: [0.006, 0.010, 0.028], hor: [0.030, 0.038, 0.070], horS: [0.050, 0.050, 0.078], sun: [0.20, 0.27, 0.42], amb: [0.045, 0.062, 0.115], gnd: [0.02, 0.022, 0.03], cl: [0.050, 0.056, 0.085], cd: [0.016, 0.020, 0.036], haze: 0.75, exp: 1.75, stars: 1, glow: 0.25, env: 1.5 }],
  [-6, { zen: [0.018, 0.036, 0.128], hor: [0.105, 0.098, 0.205], horS: [0.74, 0.235, 0.105], sun: [0.0, 0.0, 0.0], amb: [0.11, 0.13, 0.23], gnd: [0.035, 0.032, 0.045], cl: [0.30, 0.15, 0.17], cd: [0.055, 0.055, 0.095], haze: 0.8, exp: 1.5, stars: 0.45, glow: 0.6, env: 1.35 }],
  [-1, { zen: [0.052, 0.104, 0.315], hor: [0.35, 0.225, 0.355], horS: [1.95, 0.64, 0.20], sun: [1.4, 0.44, 0.12], amb: [0.24, 0.24, 0.36], gnd: [0.07, 0.055, 0.06], cl: [1.40, 0.45, 0.25], cd: [0.18, 0.13, 0.235], haze: 0.9, exp: 1.18, stars: 0.05, glow: 1, env: 1.15 }],
  [5, { zen: [0.082, 0.200, 0.560], hor: [0.48, 0.43, 0.53], horS: [2.25, 1.04, 0.38], sun: [6.2, 3.0, 1.12], amb: [0.34, 0.41, 0.62], gnd: [0.13, 0.10, 0.09], cl: [2.05, 1.05, 0.52], cd: [0.35, 0.30, 0.41], haze: 0.72, exp: 0.88, stars: 0, glow: 1, env: 1 }],
  [18, { zen: [0.075, 0.215, 0.610], hor: [0.54, 0.69, 0.87], horS: [1.02, 0.95, 0.82], sun: [6.2, 4.9, 3.5], amb: [0.52, 0.56, 0.68], gnd: [0.23, 0.21, 0.18], cl: [1.55, 1.42, 1.25], cd: [0.50, 0.56, 0.66], haze: 0.5, exp: 0.84, stars: 0, glow: 0.6, env: 1 }],
  [48, { zen: [0.034, 0.150, 0.560], hor: [0.42, 0.68, 0.98], horS: [0.56, 0.76, 0.98], sun: [7.4, 6.7, 5.7], amb: [0.62, 0.66, 0.74], gnd: [0.30, 0.29, 0.26], cl: [1.85, 1.85, 1.82], cd: [0.62, 0.72, 0.88], haze: 0.30, exp: 0.84, stars: 0, glow: 0.35, env: 1 }],
];

/** PMREM environment map rebuild thresholds; throttled under high time acceleration so 10x/20x speed never hitches. */
export function pmremPolicy(rate: number): { hourDelta: number; murkDelta: number; minMs: number } {
  if (rate > 2) {
    const k = Math.min(rate, 20) / 2;
    return {
      hourDelta: 0.018 * Math.min(8, 1.5 + k * 0.65),
      murkDelta: 0.12,
      minMs: Math.round(clamp(700 + k * 180, 900, 2500)),
    };
  }
  return { hourDelta: 0.018, murkDelta: 0.05, minMs: 140 };
}

/** The sky for the light level: the same colours, sun, moon and stars, with flat clouds painted from the noise picture. */
function paintedSky(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform mat3 uTurn; ${LEAN_GLSL} void main() { vec3 d = normalize(vD), c = skyBase(normalize(vec3(d.x, max(d.y, 0.0) + 0.015, d.z)));
      if (d.y > 0.004) { float clear = exp(-uHaze * 240.0 * smoothstep(0.0004, 0.0026, uHaze) / max(d.y, 0.02)), cover = 0.0; vec2 p = d.xz / (d.y + 0.11) + uT * vec2(0.0016, 0.0003); float a = texture2D(uNoise, p * 0.043 + 0.13).r, n = a * 0.60 + texture2D(uNoise, p * 0.171).r * 0.27 + texture2D(uNoise, p * 0.61).g * 0.13;
        cover = smoothstep(0.52 - 0.36 * uMurk, 0.76 - 0.30 * uMurk, n) * smoothstep(0.004, 0.13, d.y); float lit = clamp(0.62 + (a - texture2D(uNoise, (p + uKey.xz * 1.1) * 0.043 + 0.13).r) * 1.9 - cover * 0.22, 0.0, 1.0);
        if (uStars > 0.01) { vec3 e = uTurn * d, q = abs(e); vec2 g = (q.y > max(q.x, q.z) ? e.xz / q.y + step(0.0, -e.y) * 11.0 : q.x > q.z ? e.yz / q.x + 3.0 : e.xy / q.z + 7.0) * 150.0, f = fract(g) - 0.5; vec4 r = textureLod(uNoise, (floor(g) + 0.5) / 256.0, 0.0); c += step(0.965, r.a) * mix(vec3(1.0, 0.79, 0.61), vec3(0.72, 0.84, 1.0), r.b) * (1.0 - smoothstep(0.0, 0.22, length(f - (r.rg - 0.5) * 0.5))) * (0.15 + 1.7 * pow(fract(r.a * 57.0), 4.0)) * uStars * smoothstep(0.0, 0.25, d.y); float md = max(dot(d, uMoon), 0.0); c = mix(c + vec3(0.55, 0.65, 0.85) * pow(md, 600.0) * 0.4 * uStars, vec3(1.7, 1.75, 1.8), smoothstep(0.99990, 0.99993, md) * uStars); }
        float sd = max(dot(d, uSun), 0.0); c += uSunC * (9.0 * smoothstep(0.99986, 0.99994, sd) + 0.55 * pow(sd, 2600.0) + 0.10 * pow(sd, 260.0)) * uDisc; c = mix(c, mix(uCd, uCl, lit) * (1.0 + 0.5 * pow(sd, 9.0)), cover * 0.88 * clear); }
      gl_FragColor = vec4(mix(c, uAmb * vec3(0.03, 0.10, 0.13), (1.0 - smoothstep(-0.08, -0.03, d.y))), 1.0); }` })); m.frustumCulled = false; m.renderOrder = 100; return m;
}

const POLE = new THREE.Vector3(0, Math.sin(0.6602), -Math.cos(0.6602));
export class Atmosphere {
  readonly dome: THREE.Mesh; readonly sun = new THREE.DirectionalLight(0xffffff, 1); readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  exposure = 1; hour = 18.4; private to = 18.4; private pm: THREE.PMREMGenerator | null = null; private envScene = new THREE.Scene(); private env: THREE.WebGLRenderTarget | null = null; private envAt = -99; private envHour = -1; private envAlt = 99; envK = 1; alt = 0; private r: THREE.WebGLRenderer; private clouds: Clouds | null = null; private storm: StormFront | null = null; private fresh = true; private turn = new THREE.Matrix4();

  constructor(r: THREE.WebGLRenderer, low = false) { this.r = r; U.uCloudLod.value = low ? 1.0 : 0.4;
    U.uNoise.value ??= noiseTexture(); if (light()) { this.dome = paintedSky(); return; } this.clouds = new Clouds(r, U, low); if (next()) this.storm = new StormFront(U);
    const vs = 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }';
    const mat = (body: string) => new THREE.ShaderMaterial({ uniforms: U, vertexShader: vs, fragmentShader: `varying vec3 vD; ${SKY_GLSL}\n void main() { vec3 d = normalize(vD); ${body} }`, side: THREE.BackSide, depthWrite: false, depthTest: true });
    const g = new THREE.SphereGeometry(1, 48, 24); this.dome = new THREE.Mesh(g, mat('vec3 c = d.y < 0.0 ? skyBase(vec3(d.x, 0.0, d.z)) : mix(skyBase(normalize(vec3(d.x, d.y + 0.015, d.z))), skyFull(d), clearSky(d)); vec4 fb = fogBank(cameraPosition, d, 12000.0); c = mix(c, uAmb * vec3(0.03, 0.10, 0.13), (1.0 - smoothstep(-0.08, -0.03, d.y))); gl_FragColor = vec4(mix(c, fb.rgb, fb.a * 0.8), 1.0);\n#ifdef NEXTSKY\nif (uMist.w > 0.5) { vec4 lm = lowMist(d, 12000.0); gl_FragColor.rgb = mix(gl_FragColor.rgb, lm.rgb, lm.a); }\n#endif\n')); this.dome.frustumCulled = false; this.dome.renderOrder = 100;
    // The reflection probe sees sky above and dark water below.
    const e = new THREE.Mesh(g, mat('vec3 s = skyBase(d); vec4 k = clouds(d, 1.0) * clearSky(d); s = s * (1.0 - k.a) + k.rgb; vec3 w = skyBase(normalize(vec3(d.x, 0.25, d.z))) * 0.22 + uAmb * vec3(0.01, 0.035, 0.05); gl_FragColor = vec4(mix(w, s, smoothstep(-0.03, 0.03, d.y)), 1.0);')); e.frustumCulled = false; this.envScene.add(e); this.pm = new THREE.PMREMGenerator(r);
  }
  /** 0 under a fair sky to 1 beneath solid grey, how far anyone can see in metres, and a flash of lightning dying away. */
  murk = 0; sight = Infinity; bolt = 0; private envMurk = 0; private grey = new THREE.Vector3();
  /** Takes the colour and most of the sun out of the sky as cloud closes in, and brings the haze up to where the weather puts it. */
  private overcast() {
    const g = this.murk; U.uMurk.value = g; U.uHaze.value = Math.max(U.uHaze.value, 3.2 / this.sight); if (g > 0.005) {
      const h = U.uHor.value, l = h.x * 0.25 + h.y * 0.5 + h.z * 0.25; for (const [u, k] of [[U.uHor, 0.82], [U.uHorS, 0.86], [U.uZen, 0.60]] as const) u.value.lerp(this.grey.set(l * 0.96, l, l * 1.05).multiplyScalar(k), g * 0.9);
      U.uCl.value.multiplyScalar(1 - 0.5 * g); U.uCd.value.multiplyScalar(1 - 0.3 * g); U.uSunC.value.multiplyScalar(1 - 0.62 * g); U.uAmb.value.multiplyScalar(1 - 0.12 * g); U.uGlowK.value *= 1 - g; U.uDisc.value *= Math.max(0, 1 - g * 1.4); U.uStars.value *= Math.max(0, 1 - g * 1.4); this.exposure *= 1 + 0.12 * g; }
  }
  /** The noise clouds are cut from, for whatever else hangs in the air. */ get lumps() { return this.clouds?.lumps ?? null; }
  /** After the graphics card has lost everything: clouds and the light mirrored in shiny things are made again with the next picture. */
  renew() { if (!this.clouds) return; this.clouds.renew(this.r); this.fresh = true; this.pm?.dispose(); this.pm = new THREE.PMREMGenerator(this.r); this.env?.dispose(); this.env = null; this.envAt = -1e9; }
  setHour(h: number, instant = false) { this.to = h; if (instant) this.hour = h; }
  get target() { return this.to; }

  update(dt: number, t: number, scene: THREE.Scene, rate = 1) {
    const d = ((this.to - this.hour + 36) % 24) - 12; this.hour = (this.hour + (Math.abs(d) < 0.002 ? d : d * (1 - Math.exp(-dt * 1.6))) + 24) % 24; /* the short way round midnight */ U.uT.value = t;
    const [e, up, n] = sunAt(this.hour), alt = (Math.asin(up) * 180) / Math.PI; this.alt = alt; let i = 0; while (i < KEYS.length - 2 && alt > KEYS[i + 1][0]) i++;
    const [a0, a] = KEYS[i], [b0, b] = KEYS[i + 1]; let k = clamp((alt - a0) / (b0 - a0), 0, 1); k = k * k * (3 - 2 * k); const mix = (x: number, y: number) => x + (y - x) * k, set = (u: { value: THREE.Vector3 }, x: V3, y: V3) => u.value.set(mix(x[0], y[0]), mix(x[1], y[1]), mix(x[2], y[2]));
    U.uSun.value.set(e, up, -n).normalize(); set(U.uSunC, a.sun, b.sun); set(U.uZen, a.zen, b.zen); set(U.uHor, a.hor, b.hor); set(U.uHorS, a.horS, b.horS); set(U.uAmb, a.amb, b.amb); set(U.uCl, a.cl, b.cl); set(U.uCd, a.cd, b.cd);
    U.uHaze.value = mix(a.haze, b.haze) / 9000; U.uStars.value = mix(a.stars, b.stars); U.uGlowK.value = mix(a.glow, b.glow); U.uNight.value = clamp((4 - alt) / 7, 0, 1); U.uDisc.value = clamp((alt + 1.2) / 1.5, 0, 1); this.exposure = mix(a.exp, b.exp); this.envK = mix(a.env, b.env); this.overcast();
    { const m = moonAt(this.hour); U.uMoon.value.set(m[0], m[1], -m[2]).normalize(); this.turn.makeRotationAxis(POLE, (this.hour / 24) * Math.PI * 2); U.uTurn.value.setFromMatrix4(this.turn); } // the stars wheel about the pole
    // The key light is the sun until it sets, then the moon.
    if (alt > -5) U.uKey.value.copy(U.uSun.value).setY(Math.max(0.035, U.uSun.value.y)).normalize(); else U.uKey.value.copy(U.uMoon.value).setY(Math.max(0.12, U.uMoon.value.y)).normalize();
    const s = U.uSunC.value, m = Math.max(s.x, s.y, s.z, 1e-4); this.sun.color.setRGB(s.x / m, s.y / m, s.z / m); this.sun.intensity = m * 0.9; const am = U.uAmb.value; this.hemi.color.setRGB(am.x, am.y, am.z); this.hemi.groundColor.setRGB(mix(a.gnd[0], b.gnd[0]), mix(a.gnd[1], b.gnd[1]), mix(a.gnd[2], b.gnd[2])); this.hemi.intensity = 1.1 + 0.55 * clamp(alt / 25, 0, 1);
    const e0 = this.sun.target.position;
    if (this.storm) {
      if (!this.storm.group.parent) scene.add(this.storm.group);
      const fl = this.storm.update(dt, t, e0.x, e0.z, this.murk, this.sight, this.bolt);
      if (this.bolt > 0.01) this.bolt *= Math.exp(-dt * 7);
      if (fl > 0.005) {
        const nt = U.uNight.value, rx = 0.78, ry = 0.88, rz = 1.0;
        const amb = fl * (0.45 + 0.55 * nt), cld = fl * (0.55 + 0.95 * nt), hor = fl * (0.18 + 0.35 * nt), spec = fl * (0.85 + 1.65 * nt);
        U.uAmb.value.set(U.uAmb.value.x + rx * amb, U.uAmb.value.y + ry * amb, U.uAmb.value.z + rz * amb);
        U.uCl.value.set(U.uCl.value.x + rx * cld, U.uCl.value.y + ry * cld, U.uCl.value.z + rz * cld);
        U.uCd.value.set(U.uCd.value.x + rx * cld * 0.7, U.uCd.value.y + ry * cld * 0.7, U.uCd.value.z + rz * cld * 0.7);
        U.uHor.value.set(U.uHor.value.x + rx * hor, U.uHor.value.y + ry * hor, U.uHor.value.z + rz * hor);
        U.uZen.value.set(U.uZen.value.x + rx * hor * 0.6, U.uZen.value.y + ry * hor * 0.6, U.uZen.value.z + rz * hor * 0.6);
        U.uSunC.value.set(U.uSunC.value.x + rx * spec, U.uSunC.value.y + ry * spec, U.uSunC.value.z + rz * spec);
        this.hemi.intensity += fl * (2.6 + 2.0 * nt); this.exposure *= 1 + fl * (0.28 + 0.85 * nt);
      }
    } else if (this.bolt > 0.01) { this.exposure *= 1 + this.bolt * (0.5 + 2.2 * U.uNight.value); this.hemi.intensity += this.bolt * 3; this.bolt *= Math.exp(-dt * 7); }
    if (!this.clouds || !this.pm) { this.hemi.intensity *= 1.7; return; } /* no light from a mirrored sky at the light level, so the plain sky light makes up for it */ this.clouds.update(this.r, e0.x, e0.z, this.fresh, rate); this.fresh = false;
    const now = performance.now(), deepNight = alt < -16 && this.envAlt < -16, pol = pmremPolicy(rate);
    const dHour = this.envHour < 0 ? 24 : Math.abs(((this.hour - this.envHour + 36) % 24) - 12);
    if ((!this.env || (!deepNight && dHour > pol.hourDelta) || Math.abs(this.murk - this.envMurk) > pol.murkDelta) && now - this.envAt > pol.minMs) { const old = this.env; this.env = this.pm.fromScene(this.envScene, 0.01, 0.1, 10); scene.environment = this.env.texture; old?.dispose(); this.envAt = now; this.envHour = this.hour; this.envMurk = this.murk; this.envAlt = alt; }
  }
}
