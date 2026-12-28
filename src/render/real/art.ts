// Real surfaces and models, fetched when something first asks for them. Nothing waits: whatever is drawn keeps its look worked
// out in code until the files are in, then the new one fades in. Light graphics never fetch a texture, only the smallest models.
// What there is, and where each file came from, is in art-list.ts and public/art/SOURCES.txt, both written by tools/art/build.mjs.
import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { drawing, light } from '../level.ts';
import type { Level } from '../level.ts';
import { air } from './atmosphere.ts';
import { MODELS, SKINS } from './art-list.ts';

export type SkinName = keyof typeof SKINS;
export type ModelName = keyof typeof MODELS;
type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> };

let renderer: THREE.WebGLRenderer | null = null, loaders: Promise<{ tex: KTX2Loader; gltf: GLTFLoader }> | null = null;
/** Says which renderer the files are for. Without one, as in tests, nothing is fetched. */
export function startArt(r: THREE.WebGLRenderer) { if (r === renderer) return; dropArt(); renderer = r; }
/** The loaders come apart from the program, so that a machine that never needs them never fetches them. */
function tools() {
  return (loaders ??= (async () => {
    const [{ KTX2Loader: K }, { GLTFLoader: G }, { MeshoptDecoder }] = await Promise.all([import('three/examples/jsm/loaders/KTX2Loader.js'), import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]);
    const tex = new K().detectSupport(renderer!).setWorkerLimit(2), gltf = new G().setKTX2Loader(tex).setMeshoptDecoder(MeshoptDecoder as never); return { tex, gltf };
  })().catch((e) => { loaders = null; throw e; }));
}

/** One tileable surface. The uniforms are shared by every material that uses it, so all of them change together. */
export interface Skin { readonly name: SkinName; /** Colour. */ readonly c: { value: THREE.Texture }; /** Slope in red and green, roughness in blue, corner shade in alpha. */ readonly n: { value: THREE.Texture }; /** From 0, still to come, to 1, all there. */ readonly on: { value: number } }
const dot = (c: number[]) => { const t = new THREE.DataTexture(new Uint8Array(c), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; };
const skins = new Map<SkinName, Skin>(), fading = new Set<Skin>();
/** Files of the smaller size are for phones and middling graphics. */
export const skinFiles = (n: SkinName, l: Level = drawing.level): string[] => (l === 'light' ? [] : ['c', 'n'].map((k) => `art/skins/${n}-${k}${l === 'full' ? '' : '-s'}.ktx2`));
/** A surface by name. It starts fetching it if that hasn't been done. */
export function skin(name: SkinName): Skin {
  let s = skins.get(name); if (s) return s; s = { name, c: { value: dot([128, 128, 128, 255]) }, n: { value: dot([128, 128, 230, 255]) }, on: { value: 0 } }; skins.set(name, s); void fetchSkin(s); return s;
}
async function fetchSkin(s: Skin, again = 2): Promise<void> {
  const r = renderer; if (!r || light()) return;
  try {
    const { tex } = await tools(), [c, n] = await Promise.all(skinFiles(s.name).map((f) => tex.loadAsync(f))); if (r !== renderer) { c.dispose(); n.dispose(); return; }
    for (const t of [c, n]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(drawing.level === 'full' ? 8 : 4, r.capabilities.getMaxAnisotropy()); t.needsUpdate = true; r.initTexture(t); }
    s.c.value.dispose(); s.n.value.dispose(); s.c.value = c; s.n.value = n; fading.add(s);
  } catch (e) { if (again) setTimeout(() => void fetchSkin(s, again - 1), 20_000); else console.warn(`No ${s.name} surface`, e); }
}
/** Fades in what has arrived. Call once a picture; costs nothing when nothing is on its way. */
export function artStep(dt: number) { for (const s of fading) { s.on.value = Math.min(1, s.on.value + dt / 0.8); if (s.on.value >= 1) fading.delete(s); } }
/** Lets go of everything. */
export function dropArt() { for (const s of skins.values()) { s.c.value.dispose(); s.n.value.dispose(); } skins.clear(); fading.clear(); for (const m of models.values()) void m.then((g) => g?.traverse((o) => (o as THREE.Mesh).geometry?.dispose())); models.clear(); void loaders?.then((l) => l.tex.dispose()).catch(() => {}); loaders = null; }

export interface Wear {
  /** GLSL for a place on the surface in metres, `v` running down the picture. Left out, it is laid on from all three sides by where it is in the world. */ at?: string;
  /** GLSL for how much of it shows, 0 to 1. It may use whatever the material's own code has worked out by then. */ where?: string;
  /** `own` takes the colour of the picture. `grain` keeps the material's colour and only adds the picture's light and dark. */ colour?: 'own' | 'grain';
  /** Times the picture's colour, as GLSL. */ tint?: string; /** How deep it looks, 1 as made. */ bump?: number; /** Metres one picture covers, if not what it was made for. */ metres?: number;
}
/** Lays a surface over a material made with `air()`. Call it inside the patch, after your own changes, and put the skin's name in the material's key. Does nothing on light graphics. */
export function wear(s: Shader, name: SkinName, o: Wear = {}) {
  if (light()) return; const k = skin(name), i = name.replace(/\W/g, '_'), d = SKINS[name], m = (1 / (o.metres ?? d.metres)).toFixed(6);
  s.uniforms[`uSc_${i}`] = k.c; s.uniforms[`uSn_${i}`] = k.n; s.uniforms[`uSo_${i}`] = k.on;
  const tri = `vec3 w = pow(abs(gN), vec3(4.0)); w /= w.x + w.y + w.z; vec2 a = vec2(vWp.z, -vWp.y) * ${m}, b = vWp.xz * ${m}, e = vec2(vWp.x, -vWp.y) * ${m};
    c = texture2D(uSc_${i}, a).rgb * w.x + texture2D(uSc_${i}, b).rgb * w.y + texture2D(uSc_${i}, e).rgb * w.z; vec4 p = texture2D(uSn_${i}, a), q = texture2D(uSn_${i}, b), r = texture2D(uSn_${i}, e);
    p.xy = p.xy * 2.0 - 1.0; q.xy = q.xy * 2.0 - 1.0; r.xy = r.xy * 2.0 - 1.0; sD_${i} = vec3(0.0, p.y, p.x) * w.x + vec3(q.x, 0.0, -q.y) * w.y + vec3(r.x, r.y, 0.0) * w.z; sR_${i} = p.zw * w.x + q.zw * w.y + r.zw * w.z;`;
  const flat = `vec2 a = (${o.at}) * ${m}; c = texture2D(uSc_${i}, a).rgb; vec4 p = texture2D(uSn_${i}, a); p.xy = p.xy * 2.0 - 1.0; vec3 dx = dFdx(vWp), dy = dFdy(vWp); vec2 ax = dFdx(a), ay = dFdy(a); vec3 T = cross(dy, gN) * ax.x + cross(gN, dx) * ay.x, B = cross(dy, gN) * ax.y + cross(gN, dx) * ay.y; float g = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-24)) * sign(dot(cross(dx, dy), gN)); sD_${i} = T * g * p.x - B * g * p.y; sR_${i} = p.zw;`;
  const mean = `vec3(${d.mean.map((v) => v.toFixed(4)).join(', ')})`;
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uSc_${i}, uSn_${i}; uniform float uSo_${i};`)
    .replace('#include <color_fragment>', `#include <color_fragment>
    float sK_${i} = 0.0; vec3 sD_${i} = vec3(0.0); vec2 sR_${i} = vec2(1.0); if (uSo_${i} > 0.0) {
    #ifdef FLAT_SHADED
    vec3 gN = normalize(cross(dFdx(vWp), dFdy(vWp)));
    #else
    vec3 gN = inverseTransformDirection(normalize(vNormal), viewMatrix);
    #endif
    vec3 c; ${o.at ? flat : tri} sK_${i} = uSo_${i} * clamp(${o.where ?? '1.0'}, 0.0, 1.0);
    c *= ${o.colour === 'grain' ? `diffuseColor.rgb / ${mean}` : o.tint ?? '1.0'} * (0.82 + 0.36 * texture2D(uNoise, vWp.xz / 41.0).r) * mix(1.0, sR_${i}.y, 0.7); diffuseColor.rgb = mix(diffuseColor.rgb, c, sK_${i}); }`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, sR_${i}.x, sK_${i});`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(sD_${i}, 0.0)).xyz * sK_${i} * ${(o.bump ?? 1).toFixed(3)});`);
}

const models = new Map<string, Promise<THREE.Group | null>>();
export const modelFile = (n: ModelName, l: Level = drawing.level) => `art/models/${n}-${l}.glb`;
/** A model in the detail for this machine, in metres, up `y`, facing `+z` unless its notes say otherwise. Null if it can't be had, so keep what stood there before. Everyone gets the same one: clone it or take its geometry, and don't dispose of it. */
export function model(name: ModelName, level: Level = drawing.level): Promise<THREE.Group | null> {
  const f = modelFile(name, level); let p = models.get(f); if (p) return p; const r = renderer; if (!r) return Promise.resolve(null);
  p = tools().then(({ gltf }) => gltf.loadAsync(f)).then((g) => { if (r !== renderer) return null; dress(g.scene); return g.scene as THREE.Group; }).catch((e) => { console.warn(`No ${name} model`, e); models.delete(f); return null; }); models.set(f, p); return p;
}
/** Gives a model's own materials the haze, shade and light of the rest of the world. */
function dress(g: THREE.Object3D) { const done = new Set<THREE.Material>(); g.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (!m || done.has(m)) return; done.add(m); air(m, 'art'); o.castShadow = o.receiveShadow = true; }); }
/** All of a model as one shape, for drawing many at once with a material of ours. `aK` on each corner is the number its material was given (`k` in its extras), for the shader to tell paint from glass. */
export function whole(g: THREE.Object3D): THREE.BufferGeometry {
  g.updateMatrixWorld(true); const P: number[] = [], N: number[] = [], K: number[] = [], UV: number[] = [], I: number[] = [], v = new THREE.Vector3(), nm = new THREE.Matrix3(), inv = new THREE.Matrix4().copy(g.matrixWorld).invert(), mx = new THREE.Matrix4();
  g.traverse((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh) return; const a = m.geometry.attributes, at = P.length / 3, k = Number((m.material as THREE.Material).userData.k ?? 0); mx.multiplyMatrices(inv, m.matrixWorld); nm.getNormalMatrix(mx);
    for (let i = 0; i < a.position.count; i++) { v.fromBufferAttribute(a.position, i).applyMatrix4(mx); P.push(v.x, v.y, v.z); v.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); K.push(k); UV.push(a.uv?.getX(i) ?? 0, a.uv?.getY(i) ?? 0); }
    const ix = m.geometry.index; for (let i = 0, n = ix ? ix.count : a.position.count; i < n; i++) I.push(at + (ix ? ix.getX(i) : i));
  });
  const out = new THREE.BufferGeometry(); for (const [n, d, s] of [['position', P, 3], ['normal', N, 3], ['aK', K, 1], ['uv', UV, 2]] as const) out.setAttribute(n, new THREE.Float32BufferAttribute(d, s)); out.setIndex(I); return out;
}
