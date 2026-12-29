// The city's own light at night (L-04 in docs/GRAPHICS-PLAN.md). Every street lamp and shop window near the
// camera lights whatever stands round it: road, walls, trees, cars and people. A grid on the ground, laid round the camera, lists
// which of them reach each spot, so a pixel only looks at the few that matter. Further off `glow.ts` has the light of all lamps on a map.
import * as THREE from 'three';
import { drawing, light } from '../level.ts';
import { old } from '../look.ts';
import { beamLight, beamsHead, uBeams } from './beams.ts';

/** Whether lamps light things here. Light graphics keep their painted glow. */
export const lamplit = (): boolean => !old() && !light();
/** Whether each lamp is worked out by itself. Balanced has a picture of their pools instead. */
const each = () => drawing.level === 'full';

/** What sort of light: 0 a lamp on an arm that lights what is under it, 1 a globe or a bare bulb that shines all round, 2 a shop window. */
export type Sort = 0 | 1 | 2;
export interface Lamp { x: number; y: number; z: number; /** How strong, times its colour. */ c: readonly [number, number, number]; /** How far its light goes, in metres. */ r: number; sort: Sort; /** The way a window faces. */ a?: number }

const vec = (c: readonly number[]) => `vec3(${c.map((v) => v.toFixed(3)).join(', ')})`;
/** Colours of lamps as a camera set for the night sees them: white with some warmth, old sodium, and cool white. */
export const HUES = [[1, 0.75, 0.48], [1, 0.52, 0.18], [0.80, 0.91, 1]] as const;
/** The same for shaders: `k` is 0, 1 or 2. */
export const HUES_GLSL = `vec3 lampHue(float k) { return k < 0.5 ? ${vec(HUES[0])} : k < 1.5 ? ${vec(HUES[1])} : ${vec(HUES[2])}; }`;
const hash = (a: number, b: number) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
/** Whole neighbourhoods have the same lamps, with an odd one here and there. */
export function hueOf(x: number, y: number, look = 0.5): 0 | 1 | 2 { const d = hash(Math.floor(x / 520), Math.floor(y / 520)), k = look < 0.07 ? (look * 97) % 1 : d; return k < 0.70 ? 0 : k < 0.88 ? 1 : 2; }

/** How bright each sort is, and where a street lamp's head hangs: out over the road and up. */
export const ARM = 1.35, HEAD = 5.6, POWER = { street: 150, road: 230, globe: 80, pier: 34, window: 24 };
const SIDE = 64, CELL = 8, SLOTS = 12, MOST = 400, WIDE = MOST;
/** Up to where single lamps are worked out, in metres. */ export const REACH = SIDE * CELL / 2 - 12;

const blank = () => { const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.needsUpdate = true; return t as THREE.Texture; };
/** Balanced draws every pool of light into one picture of the ground, this many metres and points across. */
const POOL = 320, POOL_N = 512;
/** uLampO: the grid's corner (x, z), one over a cell, and how much of the night it is. uGlowO: one over the map's size, and how bright the glow's white is. */
export const uLamps = { uLampT: { value: blank() }, uLampO: { value: new THREE.Vector4(0, 0, 0, 0) }, uGlowT: { value: blank() }, uGlowO: { value: new THREE.Vector4(1, 1, 0, 0) }, ...uBeams };

/** For the head of a lit material's shader. `lampNear` is 1 where lamps are worked out from close by, and falls to 0 where the map of their glow takes over. */
export const lampsHead = (): string => /* glsl */ `uniform highp sampler2D uLampT; uniform sampler2D uGlowT; uniform vec4 uLampO, uGlowO;
float lampNear(vec3 p) { vec2 e = abs(${each() ? `(p.xz - uLampO.xy) * uLampO.z - ${(SIDE / 2).toFixed(1)}` : 'p.xz - uLampO.xy'}); return uLampO.z > 0.0 ? 1.0 - smoothstep(${each() ? `${(SIDE / 2 - 8).toFixed(1)}, ${(SIDE / 2 - 1.5).toFixed(1)}` : `${(POOL * 0.36).toFixed(1)}, ${(POOL * 0.49).toFixed(1)}`}, max(e.x, e.y)) : 0.0; }
${beamsHead()}`;
/** Goes where three.js adds up its own lights. `own` is for roads that draw their own far pools, `leaf` for what light shines through, `cars` for streets that cars throw their shade on. */
export function lampLight(own: boolean, leaf: boolean, cars = false): string {
  return /* glsl */ `
  if (uLampO.w > 0.001) {
    vec3 lampN = inverseTransformDirection(normal, viewMatrix), lampBase = BRDF_Lambert(material.diffuseColor) * uLampO.w;
    float lampK = lampNear(vWp); vec4 lampG = texture2D(uGlowT, vWp.xz * uGlowO.xy + 0.5);
    vec3 glowE = lampG.rgb * lampG.rgb * uGlowO.z; float lampUp = vWp.y - lampG.a * 255.0;
    // What the ground and walls throw back reaches everything, the undersides most.
    float lampLow = exp(-max(lampUp - 5.0, 0.0) * 0.06);
    reflectedLight.directDiffuse += lampBase * glowE * lampLow * (0.15 + 0.13 * clamp(0.5 - 0.5 * lampN.y, 0.0, 1.0));
    ${own ? '' : 'reflectedLight.directDiffuse += lampBase * glowE * (1.0 - lampK) * exp(-max(lampUp - 4.0, 0.0) * 0.16) * mix(0.42, 0.95, max(lampN.y, 0.0)) * step(-0.3, lampN.y);'}
    ${each() ? SINGLE.replace('LEAF', leaf ? THROUGH : '').replace('PAST', cars ? ' * pastCars(vWp, to, d, axis.w)' : '') : POOLS}
${beamLight()}
  }
`;
}
const THROUGH = 'reflectedLight.directDiffuse += directLight.color * BRDF_Lambert(material.diffuseColor) * 0.28 * (1.0 - saturate(dot(geometryNormal, directLight.direction)));';
/** Light from the picture of pools: what falls on the ground here also lights whatever stands on it, less and less with height. */
const POOLS = /* glsl */ `if (lampK > 0.0) {
      vec3 pool = texture2D(uLampT, (vWp.xz + lampN.xz * 1.2 - uLampO.xy) * uLampO.z + 0.5).rgb;
      reflectedLight.directDiffuse += lampBase * pool * lampK * exp(-max(lampUp - 4.5, 0.0) * 0.40) * mix(0.50, 1.0, max(lampN.y, 0.0)) * smoothstep(-0.9, 0.0, lampN.y);
    }`;
/** Every lamp in reach by itself, with its shine. */
const SINGLE = /* glsl */ `if (lampK > 0.0) {
      ivec2 cell = ivec2(clamp((vWp.xz - uLampO.xy) * uLampO.z, 0.0, ${(SIDE - 0.01).toFixed(2)})); float rough0 = material.roughness;
      #ifdef USE_CLEARCOAT
      float coat0 = material.clearcoatRoughness;
      #endif
      for (int i = 0; i < ${SLOTS}; i++) {
        float id = texelFetch(uLampT, ivec2(cell.x * ${SLOTS / 4} + i / 4, cell.y + 3), 0)[i % 4]; if (id < 0.0) break; int n = int(id + 0.5);
        vec4 at = texelFetch(uLampT, ivec2(n, 0), 0); vec3 to = at.xyz - vWp; float d2 = dot(to, to), w = d2 / (at.w * at.w); if (w >= 1.0) continue;
        vec4 col = texelFetch(uLampT, ivec2(n, 1), 0), axis = texelFetch(uLampT, ivec2(n, 2), 0); float d = sqrt(d2); to /= d; w = 1.0 - w * w;
        float c = dot(to, axis.xyz), give = col.w < 0.5 ? smoothstep(0.05, 0.42, c) * (1.6 - 0.6 * c) + 0.075 * smoothstep(-0.9, 0.0, c) : col.w < 1.5 ? 0.55 + 0.45 * smoothstep(-0.2, 0.5, c) : smoothstep(0.0, 0.5, c);
        if (give < 0.001) continue;
        directLight.color = col.rgb * (give * w * w * uLampO.w * lampK / (d2 + axis.w * axis.w))PAST; directLight.direction = normalize((viewMatrix * vec4(to, 0.0)).xyz); directLight.visible = true;
        LEAF
        // A lamp has a size, so its shine is wider and weaker the closer it is.
        float soft = min(1.0, rough0 * rough0 + axis.w * 0.32 / d); material.roughness = sqrt(soft); 
        #ifdef USE_CLEARCOAT
        material.clearcoatRoughness = sqrt(min(1.0, coat0 * coat0 + axis.w * 0.32 / d));
        #endif
        RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
      material.roughness = rough0;
      #ifdef USE_CLEARCOAT
      material.clearcoatRoughness = coat0;
      #endif
    }`;

/** The ground round the camera seen from above, with the light of each lamp added up. */
class Pools {
  private rt = new THREE.WebGLRenderTarget(POOL_N, POOL_N, { type: THREE.HalfFloatType, depthBuffer: false }); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private scene = new THREE.Scene(); private mesh: THREE.InstancedMesh; private a = new Float32Array(MOST * 4); private c = new Float32Array(MOST * 4); private at = [0, 0]; private stale = false;
  constructor() {
    const g = new THREE.PlaneGeometry(2, 2); g.setAttribute('aA', new THREE.InstancedBufferAttribute(this.a, 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(this.c, 4));
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      // aA: where it is in the picture, how far it reaches in metres and how high it hangs. aC: colour, and which way a window faces, or 9 for lamps.
      vertexShader: `attribute vec4 aA, aC; varying vec2 vD; varying vec4 vA; varying vec4 vC; void main() { vA = aA; vC = aC; vD = position.xy * aA.z; gl_Position = vec4(aA.xy + position.xy * aA.z * ${(2 / POOL).toFixed(6)}, 0.0, 1.0); }`,
      fragmentShader: 'varying vec2 vD; varying vec4 vA; varying vec4 vC; void main() { float d2 = dot(vD, vD) + vA.w * vA.w, w = d2 / (vA.z * vA.z); if (w >= 1.0) discard; float d = sqrt(d2), c = vA.w / d; w = 1.0 - w * w; float give = vC.w > 8.0 ? smoothstep(0.05, 0.42, c) * (1.6 - 0.6 * c) : smoothstep(0.0, 0.5, dot(vD / d, vec2(sin(vC.w), -cos(vC.w)))); gl_FragColor = vec4(vC.rgb * give * w * w * c / (d2 + 0.3), 0.0); }' }), MOST);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.scene.add(this.mesh);
  }
  list(x: number, y: number, list: Lamp[]) {
    const step = POOL / POOL_N, X = Math.round(x / step) * step, Z = Math.round(-y / step) * step; this.at = [X, Z]; this.stale = true; this.mesh.count = list.length;
    list.forEach((l, i) => { const shop = l.sort === 2; this.a.set([((l.x - X) * 2) / POOL, ((-l.y - Z) * 2) / POOL, l.r, shop ? 2 : l.sort === 0 ? HEAD : l.r > 40 ? 7.4 : l.r < 20 ? 3.2 : 4.6], i * 4); this.c.set([...l.c, shop ? l.a ?? 0 : 9], i * 4); });
  }
  get picture(): THREE.Texture { return this.rt.texture; }
  renew() { if (this.mesh.count) this.stale = true; }
  draw(r: THREE.WebGLRenderer) {
    if (!this.stale) return; this.stale = false; const g = this.mesh.geometry; g.attributes.aA.needsUpdate = g.attributes.aC.needsUpdate = true;
    const was = r.getRenderTarget(); r.setRenderTarget(this.rt); r.setClearColor(0, 0); r.clear(); r.render(this.scene, this.cam); r.setRenderTarget(was); uLamps.uLampT.value = this.rt.texture; uLamps.uLampO.value.set(this.at[0], this.at[1], 1 / POOL, uLamps.uLampO.value.w);
  }
  dispose() { this.rt.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}

/** Keeps the lists. The fixed lamps of a place are added once; those of the streets come with every update, as the streets do. */
export class Lamps {
  private fixed = new Map<number, Lamp[]>(); private data = new Float32Array(each() ? WIDE * (SIDE + 3) * 4 : 0); private tex: THREE.DataTexture | null = null; private at: [number, number] = [NaN, NaN]; private seen = -1; private picked: { l: Lamp; d: number }[] = [];
  private fill = new Uint8Array(SIDE * SIDE); private force = new Float32Array(SIDE * SIDE * SLOTS);
  /** How many are lit just now. */ count = 0;
  /** Balanced only. */ private pools = each() ? null : new Pools();
  constructor() { if (!each()) { uLamps.uLampO.value.set(0, 0, 0, 0); return; } this.tex = new THREE.DataTexture(this.data, WIDE, SIDE + 3, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false; uLamps.uLampT.value = this.tex; uLamps.uLampO.value.z = 0; }
  private static key(x: number, y: number) { return Math.floor(x / 128) * 4096 + Math.floor(y / 128); }
  add(l: Lamp) { const k = Lamps.key(l.x, l.y), q = this.fixed.get(k); if (q) q.push(l); else this.fixed.set(k, [l]); }
  /** Every fixed lamp there is. */
  *all(): Generator<Lamp> { for (const q of this.fixed.values()) yield* q; }
  /** Lists the lamps round a spot, if it has moved or `version` says the streets have changed. */
  update(x: number, y: number, night: number, version: number, town: () => Iterable<Lamp>) {
    uLamps.uLampO.value.w = night; if (night <= 0.001) return;
    if (version === this.seen && Math.hypot(x - this.at[0], y - this.at[1]) < 10) return; this.seen = version; this.at = [x, y];
    const pick = this.picked, half = each() ? (SIDE * CELL) / 2 : POOL / 2; pick.length = 0;
    const take = (l: Lamp) => { if (l.z < -1e3) return; const d = Math.hypot(l.x - x, l.y - y); if (d < half + l.r && (l.sort !== 2 || d < 170)) pick.push({ l, d: l.sort === 2 ? d * 1.5 : d }); };
    for (let i = Math.floor((x - half - 30) / 128); i <= Math.floor((x + half + 30) / 128); i++) for (let j = Math.floor((y - half - 30) / 128); j <= Math.floor((y + half + 30) / 128); j++) for (const l of this.fixed.get(i * 4096 + j) ?? []) take(l);
    for (const l of town()) take(l); pick.sort((a, b) => a.d - b.d); if (pick.length > MOST) pick.length = MOST; this.count = pick.length; if (this.pools) this.pools.list(x, y, pick.map((p) => p.l)); else this.write(x, y, pick.map((p) => p.l));
  }
  private write(x: number, y: number, list: Lamp[]) {
    // The corner sits on whole cells, so lists don't shimmer as the camera moves.
    const D = this.data, x0 = (Math.round(x / CELL) - SIDE / 2) * CELL, z0 = (Math.round(-y / CELL) - SIDE / 2) * CELL, { fill, force } = this; D.fill(-1); fill.fill(0);
    list.forEach((l, n) => {
      const o = n * 4, r1 = WIDE * 4, r2 = r1 * 2, z = -l.y, sa = Math.sin(l.a ?? 0), ca = Math.cos(l.a ?? 0), shop = l.sort === 2; D.set([l.x, l.z, z, l.r], o); D.set([...l.c, l.sort], r1 + o); D.set(shop ? [-sa, 0, ca, 1.5] : [0, 1, 0, l.sort ? 0.6 : 0.5], r2 + o);
      const strong = Math.max(...l.c), i0 = Math.max(0, Math.floor((l.x - l.r - x0) / CELL)), i1 = Math.min(SIDE - 1, Math.floor((l.x + l.r - x0) / CELL)), j0 = Math.max(0, Math.floor((z - l.r - z0) / CELL)), j1 = Math.min(SIDE - 1, Math.floor((z + l.r - z0) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const cx = x0 + (i + 0.5) * CELL - l.x, cz = z0 + (j + 0.5) * CELL - z, dx = Math.max(0, Math.abs(cx) - CELL / 2), dz = Math.max(0, Math.abs(cz) - CELL / 2), d2 = dx * dx + dz * dz; if (d2 >= l.r * l.r) continue;
        if (shop && cx * sa - cz * ca < -CELL * 0.71) continue; // behind the window
        const w = 1 - (d2 / (l.r * l.r)) ** 2, f = (strong * w * w) / (d2 + (shop ? 4 : 20)), c = j * SIDE + i, n0 = fill[c]; let s = n0; if (n0 === SLOTS) { if (f <= force[c * SLOTS + SLOTS - 1]) continue; s = SLOTS - 1; } else fill[c]++;
        const at = (k: number) => (WIDE * (3 + j) + i * (SLOTS / 4)) * 4 + k; for (; s > 0 && force[c * SLOTS + s - 1] < f; s--) { force[c * SLOTS + s] = force[c * SLOTS + s - 1]; D[at(s)] = D[at(s - 1)]; } force[c * SLOTS + s] = f; D[at(s)] = n;
      }
    });
    this.tex!.needsUpdate = true; uLamps.uLampO.value.set(x0, z0, 1 / CELL, uLamps.uLampO.value.w);
  }
  /** Draws the pools again if the list has changed. */
  draw(r: THREE.WebGLRenderer) { this.pools?.draw(r); }
  renew() { this.pools?.renew(); }
  /** A new place may have brought its own lamps by now, and those stay lit. */
  dispose() { const mine = uLamps.uLampT.value === (this.tex ?? this.pools?.picture); this.tex?.dispose(); this.pools?.dispose(); if (mine) { uLamps.uLampO.value.set(0, 0, 0, 0); uLamps.uLampT.value = blank(); } }
}

/** A lamp of a small street, from where its post stands and the way its arm points. */
export function streetLamp(x: number, y: number, z: number, a: number, look: number): Lamp { return { x: x + Math.sin(a) * ARM, y: y + Math.cos(a) * ARM, z: z + HEAD, c: lit(HUES[hueOf(x, y, look)], POWER.street), r: 27, sort: 0 }; }
/** A lit shop: its window, and a little from its sign. Shut ones only have the sign. */
export function shopLamp(s: { x: number; y: number; z: number; a: number; w: number; look: number; glow?: readonly [number, number, number] }, sign: readonly [number, number, number]): Lamp {
  const open = s.glow ? (s.look * 91) % 1 >= 0.12 : (s.look * 71.3) % 1 >= 0.18, cool = !!s.glow && (s.look * 7) % 1 >= 0.6, k = POWER.window * Math.min(1.6, s.w / 5), pane = open ? (cool ? [0.92, 0.96, 1] : [1, 0.78, 0.50]) : [0, 0, 0];
  return { x: s.x + Math.sin(s.a) * 0.3, y: s.y + Math.cos(s.a) * 0.3, z: s.z + 2.1, c: [0, 1, 2].map((i) => k * (pane[i] + 0.55 * sign[i])) as [number, number, number], r: 15, sort: 2, a: s.a };
}
const lit = (c: readonly number[], k: number) => [c[0] * k, c[1] * k, c[2] * k] as const;
/** A bulb or globe on a post that is part of the map. */
export const globe = (x: number, y: number, z: number, hue: 0 | 1 | 2, power = POWER.globe): Lamp => ({ x, y, z, c: lit(HUES[hue], power), r: power > 200 ? 46 : power > 40 ? 26 : 19, sort: 1 });
