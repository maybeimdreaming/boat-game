// The showpiece square: its buildings fill the footprints that are solid, and no more.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import { Block, inset, sides } from '../src/render/real/blockkit.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { SQUARE, hasSquare, plots } from '../src/render/real/square.ts';
import { City, unpackStreets } from '../src/sim/city.ts';
import { loadWorld } from './load.ts';

const open = (f: string) => new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`../public/data/empire-harbor-${f}.bin`, import.meta.url)))), world = loadWorld('empire-harbor'), city = new City(world, unpackStreets(open('streets')), unpackCity(open('city'))), P = plots(world, city);

test('without the switch there is no square', () => assert.equal(hasSquare(SQUARE.place), false));
test('a footprint moved in keeps its shape', () => { const q = inset([[0, 0], [10, 0], [10, 6], [0, 6]], 1); assert.deepEqual(q.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6)), [[1, 1], [9, 1], [9, 5], [1, 5]]); });
test('every building round the square stands on its footprint, with shops on its streets', () => {
  assert.ok(P.length > 40, `${P.length}`); let tris = 0, close = 0;
  for (const p of P) {
    const b = new Block(); b.add(p); const S = sides(p.foot); assert.ok(S.some((s) => s.l > 5 && p.open(s)), `${p.id} looks out on nothing`);
    for (const [k, sheet] of [['walls', b.walls], ['parts', b.parts], ['small', b.small]] as const) {
      if (sheet.empty) continue; const g = sheet.make(), a = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index!.array; tris += ix.length / 3; if (Math.hypot(p.foot[0][0] - SQUARE.x, p.foot[0][1] - SQUARE.y) < 130) close += ix.length / 3; let top = 0;
      for (let i = 0; i < a.length; i += 3) { assert.ok(Number.isFinite(a[i] + a[i + 1] + a[i + 2])); top = Math.max(top, a[i + 1]); const out = Math.max(...S.map((s) => (a[i] - s.x) * s.nx + (-a[i + 2] - s.y) * s.ny)); assert.ok(out < (a[i + 1] < p.z + 2.2 ? 0.16 : 1.7), `${k} of ${p.id} sticks out ${out} m at ${a[i + 1] - p.z} m`); }
      if (k === 'walls') assert.ok(top > p.z + p.h, 'as tall as it was');
      // Every face is turned the way its light says.
      for (let i = 0; i < ix.length; i += 3) { const [q, r, s] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], u = [a[r] - a[q], a[r + 1] - a[q + 1], a[r + 2] - a[q + 2]], v = [a[s] - a[q], a[s + 1] - a[q + 1], a[s + 2] - a[q + 2]], c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; assert.ok(c[0] * n[q] + c[1] * n[q + 1] + c[2] * n[q + 2] > -1e-3, `${k} of ${p.id} has a face inside out`); }
    }
  }
  assert.ok(tris < 1_500_000 && close < 700_000, `${Math.round(tris)} triangles, ${Math.round(close)} of them close by`); console.log(`# ${P.length} buildings, ${Math.round(tris)} triangles, ${Math.round(close)} close by`);
});
