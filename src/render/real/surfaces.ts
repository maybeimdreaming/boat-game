// Photo-real surfaces: wood, metal, stone, ground. Each is two pictures in public/textures, its colour and its detail, fetched
// the first time something wears it. Until they arrive, and always on Light, a material looks as it did without them.
// tools/textures/make.py makes the pictures; public/textures/SOURCES.txt says where each photograph comes from.
import * as THREE from 'three';
import { drawing, light, thrifty } from '../level.ts';
import { letGo, sole } from '../spare.ts';

/** `m`: metres that one picture covers, across and down. `mean`: its average colour in linear light. `own`: the see-through part says how much of the material's own colour shows. `boards`: planks side by side in it, each running down. */
export interface Made { m: readonly [number, number]; mean: readonly [number, number, number]; own?: true; boards?: number }
export const SURFACES = {
  deck: { m: [1.16, 0.58], mean: [0.229, 0.21, 0.186], boards: 8 }, decking: { m: [1.12, 0.56], mean: [0.227, 0.123, 0.061], boards: 8 },
  rust: { m: [0.6, 0.6], mean: [0.18, 0.07, 0.031] }, hull: { m: [2.4, 2.4], mean: [0.123, 0.11, 0.102] }, paint: { m: [2, 2], mean: [0.696, 0.675, 0.665], own: true },
  zinc: { m: [0.7, 0.7], mean: [0.419, 0.439, 0.454] }, tread: { m: [0.5, 0.5], mean: [0.313, 0.308, 0.297] }, rope: { m: [0.16, 0.0628], mean: [0.43, 0.348, 0.237] },
  brick: { m: [1.25, 1.25], mean: [0.235, 0.125, 0.097] }, darkbrick: { m: [0.75, 0.75], mean: [0.118, 0.113, 0.106] }, sandstone: { m: [0.75, 0.75], mean: [0.31, 0.297, 0.266] }, rubble: { m: [1.1, 1.1], mean: [0.195, 0.187, 0.178] },
  concrete: { m: [1.5, 1.5], mean: [0.308, 0.298, 0.278] }, castwall: { m: [2.4, 2.4], mean: [0.304, 0.276, 0.241] }, boardwall: { m: [1.3, 1.3], mean: [0.269, 0.262, 0.261] }, stucco: { m: [1.2, 1.2], mean: [0.605, 0.595, 0.571], own: true },
  tarmac: { m: [1, 1], mean: [0.081, 0.079, 0.077] }, paving: { m: [0.9, 0.9], mean: [0.262, 0.264, 0.256] }, aggregate: { m: [0.8, 0.8], mean: [0.229, 0.204, 0.167] }, grime: { m: [1.5, 1.5], mean: [0.42, 0.385, 0.33] },
  lawn: { m: [0.8, 0.8], mean: [0.084, 0.123, 0.04] }, meadow: { m: [0.8, 0.8], mean: [0.094, 0.138, 0.03] }, dryturf: { m: [1.3, 1.3], mean: [0.183, 0.163, 0.097] }, moss: { m: [0.6, 0.6], mean: [0.123, 0.128, 0.036] },
  soil: { m: [0.9, 0.9], mean: [0.162, 0.128, 0.096] }, mud: { m: [1.2, 1.2], mean: [0.148, 0.108, 0.077] }, sand: { m: [1.4, 1.4], mean: [0.498, 0.414, 0.294] }, rock: { m: [1.6, 1.6], mean: [0.232, 0.22, 0.198] },
  lichen: { m: [1.4, 1.4], mean: [0.18, 0.167, 0.149] }, forest: { m: [0.9, 0.9], mean: [0.103, 0.061, 0.036] }, gravel: { m: [0.7, 0.7], mean: [0.212, 0.202, 0.187] }, bark: { m: [0.7, 0.7], mean: [0.164, 0.087, 0.055] }, hedge: { m: [0.9, 0.9], mean: [0.06, 0.097, 0.022] },
} satisfies Record<string, Made>;
export type SurfaceName = keyof typeof SURFACES;
/** Plants cut out of their background, four to a picture. See `CARDS`. */
export type PictureName = SurfaceName | 'sprigs';

/** What a shader reads: both pictures, and 0 until they are here, then 1. The same objects serve every material that wears it. */
export interface Sheet { map: THREE.IUniform<THREE.Texture>; detail: THREE.IUniform<THREE.Texture>; have: THREE.IUniform<number>; ready: Promise<boolean> }
const kept = new Map<string, Sheet>();
const dot = (r: number, g: number, b: number) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };
let clear: THREE.Texture | undefined, flat: THREE.Texture | undefined;

/** Which files a level fetches: none on Light, half the size on Balanced. */
export const files = (name: PictureName, level = drawing.level): string[] => (level === 'light' ? [] : [`${name}${level === 'full' ? '' : '-s'}.webp`, `${name}${level === 'full' ? '' : '-s'}-d.jpg`].map((f) => `textures/${f}`));
async function picture(file: string, colour: boolean, wrap: boolean): Promise<THREE.Texture> {
  const got = await fetch(new URL(file, document.baseURI)); if (!got.ok) throw new Error(`${file}: ${got.status}`);
  const t = new THREE.Texture(await createImageBitmap(await got.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(wrap && thrifty(512) < 512 && { resizeWidth: 256, resizeQuality: 'high' as const }) }) as never);
  t.flipY = false; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = drawing.level === 'full' ? 8 : 4; t.needsUpdate = true; return sole(t);
}
/** The pictures of a surface, fetched on the first call. Nothing is fetched on Light, where `have` stays 0. */
export function sheet(name: PictureName): Sheet {
  const key = files(name)[0] ?? name, old = kept.get(key); if (old) return old;
  clear ??= dot(128, 128, 128); flat ??= dot(128, 128, 200);
  const s: Sheet = { map: { value: clear }, detail: { value: flat }, have: { value: 0 }, ready: Promise.resolve(false) }, [a, b] = files(name); kept.set(key, s);
  // One that fails is asked for again by the next material that wants it; until then it looks as it did.
  if (a) s.ready = Promise.all([picture(a, true, name !== 'sprigs'), picture(b, false, name !== 'sprigs')]).then(([m, d]) => { s.map.value = m; s.detail.value = d; s.have.value = 1; return true; }, () => { kept.delete(key); return false; });
  return s;
}
/** Several surfaces in one pair of pictures, a layer each, for ground that mixes them: a shader may only read so many pictures. In `map` the see-through part holds how rough it is, `detail` holds the relief alone. */
export interface Stack { map: THREE.IUniform<THREE.DataArrayTexture>; detail: THREE.IUniform<THREE.DataArrayTexture>; have: THREE.IUniform<number>; ready: Promise<boolean> }
const stacks = new Map<string, Stack>();
const pile = (data: Uint8Array<ArrayBuffer>, n: number, deep: number, colour: boolean) => { const t = new THREE.DataArrayTexture(data, n, n, deep); t.format = colour ? THREE.RGBAFormat : THREE.RGFormat; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; if (n > 1) { t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = drawing.level === 'full' ? 8 : 4; } t.needsUpdate = true; return n > 1 ? sole(t) : t; };
/** One sheet to draw on, used for picture after picture: a phone is slow to take back what a page has finished with. */
let bench: HTMLCanvasElement | null = null, benches = 0;
async function pixels(file: string, n: number): Promise<Uint8ClampedArray> {
  const got = await fetch(new URL(file, document.baseURI)); if (!got.ok) throw new Error(`${file}: ${got.status}`);
  const im = await createImageBitmap(await got.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); const q = (bench ??= document.createElement('canvas')); if (q.width !== n) q.width = q.height = n; const x = q.getContext('2d', { willReadFrequently: true })!; x.globalCompositeOperation = 'copy'; x.drawImage(im, 0, 0, n, n); im.close?.(); return x.getImageData(0, 0, n, n).data;
}
/** The same pictures as `sheet`, stacked in the order given. Unpacked one at a time, so no single frame waits for all of them. */
export function stack(names: readonly SurfaceName[]): Stack {
  const key = `${drawing.level}:${names.join()}`, was = stacks.get(key); if (was) return was;
  const s: Stack = { map: { value: pile(new Uint8Array([128, 128, 128, 230]), 1, 1, true) }, detail: { value: pile(new Uint8Array([128, 128]), 1, 1, false) }, have: { value: 0 }, ready: Promise.resolve(false) }; stacks.set(key, s); if (light()) return s;
  const n = drawing.level === 'full' ? 1024 : thrifty(512), load = async () => {
    const map = new Uint8Array(n * n * 4 * names.length), detail = new Uint8Array(n * n * 2 * names.length);
    for (let l = 0; l < names.length; l++) { const [a, b] = files(names[l]), c = await pixels(a, n), d = await pixels(b, n); for (let i = 0, o = l * n * n * 4, q = l * n * n * 2; i < n * n * 4; i += 4, o += 4, q += 2) { map[o] = c[i]; map[o + 1] = c[i + 1]; map[o + 2] = c[i + 2]; map[o + 3] = d[i + 2]; detail[q] = d[i]; detail[q + 1] = d[i + 1]; } }
    if (stacks.get(key) !== s) return false; s.map.value.dispose(); s.detail.value.dispose(); s.map.value = pile(map, n, names.length, true); s.detail.value = pile(detail, n, names.length, false); s.have.value = 1; return true;
  };
  benches++; s.ready = load().catch(() => { if (stacks.get(key) === s) stacks.delete(key); return false; }).finally(() => { if (--benches) return; letGo(bench as never); bench = null; }); return s;
}
/** Lets go of every picture, when the view that used them closes. */
export function dropSurfaces() { for (const s of kept.values()) if (s.have.value) { s.map.value.dispose(); s.detail.value.dispose(); s.have.value = 0; } kept.clear(); for (const s of stacks.values()) { s.map.value.dispose(); s.detail.value.dispose(); s.have.value = 0; } stacks.clear(); }

export interface Wear {
  /** How it is laid on. `box` (the usual): from the nearest of six sides, in metres of the world, so nothing needs texture coordinates. `ground`: from straight above, cheaper. `uv`: along the shape's own coordinates, for things that move or curve. */
  by?: 'box' | 'ground' | 'uv';
  /** With `uv`: metres for one whole step of the coordinates, across and down. */ metres?: [number, number];
  /** Quarter turn, so that planks run the other way. */ turn?: boolean;
  /** Larger than life by this much. */ size?: number;
  /** 0 to 1: how much the material's own colour (with vertex and instance colours) tints it. Surfaces that take any colour start at 1, the others at 0. */ tint?: number;
  /** Hides the repeat on wide surfaces by laying it twice, moved about. Planks are always moved about, board by board. */ vary?: boolean;
  /** Depth of the relief, 1 as made. */ bump?: number;
  /** 0 to 1: laid over what is there by its see-through part, for `grime`. */ over?: number;
}
type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> };
const f = (n: number) => n.toFixed(4), v2 = (a: readonly number[]) => `vec2(${f(a[0])}, ${f(a[1])})`;

const HEAD = /* glsl */ `
varying vec3 vSfP; varying vec2 vSfU; uniform sampler2D uSfC, uSfD; uniform float uSfK;
float sfRand(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float sfNoise(vec2 p) { vec2 i = floor(p), g = fract(p); g = g * g * (3.0 - 2.0 * g); return mix(mix(sfRand(i), sfRand(i + vec2(1.0, 0.0)), g.x), mix(sfRand(i + vec2(0.0, 1.0)), sfRand(i + 1.0), g.x), g.y); }
`;
/** Reads both pictures at p, a place in pictures, with how fast p changes across the screen given: near a jump the card would guess wrong and draw a line. */
function take(s: Made, o: Wear): string {
  const read = (q: string) => `c = textureGrad(uSfC, ${q}, dx, dy); d = textureGrad(uSfD, ${q}, dx, dy).xyz;`;
  // Every plank is cut to 4 pictures long, starts somewhere of its own, and may be any of those in the picture. A dark line shows where two meet.
  if (s.boards) { const n = f(s.boards); return `void sfTake(vec2 p, vec2 dx, vec2 dy, out vec4 c, out vec3 d) { float b = floor(p.x * ${n}), y = p.y * 0.25 + sfRand(vec2(b, 7.0)), e = floor(y), k = floor(sfRand(vec2(b, e)) * ${n}) / ${n}, end = (0.5 - abs(y - e - 0.5)) * ${f(4 * s.m[1])}, soft = max(length(vec2(dx.y, dy.y)) * ${f(s.m[1])}, 0.001);
    vec2 q = p + vec2(k, sfRand(vec2(e, b))); ${read('q')} float gap = 1.0 - smoothstep(0.0012, 0.0012 + soft, end) + 0.0; c.rgb *= (0.86 + 0.28 * sfRand(vec2(b, e + 11.0))) * (1.0 - 0.85 * gap * min(1.0, 0.0024 / soft)); }`; }
  if (!o.vary) return `void sfTake(vec2 p, vec2 dx, vec2 dy, out vec4 c, out vec3 d) { ${read('p')} }`;
  return `void sfTake(vec2 p, vec2 dx, vec2 dy, out vec4 c, out vec3 d) { float n = sfNoise(p * 0.37) * 8.0, i = floor(n), g = fract(n); vec2 a = sin(vec2(3.0, 7.0) * i), b = sin(vec2(3.0, 7.0) * (i + 1.0));
    vec4 c1 = textureGrad(uSfC, p + a, dx, dy), c2 = textureGrad(uSfC, p + b, dx, dy); float m = smoothstep(0.2, 0.8, g - 0.4 * dot(c1.rgb - c2.rgb, vec3(1.0))); c = mix(c1, c2, m); d = mix(textureGrad(uSfD, p + a, dx, dy).xyz, textureGrad(uSfD, p + b, dx, dy).xyz, m); }`;
}
/** Adds a surface to a built-in material that already went through air() or byWater(). Does nothing on Light. */
export function dress<T extends THREE.Material>(m: T, name: SurfaceName, o: Wear = {}): T {
  if (light()) return m;
  const s: Made = SURFACES[name], pics = sheet(name), by = o.by ?? 'box', big = o.size ?? 1, tint = o.tint ?? (s.own ? 1 : 0), bump = f(o.bump ?? 1), before = m.onBeforeCompile, key = m.customProgramCacheKey(), per = v2([1 / (s.m[0] * big), 1 / (s.m[1] * big)]);
  const at = (x: string) => (o.turn ? `(${x}).yx * ${per}` : `(${x}) * ${per}`), lay = (axes: [string, string]) => (o.turn ? [axes[1], axes[0]] : axes);
  /** One reading: the place `x`, how it changes across and down the screen, and the two directions of the world that the picture lies along. */
  const side = (x: string, right: string, down: string, axes: [string, string]) => { const [A, B] = lay(axes); return `{ vec4 c; vec3 d; sfTake(${at(x)}, ${at(right)}, ${at(down)}, c, d); vec2 l = (d.xy * 2.0 - 1.0) * ${bump}; sfC += c * sfW; sfR += d.z * sfW; sfN += (N * sqrt(max(1.0 - dot(l, l), 0.05)) + ${A} * l.x + ${B} * l.y) * sfW; }`; };
  const from = (s: string, axes: [string, string]) => side(s.replace('P', 'vSfP'), s.replace('P', 'sfX'), s.replace('P', 'sfY'), axes);
  // Down in the picture is down on a wall, and south on the ground.
  const X = 'vec3(1.0, 0.0, 0.0)', Y = 'vec3(0.0, -1.0, 0.0)', Z = 'vec3(0.0, 0.0, 1.0)', body = by === 'uv'
    ? `vec2 sfU = vSfU * ${v2(o.metres ?? [1, 1])}, ux = dFdx(sfU), uy = dFdy(sfU); vec3 q0 = cross(sfY, N), q1 = cross(N, sfX), A = q0 * ux.x + q1 * uy.x, B = q0 * ux.y + q1 * uy.y; float iv = inversesqrt(max(max(dot(A, A), dot(B, B)), 1e-20)) * sign(dot(cross(sfX, sfY), N)); A *= iv; B *= iv; sfW = 1.0; ${side('sfU', 'ux', 'uy', ['A', 'B'])}`
    : by === 'ground' ? `sfW = 1.0; ${from('P.xz', [X, Z])}`
    : `vec3 aw = pow(abs(N), vec3(6.0)); aw /= aw.x + aw.y + aw.z; aw *= step(0.03, aw); aw /= aw.x + aw.y + aw.z; sfW = aw.y; if (sfW > 0.0) ${from('P.xz', [X, Z])} sfW = aw.x; if (sfW > 0.0) ${from('vec2(1.0, -1.0) * P.zy', [Z, Y])} sfW = aw.z; if (sfW > 0.0) ${from('vec2(1.0, -1.0) * P.xy', [X, Y])}`;
  m.onBeforeCompile = (q, r) => {
    before.call(m, q, r); const p = q as unknown as Shader; p.uniforms.uSfC = pics.map; p.uniforms.uSfD = pics.detail; p.uniforms.uSfK = pics.have;
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSfP; varying vec2 vSfU;').replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 sf = vec4(transformed, 1.0);\n#ifdef USE_BATCHING\nsf = batchingMatrix * sf;\n#endif\n#ifdef USE_INSTANCING\nsf = instanceMatrix * sf;\n#endif\nvSfP = (modelMatrix * sf).xyz; vSfU = uv; }');
    const mean = `vec3(${s.mean.map(f).join(', ')})`;
    p.fragmentShader = p.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}${take(s, o)}`).replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 sfX = dFdx(vSfP), sfY = dFdy(vSfP); if (uSfK > 0.0) { vec3 N = inverseTransformDirection(normal, viewMatrix), sfN = vec3(0.0); vec4 sfC = vec4(0.0); float sfR = 0.0, sfW;
  ${body}
  sfC.a = clamp((sfC.a - 0.25) / 0.75, 0.0, 1.0); vec3 own = diffuseColor.rgb; float k = ${o.over === undefined ? '1.0' : `sfC.a * ${f(o.over)}`};
  diffuseColor.rgb = mix(own, ${tint ? `mix(sfC.rgb, ${s.own ? `max(sfC.rgb / ${mean}, 0.8)` : `sfC.rgb / ${mean}`} * own, ${f(tint)}${s.own ? ' * sfC.a' : ''})` : 'sfC.rgb'}, k); roughnessFactor = mix(roughnessFactor, sfR, k);
  normal = normalize(mix(normal, normalize((viewMatrix * vec4(sfN, 0.0)).xyz), k)); } }`)
      // Seen along the ground, a smooth sheet mirrors the sky. Grain, blades and pebbles hide each other instead, so the rougher a surface, the less of that.
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularF90 = mix(1.0, 0.12, uSfK * smoothstep(0.45, 0.85, roughnessFactor) * (1.0 - metalnessFactor));');
  };
  m.customProgramCacheKey = () => `${key}|${name}${JSON.stringify(o)}`; m.needsUpdate = true; return m;
}

/** Where each plant stands on the `sprigs` picture: left, top, width, height, all 0 to 1 from its top left corner. Each grows up from the middle of its bottom edge. A square of about a metre suits grass and flowers, 0.7 the fern, 0.5 the twig. */
export const CARDS = { twig: [0, 0, 0.5, 0.5], fern: [0.5, 0, 0.5, 0.5], grass: [0, 0.5, 0.5, 0.5], flowers: [0.5, 0.5, 0.5, 0.5] } as const;
/** Makes a material draw plants from `sprigs` by the shape's uv, tinted by its own colour. Give it `DoubleSide`. Edges stay sharp close by, and far off nothing thins out. Not drawn before the picture is here, nor on Light. */
export function plant<T extends THREE.Material>(m: T): T {
  if (light()) { m.visible = false; return m; }
  const pics = sheet('sprigs'), before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (q, r) => {
    before.call(m, q, r); const p = q as unknown as Shader; p.uniforms.uSfC = pics.map; p.uniforms.uSfD = pics.detail; p.uniforms.uSfK = pics.have;
    p.vertexShader = p.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSfU;').replace('#include <project_vertex>', '#include <project_vertex>\nvSfU = uv;');
    // The mask blurs as copies get smaller. Raising it by how small they are keeps as much covered, and the slope across a pixel keeps the edge one pixel wide.
    p.fragmentShader = p.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSfU; uniform sampler2D uSfC, uSfD; uniform float uSfK;').replace('#include <map_fragment>', `#include <map_fragment>
{ vec2 px = vSfU * vec2(textureSize(uSfD, 0)), gx = dFdx(px), gy = dFdy(px); float far = max(0.0, 0.5 * log2(max(dot(gx, gx), dot(gy, gy)))), a = texture2D(uSfD, vSfU).z * (1.0 + 0.28 * far) * uSfK; a = (a - 0.5) / max(fwidth(a), 0.02) + 0.5; if (a < 0.5) discard; diffuseColor.rgb *= texture2D(uSfC, vSfU).rgb; }`);
  };
  m.customProgramCacheKey = () => `${key}|sprigs`; m.needsUpdate = true; return m;
}
