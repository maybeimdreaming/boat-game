// How much is drawn on which machine, and what each level may cost. The counts are work asked of the graphics card, taken
// from the real view with a renderer that only counts; how smooth that looks on a given machine still has to be seen there.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { LEVELS, PIXELS, below, drawing, needsTest, pickLevel, readSaved, startLevel } from '../src/render/level.ts';
import type { Level, Machine } from '../src/render/level.ts';
import { City, unpackStreets } from '../src/sim/city.ts';
import type { Land } from '../src/render/real/land.ts';
import { placeInfo } from '../src/places.ts';
import { loadWorld, makeSim } from './load.ts';

const pc: Machine = { gpu: '', touch: false, cores: 8, memory: 8, tex: 16384, ms: 2 }, on = (gpu: string, o: Partial<Machine> = {}) => pickLevel({ ...pc, gpu, ...o });
test('machines with no graphics card, or a weak one, start light', () => {
  for (const g of ['software', 'Google SwiftShader', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
    'ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) HD Graphics 520 (0x00001916) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (Intel, Intel(R) UHD Graphics 600 (0x00003185) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Mesa Intel(R) UHD Graphics 620 (KBL GT2)', 'Intel(R) HD Graphics, or similar']) assert.equal(on(g), 'light', g);
  for (const g of ['Mali-T830', 'Mali-G31', 'Mali-G52 MC2', 'Adreno (TM) 308', 'Adreno (TM) 506', 'Adreno (TM) 610', 'PowerVR Rogue GE8320', 'V3D 4.2 VideoCore', 'Apple A9 GPU']) assert.equal(on(g, { touch: true }), 'light', g);
  assert.equal(on('', { ms: 90 }), 'light'); assert.equal(on('', { memory: 2 }), 'light'); assert.equal(on('', { cores: 2 }), 'light'); assert.equal(on('', { tex: 2048 }), 'light');
});
test('good built-in graphics and phones get the middle, and proper cards keep everything', () => {
  for (const g of ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'AMD Radeon RX Vega 8 Graphics']) assert.equal(on(g), 'balanced', g);
  for (const g of ['Adreno (TM) 740', 'Adreno (TM) 830', 'Adreno (TM) 650', 'Mali-G715', 'Mali-G78', 'Apple GPU', 'Xclipse 940']) assert.equal(on(g, { touch: true }), 'balanced', g);
  for (const g of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Ti Direct3D11 vs_5_0 ps_5_0, D3D11)', 'NVIDIA GeForce RTX 3060 Ti/PCIe/SSE2', 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1060 6GB Direct3D11)', 'NVIDIA GeForce GTX 980, or similar', 'ANGLE (AMD, AMD Radeon RX 6700 XT Direct3D11)', 'ANGLE (AMD, AMD Radeon RX 580 Direct3D11)', 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', 'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11)']) assert.equal(on(g), 'full', g);
});
test('a choice holds, a level found the hard way holds on the same graphics, and nonsense is ignored', () => {
  const rtx = { ...pc, gpu: 'NVIDIA GeForce RTX 3060 Ti' }; assert.equal(startLevel(readSaved(null), rtx), 'full'); assert.equal(startLevel(readSaved('{"choice":"light"}'), rtx), 'light'); assert.equal(startLevel(readSaved('{"choice":"auto","found":"balanced","gpu":"NVIDIA GeForce RTX 3060 Ti"}'), rtx), 'balanced'); assert.equal(startLevel(readSaved('{"choice":"auto","found":"light","gpu":"something else"}'), rtx), 'full');
  for (const s of ['', '{', 'null', '{"choice":"ultra"}', '{"choice":"auto","found":"nope","gpu":"x"}']) assert.deepEqual(readSaved(s), { choice: 'auto' }, s); assert.ok(needsTest(readSaved(null))); assert.ok(!needsTest(readSaved('{"choice":"full"}'))); assert.deepEqual(LEVELS.map(below), [null, 'light', 'balanced']);
});

// ---- what a picture costs ----
THREE.PMREMGenerator.prototype.fromScene = () => new THREE.WebGLCubeRenderTarget(4); // the sky that shiny things mirror: made now and then, not with every picture
const canvas = () => { const ctx: unknown = new Proxy(() => {}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createImageData' || k === 'getImageData' ? (_x: number, _y: number, w = 4, h = 4) => ({ data: new Uint8ClampedArray(w * h * 4 || 1 << 20), width: w, height: h }) : k === Symbol.toPrimitive ? () => 0 : ctx), set: () => true, apply: () => ctx }); return { width: 64, height: 64, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} }; };
interface Cost { tris: number; draws: number; passes: number }
/** A renderer that draws nothing and counts what it is asked for, leaving out what the camera can't see. */
function counter() {
  const cost: Cost = { tris: 0, draws: 0, passes: 0 }, ball = new THREE.Sphere(), cone = new THREE.Frustum(), pv = new THREE.Matrix4(); let target: THREE.WebGLRenderTarget | null = null;
  const render = (scene: THREE.Scene, cam: THREE.Camera) => {
    cost.passes++; cam.updateMatrixWorld(); cone.setFromProjectionMatrix(pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const count = (o: THREE.Object3D) => {
      if (!o.visible) return; const m = o as THREE.Mesh; if (m.geometry && cam.layers.test(o.layers) && !(o instanceof THREE.Points)) {
        if (o instanceof THREE.BatchedMesh) { let any = 0; const info = (o as unknown as { _instanceInfo: { active: boolean }[] })._instanceInfo; for (let i = 0; i < info.length; i++) if (info[i].active && o.getVisibleAt(i)) { const g = o.getGeometryIdAt(i); o.getBoundingSphereAt(g, ball); if (cone.intersectsSphere(ball)) { any++; cost.tris += (o.getGeometryRangeAt(g)!.count ?? 0) / 3; } } if (any) cost.draws++; }
        else if (!o.frustumCulled || cone.intersectsObject(o)) { const g = m.geometry, n = Math.min(g.drawRange.count, g.index?.count ?? g.attributes.position?.count ?? 0) / 3, k = o instanceof THREE.InstancedMesh ? o.count : (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry ? (g as THREE.InstancedBufferGeometry).instanceCount : 1; if (n * k > 0) { cost.tris += n * k; cost.draws++; } }
      } for (const c of o.children) count(c); }; count(scene);
  };
  const gl = new Proxy({}, { get: () => () => null }), r = { debug: {}, shadowMap: {}, info: { programs: [] }, domElement: canvas(), coordinateSystem: THREE.WebGLCoordinateSystem, capabilities: { maxTextureSize: 4096, getMaxAnisotropy: () => 4 }, render, compile() {}, compileAsync: () => Promise.resolve(), getRenderTarget: () => target, getDrawingBufferSize: (v: THREE.Vector2) => v.set(1280, 720), setRenderTarget: (t: typeof target) => { target = t; }, getContext: () => gl, initTexture() {}, setPixelRatio() {}, getPixelRatio: () => 1, setSize() {}, setViewport() {}, setClearColor() {}, clear() {}, getSize: (v: THREE.Vector2) => v.set(640, 360), getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, clearDepth() {}, copyTextureToTexture() {} };
  return { r: r as unknown as THREE.WebGLRenderer, cost };
}
/** Most triangles and draw calls in one picture, shadows and reflections aside, and how many times the scene is drawn. */
const BUDGET: Record<'light' | 'balanced', { tris: number; draws: number; passes: number }> = { light: { tris: 320_000, draws: 180, passes: 1 }, balanced: { tris: 720_000, draws: 320, passes: 18 } };
const SPOTS = { 'the busiest coast': ['flamingo', [[-5550, 900, 5.24], [-5550, 900, 2.09]]], 'the square on Midtown Island': ['empire-harbor', [[1909.75, 3180, 0], [1909.75, 3240, 3.14], [1880, 3213, 1.57]]] } as const;
for (const [name, [place, spots]] of Object.entries(SPOTS)) for (const look of ['', '?look=next', '?look=old']) for (const level of ['light', 'balanced'] as const) test(`a ${level} picture of ${name} stays within its budget ${look}`, async () => {
  const g = globalThis as unknown as Record<string, unknown>, was = [g.document, g.devicePixelRatio, drawing.level as Level, g.location]; g.location = { search: look }; g.document = { createElement: canvas, createElementNS: canvas, visibilityState: 'visible', addEventListener() {} }; g.devicePixelRatio = 1; drawing.level = level;
  try {
    const { Prep, RealView, unpackCity } = await import('../src/render/real/real.ts'), world = loadWorld(place), sim = makeSim(world, { seed: 7 }), here = placeInfo(place), { r, cost } = counter(), raw = fs.readFileSync(new URL(`../public/data/${here.city}`, import.meta.url)), city = unpackCity(new Uint8Array(raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw));
    const prep = new Prep(r, 15, true), v = new RealView(r, sim, city, new THREE.Texture(), true, prep, new City(world, unpackStreets(new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`../public/data/${here.streets}`, import.meta.url))))), city)), b = sim.boat; v.resize(640, 360); await (await import('../src/render/real/otherboats.ts')).unpacker; for (const f of level === 'light' ? ['far'] : ['far', 'near']) v.others?.take(new Uint8Array(fs.readFileSync(new URL(`../public/data/boats-${f}.bin`, import.meta.url)))); const worst: Cost = { tris: 0, draws: 0, passes: 0 };
    for (const [x, y, h] of [...spots, [b.x, b.y, b.h]]) { b.x = x; b.y = y; b.h = h; sim.moored = null; for (let i = 0; i < 6; i++) { cost.tris = cost.draws = cost.passes = 0; v.render({ x, y, h, z: 0, pitch: 0, roll: 0 }, 0, 1 / 60, 1); if (!i) { const land = (v as unknown as { land: Land }).land; land.update(x, y, 5000, 900); land.town!.update(0, x, y, { x, y, h, vx: 0, vy: 0, len: 9, beam: 3, on: false }, true); } } worst.tris = Math.max(worst.tris, cost.tris); worst.draws = Math.max(worst.draws, cost.draws); worst.passes = Math.max(worst.passes, cost.passes); }
    const m = BUDGET[level]; console.error(`${place} ${level}${look}: ${Math.round(worst.tris / 1000)}k triangles, ${worst.draws} draw calls, drawn ${worst.passes} times`); assert.ok(worst.tris > 50_000, 'something is drawn'); for (const k of ['tris', 'draws', 'passes'] as const) assert.ok(worst[k] <= m[k], `${level} ${k}: ${worst[k]} is over ${m[k]}`);
    v.dispose(); assert.equal(v.scene.children.length, 0);
  } finally { [g.document, g.devicePixelRatio] = was; drawing.level = was[2] as Level; g.location = was[3]; }
});
test('each level draws no more pixels than the one above', () => { for (const k of ['start', 'best', 'least', 'ratio'] as const) assert.ok(PIXELS.light[k] <= PIXELS.balanced[k] && PIXELS.balanced[k] <= PIXELS.full[k], k); });
