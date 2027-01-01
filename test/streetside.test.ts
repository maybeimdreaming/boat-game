// What stands out from the walls and along the streets behind ?look=next: real/trim.ts, real/yards.ts and real/hedges.ts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import { placeInfo } from '../src/places.ts';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { drawnGround } from '../src/render/real/city.ts';
import { bushShape, hedgeShape } from '../src/render/real/hedges.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { MOST, Trims, trimmed } from '../src/render/real/trim.ts';
import { City, chance, unpackStreets } from '../src/sim/city.ts';
import { loadWorld } from './load.ts';

const read = (f: string) => { const b = fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url)); return new Uint8Array(b[0] === 0x1f ? zlib.gunzipSync(b) : b); };
function withEnv(look: string, level: Level, fn: () => void) { const g = globalThis as unknown as Record<string, unknown>, loc = g.location, was = drawing.level; g.location = { search: look }; drawing.level = level; try { fn(); } finally { g.location = loc; drawing.level = was; } }

test('only the next look on Full dresses its streets', () => {
  withEnv('?look=next', 'full', () => assert.equal(trimmed(), true)); withEnv('?look=next', 'balanced', () => assert.equal(trimmed(), false)); withEnv('?look=next', 'light', () => assert.equal(trimmed(), false)); withEnv('', 'full', () => assert.equal(trimmed(), false));
});
test('hedges and bushes are leaves round a heart, and light enough to plant by the hundred', () => {
  for (const [g, most, high] of [[bushShape(54), 120, 1.4], [bushShape(22, 9), 56, 1.4], [hedgeShape(3, 1, 0.8, 180), 372, 1.6]] as const) {
    const p = g.attributes.position, n = p.count / 3; assert.ok(n <= most, `${n} triangles`); assert.equal(g.attributes.aL.count, p.count); assert.ok(Array.from(p.array).every(Number.isFinite)); let top = 0, leaves = 0; for (let i = 0; i < p.count; i++) { top = Math.max(top, p.getY(i)); leaves += g.attributes.aL.getX(i); } assert.ok(top > 0.7 && top < high, `${top} m high`); assert.ok(leaves > p.count * 0.75);
  }
});
for (const [id, spots] of [['empire-harbor', 2], ['flamingo', 2], ['foghorn', 2], ['great-leaks', 2]] as const) test(`${id}: everything stays off the tarmac and within what one picture may hold`, () => withEnv('?look=next', 'full', () => {
  const w = loadWorld(id), info = placeInfo(id), c = unpackCity(read(info.city!)), city = new City(w, unpackStreets(read(info.streets!)), c); let polys = 0; for (let i = 0; i < c.polys.length; i += 2 + 2 * c.polys[i]) polys++; const n = c.n + polys, seeds = { look: new Float32Array(n), base: new Float32Array(n), rise: new Float32Array(n) }, at: [number, number][] = []; let q = 0;
  for (let i = 0; i < n; i++) { let x: number, y: number; if (i < c.n) { x = c.x[i] / c.k; y = c.y[i] / c.k; } else { x = c.polys[q + 2] / c.k; y = c.polys[q + 3] / c.k; q += 2 + 2 * c.polys[q]; } at.push([x, y]); seeds.look[i] = chance(i, 1); seeds.base[i] = Math.max(0.3, drawnGround(w, x, y)); if (i < c.n && c.h[i] < 18 && i % 2) seeds.rise[i] = 2; }
  const t = new Trims(w, city, c, seeds, (x, y) => drawnGround(w, x, y)); let plants = 0;
  for (let s = 0; s < spots; s++) {
    // Somewhere along a street with houses on it.
    let k = 0, X = 0, Y = 0; do { const a = at[Math.floor(chance(s, 7, k) * n)]; [X, Y] = a; k++; } while (k < 400 && (city.kerb(X, Y, 30) > 20 || w.height(X, Y) < 1)); t.update(X, Y, 1e6);
    assert.ok(t.count > 200 && t.count <= MOST, `${t.count} pieces`); const M = t.mesh.instanceMatrix.array; let low = 0;
    for (let i = 0; i < t.count; i++) { const o = i * 16; for (let e = 0; e < 16; e++) assert.ok(Number.isFinite(M[o + e])); const x = M[o + 12], y = -M[o + 14], z = M[o + 13], tall = Math.abs(M[o + 5]) + Math.abs(M[o + 1]) + Math.abs(M[o + 9]); if (z - tall / 2 < drawnGround(w, x, y) + 1.9 && city.kerbs.edge(x, y) < -0.15 && !city.housed(x, y, 1.6)) low++; }
    assert.ok(low <= t.count * 0.002, `${low} of ${t.count} pieces stand in the road`);
    for (const m of t.plants) { const P = m.instanceMatrix.array; for (let i = 0; i < m.count; i++) assert.ok(city.kerbs.edge(P[i * 16 + 12], -P[i * 16 + 14]) > 0.3, 'a plant in the road'); plants += m.count; }
  }
  assert.ok(plants > 20, `${plants} plants`); t.dispose(); t.dispose();
}));
