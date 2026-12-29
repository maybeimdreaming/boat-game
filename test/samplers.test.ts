// A graphics card need only let a shader look at sixteen pictures at once, and many phones and laptops allow no more. Over
// that, three.js grumbles in the console with every single draw, and if the pixels alone want more, nothing is drawn. So
// every shader the game hands over is read here, on every level and in both looks, its corners and pixels taken together.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { City, unpackStreets } from '../src/sim/city.ts';
import type { Land } from '../src/render/real/land.ts';
import { placeInfo } from '../src/places.ts';
import { samplers } from './glsl.ts';
import { loadWorld, makeSim } from './load.ts';

/** What every graphics card must offer. */
const MOST = 16;

test('the count sees through switches, functions nothing calls, lists and borrowed names', () => {
  const s = `#define N 2\n#define LOOK(u) texture(uM, u)\nuniform sampler2D uA, uB; uniform highp sampler2DShadow uS[ N ]; uniform sampler2D uM, uOff, uDead, uOnly; // uniform sampler2D uC;
#if defined( N ) && N > 1\nuniform sampler3D uV;\n#else\nuniform sampler2D uW;\n#endif
vec4 one(sampler2D uOnly, vec2 u) { return texture(uOnly, u); }\nvec4 dead() { return texture(uDead, vec2(0.0)); }\nvoid main() { o = one(uA, v) + texture(uB, v) + LOOK(v) + texture(uV, vec3(0.0)) + texture(uS[1], v3);\n#ifdef OFF\n o += texture(uOff, v);\n#endif\n }`;
  assert.deepEqual(samplers(s).sort(), ['uA', 'uB', 'uM', 'uS[0]', 'uS[1]', 'uV']);
});

/** A graphics card that draws nothing and keeps every shader it is given. */
function card() {
  const programs: { v?: string; f?: string }[] = [], C: Record<string, number> = { VERTEX_SHADER: 35633, FRAGMENT_SHADER: 35632, MAX_TEXTURE_IMAGE_UNITS: 34930, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 35660, MAX_COMBINED_TEXTURE_IMAGE_UNITS: 35661, MAX_VERTEX_UNIFORM_VECTORS: 36347, MAX_FRAGMENT_UNIFORM_VECTORS: 36349, MAX_VARYING_VECTORS: 36348, MAX_SAMPLES: 36183, MAX_TEXTURE_SIZE: 3379, MAX_CUBE_MAP_TEXTURE_SIZE: 34076, VERSION: 7938, SCISSOR_BOX: 3088, VIEWPORT: 2978, ACTIVE_UNIFORMS: 35718, ACTIVE_ATTRIBUTES: 35721, FRAMEBUFFER_COMPLETE: 36053 };
  const said: Record<number, unknown> = { 34930: 16, 35660: 16, 35661: 32, 3379: 4096, 34076: 4096, 7938: 'WebGL 2.0', 3088: [0, 0, 640, 360], 2978: [0, 0, 640, 360], 36348: 30, 36347: 1024, 36349: 1024, 34024: 4096, 36183: 4, 34047: 8 };
  const has: Record<string, unknown> = {
    getContextAttributes: () => ({ alpha: true, antialias: false }), isContextLost: () => false, getExtension: (n: string) => (/parallel_shader|multisampled|multiview/.test(n) ? null : { MAX_TEXTURE_MAX_ANISOTROPY_EXT: 34047, multiDrawArraysWEBGL() {}, multiDrawElementsWEBGL() {} }), getParameter: (n: number) => said[n] ?? 0, getShaderPrecisionFormat: () => ({ precision: 23 }), checkFramebufferStatus: () => 36053, getError: () => 0,
    createProgram: () => { const p = {}; programs.push(p); return p; }, createShader: (type: number) => ({ type }), shaderSource: (s: { src: string }, src: string) => { s.src = src; }, attachShader: (p: { v?: string; f?: string }, s: { type: number; src: string }) => { p[s.type === C.VERTEX_SHADER ? 'v' : 'f'] = s.src; },
    getProgramParameter: (_: unknown, n: number) => (n === C.ACTIVE_UNIFORMS || n === C.ACTIVE_ATTRIBUTES ? 0 : true), getShaderParameter: () => true, getProgramInfoLog: () => '', getShaderInfoLog: () => '', getSupportedExtensions: () => [], fenceSync: () => ({}), clientWaitSync: () => 37146, getSyncParameter: () => 37145,
  };
  let next = 1; const ctx = new Proxy({} as Record<string, unknown>, { get: (t, k: string) => (k in t ? t[k] : (t[k] = k in has ? has[k] : k in C ? C[k] : /^[A-Z][A-Z0-9_]*$/.test(k) ? 1e6 + next++ : k.startsWith('create') ? () => ({}) : () => null)) });
  const el = { width: 640, height: 360, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => ctx }; ctx.canvas = el;
  const r = new THREE.WebGLRenderer({ canvas: el as unknown as HTMLCanvasElement, context: ctx as unknown as WebGL2RenderingContext, antialias: false }); r.debug.checkShaderErrors = false; return { r, programs };
}
const canvas = () => { const ctx: unknown = new Proxy(() => {}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createImageData' || k === 'getImageData' ? (_x: number, _y: number, w = 4, h = 4) => ({ data: new Uint8ClampedArray(w * h * 4 || 1 << 20), width: w, height: h }) : k === Symbol.toPrimitive ? () => 0 : ctx), set: () => true, apply: () => ctx }); return { width: 64, height: 64, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} }; };

const SPOTS = { flamingo: [[-5550, 900, 5.24]], 'empire-harbor': [[1909.75, 3180, 0]] } as const;
for (const [place, spots] of Object.entries(SPOTS)) for (const look of place === 'flamingo' ? ['?look=next'] : ['', '?look=next']) for (const level of ['light', 'balanced', 'full'] as const) test(`no ${level} material in ${place} looks at more pictures than every card can take ${look}`, async () => {
  const g = globalThis as unknown as Record<string, unknown>, was = [g.document, g.devicePixelRatio, drawing.level as Level, g.location]; g.location = { search: look }; g.document = { createElement: canvas, createElementNS: canvas, visibilityState: 'visible', addEventListener() {} }; g.devicePixelRatio = 1; drawing.level = level;
  try {
    const low = level !== 'full', { Prep, RealView, unpackCity } = await import('../src/render/real/real.ts'), world = loadWorld(place), sim = makeSim(world, { seed: 7 }), here = placeInfo(place), { r, programs } = card(), raw = fs.readFileSync(new URL(`../public/data/${here.city}`, import.meta.url)), city = unpackCity(new Uint8Array(raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw));
    const prep = new Prep(r, 21.5, low), v = new RealView(r, sim, city, new THREE.Texture(), low, prep, new City(world, unpackStreets(new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`../public/data/${here.streets}`, import.meta.url))))), city)), b = sim.boat; v.resize(640, 360);
    for (const [x, y, h] of [...spots, [b.x, b.y, b.h]]) { b.x = x; b.y = y; b.h = h; sim.moored = null; for (let i = 0; i < 3; i++) { v.render({ x, y, h, z: 0, pitch: 0, roll: 0 }, 0, 1 / 60, 1); if (!i) { const land = (v as unknown as { land: Land }).land; land.update(x, y, 5000, 900); land.town!.update(0, x, y, { x, y, h, vx: 0, vy: 0, len: 9, beam: 3, on: false }, true); } } r.compile(v.scene, (v as unknown as { cam: THREE.Camera }).cam); }
    const known = new Map(r.info.programs!.map((p) => [(p as unknown as { program: object }).program, `${p.name} ${p.cacheKey.split(',').filter((k) => /^[a-z]+-/.test(k)).join(' ')}`.trim()]));
    const all = programs.filter((p) => p.v && p.f).map((p) => ({ name: known.get(p) ?? '', looks: [...new Set([...samplers(p.v!), ...samplers(p.f!)])] })).sort((p, q) => q.looks.length - p.looks.length);
    assert.ok(all.length > 20, `only ${all.length} shaders were read`); assert.ok(level === 'light' || all.some((p) => p.looks.includes('uFoamT')), 'the sea is among them');
    console.error(`${place} ${level}${look}: ${all.length} shaders, the hungriest: ${[...new Set(all.map((p) => `${p.looks.length} ${p.name}`))].slice(0, 6).join(', ')}`);
    for (const p of all) assert.ok(p.looks.length <= MOST, `${p.name} looks at ${p.looks.length} pictures, and ${MOST} is the most: ${p.looks.join(' ')}`);
    v.dispose();
  } finally { [g.document, g.devicePixelRatio] = was; drawing.level = was[2] as Level; g.location = was[3]; }
});
