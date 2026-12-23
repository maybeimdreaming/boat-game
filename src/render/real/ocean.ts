import * as THREE from 'three';
import { World } from '../../sim/world.ts';
import { CREST, WAVES } from '../../sim/physics.ts';
import { SKY_GLSL, U } from './atmosphere.ts';
import type { Wakes } from './wakes.ts';

const f = (v: number) => v.toFixed(6);
/** Phase of each wave train, reduced on the CPU so long sessions stay exact. */
export const uWave4 = { uPh: { value: WAVES.map(() => 0) }, uSea: { value: 1 }, uClear: { value: null as THREE.Texture | null }, uHalf: { value: new THREE.Vector2(1, 1) } };
/** Declarations WAVE_GLSL relies on. `shel` mirrors World.shelter, so drawn water and felt water agree. */
export const WAVE_HEAD = `uniform float uSea, uPh[${WAVES.length}]; uniform sampler2D uClear; uniform vec2 uHalf; float shel(vec2 q) { float m = textureLod(uClear, vec2(q.x / (2.0 * uHalf.x) + 0.5, 0.5 - q.y / (2.0 * uHalf.y)), 0.0).r * 255.0; return 0.1 + 0.9 * clamp((m - 15.0) / 215.0, 0.0, 1.0); }\n`;
/** GLSL: needs `vec2 q` (world x, y) and `float dist`; adds to `float h` and `vec2 n`. */
export const WAVE_GLSL = `float sea = uSea * shel(q);\n` + WAVES.map(([dir, l, a], i) => `{ vec2 k = vec2(${f(Math.sin(dir))}, ${f(Math.cos(dir))}) * ${f((2 * Math.PI) / l)}; float p = dot(k, q) - uPh[${i}]; float a = ${f(a)} * sea * smoothstep(${f(l * 30)}, ${f(l * 8)}, dist); h += a * (sin(p) - ${f(CREST)} * cos(2.0 * p)); n += k * a * (cos(p) + ${f(2 * CREST)} * sin(2.0 * p)); }`).join('\n');
export function setWaves(t: number, sea: number) { uWave4.uPh.value = WAVES.map(([, l, , c]) => ((c * t) % l) * ((2 * Math.PI) / l)); uWave4.uSea.value = sea; }

/** The sea: moves with the same waves the hull feels, reflects the scene and sky, and carries foam and wakes. */
export class Ocean {
  readonly mesh: THREE.Mesh; readonly refl: THREE.WebGLRenderTarget | null; private mat: THREE.ShaderMaterial; private rcam = new THREE.PerspectiveCamera(); private hide: THREE.Object3D[] = [];

  constructor(w: World, o: { reflect: boolean; rings: number; seg: number; full: boolean }) {
    const st = o.full ? 1 : 2, tw = Math.floor(w.w / st), th = Math.floor(w.h / st), d = new Uint16Array(tw * th), half = new Uint16Array(65536); for (let i = 0; i < 65536; i++) half[i] = THREE.DataUtils.toHalfFloat((i - 32768) / 10); for (let r = 0; r < th; r++) for (let c = 0; c < tw; c++) d[r * tw + c] = half[w.z[r * st * w.w + c * st] + 32768];
    const tex = new THREE.DataTexture(d, tw, th, THREE.RedFormat, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const ct = new THREE.DataTexture(w.clear, w.w, w.h, THREE.RedFormat, THREE.UnsignedByteType); ct.minFilter = ct.magFilter = THREE.LinearFilter; ct.needsUpdate = true; uWave4.uClear.value = ct; uWave4.uHalf.value.set(w.halfX, w.halfY);
    this.refl = o.reflect ? new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, generateMipmaps: false }) : null;
    const { rings, seg } = o, pos: number[] = [0, 0, 0], idx: number[] = [];
    for (let i = 1; i <= rings; i++) { const u = i / rings, R = 260 * u * u * 0.9 + 60 * u + 11_500 * Math.pow(u, 9); for (let k = 0; k < seg; k++) { const a = ((k + (i & 1) * 0.5) / seg) * Math.PI * 2; pos.push(Math.cos(a) * R, 0, Math.sin(a) * R); } }
    for (let k = 0; k < seg; k++) idx.push(0, 1 + ((k + 1) % seg), 1 + k);
    for (let i = 0; i < rings - 1; i++) for (let k = 0; k < seg; k++) { const a = 1 + i * seg + k, b = 1 + i * seg + ((k + 1) % seg), c = a + seg, e = b + seg; idx.push(a, b, c, b, e, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const sum = 2.7 * Math.sqrt(WAVES.reduce((s, v) => s + (v[2] * v[2]) / 2, 0)); // about as high as crests get
    this.mat = new THREE.ShaderMaterial({
      defines: o.reflect ? { REFLECT: 1 } : {},
      uniforms: { ...U, ...uWave4, uSimT: { value: 0 }, uO: { value: new THREE.Vector2() }, uZ: { value: tex }, uRefl: { value: this.refl?.texture ?? null }, uRM: { value: new THREE.Matrix4() }, uRip: { value: null }, uRipO: { value: new THREE.Vector2() }, uRipS: { value: 400 }, uRipN: { value: 512 }, uShip: { value: new THREE.Vector4() }, uAcc: { value: new THREE.Vector3() }, uAtt: { value: new THREE.Vector3() }, uCity: { value: 1 } },
      vertexShader: `${WAVE_HEAD} uniform vec2 uO, uRipO; uniform float uRipS; uniform sampler2D uRip; varying vec2 vQ; varying vec2 vS; varying float vD; varying float vH; varying float vW; varying vec3 vP;
        void main() { vec2 q = uO + vec2(position.x, -position.z); float dist = length(position.xz), h = 0.0; vec2 n = vec2(0.0);
          ${WAVE_GLSL}
          vQ = q; vD = dist; vS = n; vW = sea; vH = h / (${f(sum)} * max(sea, 0.05)); vec2 ru = (q - uRipO) / uRipS + 0.5; if (all(greaterThan(ru, vec2(0.01))) && all(lessThan(ru, vec2(0.99)))) h += textureLod(uRip, ru, dist < 45.0 ? 0.0 : 1.0).r * smoothstep(190.0, 110.0, dist); vec4 wp = modelMatrix * vec4(position.x, h, position.z, 1.0); vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `precision highp float; varying vec2 vQ; varying vec2 vS; varying float vD; varying float vH; varying float vW; varying vec3 vP;
        uniform sampler2D uZ, uRefl, uRip, uWave; uniform vec2 uHalf, uRipO; uniform float uRipS, uRipN, uCity, uSimT; uniform mat4 uRM; uniform vec4 uShip; uniform vec3 uAcc, uAtt;
        ${SKY_GLSL}
        vec2 slope(vec2 p) { return texture2D(uWave, p).rg * 2.0 - 1.0; }
        float hull(vec2 l, float grow) { float t = l.x / (6.3 + grow), w = (2.0 + grow) * (t > 0.0 ? 1.0 - pow(t, 2.6) : 1.0); return smoothstep(1.0, 0.94, abs(t)) * smoothstep(w, w - 0.12 - max(grow, 0.0) * 0.8, abs(l.y)); }
        void main() {
          vec2 sd = vQ - uShip.xy; float sn = sin(uShip.z), cs = cos(uShip.z); vec2 sl = vec2(dot(sd, vec2(sn, cs)), dot(sd, vec2(cs, -sn)));
          // Leave out water that would be inside the hull, but keep it under a bow that has lifted clear.
          if (vD < 9.0) { bool aft = sl.x < -6.0; if (aft ? sl.x > -7.1 && abs(sl.y) < 1.6 : hull(sl, -0.22) > 0.5) { float u5 = pow(clamp((sl.x + 6.15) / 12.3, 0.0, 1.0), 5.0), keel = aft ? -0.60 : -0.72 + 0.98 * u5, edge = 0.02 + 0.55 * u5; if (vP.y > uAtt.x + sl.x * uAtt.y - sl.y * uAtt.z + (aft ? keel : mix(keel, edge, min(abs(sl.y) / 1.7, 1.0)))) discard; } }
          float z = texture2D(uZ, vec2(vQ.x / (2.0 * uHalf.x) + 0.5, 0.5 - vQ.y / (2.0 * uHalf.y))).r, dep = max(-z, 0.0);
          vec3 V = cameraPosition - vP; float L = length(V); V /= L;
          // Ripples: four scales of the same spectrum, turned and drifting so the repeat never shows.
          float t = uSimT; mat2 r1 = mat2(0.8, 0.6, -0.6, 0.8), r2 = mat2(0.28, 0.96, -0.96, 0.28); vec2 g = vec2(vQ.x, vQ.y);
          vec2 s = r2 * slope(r2 * g / 0.47 + vec2(-0.55, 0.2) * t) * 0.07 * exp(-L / 9.0) + (r2 * slope(r2 * g / 3.1 + vec2(-0.21, 0.06) * t)) * 0.21 * exp(-L / 110.0) + r1 * slope(r1 * g / 1.3 + vec2(-0.30, 0.10) * t) * 0.16 * exp(-L / 40.0) + slope(g / 9.0 + vec2(-0.13, 0.02) * t) * 0.20 * exp(-L / 300.0) + r1 * slope(r1 * g / 23.0 + vec2(-0.075, 0.03) * t) * 0.15 * exp(-L / 1100.0) + slope(g / 71.0 + vec2(-0.035, -0.01) * t) * 0.12 + r2 * slope(r2 * g / 263.0 + vec2(-0.012, 0.01) * t) * 0.06;
          float gust = 0.65 + 0.7 * texture2D(uNoise, vQ / 900.0 + t * 0.002).r; s *= (0.42 + 0.58 * min(vW, 1.3)) * gust;
          // Wakes.
          vec2 ru = (vQ - uRipO) / uRipS + 0.5; float foam = 0.0; vec2 rs = vec2(0.0);
          if (all(greaterThan(ru, vec2(0.01))) && all(lessThan(ru, vec2(0.99)))) { float e = 1.0 / uRipN, m = uRipS * e * 2.0; vec4 c = texture2D(uRip, ru); rs = vec2(texture2D(uRip, ru + vec2(e, 0.0)).r - texture2D(uRip, ru - vec2(e, 0.0)).r, texture2D(uRip, ru + vec2(0.0, e)).r - texture2D(uRip, ru - vec2(0.0, e)).r) / m; foam = c.b; }
          vec2 sl2 = vS + s + clamp(rs, -0.7, 0.7); vec3 N = normalize(vec3(-sl2.x, 1.0, sl2.y));
          // At grazing angles the facets facing away are hidden, so bend normals toward the eye.
          float nv = dot(N, V); if (nv < 0.04) { N = normalize(N + V * (0.04 - nv)); nv = 0.04; }
          float rough = clamp(0.05 + L / 5200.0, 0.05, 0.30), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * (1.0 - rough * 1.25);
          vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.02 + rough * 0.18; R = normalize(R); vec3 sky = skyBase(R); vec4 ck = clouds(R); sky = mix(sky, ck.rgb, ck.a * 0.5);
          #ifdef REFLECT
          { vec4 pr = uRM * vec4(vP.x, 0.0, vP.z, 1.0); vec2 uv = pr.xy / pr.w, off = vec2(N.x, N.z) * vec2(0.085, 0.0) + vec2(0.0, (N.z * V.z + N.x * V.x) * 0.20); off *= smoothstep(0.0, 30.0, L) * 0.75 + 0.25; float j = texture2D(uNoise, gl_FragCoord.xy / 256.0).a - 0.5, sp = 0.010 + rough * 0.085; vec4 a = vec4(0.0);
            for (int i = 0; i < 6; i++) { vec2 q = uv + off + vec2(0.0, (float(i) - 2.5 + j) * sp * 0.4); a += texture2D(uRefl, clamp(q, 0.002, 0.998)); } a /= 6.0; sky = sky * (1.0 - a.a) + a.rgb; }
          #endif
          vec3 Lk = uKey; float ny = max(Lk.y, 0.0); vec3 light = uAmb * 1.15 + uSunC * ny * 0.55;
          vec3 deep = vec3(0.004, 0.030, 0.056), mid = vec3(0.012, 0.100, 0.125), sand = vec3(0.30, 0.29, 0.20);
          vec3 body = mix(mid, deep, 1.0 - exp(-dep * 0.16)); body = mix(body, sand, exp(-dep * 0.95) * 0.75) * light;
          body = mix(body, vec3(0.045, 0.26, 0.28) * light, clamp(foam * 1.3, 0.0, 0.75)); // bubbles stirred deep into the water
          float back = pow(max(dot(-V.xz, normalize(Lk.xz + 1e-4)), 0.0), 3.0); body += vec3(0.02, 0.16, 0.14) * uSunC * (0.05 + back * 0.32) * max(vH * 0.6 + 0.35 + s.x * 0.8, 0.0) * smoothstep(0.0, 0.12, ny) * 0.55;
          // Underwater lights and hull accent light spill onto the water around the boat.
          if (vD < 60.0) { vec2 st = sl + vec2(7.6, 0.0); float gl = exp(-dot(st * vec2(0.8, 1.0), st * vec2(0.8, 1.0)) * 0.11); float rim = exp(-max(length(sl / vec2(2.6, 1.0)) - 2.4, 0.0) * 0.75); body += uAcc * (gl * 0.55 + rim * 0.13) * (0.7 + 0.6 * texture2D(uNoise, vQ * 0.09 + t * 0.03).r); }
          vec3 H = normalize(V + Lk); float nh = max(dot(N, H), 0.0), al = rough * rough + 0.0016, dn = nh * nh * (al * al - 1.0) + 1.0; al = max(al, 0.012); dn = nh * nh * (al * al - 1.0) + 1.0; float D = al * al / (3.1416 * dn * dn), vh = max(dot(V, H), 0.0); vec3 spec = uSunC * min(D, 260.0) * (0.02 + 0.98 * pow(1.0 - vh, 5.0)) * 0.22 * smoothstep(-0.02, 0.05, Lk.y) * mix(1.0, 0.28, uNight);
          // Sun glitter: tiny facets that flash as they tilt through the light.
          { vec2 gc = vQ * (L < 40.0 ? 9.0 : L < 160.0 ? 3.6 : 1.0), id = floor(gc); vec4 rn = texture2D(uNoise, (mod(id, 256.0) + 0.5) / 256.0); vec2 o = fract(gc) - 0.3 - 0.4 * rn.rg; float tw = pow(0.5 + 0.5 * sin(t * (1.5 + rn.a * 4.5) + rn.a * 77.0), 10.0) * step(0.78, rn.a) * smoothstep(0.26, 0.0, length(o)); spec += uSunC * tw * pow(nh, 70.0) * 1.1 * smoothstep(0.0, 0.08, Lk.y) * exp(-L / 900.0) * (1.0 - uNight * 0.8); }
          vec3 c = mix(body, sky, F) + spec;
          // Foam: wakes, breaking crests, and the wash along the shore.
          vec2 wq = vQ + (texture2D(uNoise, vQ / 19.0 + t * 0.004).rg - 0.5) * 5.0 + (texture2D(uNoise, vQ / 5.0).gr - 0.5) * 1.6; float fg = texture2D(uNoise, wq / 11.0).r * 0.5 + texture2D(uNoise, wq / 4.1).r * 0.32 + texture2D(uNoise, wq / 1.7).g * 0.18, ft = mix(fg * 1.15, texture2D(uNoise, wq / 9.0).b * 0.55 + texture2D(uNoise, wq / 3.1).b * 0.45, 0.38), crest = smoothstep(0.66, 1.05, vH + s.x * 0.9 + (texture2D(uNoise, vQ / 47.0 + t * 0.003).g - 0.5) * 0.5) * smoothstep(0.45, 1.0, vW) * 0.62;
          float wash = smoothstep(-1.9, -0.45, z) * (0.45 + 0.4 * sin(z * 5.0 + t * 0.9 + texture2D(uNoise, vQ / 90.0).r * 9.0)), amt = clamp(max(foam, max(crest, wash)), 0.0, 1.0);
          float fm = smoothstep(0.98 - amt, 1.42 - amt * 0.92, ft + 0.12) * smoothstep(0.02, 0.2, amt); float lace = fg; fm *= mix(0.55, 1.0, smoothstep(0.30, 0.62, lace)); fm = mix(fm, amt * 0.5, smoothstep(120.0, 700.0, L)); vec3 fc = (uAmb * 1.25 + uSunC * ny * 0.42 + uAcc * exp(-length(sl + vec2(8.0, 0.0)) * 0.30) * 0.30) * (0.62 + 0.30 * lace); c = mix(c, fc, clamp(fm * (0.80 + 0.35 * texture2D(uNoise, wq / 0.8).r), 0.0, 0.93));
          // Contact shade under the hull and the shadow it throws.
          if (vD < 40.0) { float sh = 0.0; vec2 k = vec2(Lk.x, -Lk.z) / max(Lk.y, 0.22); for (int i = 1; i <= 4; i++) { vec2 p = sd + k * float(i) * 0.62; vec2 q = vec2(dot(p, vec2(sn, cs)), dot(p, vec2(cs, -sn))) * (i > 2 ? vec2(1.5, 1.35) : vec2(1.0)); sh = max(sh, hull(q, 0.25)); } float lum = clamp(dot(uSunC, vec3(0.3)) , 0.0, 1.0); c *= 1.0 - 0.45 * sh * lum; c *= 1.0 - 0.5 * hull(sl, 0.9); }
          gl_FragColor = vec4(air(c, vP), 1.0); }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 50;
  }
  resize(w: number, h: number) { this.refl?.setSize(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))); }
  hideInReflection(...o: THREE.Object3D[]) { this.hide.push(...o); }

  update(x: number, y: number, h: number, t: number, wk: Wakes, wn: number, accent: THREE.Color, att: [number, number, number]) {
    const u = this.mat.uniforms; this.mesh.position.set(x, 0, -y); u.uO.value.set(x, y); u.uSimT.value = t % 3600; u.uRip.value = wk.texture; u.uRipO.value.copy(wk.origin); u.uRipS.value = wk.size; u.uRipN.value = wn; u.uShip.value.set(x, y, h, 0); u.uAtt.value.set(...att); u.uAcc.value.set(accent.r, accent.g, accent.b);
  }
  /** Renders the scene mirrored in the plane of the sea. */
  reflect(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    if (!this.refl) return; const c = this.rcam, e = cam.matrixWorld.elements, p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), f = new THREE.Vector3(-e[8], -e[9], -e[10]), up = new THREE.Vector3(e[4], e[5], e[6]);
    c.position.set(p.x, -p.y, p.z); c.up.set(up.x, -up.y, up.z).multiplyScalar(-1); c.lookAt(p.x + f.x, -p.y - f.y, p.z + f.z); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld();
    (this.mat.uniforms.uRM.value as THREE.Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Oblique near plane: drop everything below the surface.
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.05).applyMatrix4(c.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), m = c.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(cp.x) + m[8]) / m[0], (Math.sign(cp.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]); cp.multiplyScalar(2 / cp.dot(q)); m[2] = cp.x; m[6] = cp.y; m[10] = cp.z + 1; m[14] = cp.w;
    const was = this.hide.map((o) => o.visible), auto = r.shadowMap.autoUpdate; for (const o of this.hide) o.visible = false; this.mesh.visible = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.refl); r.setClearColor(0, 0); r.clear(); r.render(scene, c); r.setRenderTarget(null); r.shadowMap.autoUpdate = auto; this.mesh.visible = true; this.hide.forEach((o, i) => (o.visible = was[i]));
  }
}
