// What makes one picture late is a lot of work landing in it all at once. These go by amounts rather than by the clock, so they say the same on any machine:
// how much new shape a picture brings, how big one step of a long job is, and whether anything sends the browser or the graphics card back to do a thing again.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { Chores, chores, whole } from '../src/render/chores.ts';
import type { Work } from '../src/render/chores.ts';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { flavoured } from '../src/render/real/flavour.ts';
import { placeInfo } from '../src/places.ts';
import { City, unpackStreets } from '../src/sim/city.ts';
import { solidsNear } from '../src/sim/contact.ts';
import { ROCK_REACH, rockBook, rockKey } from '../src/sim/rocks.ts';
import { marinaPilings } from '../src/sim/stations.ts';
import { cosine, sine, slant } from '../src/sim/trig.ts';
import { loadWorld, makeSim } from './load.ts';

const job = function* (n: number, log: string[], name: string): Work<string> { for (let i = 0; i < n; i++) { log.push(name); yield; } return name; };
test('long jobs are done a bit at a time, the nearest first, and one that fails does not hold up the rest', () => {
  const c = new Chores(), log: string[] = [], made: string[] = []; c.add(job(3, log, 'far'), (m) => made.push(m), () => 900); c.add(job(2, log, 'near'), (m) => made.push(m), () => 10);
  c.run(0); assert.deepEqual(log, ['near'], 'one step, however little time there is'); for (let i = 0; i < 20 && c.waiting; i++) c.run(0); assert.deepEqual(made, ['near', 'far']);
  const said = console.error; console.error = () => {}; try { c.add((function* (): Work<number> { yield; throw new Error('no'); })(), () => assert.fail('never made')); c.add(job(1, log, 'after'), (m) => made.push(m), () => 5); for (let i = 0; i < 9; i++) c.run(0); } finally { console.error = said; } assert.equal(made.at(-1), 'after'); assert.equal(c.waiting, 0);
  c.add(job(1, log, 'a'), (m) => made.push(m)); c.add(job(1, log, 'b'), (m) => made.push(m)); const n = made.length; c.run(50); assert.equal(made.length, n + 1, 'two things are never handed over in one picture');
});

test('a material worn in several ways keeps one shader for each', () => {
  const seen: THREE.Material[] = [], r = { renderBufferDirect: (_c: unknown, _s: unknown, _g: unknown, m: THREE.Material) => { seen.push(m); }, getRenderTarget: () => null } as unknown as THREE.WebGLRenderer; flavoured(r);
  const m = new THREE.MeshStandardMaterial(), g = new THREE.BoxGeometry(), plain = new THREE.Mesh(g, m), many = new THREE.InstancedMesh(g, m, 2), draw = (o: THREE.Mesh) => r.renderBufferDirect(null as never, null as never, g, m, o, null as never);
  for (let i = 0; i < 3; i++) { draw(plain); draw(many); } assert.equal(new Set(seen.filter((_, i) => i % 2 === 0)).size, 1); assert.equal(new Set(seen.filter((_, i) => i % 2)).size, 1); assert.notEqual(seen[0], seen[1], 'or the graphics library looks the shader up again each time it changes over');
  m.color.set(0xff0000); m.opacity = 0.5; assert.equal((seen[1] as THREE.MeshStandardMaterial).color, m.color); assert.equal(seen[1].opacity, 0.5, 'a change shows at once');
});

test('boats and bridges are made in small steps', async () => {
  const { vesselWork } = await import('../src/render/real/vessels.ts'), g = globalThis as unknown as Record<string, unknown>, was = g.document; g.document = { createElement: canvas, createElementNS: canvas }; drawing.level = 'full';
  try {
    // Work is counted in shapes written, not in time, so a busy computer can't fail it.
    let wrote = 0; const P = THREE.BufferGeometry.prototype, set = P.setAttribute; P.setAttribute = function (this: THREE.BufferGeometry, k: string, a: THREE.BufferAttribute) { wrote++; return set.call(this, k, a); } as typeof set;
    try { for (const [kind, len, beam] of [['ferry', 90, 16], ['ship', 290, 40], ['sailboat', 11, 3.4], ['powerboat', 9, 3], ['moored', 11, 3.4]] as const) {
      whole(vesselWork(kind, len, beam, 1)); const w = vesselWork(kind, len, beam, 1); wrote = 0; let was = 0, most = 0, n = 0; for (;;) { const r = w.next(); most = Math.max(most, wrote - was); was = wrote; n++; if (r.done) break; }
      assert.ok(n >= 8, `${kind}: ${n} steps`); assert.ok(wrote > 0 && most < 0.35 * wrote, `${kind}: one step is ${Math.round((100 * most) / wrote)}% of it`);
    } } finally { P.setAttribute = set; }
  } finally { g.document = was; }
});

test('self-driving finds the same rocks as going through them all', () => {
  for (const place of ['flamingo', 'foghorn']) { const w = loadWorld(place), b = rockBook(w), all = [...solidsNear(w, 0, 0, 40_000), ...marinaPilings(w)]; assert.equal(b.all.length, w.meta.hazards.length + w.meta.navaids.length + marinaPilings(w).length); assert.equal(all.length, b.all.length); let hits = 0;
    for (const [i, q] of all.entries()) { const x = q.x + Math.sin(i) * (q.r + (i % 24)), y = q.y + Math.cos(i) * (q.r + (i % 24)), near = (l: readonly typeof q[]) => l.reduce((m, s) => Math.min(m, Math.hypot(s.x - x, s.y - y) - s.r), ROCK_REACH); const a = near(all); assert.equal(near(b.by.get(rockKey(x, y)) ?? []), a); if (a < ROCK_REACH) hits++; } assert.ok(hits > 10); }
});
test('the quick sine, cosine and slope agree with the real ones', () => { for (let i = -4000; i <= 4000; i++) { const x = i / 1000; assert.ok(Math.abs(sine(x) - Math.sin(x)) < 1e-12 && Math.abs(cosine(x) - Math.cos(x)) < 1e-12); for (const d of [0.5, 14, 60]) assert.ok(Math.abs(slant(i / 10, d) - Math.atan2(i / 10, d)) < 1e-12); } });
test('everything afloat is built alike, whatever it is', () => { const sim = makeSim(loadWorld('flamingo'), { seed: 7, hazards: 1 }), keys = new Set(sim.traffic.list.map((v) => Object.keys(v).join())); assert.ok(sim.traffic.list.length > 60); assert.equal(keys.size, 1); });

// ---- a sail along a city ----
const canvas = () => { const ctx: unknown = new Proxy(() => {}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createImageData' || k === 'getImageData' ? (_x: number, _y: number, w = 4, h = 4) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : ctx), set: () => true, apply: () => ctx }); return { width: 64, height: 64, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} }; };
/** The most new shape that one picture may bring, in bytes, once she is under way: 1.5 MB take a phone a few milliseconds. */
const MOST = 1_500_000;
for (const [level, look] of [['light', ''], ['balanced', '?look=next']] as [Level, string][]) test(`sailing past a city never brings too much new shape in one picture: ${level} ${look}`, async () => {
  const g = globalThis as unknown as Record<string, unknown>, was = [g.document, g.devicePixelRatio, drawing.level as Level, g.location, THREE.PMREMGenerator.prototype.fromScene] as const, clock = performance.now; g.location = { search: look }; g.document = { createElement: canvas, createElementNS: canvas, visibilityState: 'visible', addEventListener() {} }; g.devicePixelRatio = 1; drawing.level = level; THREE.PMREMGenerator.prototype.fromScene = () => new THREE.WebGLCubeRenderTarget(4);
  try {
    let fresh = 0, biggest = ''; const had = new WeakSet<object>(), programs: unknown[] = [], take = (o: THREE.Object3D) => {
      if (!o.visible) return; const m = o as THREE.InstancedMesh; if (m.geometry) for (const a of [...Object.values(m.geometry.attributes), m.geometry.index, m.instanceMatrix, m.instanceColor] as (THREE.BufferAttribute | null | undefined)[]) { const l = a && ((a as unknown as THREE.InterleavedBufferAttribute).data ?? a); if (!l || had.has(l)) continue; had.add(l); fresh += l.array.byteLength; if (l.array.byteLength > 400_000) biggest += ` ${m.name || (m.material as THREE.Material)?.type} ${Math.round(l.array.byteLength / 1000)} kB`; } for (const c of o.children) take(c); };
    let target: THREE.WebGLRenderTarget | null = null; const gl = new Proxy({}, { get: () => () => null }), r = { debug: {}, shadowMap: {}, info: { programs, memory: {} }, domElement: canvas(), coordinateSystem: THREE.WebGLCoordinateSystem, capabilities: { maxTextureSize: 4096, getMaxAnisotropy: () => 4 }, render: (s: THREE.Scene) => take(s), compile() {}, compileAsync: () => Promise.resolve(), getRenderTarget: () => target, getDrawingBufferSize: (v: THREE.Vector2) => v.set(1280, 720), setRenderTarget: (t: typeof target) => { target = t; }, getContext: () => gl, initTexture() {}, setPixelRatio() {}, getPixelRatio: () => 1, setSize() {}, setViewport() {}, setClearColor() {}, clear() {}, getSize: (v: THREE.Vector2) => v.set(640, 360), getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, clearDepth() {}, copyTextureToTexture() {} } as unknown as THREE.WebGLRenderer;
    const { Prep, RealView, unpackCity } = await import('../src/render/real/real.ts'), here = placeInfo('flamingo'), world = loadWorld('flamingo'), sim = makeSim(world, { seed: 7, hazards: 1, weather: true }), unz = (f: string) => { const b = fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url)); return new Uint8Array(b[0] === 0x1f ? zlib.gunzipSync(b) : b); }, city = unpackCity(unz(here.city!)), prep = new Prep(r, 15, true), v = new RealView(r, sim, city, new THREE.Texture(), true, prep, new City(world, unpackStreets(unz(here.streets!)), city)), b = sim.boat;
    v.resize(640, 360); await v.ready(640, 360); const far = world.meta.places.filter((p) => p.mode === 'dock').sort((p, q) => Math.hypot(q.x - b.x, q.y - b.y) - Math.hypot(p.x - b.x, p.y - b.y))[0]; sim.setDestination(sim.resolve(far.x, far.y, far.n, far.mode)); assert.ok(sim.engage());
    let ticks = 0; performance.now = () => (ticks += 0.1); // the same share of every job with each picture, however busy the computer is
    let most = 0, at = 0, what = '', all = 0; for (let i = 0; i < 900; i++) { for (let k = 0; k < 5; k++) sim.step(); sim.events.length = 0; fresh = 0; biggest = ''; v.render({ x: b.x, y: b.y, h: b.h, z: 0, pitch: 0, roll: 0 }, 0, 1 / 30, 5); if (i < 30) continue; all += fresh; if (fresh > most) { most = fresh; at = i; what = biggest; } }
    console.error(`${level}${look}: ${(all / 1e6).toFixed(0)} MB in all, at most ${(most / 1e6).toFixed(2)} MB in picture ${at}${what}`); assert.ok(all > 3e6, 'she came past something new'); assert.ok(most < MOST, `${(most / 1e6).toFixed(1)} MB in one picture:${what}`); v.dispose(); assert.equal(chores.waiting, 0);
  } finally { g.document = was[0]; g.devicePixelRatio = was[1]; drawing.level = was[2]; g.location = was[3]; THREE.PMREMGenerator.prototype.fromScene = was[4]; performance.now = clock; }
});
