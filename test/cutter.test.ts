// The wrecked cutter: one on every map, where a big ship could really have run aground, solid, and out of everybody's way.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { PLACES, placeInfo } from '../src/places.ts';
import { cutters, lie } from '../src/render/cutter.ts';
import { drawing } from '../src/render/level.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { EARSHOT, LINES, Shipwrecked, offshore, seat } from '../src/sim/shipwrecked.ts';
import { CUTTER, segDist } from '../src/sim/world.ts';
import type { World } from '../src/sim/world.ts';
import { loadWorld, makeSim } from './load.ts';

const maps = PLACES.filter((p) => p.ready).map((p) => p.id), L = CUTTER.length;
const wreck = (w: World) => { const l = (w.meta.sights ?? []).filter((s) => s.k === 'cutter'); assert.equal(l.length, 1, `${w.meta.id} has one`); const s = l[0], c = Math.cos(s.a ?? 0), q = Math.sin(s.a ?? 0); return { s, c, q, on: (d: number, o = 0): [number, number] => [s.x + c * d - q * o, s.y + q * d + c * o] }; };
const gap = (p: number[], step: number, x: number, y: number) => { let m = Infinity; for (let i = 0; i + step + 1 < p.length; i += step) m = Math.min(m, segDist(x, y, p[i], p[i + 1], p[i + step], p[i + step + 1])); return m; };

for (const id of maps) test(`${id}: she lies bow up the beach, stern in the water, clear of everything`, () => {
  const w = loadWorld(id), { s, on } = wreck(w); assert.ok(w.height(...on(L * 0.36)) > 0.5, 'her bow is ashore'); assert.ok(w.depth(...on(-L * 0.46)) > 1.5, 'her stern is in the water'); assert.ok(w.reachable(...on(-L * 0.5 - 60)), 'a boat can come and look');
  for (const p of w.meta.places) assert.ok(Math.hypot(p.x - s.x, p.y - s.y) > 350, `clear of ${p.n}`); for (const r of w.meta.routes) assert.ok(gap(r.p, 2, s.x, s.y) > 200, `clear of the ${r.n}`); for (const r of w.meta.roads ?? []) assert.ok(gap(r.p, 2, s.x, s.y) > 100, `clear of ${r.n}`);
  const b = fs.readFileSync(new URL(`../public/data/${placeInfo(id).city}`, import.meta.url)), c = unpackCity(new Uint8Array(b[0] === 0x1f ? zlib.gunzipSync(b) : b)); for (let i = 0; i < c.n; i++) assert.ok(Math.hypot(c.x[i] / c.k - s.x, c.y[i] / c.k - s.y) > 75, 'no house under her');
  // Her keel rests on the ground or in it, all the way along the flat of it.
  const M = lie(w, s); for (const p of [0.15, 0.3, 0.45, 0.6]) { const k = new THREE.Vector3(0, 0, (p - 0.5) * L).applyMatrix4(M); assert.ok(k.y < w.height(k.x, -k.z) + 0.3 && k.y > w.height(k.x, -k.z) - 5, `keel at ${p}: ${k.y.toFixed(1)} over ground at ${w.height(k.x, -k.z).toFixed(1)}`); }
});
test('running into her is a collision with the wreck', () => {
  const w = loadWorld('great-leaks'), sim = makeSim(w, { seed: 3 }), { s, on } = wreck(w), b = sim.boat; sim.moored = null; [b.x, b.y] = on(-L * 0.5 - 30); b.h = Math.atan2(s.x - b.x, s.y - b.y);
  for (let i = 0; i < 60 * 40 && !sim.events.some((e) => /wreck/.test(e.msg)); i++) { if (Math.hypot(b.vx, b.vy) < 3) { b.vx = Math.sin(b.h) * 3; b.vy = Math.cos(b.h) * 3; } sim.step(); } assert.ok(sim.events.some((e) => /the wreck/.test(e.msg)), sim.events.map((e) => e.msg).join('; '));
});
test('she is cheap to draw, and cheaper on weak machines', () => {
  const g = globalThis as unknown as Record<string, unknown>, was = g.document, level = drawing.level, ctx: unknown = new Proxy(() => {}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : ctx), set: () => true, apply: () => ctx }); g.document = { createElement: () => ({ width: 1, height: 1, getContext: () => ctx }) };
  try {
    const w = loadWorld('great-leaks'), count = (l: typeof drawing.level) => { drawing.level = l; const c = cutters(w, (o) => new THREE.MeshStandardMaterial(o)).children as THREE.Mesh[]; assert.equal(c.length, 3); for (const m of c) for (const v of m.geometry.attributes.position.array) assert.ok(Number.isFinite(v)); return c.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0); };
    const full = count('full'), lite = count('light'); console.error(`cutter: ${full} triangles, ${lite} light`); assert.ok(full < 30_000); assert.ok(lite < 12_000);
  } finally { g.document = was; drawing.level = level; }
});
for (const id of maps) test(`${id}: her builder sits on dry sand beside her, and speaks once each time a boat comes by`, () => {
  const w = loadWorld(id), at = seat(w)!, { s } = wreck(w); assert.ok(at && at.h > 0.6 && at.h < 1.5, 'on the beach'); assert.ok(Math.hypot(at.x - s.x, at.y - s.y) < 70, 'beside her'); assert.ok(w.height(at.x + Math.sin(at.a) * 40, at.y + Math.cos(at.a) * 40) < at.h, 'facing the water');
  // Somewhere a boat can float is well within earshot.
  let near = Infinity; for (let i = -120; i <= 120; i += 6) for (let j = -120; j <= 120; j += 6) if (w.reachable(at.x + i, at.y + j)) near = Math.min(near, Math.hypot(i, j)); assert.ok(near < EARSHOT * 0.6, `${near} m`);
  const o = offshore(w)!; assert.ok(o && w.depth(o.x, o.y) > 2 && Math.hypot(o.x - at.x, o.y - at.y) < EARSHOT, 'the link to him starts afloat, within earshot');
  const him = new Shipwrecked(w), sim = makeSim(w, { seed: 3 }), go = (d: number) => { sim.boat.x = at.x + d; sim.boat.y = at.y; return him.tick(sim).map((t) => t.text); };
  assert.deepEqual(go(900), []); assert.match(go(100)[0], /supposed to be perfect/); assert.deepEqual(go(90), []); assert.deepEqual(go(200), []); assert.deepEqual(go(90), [], 'not again until she has been away'); go(500); assert.equal(go(100)[0], LINES[1][0]);
});
