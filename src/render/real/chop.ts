// What turns the small waves from shading into shape (`?look=next`): how far each one lifts and gathers the water, where
// crests fold, and the foam they leave behind. It uses the very waves of `ripples.ts`, so shape and shading agree. The
// hull doesn't feel these; the eight it does feel are left exactly as the simulation has them.
import * as THREE from 'three';
import { WAVES } from '../../sim/physics.ts';
import { U } from './atmosphere.ts';
import { TILES, TURN } from './ripples.ts';
import type { Ripple } from './ripples.ts';

const f = (v: number) => v.toFixed(6);
/** How much bigger the middle and long tiles run than their plain shading, and how far water gathers towards a crest. */
export const RISE = [1.25, 1.75] as const, PINCH = 1.15;
const turn = (i: number) => { const c = Math.cos(TURN[i]), s = Math.sin(TURN[i]); return `mat2(${f(c)}, ${f(s)}, ${f(-s)}, ${f(c)})`; };

/** GLSL. `chop` gives xy: which way water has moved, z: how high, w: how far it is folded, for a spot on the still sea. */
export const CHOP_GLSL = `uniform sampler2D uC1, uC2; uniform vec2 uCo[2];
  vec4 chopOne(sampler2D s, vec2 l, mat2 m, float L, vec2 o, float lod) { vec4 c = textureLod(s, (m * l) / L + o, max(lod, 0.0)); return vec4((c.xy * m) * ${f(PINCH)}, c.zw); }
  vec4 chop(vec2 l, float gap, float k) { return (chopOne(uC1, l, ${turn(1)}, ${f(TILES[1])}, uCo[0], log2(gap / ${f(TILES[1] / 256)})) * ${f(RISE[0])} + chopOne(uC2, l, ${turn(2)}, ${f(TILES[2])}, uCo[1], log2(gap / ${f(TILES[2] / 256)})) * ${f(RISE[1])}) * k; }
  float windOn(float sea) { return min(sea, 1.5) * 0.80 + 0.10; }\n`;

export class Chop {
  readonly rt: THREE.WebGLRenderTarget; /** R: foam that lingers. G: foam just made. It lies still in the water while the waves run on. */ foam: THREE.WebGLRenderTarget; private back: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene(); private wash = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private u: Record<string, THREE.IUniform>; private last = NaN;

  constructor(waves: Ripple[], each: number, n: number, aniso: number, phases: { value: THREE.Vector4[] }) {
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false } as const;
    this.rt = new THREE.WebGLRenderTarget(256, 256, { ...o, count: 2 }); this.foam = new THREE.WebGLRenderTarget(n, n, { ...o, anisotropy: aniso }); this.back = new THREE.WebGLRenderTarget(n, n, { ...o, anisotropy: aniso });
    // x, y: the way it runs. z: its height in metres. w: its steepness.
    const uE = waves.slice(each).map((w, i) => { const r = Math.hypot(w.x, w.y); return new THREE.Vector4(w.x / r, w.y / r, (w.s * TILES[1 + Math.floor(i / each)]) / r, w.s); });
    const one = (t: number) => `{ vec4 a = vec4(0.0); for (int i = ${t * each}; i < ${(t + 1) * each}; i++) { vec4 w = uW[i + ${each}], e = uE[i]; float p = dot(w.xy, vUv) + w.w, s = sin(p); a += vec4(e.xy * (cos(p) * e.z), s * e.z, s * e.w); } o${t} = a; }`;
    const vertexShader = 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', flat = { glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader } as const;
    const quad = (m: THREE.ShaderMaterial, s: THREE.Scene) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q); };
    quad(new THREE.ShaderMaterial({ ...flat, uniforms: { uW: phases, uE: { value: uE } }, fragmentShader: `precision highp float; in vec2 vUv; uniform vec4 uW[${each * 3}], uE[${each * 2}]; layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; void main() { ${one(0)} ${one(1)} }` }), this.scene);
    this.u = { uP: { value: null }, uC2: { value: this.rt.textures[1] }, uDt: { value: 0 }, uK: { value: 1 }, uNoise: U.uNoise, uTx: { value: 1 / n } };
    // Foam is born where water folds, spreads a little, is drawn out down the wind, and thins: thick foam fast, the last lace slowly.
    quad(new THREE.ShaderMaterial({ ...flat, uniforms: this.u, fragmentShader: `precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uP, uC2, uNoise; uniform float uDt, uK, uTx;
      void main() { vec2 c = textureLod(uP, vUv, 0.0).rg; float side = textureLod(uP, vUv + vec2(0.0, uTx), 0.0).r + textureLod(uP, vUv - vec2(0.0, uTx), 0.0).r, along = textureLod(uP, vUv - vec2(uTx * 1.6, 0.0), 0.0).r + textureLod(uP, vUv + vec2(uTx, 0.0), 0.0).r;
        float a = mix(c.r, side * 0.18 + along * 0.32, 1.0 - exp(-uDt * 2.4)); a *= exp(-uDt * (0.085 + 0.50 * a * a));
        float fold = textureLod(uC2, vUv, 0.0).w * ${f(RISE[1])} * uK, ragged = textureLod(uNoise, vUv * 5.0, 0.0).r * 0.6 + textureLod(uNoise, vUv * 19.0, 0.0).g * 0.4, born = smoothstep(0.12, 0.24, fold + (ragged - 0.5) * 0.12);
        a += (max(a, born) - a) * (1.0 - exp(-uDt * 5.0)); float fresh = max(c.g * exp(-uDt * 1.7), born); o = vec4(a, fresh, 0.0, 1.0); }` }), this.wash);
  }
  /** After the graphics card has lost everything: the sea starts without foam. */
  renew() { this.last = NaN; }
  /** `sea` is how rough it is, `t` the clock the waves go by. */
  update(r: THREE.WebGLRenderer, t: number, sea: number) {
    const first = !Number.isFinite(this.last), gone = first ? 0 : t - this.last; this.last = t; const prev = r.getRenderTarget(); r.setRenderTarget(this.rt); r.render(this.scene, this.cam);
    if (first) for (const q of [this.foam, this.back]) { r.setRenderTarget(q); r.setClearColor(0, 0); r.clear(); }
    this.u.uK.value = Math.min(sea, 1.5) * 0.8 + 0.1; this.u.uDt.value = Math.min(0.1, Math.max(0, gone)); this.u.uP.value = this.foam.texture; r.setRenderTarget(this.back); r.render(this.wash, this.cam); [this.foam, this.back] = [this.back, this.foam]; r.setRenderTarget(prev);
  }
}

/** Spray the wind tears off breaking crests. Every drop works out its own flight from the clock, so nothing is kept or sent. */
export function spindrift(uniforms: Record<string, THREE.IUniform>, head: string, cells: number, drops: number): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new Float32Array(cells * cells * drops * 3); for (let y = 0, i = 0; y < cells; y++) for (let x = 0; x < cells; x++) for (let d = 0; d < drops; d++) { at[i++] = x - cells / 2; at[i++] = y - cells / 2; at[i++] = d / drops; } g.setAttribute('aC', new THREE.InstancedBufferAttribute(at, 3)); g.instanceCount = cells * cells * drops;
  const CELL = 6, reach = (cells / 2) * CELL, blow = WAVES[0][0];
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms,
    vertexShader: `${head} ${CHOP_GLSL} uniform sampler2D uSpent, uNoise; uniform vec2 uO; uniform float uSimT, uPx; attribute vec3 aC; varying vec2 vU; varying vec4 vC;
      float at8(vec2 q, float ago) { float h = 0.0; ${WAVES.map(([d, l, a, c], i) => `h += ${f(a)} * sin(dot(vec2(${f(Math.sin(d))}, ${f(Math.cos(d))}), q) * ${f((2 * Math.PI) / l)} - uPh[${i}] + ${f((2 * Math.PI * c) / l)} * ago);`).join(' ')} return h; }
      void main() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vU = position.xy; vC = vec4(0.0);
        vec2 cell = floor(uO / ${f(CELL)}) + aC.xy; vec4 r = textureLod(uNoise, (cell + 0.5) / 256.0, 0.0); float turnT = uSimT / 1.15 + r.a * 7.0, n = floor(turnT), age = fract(turnT) * 1.15;
        vec4 r1 = textureLod(uNoise, (cell.yx + vec2(n * 7.0, n * 3.0) + 0.5) / 256.0, 0.0), r2 = textureLod(uNoise, vec2(aC.z * 0.97 + r1.a, r.a + n * 0.137), 0.0); float d1 = fract(r2.a * 13.7 + aC.z * 7.1), d2 = fract(r2.a * 57.3 + aC.z * 3.3), d3 = fract(r2.a * 191.0 + aC.z * 11.9);
        // One burst for each cell: a short piece of crest, across the wind.
        vec2 w = vec2(${f(Math.sin(blow))}, ${f(Math.cos(blow))}), c = vec2(-w.y, w.x), q = (cell + 0.15 + 0.7 * vec2(r1.a, fract(r1.a * 17.0))) * ${f(CELL)} + c * (d1 - 0.5) * 4.6; float sea = uSea * shel(q);
        if (sea < 0.55) return; float fresh = textureLod(uSpent, (${turn(2)} * (q - uO)) / ${f(TILES[2])} + uCo[1], 1.0).g, big = at8(q, age) * sea, go = smoothstep(0.22, 0.70, fresh) * smoothstep(-0.02, 0.45, big) * smoothstep(0.55, 1.15, sea); if (go < 0.03) return;
        float fine = step(d2, 0.84), life = mix(1.05, 0.55 + 0.45 * d3, fine), a = age / life; if (a > 1.0) return;
        float v0 = (1.0 + 3.6 * d3 * d3 * go) * mix(0.30, 1.0, fine), drift = 6.0 + 3.0 * d2; vec4 k = chop(q - uO, 1.5, windOn(sea)); vec3 p = vec3(q + k.xy + w * (drift * age * (0.55 + 0.45 * a)) + c * (d1 - 0.5) * 1.6 * age, big + k.z + 0.05 + v0 * age - mix(1.4, 4.4, fine) * age * age);
        vec4 e = viewMatrix * vec4(p.x, p.z, -p.y, 1.0); float z = max(-e.z, 0.4), s = mix(0.35 + 1.0 * a, 0.045 + 0.11 * d1 * d1, fine); vec2 fl = (viewMatrix * vec4(w.x * drift, v0 - 8.0 * age, -w.y * drift, 0.0)).xy * 0.02 * fine; float l = length(fl); vec2 d = l > 1e-4 ? fl / l : vec2(0.0, 1.0); float px = s * uPx / z, big1 = max(px, 0.8), dim = px / big1; s *= big1 / max(px, 1e-4);
        e.xy += d * position.y * (s + l * 0.5) + vec2(-d.y, d.x) * position.x * s; vC = vec4(d1, d3, fine, go * mix(0.34, 1.0, fine) * (1.0 - a) * min(1.0, a * 8.0 + 0.2) * dim * smoothstep(${f(reach)}, ${f(reach * 0.55)}, distance(q, uO))); gl_Position = projectionMatrix * e; }`,
    fragmentShader: `uniform vec3 uAmb, uSunC, uKey; uniform sampler2D uNoise; varying vec2 vU; varying vec4 vC;
      void main() { float r = length(vU), n = texture2D(uNoise, vU * 0.13 + vC.xy).g * 0.55 + texture2D(uNoise, vU * 0.31 + vC.yx).g * 0.45, a = vC.z > 0.5 ? smoothstep(1.0, 0.55, r) : smoothstep(1.0, 0.0, r) * smoothstep(0.25, 0.85, n + 0.1); gl_FragColor = vec4(uAmb * 1.0 + uSunC * (0.12 + max(uKey.y, 0.0) * 0.28), a * vC.w); }` }));
  m.frustumCulled = false; m.renderOrder = 53; return m;
}
