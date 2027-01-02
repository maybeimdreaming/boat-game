import * as THREE from 'three';
import { World } from '../../sim/world.ts';
import type { BoatSpec } from '../../sim/boats.ts';
import { CREST, WAVES } from '../../sim/physics.ts';
import { sunMaps } from './sunmaps.ts';
import { SKY_GLSL, U } from './atmosphere.ts';
import { Ripples, TILES, TURN } from './ripples.ts';
import { CHOP_GLSL, Chop, PINCH, RISE, spindrift } from './chop.ts';
import { next, old } from '../look.ts';
import { sole } from '../spare.ts';
import { foamTexture } from './textures.ts';
import { MAX_WORLD_TEX, downsampleU8, downsampleZHalf, fitStep } from '../texfit.ts';
import { placeInfo } from '../../places.ts';
import type { Wakes } from './wakes.ts';

/** Per-map optical water palette (W-04e, active behind ?look=next). */
export interface WaterPalette {
  id: 'pacific' | 'tropical' | 'freshwater' | 'estuary';
  shallow: readonly [number, number, number];
  silt: readonly [number, number, number];
  deep: readonly [number, number, number];
  absorb: readonly [number, number, number];
  glow: readonly [number, number, number];
  bedLimit: number;
  harborDark: number;
}

/** Four signature regional water palettes by depth, optical clarity, and scatter hue. */
export const WATER_PALETTES: Record<WaterPalette['id'], WaterPalette> = {
  // Foghorn Bay: cool Pacific emerald-teal shallows into deep coastal indigo.
  pacific: {
    id: 'pacific',
    shallow: [0.011, 0.068, 0.074],
    silt: [0.024, 0.080, 0.072],
    deep: [0.0032, 0.029, 0.056],
    absorb: [1.05, 0.52, 0.62],
    glow: [0.012, 0.195, 0.175],
    bedLimit: 5.5,
    harborDark: 0.66,
  },
  // Flamingo Coast: vivid tropical aquamarine over bright sandbars into clear cerulean.
  tropical: {
    id: 'tropical',
    shallow: [0.008, 0.132, 0.138],
    silt: [0.020, 0.145, 0.136],
    deep: [0.0020, 0.048, 0.088],
    absorb: [0.54, 0.105, 0.118],
    glow: [0.024, 0.245, 0.212],
    bedLimit: 14.5,
    harborDark: 0.74,
  },
  // The Great Leaks: crisp inland freshwater sapphire into clear granite-shoal turquoise.
  freshwater: {
    id: 'freshwater',
    shallow: [0.012, 0.080, 0.092],
    silt: [0.022, 0.092, 0.096],
    deep: [0.0030, 0.036, 0.076],
    absorb: [0.80, 0.34, 0.36],
    glow: [0.010, 0.168, 0.198],
    bedLimit: 9.5,
    harborDark: 0.70,
  },
  // Empire Harbor: moody North Atlantic estuary olive-teal into deep steel-blue harbor channels.
  estuary: {
    id: 'estuary',
    shallow: [0.018, 0.052, 0.049],
    silt: [0.032, 0.062, 0.050],
    deep: [0.0048, 0.024, 0.044],
    absorb: [1.36, 0.78, 0.88],
    glow: [0.008, 0.128, 0.122],
    bedLimit: 3.4,
    harborDark: 0.62,
  },
};

/** Resolves a world's signature water palette from its place ID or `places.json` water tag. */
export function waterPaletteFor(placeId?: string, kind?: string): WaterPalette {
  const tag = (kind ?? (placeId ? placeInfo(placeId).water : undefined)) as WaterPalette['id'] | undefined;
  if (tag && tag in WATER_PALETTES) return WATER_PALETTES[tag];
  if (placeId === 'flamingo') return WATER_PALETTES.tropical;
  if (placeId === 'great-leaks') return WATER_PALETTES.freshwater;
  if (placeId === 'empire-harbor') return WATER_PALETTES.estuary;
  return WATER_PALETTES.pacific;
}

const f = (v: number) => v.toFixed(6);
/** Small waves shorter than this many gaps of the grid are left to the shading. */
const SPREAD = 1.2;
/** Phase of each wave train, reduced on the CPU so long sessions stay exact. */
export const uWave4 = { uPh: { value: WAVES.map(() => 0) }, uSea: { value: 1 }, /** How clear of land the water is, and under it, in the same picture, how much ocean swell gets in. */ uClear: { value: null as THREE.Texture | null }, /** Sizes in that picture: the swell's, then the clearance's. */ uOpenAt: { value: new THREE.Vector4(1, 1, 1, 1) }, uHalf: { value: new THREE.Vector2(1, 1) } };
/** Declarations WAVE_GLSL relies on. `shel` mirrors World.shelter, so drawn water and felt water agree. */
export const WAVE_HEAD = `uniform float uSea, uPh[${WAVES.length}]; uniform sampler2D uClear; uniform vec4 uOpenAt; uniform vec2 uHalf; float shel(vec2 q) { vec2 u = vec2(q.x / (2.0 * uHalf.x) + 0.5, 0.5 - q.y / (2.0 * uHalf.y)), one = 1.0 / vec2(textureSize(uClear, 0)); float m = textureLod(uClear, clamp(u * uOpenAt.zw, vec2(0.5), uOpenAt.zw - 0.5) * one, 0.0).r * 255.0; return (0.1 + 0.9 * clamp((m - 15.0) / 215.0, 0.0, 1.0)) * textureLod(uClear, (clamp(u * uOpenAt.xy, vec2(0.5), uOpenAt.xy - 0.5) + vec2(0.0, uOpenAt.w)) * one, 0.0).r; }\n`;
/** GLSL: needs `vec2 q` (world x, y) and `float dist`; adds to `float h` and `vec2 n`. */
export const WAVE_GLSL = `float sea = uSea * shel(q);\n` + WAVES.map(([dir, l, a], i) => `{ vec2 k = vec2(${f(Math.sin(dir))}, ${f(Math.cos(dir))}) * ${f((2 * Math.PI) / l)}; float p = dot(k, q) - uPh[${i}]; float a = ${f(a)} * sea * smoothstep(${f(l * 30)}, ${f(l * 8)}, dist); h += a * (sin(p) - ${f(CREST)} * cos(2.0 * p)); n += k * a * (cos(p) + ${f(2 * CREST)} * sin(2.0 * p)); }`).join('\n');
/** The same waves for the pixel shader: slopes at any distance, with whatever is finer than a pixel moved into `vr`. */
const WAVE_FS = WAVES.map(([dir, l, a], i) => `{ vec2 k = vec2(${f(Math.sin(dir))}, ${f(Math.cos(dir))}) * ${f((2 * Math.PI) / l)}; float p = dot(k, vQ) - uPh[${i}], a = ${f(a)} * vW; vec2 g = vec2(dot(k, dx), dot(k, dy)); float w = exp(-0.30 * dot(g, g)); h += a * sin(p) * w; sl += k * (a * w * (cos(p) + ${f(2 * CREST)} * sin(2.0 * p))); vr += k * k * (a * a * 0.53 * (1.0 - w * w)); }`).join('\n');
export function setWaves(t: number, sea: number) { const ph = uWave4.uPh.value; for (let i = 0; i < WAVES.length; i++) { const [, l, , c] = WAVES[i]; ph[i] = ((c * t) % l) * ((2 * Math.PI) / l); } uWave4.uSea.value = sea; }

/** The wave the boat pushes up herself: it climbs the bow, peels off along the hull and flattens astern. `l` is metres ahead and to starboard. */
export const BOW_GLSL = `uniform vec2 uHullScale; uniform float uHullMode;
float bowWaveOne(vec2 l, float sp, float hLen, float hBeam) { float k = clamp((sp - 1.2) / 5.0, 0.0, 1.0), en = (5.9 - 2.6 * smoothstep(4.0, 11.0, sp)) * (hLen / 6.3), aft = en - l.x; if (k <= 0.0 || aft < -1.2 || aft > 12.0) return 0.0; float b = clamp(l.x / hLen, 0.0, 1.0), sd = abs(l.y) - hBeam * (1.0 - pow(b, 2.6)), c = 0.10 + max(aft, 0.0) * (0.34 - 0.012 * sp), w = 0.32 + max(aft, 0.0) * 0.07, q = (sd - c) / w; return k * 0.42 * smoothstep(12.0, 7.5, aft) * smoothstep(-1.2, 0.5, aft) * exp(-max(aft, 0.0) * 0.26) * (exp(-q * q) - 0.35 * exp(-(q + 1.9) * (q + 1.9))); }
float bowWave(vec2 l, float sp) { if (uHullMode > 0.5) { float inner = smoothstep(0.0, 1.6, abs(l.y)); return (bowWaveOne(vec2(l.x, l.y - 1.96), sp, 6.6, 0.64) + bowWaveOne(vec2(l.x, l.y + 1.96), sp, 6.6, 0.64)) * mix(0.45, 0.85, inner); } return bowWaveOne(l / uHullScale, sp, 6.3, 1.95); }\n`;
const UP_Y = new THREE.Vector3(0, 1, 0);
/** Puts how deep and how sheltered the water is into textures. Returns the depths, one for every `step` cells of the map. */
export function seaMaps(w: World, step: number, maxTex = MAX_WORLD_TEX): THREE.DataTexture {
  const cap = Math.min(MAX_WORLD_TEX, maxTex);
  const stZ = fitStep(w.w, w.h, cap, step), zFit = downsampleZHalf(w.z, w.w, w.h, stZ, THREE.DataUtils.toHalfFloat);
  const tex = new THREE.DataTexture(zFit.data, zFit.tw, zFit.th, THREE.RedFormat, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true; sole(tex);
  const stC = fitStep(w.w, w.h, cap, Math.max(1, step >> 1)), cFit = downsampleU8(w.clear, w.w, w.h, stC);
  // Both in one picture, because a graphics card need only offer a material sixteen, and the sea wants every one of them.
  const { openW: ow = 1, openH: oh = 1 } = w.meta, { tw, th } = cFit, W = Math.max(tw, ow), both = new Uint8Array(W * (th + oh));
  if (W === tw) both.set(cFit.data.subarray(0, tw * th)); else for (let y = 0; y < th; y++) both.set(cFit.data.subarray(y * tw, (y + 1) * tw), y * W);
  for (let y = 0; y < oh; y++) both.set(w.open.subarray(y * ow, (y + 1) * ow), (th + y) * W);
  const ct = new THREE.DataTexture(both, W, th + oh, THREE.RedFormat, THREE.UnsignedByteType); ct.minFilter = ct.magFilter = THREE.LinearFilter; ct.needsUpdate = true; sole(ct); uWave4.uClear.value = ct; uWave4.uOpenAt.value.set(ow, oh, tw, th); uWave4.uHalf.value.set(w.halfX, w.halfY);
  return tex;
}
/** The outline of the hull at the waterline, `grow` metres wider: 1 inside it. Needs uHullMode and uHullScale. */
export const HULL_GLSL = /* glsl */ `float hull(vec2 l, float grow) {
          if (uHullMode > 0.5) {
            float t = l.x / (6.6 + grow), w = (0.64 + grow) * (t > 0.0 ? 1.0 - pow(t, 2.6) : 1.0), dy = abs(abs(l.y) - 1.96);
            return smoothstep(1.0, 0.94, abs(t)) * smoothstep(w, w - 0.10 - max(grow, 0.0) * 0.6, dy);
          }
          float t = l.x / (6.3 * uHullScale.x + grow), w = (2.0 * uHullScale.y + grow) * (t > 0.0 ? 1.0 - pow(t, 2.6) : 1.0);
          return smoothstep(1.0, 0.94, abs(t)) * smoothstep(w, w - 0.12 - max(grow, 0.0) * 0.8, abs(l.y));
        }`;
/** How high over the waterline the swim step's underside is, for a twin hull and for one hull. Water is only left out above it: cutting deeper, as before, left a square hole behind the stern with the sea floor in it (B-02a). */
const STEP = !old() ? ['0.30', '0.15'] : ['-0.58', '-0.60'];
/** Leaves out the water that would be inside the hull. Sets sd, sn, cs, sl0, ls and hMax on the way. */
export const CUT_GLSL = /* glsl */ `vec2 sd = vQ - uShip.xy; float sn = sin(uShip.z), cs = cos(uShip.z); vec2 sl0 = vec2(dot(sd, vec2(sn, cs)), dot(sd, vec2(cs, -sn))), ls = sl0 / uHullScale; float hMax = max(uHullScale.x, uHullScale.y);
          // Leave out water that would be inside the hull, but keep it under a bow that has lifted clear (and in a catamaran's tunnel).
          if (vD < 9.0 * hMax && uAtt.x > -1.15) {
            if (uHullMode > 0.5) {
              float dy = abs(abs(sl0.y) - 1.96); bool aft = sl0.x < -6.3;
              if (aft ? sl0.x > -7.2 && dy < 0.56 : hull(sl0, -0.14) > 0.5) {
                float u5 = pow(clamp((sl0.x + 6.6) / 13.2, 0.0, 1.0), 5.0), keel = aft ? ${STEP[0]} : -0.76 + 0.98 * u5, edge = 0.02 + 0.55 * u5;
                if (vP.y > uAtt.x + sl0.x * uAtt.y - sl0.y * uAtt.z + (aft ? keel : mix(keel, edge, min(dy / 0.62, 1.0)))) discard;
              }
            } else {
              bool aft = ls.x < -6.0;
              if (aft ? ls.x > -7.1 && abs(ls.y) < 1.6 : hull(sl0, -0.22) > 0.5) {
                float u5 = pow(clamp((ls.x + 6.15) / 12.3, 0.0, 1.0), 5.0), keel = aft ? ${STEP[1]} : -0.72 + 0.98 * u5, edge = 0.02 + 0.55 * u5;
                if (vP.y > uAtt.x + sl0.x * uAtt.y - sl0.y * uAtt.z + (aft ? keel : mix(keel, edge, min(abs(ls.y) / 1.7, 1.0)))) discard;
              }
            }
          }`;
/** The water grid fans out towards the horizon. Staggered rings alternate which diagonal
 * is shorter. Using that diagonal on both sides of each ring prevents a sawtooth silhouette. */
export function seaGeometry(rings: number, seg: number, even = false) {
  const pos: number[] = [0, 0, 0], idx: number[] = [];
  for (let i = 1; i <= rings; i++) {
    // `even` keeps the grid fine enough to carry small waves for several hundred metres.
    const u = i / rings, radius = even ? 23 * (Math.exp(3.84 * u) - 1) + 25_000 * Math.pow(u, 24) : 234 * u * u + 60 * u + 25_000 * Math.pow(u, 11);
    for (let k = 0; k < seg; k++) {
      const a = ((k + (i & 1) * 0.5) / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
    }
  }
  for (let k = 0; k < seg; k++) idx.push(0, 1 + ((k + 1) % seg), 1 + k);
  for (let i = 0; i < rings - 1; i++) for (let k = 0; k < seg; k++) {
    const a = 1 + i * seg + k, b = 1 + i * seg + ((k + 1) % seg), c = a + seg, e = b + seg;
    if (i & 1) idx.push(a, b, c, b, e, c);
    else idx.push(a, b, e, a, e, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** The sea: moves with the same waves the hull feels, reflects the scene and sky, and carries foam and wakes. */
export class Ocean {
  /** She is up on land, so the water keeps its place where she would be. */ dry = false;
  readonly depthTex: THREE.DataTexture;
  readonly palette: WaterPalette;
  private rip: Ripples; private chop: Chop | null = null; private spent = { value: null as THREE.Texture | null }; /** How many pixels a metre covers, a metre away. */ private px = { value: 900 }; private t = 0; private rain = 0; readonly mesh: THREE.Mesh; readonly refl: THREE.WebGLRenderTarget | null; private mat: THREE.ShaderMaterial; private rcam = new THREE.PerspectiveCamera(); private hide: THREE.Object3D[] = [];
  private _p = new THREE.Vector3(); private _f = new THREE.Vector3(); private _up = new THREE.Vector3(); private _pl = new THREE.Plane(); private _cp = new THREE.Vector4(); private _q = new THREE.Vector4(); private _was: boolean[] = [];

  constructor(w: World, o: { reflect: number; rings: number; seg: number; full: boolean; maxTex?: number; next?: boolean }) {
    const fresh = o.next ?? next();
    this.palette = waterPaletteFor(w.meta?.id);
    this.rip = new Ripples(o.full ? 512 : 256, o.full ? 44 : 36, o.full ? 8 : 4, fresh); const foamT = foamTexture(o.full ? 8 : 4), rot = (i: number) => { const c = Math.cos(TURN[i]).toFixed(6), s = Math.sin(TURN[i]); return `${c}, ${s.toFixed(6)}, ${(-s).toFixed(6)}, ${c}`; };
    const tex = (this.depthTex = seaMaps(w, o.full ? 1 : 2, o.maxTex));
    this.refl = o.reflect ? new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }) : null;
    if (fresh) this.chop = new Chop(this.rip.w, o.full ? 44 : 36, o.full ? 512 : 256, o.full ? 8 : 4, this.rip.phases);
    const g = fresh ? seaGeometry(Math.round(o.rings * 1.6), Math.round(o.seg * 1.25), true) : seaGeometry(o.rings, o.seg); const sum = 2.7 * Math.sqrt(WAVES.reduce((s, v) => s + (v[2] * v[2]) / 2, 0)); // about as high as crests get
    const wp = this.palette;
    this.mat = new THREE.ShaderMaterial({
      defines: { ...(o.reflect ? { REFLECT: o.reflect } : {}), ...(o.full ? { FINE_SEA: 1 } : {}), ...(fresh ? { NEXT: 1 } : {}), ...(sunMaps() ? { SUNMAPS: 1 } : {}) },
      uniforms: { ...U, ...uWave4, uSimT: { value: 0 }, uRain: { value: 0 }, uGustOff: { value: new THREE.Vector4() }, uO: { value: new THREE.Vector2() }, uZ: { value: tex }, uRefl: { value: this.refl?.texture ?? null }, uRM: { value: new THREE.Matrix4() }, uR0: { value: this.rip.rt.textures[0] }, uR1: { value: this.rip.rt.textures[1] }, uR2: { value: this.rip.rt.textures[2] }, uOff: { value: TURN.map(() => new THREE.Vector2()) }, uFoamT: { value: foamT }, uRip: { value: null }, uRipO: { value: new THREE.Vector2() }, uRipS: { value: 400 }, uRipN: { value: 512 }, uShip: { value: new THREE.Vector4() }, uAcc: { value: new THREE.Vector3() }, uAtt: { value: new THREE.Vector3() }, uHullScale: { value: new THREE.Vector2(1, 1) }, uHullMode: { value: 0 }, ...(fresh ? { uWShallow: { value: new THREE.Vector3(...wp.shallow) }, uWSilt: { value: new THREE.Vector3(...wp.silt) }, uWDeep: { value: new THREE.Vector3(...wp.deep) }, uWAbsorb: { value: new THREE.Vector3(...wp.absorb) }, uWGlow: { value: new THREE.Vector3(...wp.glow) }, uWBed: { value: wp.bedLimit }, uWHarbor: { value: wp.harborDark } } : {}), ...(this.chop ? { uC1: { value: this.chop.rt.textures[0] }, uC2: { value: this.chop.rt.textures[1] }, uSpent: this.spent, uCo: { value: [new THREE.Vector2(), new THREE.Vector2()] } } : {}) },
      vertexShader: `${WAVE_HEAD} uniform vec2 uO, uRipO; uniform float uRipS; uniform sampler2D uRip; uniform vec4 uShip; varying vec2 vQ; varying float vD; varying float vH; varying float vW; varying vec3 vP; ${BOW_GLSL}
        #ifdef NEXT
        varying vec2 vG; varying float vShel; ${CHOP_GLSL}
        #endif
        void main() { vec2 q = uO + vec2(position.x, -position.z); float dist = length(position.xz), h = 0.0; vec2 n = vec2(0.0); vec4 ch = vec4(0.0);
          #ifdef NEXT
          // Small waves first: they carry the water sideways, and the waves the hull feels are then read where it ends up, so she floats on them exactly.
          float sh0 = shel(q); vShel = sh0;
          vG = q; ch = chop(q - uO, ${f(SPREAD)} * (0.28 + 0.012 * dist), windOn(uSea * sh0) * smoothstep(1100.0, 500.0, dist)); ch *= mix(0.30, 1.0, smoothstep(5.0, 17.0, dist - 5.0 * (max(uHullScale.x, 1.0) - 1.0))); q += ch.xy;
          #endif
          ${WAVE_GLSL}
          vQ = q; vD = dist; vW = sea; 
          #ifdef NEXT
          h += ch.z;
          #endif
          vH = h / (${f(sum)} * max(sea, 0.05)); vec2 ru = (q - uRipO) / uRipS + 0.5; if (all(greaterThan(ru, vec2(0.01))) && all(lessThan(ru, vec2(0.99)))) h += textureLod(uRip, ru, dist < 45.0 ? 0.0 : 1.0).r * smoothstep(190.0, 110.0, dist); if (dist < 16.0 * max(uHullScale.x, 1.0)) { float sn = sin(uShip.z), cs = cos(uShip.z); h += bowWave(vec2(position.x * sn - position.z * cs, position.x * cs + position.z * sn), uShip.w); } vec4 wp = modelMatrix * vec4(position.x + ch.x, h, position.z - ch.y, 1.0); vP = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `precision highp float; varying vec2 vQ; varying float vD; varying float vH; varying float vW; varying vec3 vP;
        uniform sampler2D uZ, uRefl, uRip, uR0, uR1, uR2, uFoamT; uniform vec2 uHalf, uRipO, uO, uOff[4]; uniform float uRipS, uRipN, uSimT, uRain, uPh[${WAVES.length}]; uniform mat4 uRM; uniform vec4 uShip, uGustOff; uniform vec3 uAcc, uAtt;
        ${SKY_GLSL}
        #ifdef NEXT
        varying vec2 vG; varying float vShel; uniform sampler2D uSpent; uniform vec3 uWShallow, uWSilt, uWDeep, uWAbsorb, uWGlow; uniform float uWBed, uWHarbor; ${CHOP_GLSL}
        #endif
        ${BOW_GLSL}
        ${HULL_GLSL}
        vec2 slopes(vec4 t, mat2 m, float k, inout vec2 vr) { vr += (max(t.ba - t.rg * t.rg, 0.0) * k * k) * matrixCompMult(m, m); return (t.rg * k) * m; }
        // Foam dissolves through a height map: solid when cover is high, a lace of bubble walls as it thins.
        float foamAt(vec2 q, float amt, float soft, out float tx) { vec2 a = texture2D(uFoamT, q / 9.7).rg, b = texture2D(uFoamT, mat2(0.36, 0.93, -0.93, 0.36) * q / 3.3 + 0.37).rg; tx = clamp((a.r * 0.60 + b.r * 0.40 - 0.13) * 1.35, 0.0, 1.0); float w = mix(0.24, 0.60, soft), th = mix(1.0 + w, -w * 0.4, clamp(amt, 0.0, 1.0)); float m = smoothstep(th - w, th + w, tx); float fr = texture2D(uFoamT, mat2(-0.8, 0.6, -0.6, -0.8) * q / 1.45).g * (1.0 - soft); m *= mix(1.0, smoothstep(0.18, 0.62, fr + amt * 0.55), 0.62 * (1.0 - soft)) * mix(0.62, 1.0, smoothstep(0.1, 0.75, amt)); tx = tx * 0.45 + b.g * 0.25 + mix(0.5, fr, 1.0 - soft) * 0.30; return m; }
        void main() {
          ${CUT_GLSL}
          float t = uSimT, z = texture2D(uZ, vec2(vQ.x / (2.0 * uHalf.x) + 0.5, 0.5 - vQ.y / (2.0 * uHalf.y))).r, dep = max(vP.y - z, 0.0);
          vec3 V = cameraPosition - vP; float L = length(V); V /= L; vec2 dx = dFdx(vQ), dy = dFdy(vQ); float px = sqrt(min(dot(dx, dx), dot(dy, dy))), pm = sqrt(max(dot(dx, dx), dot(dy, dy)));
          // Wind lays darker, rougher patches on the water that race along with it (UV offsets wrapped on CPU so long runs never snap).
          float gust = texture2D(uNoise, vQ * vec2(0.00135, 0.00062) - uGustOff.xy).r * 0.6 + texture2D(uNoise, vQ * vec2(0.0052, 0.0027) - uGustOff.zw + 0.3).r * 0.4; gust = smoothstep(0.22, 0.78, gust); float slick = texture2D(uNoise, vQ * vec2(0.00062, 0.00175) + vec2(0.0, fract(t * 0.00005))).r; slick = smoothstep(0.60, 0.74, slick);
          float wind = min(vW, 1.3) * 0.72 + 0.20, k0 = wind * mix(0.55, 1.45, gust) * (1.0 - 0.55 * slick), k1 = wind * mix(0.75, 1.25, gust) * (1.0 - 0.35 * slick);
          #ifdef NEXT
          float harbor = smoothstep(0.36, 0.10, vShel);
          float kw = windOn(vW); k0 *= mix(1.0, 0.44, harbor); k1 = kw * mix(0.85, 1.15, gust) * (1.0 - 0.25 * slick) * mix(1.0, 0.40, harbor);
          #endif
          // Wakes.
          vec2 ru = (vQ - uRipO) / uRipS + 0.5; float foam = 0.0; vec2 rs = vec2(0.0);
          if (all(greaterThan(ru, vec2(0.01))) && all(lessThan(ru, vec2(0.99)))) { float e = 1.0 / uRipN, m = uRipS * e * 2.0; vec4 c = texture2D(uRip, ru); rs = vec2(texture2D(uRip, ru + vec2(e, 0.0)).r - texture2D(uRip, ru - vec2(e, 0.0)).r, texture2D(uRip, ru + vec2(0.0, e)).r - texture2D(uRip, ru - vec2(0.0, e)).r) / m; foam = c.b; }
          if (vD < 16.0 * max(uHullScale.x, 1.0) && uShip.w > 1.2) { float b0 = bowWave(sl0, uShip.w), bx = (bowWave(sl0 + vec2(0.12, 0.0), uShip.w) - b0) / 0.12, by = (bowWave(sl0 + vec2(0.0, 0.12), uShip.w) - b0) / 0.12; rs += vec2(bx * sn + by * cs, bx * cs - by * sn); foam = max(foam, smoothstep(0.03, 0.30, b0) * clamp((uShip.w - 2.0) / 6.0, 0.0, 0.85)); }
          float calm = 1.0 - 0.55 * smoothstep(0.02, 0.30, foam); k0 *= calm; k1 *= calm;
          // Slopes: the waves that move the boat, then three tiles of smaller ones. What is too fine to see becomes roughness.
          
          #ifdef NEXT
          vec2 lq = vG - uO; vec4 fold = chop(lq, max(pm, 0.05), kw); vec2 fine;
          #else
          vec2 lq = vQ - uO;
          #endif
          vec2 sl = vec2(0.0), vr = vec2(0.0024 + 0.0022 * k0); float h = 0.0;
          ${WAVE_FS}
          vec2 swell = sl + clamp(rs, -0.7, 0.7);
          mat2 m2 = mat2(${rot(2)});
          { float bias = 0.35 + 0.75 * smoothstep(12.0, 140.0, L); /* far waves turn to roughness a little early, which keeps them from crawling */ mat2 m0 = mat2(${rot(0)}), m1 = mat2(${rot(1)}), m3 = mat2(${rot(3)});
            #ifdef NEXT
            // Water gathered at a crest stands steeper than it did lying flat.
            float up = 1.0 / clamp(1.0 - fold.w * ${f(PINCH)}, 0.42, 1.6); h += fold.z; fine = slopes(texture2D(uR0, (m0 * lq) / ${TILES[0].toFixed(2)} + uOff[0], bias), m0, k0, vr);
            sl += fine * 0.8 + (slopes(texture2D(uR1, (m1 * lq) / ${TILES[1].toFixed(2)} + uOff[1], bias), m1, k1 * ${f(RISE[0])}, vr) + slopes(texture2D(uR2, (m2 * lq) / ${TILES[2].toFixed(2)} + uOff[2], bias), m2, k1 * ${f(RISE[1])}, vr)) * up;
            #else
            sl += slopes(texture2D(uR0, (m0 * lq) / ${TILES[0].toFixed(2)} + uOff[0], bias), m0, k0, vr) + slopes(texture2D(uR1, (m1 * lq) / ${TILES[1].toFixed(2)} + uOff[1], bias), m1, k1, vr) + slopes(texture2D(uR2, (m2 * lq) / ${TILES[2].toFixed(2)} + uOff[2], bias), m2, k1 * 0.8, vr) + slopes(texture2D(uR2, (m3 * lq) / ${(TILES[2] * 0.43).toFixed(2)} + uOff[3], bias), m3, k1 * 0.8, vr);
            #endif
          }
          sl += clamp(rs, -0.7, 0.7);
          // Close-range raindrop impact rings & crown micro-splashes when raining.
          float rainCrown = 0.0;
          if (uRain > 0.02 && vD < 65.0) {
            float rf = uRain * (1.0 - smoothstep(10.0, 65.0, vD)) * (1.0 - smoothstep(0.025, 0.14, pm));
            vec2 rsl = vec2(0.0);
            #ifdef NEXT
            // Physically scaled chaotic raindrop pockmarks (30..75 cm cells, sparse random firing so no uniform bullseye grid forms).
            for (int ri = 0; ri < 3; ri++) {
              float sc = ri == 0 ? 3.55 : ri == 1 ? 2.25 : 1.42;
              vec2 gp = vQ * sc + float(ri) * 13.7, cid = floor(gp), fr = fract(gp) - 0.5;
              vec4 rnd = textureLod(uNoise, (cid + 0.5) / 256.0, 0.0);
              float rate = 1.65 + rnd.g * 1.15;
              float cyc = t * rate + rnd.r * 9.3;
              float epoch = floor(cyc), age = fract(cyc);
              float rOn = step(0.42 - 0.16 * uRain, fract(sin(dot(cid + vec2(epoch), vec2(12.9898, 78.233))) * 43758.5453));
              float rad = age * 0.42;
              vec2 dp = fr - (rnd.ba - 0.5) * 0.44;
              float distR = length(dp), dr = distR - rad;
              float edge = 1.0 - smoothstep(0.38, 0.49, max(abs(fr.x), abs(fr.y)));
              float ring = exp(-dr * dr * 360.0) * sin(dr * 48.0) * (1.0 - age) * (1.0 - age) * smoothstep(0.0, 0.05, age) * edge * rOn;
              rsl += (dp / max(distR, 0.015)) * ring * (0.095 * rf);
              // Fine impact splash crown micro-pinpoints in brand-new drops.
              rainCrown += exp(-distR * distR * 1650.0) * smoothstep(0.11, 0.0, age) * smoothstep(0.0, 0.025, age) * edge * rOn * rf;
            }
            sl += rsl; vr += vec2(0.008 * rf);
            #else
            for (int ri = 0; ri < 2; ri++) {
              float sc = ri == 0 ? 1.15 : 0.72;
              // Keep the drop on the water as the boat moves.
              vec2 gp = vQ * sc + float(ri) * 7.3, cid = floor(gp), fr = fract(gp) - 0.5;
              vec4 rnd = textureLod(uNoise, (cid + 0.5) / 256.0, 0.0);
              float age = fract(t * (1.25 + rnd.g * 0.65) + rnd.r * 5.7), rad = age * 0.46;
              vec2 dp = fr - (rnd.ba - 0.5) * 0.32;
              float distR = length(dp), dr = distR - rad;
              float ring = exp(-dr * dr * 220.0) * sin(dr * 38.0) * (1.0 - age) * smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.41, 0.50, max(abs(fr.x), abs(fr.y))));
              rsl += (dp / max(distR, 0.02)) * ring * (0.14 * rf);
            }
            sl += rsl; vr += vec2(0.003 * rf);
            #endif
          }
          #ifdef NEXT
          // Rain-beaten satin sheen: heavy rainfall roughens micro-facets across the whole sea, dulling mirror glare.
          vr = vr * mix(1.0, 0.46, harbor) + vec2(0.018 * uRain * uRain);
          #endif
          float tx, soft = smoothstep(0.02, 0.45, pm);
          vec3 N = normalize(vec3(-sl.x, 1.0, sl.y)); vec2 vh2 = normalize(vec2(V.x, -V.z) + 1e-5); float sv = sqrt(dot(vr, vh2 * vh2)), sg = sqrt((vr.x + vr.y) * 0.5);
          // Facets that face away are hidden at low angles, so what is seen leans toward the eye.
          float nv = dot(N, V), nt = 0.5 * (nv + sqrt(nv * nv + 0.0016 + 1.7 * sv * sv)); N = normalize(N + V * (nt - nv)); nv = clamp(nt, 0.01, 1.0);
          float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * sv)) / (1.0 + 22.7 * pow(sv, 1.5));
          vec3 R = reflect(-V, N); R.y = abs(R.y) + 0.012 + sv * 0.35; R = normalize(R); float lod = 2.2 + log2(1.0 + sg * 30.0); 
          #ifdef NEXT
          lod = mix(lod + 1.3, max(1.0, lod * 0.48), harbor); // crisp sky & pier reflections in calm harbors, smooth clouds on rough chop
          #endif
          vec4 ck = clouds(R, lod); ck *= 0.85 * clearSky(R); vec3 sky = skyBase(R) * (1.0 - ck.a) + ck.rgb;
          #ifdef REFLECT
          { float far = mix(7.0, 900.0, smoothstep(20.0, 420.0, L));
            #ifdef NEXT
            float svRefl = sv * mix(1.0, 0.38, harbor);
            #else
            float svRefl = sv;
            #endif
            vec3 P0 = vec3(vP.x, 0.0, vP.z), Rl = reflect(-V, N); Rl.y = max(Rl.y, 0.004); vec4 pa = uRM * vec4(P0 + normalize(Rl - vec3(0.0, min(svRefl * 1.3, Rl.y * 0.95), 0.0)) * far, 1.0), pb = uRM * vec4(P0 + normalize(Rl + vec3(0.0, svRefl * 1.5, 0.0)) * far, 1.0);
            if (pa.w > 0.0 && pb.w > 0.0) { vec2 ua = pa.xy / pa.w, ub = pb.xy / pb.w; ub = ua + (ub - ua) * min(1.0, 0.30 / max(length(ub - ua), 1e-4)); float j = texture2D(uNoise, gl_FragCoord.xy / 256.0).a, lr = clamp(log2(max(length(ub - ua) * float(textureSize(uRefl, 0).y) / float(REFLECT + 1), 1.0)), 0.0, 4.0); vec4 a = vec4(0.0);
              for (int i = 0; i < REFLECT; i++) { float x = (float(i) + j) / float(REFLECT); vec2 q = mix(ua, ub, x * sqrt(x)), e = smoothstep(vec2(0.0), vec2(0.03), q) * smoothstep(vec2(1.0), vec2(0.97), q); a += textureLod(uRefl, clamp(q, 0.002, 0.998), lr) * e.x * e.y; } a /= float(REFLECT); sky = sky * (1.0 - a.a) + a.rgb * (1.0 + 2.0 * uNight); } }
          #endif
          vec3 Lk = uKey; float ny = max(Lk.y, 0.0), cloudSh = sunThrough(vP), sh = cloudSh * landSun(vP, vec3(0.0), 0.8); if (vD < 40.0) { float s = 0.0; vec2 k = vec2(Lk.x, -Lk.z) / max(Lk.y, 0.22); for (int i = 1; i <= 4; i++) { vec2 p = sd + k * float(i) * 0.62 + sl * 1.5; vec2 q = vec2(dot(p, vec2(sn, cs)), dot(p, vec2(cs, -sn))) * (i > 2 ? vec2(1.5, 1.35) : vec2(1.0)); s = max(s, hull(q, 0.25)); } sh *= 1.0 - 0.8 * s; }
          vec3 sun = uSunC * sh, light = uAmb * 1.1 + sun * ny * 0.55;
          #ifdef NEXT
          // Cast shadows block direct solar specular & caustics, while translucent water still scatters sky light and lateral turquoise volume radiance underneath piers and canopies.
          vec3 volLight = uAmb * mix(1.62, 1.18, sh) + uSunC * ny * (0.52 * mix(0.22, 1.0, sh) + vec3(0.18, 0.34, 0.38) * (0.38 * (1.0 - sh) * cloudSh));
          #endif
          // Colour from within: bay green where it is shallow and stirred up, deeper blue in the channels.
          float silt = texture2D(uNoise, vQ / 5200.0 + t * 0.0002).r * 0.6 + texture2D(uNoise, vQ / 1300.0 - t * 0.0004).r * 0.4; vec3 green = mix(vec3(0.015, 0.042, 0.046), vec3(0.031, 0.056, 0.047), silt), blue = vec3(0.0070, 0.0215, 0.0375); if (uLook > 0.5) { green = mix(vec3(0.010, 0.088, 0.092), vec3(0.020, 0.102, 0.094), silt); blue = vec3(0.0035, 0.030, 0.062); } // warm water over pale sand
          #ifdef NEXT
          green = mix(uWShallow, uWSilt, silt); blue = uWDeep;
          #endif
          vec3 body = mix(green, blue, (1.0 - exp(-dep * 0.085)) * (1.0 - 0.22 * silt)); float rel = dot(N, Lk) / max(Lk.y, 0.30);
          #ifdef NEXT
          body *= volLight * clamp(mix(1.0, rel, 0.65 * sh), 0.45, 1.9);
          body *= mix(1.0, mix(1.0, uWHarbor, 0.55 + 0.45 * sh), harbor); // calm, richer harbor basin water without double-darkening cast shadows
          #else
          body *= light * clamp(mix(1.0, rel, 0.65), 0.35, 1.9);
          #endif
          // Snell refraction into the bed. Keep optical depth separate from map depth:
          // shallow crests deepen and troughs briefly expose the sand under the same ray.
          #ifdef NEXT
          float bedLimit = uWBed;
          #else
          float bedLimit = mix(4.0, 13.0, uLook);
          #endif
          if (dep < bedLimit) {
            vec3 ray = refract(-V, N, 0.751);
            float travel = dep / max(-ray.y, 0.36);
            vec2 bq = vQ + vec2(ray.x, -ray.z) * travel;
            float s1 = texture2D(uNoise, bq / 17.0).r, s2 = texture2D(uNoise, bq / 2.7).g;
            float grass = smoothstep(0.50, 0.66, texture2D(uNoise, bq / 420.0).r * 0.6 + texture2D(uNoise, bq / 97.0).g * 0.4) * smoothstep(0.8, 1.8, dep);
            vec3 sand = mix(mix(vec3(0.16, 0.135, 0.095), vec3(0.27, 0.235, 0.165), s1 * 0.6 + s2 * 0.4),
                            mix(vec3(0.30, 0.265, 0.195), vec3(0.46, 0.415, 0.315), s1 * 0.6 + s2 * 0.4) * mix(1.0, 0.24, grass), uLook);
            // The two moving caustic layers use the existing tile's cellular and cloud channels.
            // Sunlight focuses most sharply in clear, knee-deep water, then scatters in the channel.
            vec2 footprint = bq + vec2(Lk.x, -Lk.z) * (dep * 0.75) + swell * 0.55;
            vec3 a = texture2D(uNoise, footprint * 0.080 + t * vec2(0.013, 0.009)).rgb;
            vec3 b = texture2D(uNoise, footprint.yx * 0.115 - t * vec2(0.010, 0.012) + 0.4).rgb;
            float web = smoothstep(0.56, 0.96, a.b * 0.62 + b.b * 0.53) * (0.5 + 0.5 * a.r);
            float ca = web * smoothstep(0.05, 0.7, dep) * smoothstep(0.1, 0.4, ny) * (1.0 - smoothstep(0.04, 0.42, pm));
            #ifdef FINE_SEA
              // Sun-facing ridges and lee-side shadows. Fade before the spacing becomes subpixel.
              float ridges = sin(dot(bq, vec2(11.5, 4.3)) + 9.0 * s1 + 0.6 * s2);
              sand *= 1.0 + ridges * 0.105 * (1.0 - smoothstep(0.025, 0.18, pm)) * (1.0 - grass);
            #endif
            #ifdef NEXT
            vec3 T = exp(-(dep + 0.6 * travel) * uWAbsorb);
            #else
            vec3 T = exp(-(dep + 0.6 * travel) * mix(vec3(1.15, 0.60, 0.72), vec3(0.62, 0.115, 0.125), uLook));
            #endif
            T *= 1.0 - smoothstep(bedLimit * 0.72, bedLimit, dep);
            #ifdef NEXT
            body = mix(body, sand * (volLight + sun * ca * 0.92), T);
            #else
            body = mix(body, sand * (light + sun * ca * 0.92), T);
            #endif
          }
          #ifdef NEXT
          // Light comes through where the water is thin: all the way through a crest that stands between the eye and the sun, a little through every other one, and hardly at all through a hollow.
          { float high = clamp(h / (1.15 * max(vW, 0.12)) + 0.30 + max(fold.w, 0.0) * 1.5, 0.0, 1.5), lean = clamp(dot(sl, vh2) * 1.6 + 0.35, 0.0, 1.3), back = pow(max(dot(-V.xz, normalize(Lk.xz + 1e-4)), 0.0), 2.0), thin = high * high * lean;
            vec3 glow = mix(uWGlow * 0.55, uWGlow, clamp(thin * 0.7, 0.0, 1.0)); body = body * mix(mix(0.72, 0.94, harbor), 1.0, clamp(high * 1.4, 0.0, 1.0)) + glow * (volLight * 0.26 + sun * smoothstep(0.0, 0.12, ny) * (0.12 + 0.55 * back * (1.0 - 0.5 * ny))) * thin * (1.0 - 0.6 * V.y * V.y); }
          #else
          // Light glowing through the thin tops of waves that stand against the sun.
          { float back = pow(max(dot(-V.xz, normalize(Lk.xz + 1e-4)), 0.0), 2.0), top = clamp(h / (0.55 * max(vW, 0.12)) * 0.5 + 0.42 + dot(sl, vh2) * 1.1, 0.0, 1.6); body += vec3(0.012, 0.125, 0.105) * sun * (0.035 + back * 0.30 * (1.0 - ny * 0.6)) * top * top * smoothstep(0.0, 0.12, ny) * 0.62 * (1.0 - 0.75 * V.y * V.y); }
          #endif
          body = mix(body, vec3(0.024, 0.125, 0.130) * light, 0.62 * smoothstep(0.06, 0.95, foam)); // bubbles stirred deep into the water
          // Underwater lights and hull accent light spill onto the water around the boat.
          if (vD < 60.0) { vec2 st = sl0 + vec2(7.8 * uHullScale.x, 0.0) + sl * 3.0; float gl = exp(-dot(st * vec2(0.62, 1.0), st * vec2(0.62, 1.0)) * 0.16), rim = exp(-max(length((ls + sl * 2.0) / vec2(2.6, 1.0)) - 2.4, 0.0) * 0.9); float wm = min(uAcc.r, min(uAcc.g, uAcc.b)) / max(max(uAcc.r, uAcc.b), 1e-4); /* white light turns aqua under water; signal colours keep their hue */ body += mix(uAcc, uAcc.r * vec3(0.10, 0.62, 0.70), smoothstep(0.1, 0.3, wm)) * (gl * 0.34 + rim * 0.10) * (0.35 + 1.1 * texture2D(uNoise, vQ * 0.07 + t * 0.03).r); }
          // The sun on countless facets: how many of them, at this roughness, tilt just so.
          vec3 spec = vec3(0.0); { vec3 H = normalize(V + Lk); vec2 ze = vec2(-H.x, H.z) / max(H.y, 0.05) - sl; vec2 v2 = vr + 0.0007; float p = exp(-0.5 * (ze.x * ze.x / v2.x + ze.y * ze.y / v2.y)) / (6.2832 * sqrt(v2.x * v2.y)), vh = max(dot(V, H), 0.0), hy = max(H.y * H.y, 0.0025); float D = p * (0.02 + 0.98 * pow(1.0 - vh, 5.0)) / (4.0 * hy * hy * max(nv, 0.10));
            // Far off, each pixel holds few enough facets to twinkle.
            float level = log2(max(px, 0.012) * 1.6), lv = floor(level); vec2 id = vQ / (256.0 * exp2(lv)); vec4 rn = textureLod(uNoise, id, 0.0); float tw = 0.5 + 0.5 * sin(t * (2.5 + rn.a * 6.0) + rn.a * 77.0 + rn.g * 40.0); tw = pow(tw * 0.55 + rn.a * 0.45, 7.0) * 7.5;
            // Fade toward the statistical mean before changing the glint lattice.
            float phase = fract(level), weight = 4.0 * phase * (1.0 - phase);
            D *= mix(1.0, mix(0.5665, tw, weight), smoothstep(0.02, 0.10, pm) * 0.80 * (1.0 - smoothstep(6.0, 40.0, px)));
            spec = sun * min(D * 1.1, 30.0) * smoothstep(-0.02, 0.05, Lk.y) * mix(1.0, 0.45, uNight); }
          #ifdef NEXT
          // Close by, the sun shows as small hard chips of light, dulled smoothly under rainfall.
          { vec3 H = normalize(V + Lk); vec2 ze = vec2(-H.x, H.z) / max(H.y, 0.05) - (sl + fine * 2.4); float off = length(ze), e = max(fwidth(off), 0.012), size = mix(0.055, 0.105, smoothstep(0.008, 0.05, pm)) /* right under the camera a facet covers many pixels, and would look like a scrap of paper */, chip = smoothstep(size + e, size - e, off) * smoothstep(0.32, 0.06, pm) * smoothstep(0.02, 0.10, Lk.y) * (1.0 - 0.88 * uRain); spec = spec * mix(1.0, 0.22, smoothstep(0.32, 0.06, pm)) * (1.0 - 0.55 * uRain) + sun * chip * mix(1.5, 0.35, uNight); }
          #endif
          vec3 c = mix(body, sky, F) + spec;
          #ifdef NEXT
          if (rainCrown > 0.01) c += (uAmb * 0.55 + sun * 0.18) * min(rainCrown, 1.0) * 0.45;
          #endif
          // Foam: wakes, breaking crests, and small waves lapping along the shore.
          if (foam > 0.003 || dep < 2.2 
          #ifdef NEXT
            || vW > 0.45
          #else
            || (vW > 0.55 && h > 0.0)
          #endif
            ) { vec2 wq = vQ + swell * 1.2 + (vec2(textureLod(uNoise, vQ / 97.0 + t * 0.002, 3.0).r, textureLod(uNoise, vQ / 97.0 - t * 0.002 + 0.5, 3.0).r) - 0.5) * 5.0; float grp = texture2D(uNoise, vQ / 210.0 - vec2(t * 0.009, 0.0)).r, hn = h / (0.62 * max(vW, 0.05));
            float brk = smoothstep(1.05, 1.75, hn + (grp - 0.5) * 1.7 + (gust - 0.5) * 0.5 + (texture2D(uNoise, vQ / 23.0 - vec2(t * 0.05, 0.0)).r - 0.5) * 1.9) * smoothstep(0.55, 1.05, vW), cap = brk * mix(1.0, 0.36, smoothstep(-0.02, 0.09, dot(sl, vec2(-0.99, -0.12)) + 0.02)) * 0.66;
            #ifdef NEXT
            float veil = 0.0;
            // Foam the crests have left on the water. The tile it is kept in repeats, so the big waves, gusts and a wide drift of noise decide where it shows.
            { vec4 old = texture2D(uSpent, (m2 * lq) / ${TILES[2].toFixed(2)} + uOff[2]); float where = smoothstep(0.30, 0.68, grp * 0.55 + gust * 0.25 + texture2D(uNoise, vQ / 61.0).r * 0.30 + clamp(hn, -1.0, 1.0) * 0.05), rough = smoothstep(0.45, 1.05, vW);
              // What was just thrown up is thick. What lies there afterwards is a thin milky sheet, marbled with dark holes that open as it ages.
              float lies = rough * old.r * mix(0.45, 1.0, where); vec2 mq = wq + sl * 1.6; float cells = texture2D(uFoamT, mq * vec2(0.030, 0.052)).r * 0.62 + texture2D(uFoamT, mat2(0.8, 0.6, -0.6, 0.8) * mq * 0.11).r * 0.38;
              float bits = texture2D(uFoamT, mq * 0.43).g; veil = smoothstep(0.74 - lies * 0.95, 1.34 - lies * 0.80, cells + 0.10 + (bits - 0.5) * 0.22 * (1.0 - soft)) * mix(0.55 + 0.75 * bits, 1.0, soft) * smoothstep(0.04, 0.35, lies);
              cap = max(cap * 0.8, max(rough * old.g * smoothstep(0.05, 0.27, fold.w) * mix(0.62, 1.0, where), veil * lies * 0.55)); }
            #endif
            float lap = 0.0; if (dep < 2.2) { float n1 = texture2D(uNoise, vQ / 38.0).r, n2 = texture2D(uNoise, vQ / 9.0 + t * 0.01).r, ph = dep * 5.5 + t * 0.55 + n1 * 7.0, ln = pow(0.5 + 0.5 * sin(ph), 7.0) * smoothstep(1.7, 0.25, dep); lap = (max(smoothstep(0.42 + 0.25 * n2, 0.0, dep + 0.10 * sin(t * 0.55 + n1 * 7.0)) * 0.72, ln * 0.58 * smoothstep(0.30, 0.62, n2 + n1 * 0.25))) * (0.55 + 0.45 * min(vW * 1.6, 1.0)); }
            
            #ifdef NEXT
            c = mix(c, vec3(0.62, 0.70, 0.66) * (uAmb * 0.62 + sun * (0.03 + ny * 0.14)) * clamp(mix(1.0, rel, 0.6), 0.4, 1.5), veil * 0.52);
            #endif
            float amt = clamp(max(foam * 1.05, max(cap, lap)), 0.0, 1.0); if (amt > 0.004) { float fm = foamAt(wq, amt, soft, tx) * smoothstep(0.0, 0.10, amt); fm = max(fm, amt * amt * 0.35); vec3 fc = (uAmb * 0.80 + sun * (0.04 + ny * 0.175) * clamp(mix(1.0, rel, 0.5), 0.4, 1.6) + uAcc * exp(-length(sl0 + vec2(8.0 * uHullScale.x, 0.0)) * 0.32) * 0.22) * mix(0.42, 1.0, smoothstep(0.10, 0.90, tx)); c = mix(c, fc, clamp(fm, 0.0, 0.95)); } }
          if (vD < 12.0 * hMax) c *= 1.0 - 0.45 * hull(sl0, 0.8); // contact shade under the hull
          gl_FragColor = vec4(air(c, vP), 1.0); }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); if (this.chop) { const u = this.mat.uniforms, s = spindrift({ ...U, ...uWave4, uC1: u.uC1, uC2: u.uC2, uCo: u.uCo, uSpent: this.spent, uO: u.uO, uSimT: u.uSimT, uPx: this.px }, WAVE_HEAD, o.full ? 44 : 30, o.full ? 22 : 10); this.mesh.add(s); } this.mesh.frustumCulled = false; this.mesh.renderOrder = 50;
  }
  /** Adapts the hull cutout, bow wave and shade to the active boat's length, beam and hull form. */
  setHullScale(len: number, beam: number, catamaran = false) {
    (this.mat.uniforms.uHullScale.value as THREE.Vector2).set(len / 12.5, beam / 4.0);
    this.mat.uniforms.uHullMode.value = catamaran ? 1 : 0;
  }
  setHull(spec: BoatSpec) { this.setHullScale(spec.length, spec.beam, spec.id === 'catamaran'); }
  /** Leaves the shore out of the water, for a machine that can't keep up. */
  still = false; private blank = false; /** Draw the reflection only every so many frames. It is looked up from where it was drawn, so it doesn't slip. */ every = 1; private turn = 0;
  resize(w: number, h: number) {
    const W = Math.max(2, Math.round(w)), H = Math.max(2, Math.round(h));
    if (!this.refl || (this.refl.width === W && this.refl.height === H)) return;
    this.turn = 0; this.refl.setSize(W, H);
  }
  /** After the graphics card has lost everything. */
  renew() { this.rip.renew(); this.chop?.renew(); this.turn = 0; }
  hideInReflection(...o: THREE.Object3D[]) { this.hide.push(...o); }

  update(x: number, y: number, h: number, t: number, wk: Wakes, wn: number, accent: THREE.Color, att: [number, number, number], speed: number, rain = 0) {
    const u = this.mat.uniforms, wrap1 = (v: number) => ((v % 1) + 1) % 1;
    this.mesh.position.set(x, 0, -y); u.uO.value.set(x, y); u.uSimT.value = t; u.uRain.value = rain; this.rain = rain;
    (u.uGustOff.value as THREE.Vector4).set(wrap1(t * 6.5 * 0.00135), wrap1(t * 0.6 * 0.00062), wrap1(t * 6.5 * 0.0052), wrap1(t * 0.6 * 0.0027));
    u.uRip.value = wk.texture; u.uRipO.value.copy(wk.origin); u.uRipS.value = wk.size; u.uRipN.value = wn; u.uShip.value.set(this.dry ? x + 1e5 : x, y, h, speed); u.uAtt.value.set(...att); this.t = t; TURN.forEach((a, i) => { const L = i === 3 ? TILES[2] * 0.43 : TILES[i], c = Math.cos(a), s = Math.sin(a); (u.uOff.value as THREE.Vector2[])[i].set((((c * x - s * y) / L) % 1 + 1) % 1, (((s * x + c * y) / L) % 1 + 1) % 1); }); if (this.chop) { const c = u.uCo.value as THREE.Vector2[], o = u.uOff.value as THREE.Vector2[]; c[0].copy(o[1]); c[1].copy(o[2]); } u.uAcc.value.set(accent.r, accent.g, accent.b);
  }
  /** Renders the scene mirrored in the plane of the sea. */
  reflect(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera) {
    this.rip.update(r, this.t, this.rain); if (this.chop) { this.chop.update(r, this.t, uWave4.uSea.value); this.spent.value = this.chop.foam.texture; this.px.value = (r.domElement.height / 2) * cam.projectionMatrix.elements[5]; } if (!this.refl) return; if (this.still) { if (!this.blank) { this.blank = true; (this.mat.uniforms.uRM.value as THREE.Matrix4).multiplyScalar(0); /* nothing is ever in view of an all-zero camera, so the water skips the look-up as well */ } return; } this.blank = false; if (this.turn++ % this.every) return;
    const c = this.rcam, e = cam.matrixWorld.elements, p = this._p.setFromMatrixPosition(cam.matrixWorld), f = this._f.set(-e[8], -e[9], -e[10]), up = this._up.set(e[4], e[5], e[6]);
    c.position.set(p.x, -p.y, p.z); c.up.set(up.x, -up.y, up.z).multiplyScalar(-1); c.lookAt(p.x + f.x, -p.y - f.y, p.z + f.z); c.projectionMatrix.copy(cam.projectionMatrix); c.projectionMatrixInverse.copy(cam.projectionMatrixInverse); c.near = cam.near; c.far = cam.far; c.updateMatrixWorld();
    (this.mat.uniforms.uRM.value as THREE.Matrix4).set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Oblique near plane: drop everything below the surface.
    const pl = this._pl.set(UP_Y, 0.05).applyMatrix4(c.matrixWorldInverse), cp = this._cp.set(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), m = c.projectionMatrix.elements, q = this._q.set((Math.sign(cp.x) + m[8]) / m[0], (Math.sign(cp.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]); cp.multiplyScalar(2 / cp.dot(q)); m[2] = cp.x; m[6] = cp.y; m[10] = cp.z + 1; m[14] = cp.w;
    const was = this._was, hide = this.hide, auto = r.shadowMap.autoUpdate; was.length = hide.length; for (let i = 0; i < hide.length; i++) { was[i] = hide[i].visible; hide[i].visible = false; } this.mesh.visible = false; r.shadowMap.autoUpdate = false; r.setRenderTarget(this.refl); r.setClearColor(0, 0); r.clear(); r.render(scene, c); r.setRenderTarget(null); r.shadowMap.autoUpdate = auto; this.mesh.visible = true; for (let i = 0; i < hide.length; i++) hide[i].visible = was[i];
  }
}
