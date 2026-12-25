import * as THREE from 'three';
import { World } from '../sim/world.ts';
import { CREST, WAVES } from '../sim/physics.ts';
import { MAX_WORLD_TEX, downsampleU8, downsampleZHalf, fitStep } from './texfit.ts';
import type { Theme } from './theme.ts';

const f = (v: number) => v.toFixed(6);

/** Shared GLSL declarations for GPU wave displacement matching `physics.ts` and `World.shelter`. */
export const SIMPLE_WAVE_HEAD = `uniform float uSea, uPh[${WAVES.length}]; uniform sampler2D uClear, uOpen; uniform vec2 uHalf;
  float shel(vec2 q) { vec2 u = clamp(vec2(q.x / (2.0 * uHalf.x) + 0.5, 0.5 - q.y / (2.0 * uHalf.y)), 0.0, 1.0); float m = texture2D(uClear, u).r * 255.0; return (0.1 + 0.9 * clamp((m - 15.0) / 215.0, 0.0, 1.0)) * texture2D(uOpen, u).r; }\n`;

/** GLSL snippet: expects `vec2 q` (world x, y), `float dist`, `float h`, and `vec2 n`; accumulates height, slope, and sets `float sea`. */
export const SIMPLE_WAVE_GLSL = `float sea = uSea * shel(q);\n` + WAVES.map(([dir, l, a], i) =>
  `{ vec2 k = vec2(${f(Math.sin(dir))}, ${f(Math.cos(dir))}) * ${f((2 * Math.PI) / l)}; float p = dot(k, q) - uPh[${i}]; float a = ${f(a)} * sea * smoothstep(${f(l * 26)}, ${f(l * 7)}, dist); h += a * (sin(p) - ${f(CREST)} * cos(2.0 * p)); n += k * a * (cos(p) + ${f(2 * CREST)} * sin(2.0 * p)); }`
).join('\n');

export interface WaveUniforms {
  uPh: { value: number[] };
  uSea: { value: number };
  uO: { value: THREE.Vector2 };
  uClear: { value: THREE.DataTexture };
  uOpen: { value: THREE.DataTexture };
  uHalf: { value: THREE.Vector2 };
}

/** Animated sea surface: a disc that follows the camera target, displaced by the same waves the hull feels. */
export class Water {
  readonly mesh: THREE.Mesh;
  readonly waveU: WaveUniforms;
  private mat: THREE.ShaderMaterial;

  constructor(w: World, maxTex = MAX_WORLD_TEX) {
    const cap = Math.min(MAX_WORLD_TEX, maxTex);
    // Downsampled height texture (at most half-res and <= 4096): tints shallows and draws depth contours.
    const stZ = fitStep(w.w, w.h, cap, 2), zFit = downsampleZHalf(w.z, w.w, w.h, stZ, THREE.DataUtils.toHalfFloat);
    const tex = new THREE.DataTexture(zFit.data, zFit.tw, zFit.th, THREE.RedFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;

    const stC = fitStep(w.w, w.h, cap, 1), cFit = downsampleU8(w.clear, w.w, w.h, stC);
    const clearTex = new THREE.DataTexture(cFit.data, cFit.tw, cFit.th, THREE.RedFormat, THREE.UnsignedByteType);
    clearTex.minFilter = clearTex.magFilter = THREE.LinearFilter; clearTex.needsUpdate = true;
    const { openW: ow = 1, openH: oh = 1 } = w.meta;
    const openTex = new THREE.DataTexture(w.open, ow, oh, THREE.RedFormat, THREE.UnsignedByteType);
    openTex.minFilter = openTex.magFilter = THREE.LinearFilter; openTex.needsUpdate = true;

    this.waveU = {
      uPh: { value: WAVES.map(() => 0) },
      uSea: { value: 1 },
      uO: { value: new THREE.Vector2() },
      uClear: { value: clearTex },
      uOpen: { value: openTex },
      uHalf: { value: new THREE.Vector2(w.halfX, w.halfY) },
    };

    const rings = 110, seg = 128, pos: number[] = [0, 0, 0], idx: number[] = [];
    for (let i = 1; i <= rings; i++) { const R = 1.5 * i + 0.9 * Math.pow(i, 1.0) + 9000 * Math.pow(i / rings, 6.5); for (let k = 0; k < seg; k++) { const a = ((k + (i & 1) * 0.5) / seg) * Math.PI * 2; pos.push(Math.cos(a) * R, 0, Math.sin(a) * R); } }
    for (let k = 0; k < seg; k++) idx.push(0, 1 + ((k + 1) % seg), 1 + k);
    for (let i = 0; i < rings - 1; i++) for (let k = 0; k < seg; k++) { const a = 1 + i * seg + k, b = 1 + i * seg + ((k + 1) % seg), c = a + seg, e = b + seg; idx.push(a, b, c, b, e, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);

    this.mat = new THREE.ShaderMaterial({
      uniforms: { ...this.waveU, uT: { value: 0 }, uZ: { value: tex }, cW: { value: new THREE.Color() }, cS: { value: new THREE.Color() }, cL: { value: new THREE.Color() }, cF: { value: new THREE.Color() }, uFar: { value: 5200 }, uNight: { value: 0 } },
      vertexShader: `${SIMPLE_WAVE_HEAD} uniform vec2 uO; varying vec2 vQ; varying vec3 vN; varying float vD, vSh; varying vec3 vV;
        void main() { vec2 q = uO + vec2(position.x, -position.z); float dist = length(position.xz), h = 0.0; vec2 n = vec2(0.0);
          ${SIMPLE_WAVE_GLSL}
          vQ = q; vD = dist; vSh = sea; vN = normalize(vec3(-n.x, 1.0, n.y)); vec4 wp = modelMatrix * vec4(position.x, h, position.z, 1.0); vV = cameraPosition - wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `precision highp float; uniform sampler2D uZ; uniform vec2 uHalf; uniform vec3 cW, cS, cL, cF; uniform float uFar, uT, uNight; varying vec2 vQ; varying vec3 vN; varying float vD, vSh; varying vec3 vV;
        float line(float z, float at, float w) { float d = abs(z - at) / max(fwidth(z), 1e-4); return 1.0 - smoothstep(w, w + 1.0, d); }
        float hash(vec2 p) { p = mod(p, 512.0); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() { vec2 uv = clamp(vec2(vQ.x / (2.0 * uHalf.x) + 0.5, 0.5 - vQ.y / (2.0 * uHalf.y)), 0.0, 1.0); float z = texture2D(uZ, uv).r;
          vec3 c = mix(cW, cS, smoothstep(-9.0, -0.8, z));
          float near = 1.0 - smoothstep(500.0, 2200.0, vD);
          float l = max(line(z, -1.9, 0.6), 0.55 * max(line(z, -5.0, 0.3), max(line(z, -10.0, 0.3), line(z, -20.0, 0.3))));
          c = mix(c, cL, l * 0.55 * near);
          float rp = noise(vQ * 0.55 + vec2(uT * 0.5, uT * 0.2)) - noise(vQ * 0.55 + vec2(0.7, 0.4) + vec2(uT * 0.5, uT * 0.2));
          float calm = 0.35 + 0.65 * clamp(vSh, 0.0, 1.0);
          vec3 n = normalize(vN + vec3(rp, 0.0, rp * 0.6) * calm * mix(0.16, 0.30, uNight) * (1.0 - smoothstep(60.0, 420.0, vD)));
          vec3 v = normalize(vV); float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
          float lit = dot(n, normalize(vec3(-0.5, 0.75, -0.35)));
          c *= mix(0.82 + 0.24 * lit, 0.2 + 1.12 * lit, uNight); c = mix(c, cF, fres * 0.5);
          c += pow(max(dot(n, normalize(v + normalize(vec3(-0.5, 0.75, -0.35)))), 0.0), 90.0) * mix(0.22, 0.30, uNight);
          c *= 1.0 + mix(0.05, 0.55, uNight) * exp(-vD / 38.0); // a pool of light around the boat
          c = mix(c, cF, smoothstep(uFar * 0.12, uFar, vD));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false;
  }
  theme(t: Theme) { const u = this.mat.uniforms; u.cW.value.set(t.water); u.cS.value.set(t.shallow); u.cL.value.set(t.line); u.cF.value.set(t.sky); u.uNight.value = t.night ?? (t.name === 'night' ? 1 : 0); }
  /** The colour of the distance and how far off everything fades into it. */
  haze(c: THREE.Color, far: number) { this.mat.uniforms.cF.value.copy(c); this.mat.uniforms.uFar.value = far; }
  update(x: number, y: number, t: number, sea: number) {
    const ph = this.waveU.uPh.value;
    for (let i = 0; i < WAVES.length; i++) {
      const [, l, , c] = WAVES[i];
      ph[i] = ((((c * t) % l) + l) % l) * ((2 * Math.PI) / l);
    }
    this.waveU.uSea.value = sea;
    this.waveU.uO.value.set(x, y);
    this.mat.uniforms.uT.value = t;
    this.mesh.position.set(x, 0, -y);
  }
}
