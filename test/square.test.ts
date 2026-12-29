// The showpiece square: its buildings fill the footprints that are solid, and no more.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { Block, inset, sides } from '../src/render/real/blockkit.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { blockGeometry, paveMaterial } from '../src/render/real/paving.ts';
import { roadRain } from '../src/render/real/wetstreet.ts';
import { BLOCKS, SQUARE, hasSquare, plots } from '../src/render/real/square.ts';
import { drawnGround } from '../src/render/real/city.ts';
import { City, NAMES, unpackStreets } from '../src/sim/city.ts';
import { loadWorld } from './load.ts';

const open = (f: string) => new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`../public/data/empire-harbor-${f}.bin`, import.meta.url)))), world = loadWorld('empire-harbor'), city = new City(world, unpackStreets(open('streets')), unpackCity(open('city'))), P = plots(world, city);

const g = globalThis as { location?: unknown }, look = <T>(search: string, f: () => T): T => { const was = g.location; g.location = { search }; try { return f(); } finally { g.location = was; } };
test('only Empire Harbor has the square, and ?look=old is as it was', () => { assert.equal(hasSquare(SQUARE.place), true); assert.equal(hasSquare('flamingo'), false); assert.equal(look('?look=old', () => hasSquare(SQUARE.place)), false); });
test('a footprint moved in keeps its shape', () => { const q = inset([[0, 0], [10, 0], [10, 6], [0, 6]], 1); assert.deepEqual(q.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6)), [[1, 1], [9, 1], [9, 5], [1, 5]]); });
test('every building round the square stands on its footprint, with shops on its streets', () => {
  assert.ok(P.length > 40, `${P.length}`); let tris = 0, close = 0, fronts = 0;
  for (const p of P) {
    const b = new Block(); b.add(p); const S = sides(p.foot); for (const f of b.fronts) { assert.ok(f.w > 1 && f.name >= 0 && f.name < NAMES.length && f.z > p.z - 4 && f.z < p.z + 8); assert.ok(S.some((q) => Math.abs((f.x - q.x) * q.nx + (f.y - q.y) * q.ny) < 1e-6 && Math.abs(Math.sin(f.a) - q.nx) + Math.abs(Math.cos(f.a) - q.ny) < 1e-6), `a sign of ${p.id} is not on its wall`); fronts++; } assert.ok(S.some((s) => s.l > 5 && p.open(s)), `${p.id} looks out on nothing`);
    for (const [k, sheet] of [['walls', b.walls], ['parts', b.parts], ['small', b.small]] as const) {
      if (sheet.empty) continue; const g = sheet.make(), a = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index!.array; tris += ix.length / 3; if (Math.hypot(p.foot[0][0] - SQUARE.x, p.foot[0][1] - SQUARE.y) < 130) close += ix.length / 3; let top = 0;
      for (let i = 0; i < a.length; i += 3) { assert.ok(Number.isFinite(a[i] + a[i + 1] + a[i + 2])); top = Math.max(top, a[i + 1]); const out = Math.max(...S.map((s) => (a[i] - s.x) * s.nx + (-a[i + 2] - s.y) * s.ny)); assert.ok(out < (a[i + 1] < p.z + 2.2 ? 0.16 : 1.7), `${k} of ${p.id} sticks out ${out} m at ${a[i + 1] - p.z} m`); }
      if (k === 'walls') assert.ok(top > p.z + p.h, 'as tall as it was');
      // Every face is turned the way its light says.
      for (let i = 0; i < ix.length; i += 3) { const [q, r, s] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], u = [a[r] - a[q], a[r + 1] - a[q + 1], a[r + 2] - a[q + 2]], v = [a[s] - a[q], a[s + 1] - a[q + 1], a[s + 2] - a[q + 2]], c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; assert.ok(c[0] * n[q] + c[1] * n[q + 1] + c[2] * n[q + 2] > -1e-3, `${k} of ${p.id} has a face inside out`); }
    }
  }
  { const low = new Block(true), full = new Block(); for (const p of P) { low.add(p); full.add(p); } const n = (b: Block) => b.small.make().index!.count; assert.ok(n(low) < n(full) * 0.85); assert.equal(low.parts.make().index!.count, full.parts.make().index!.count); }
  assert.ok(fronts > 100, `${fronts} signs`); assert.ok(tris < 1_500_000 && close < 700_000, `${Math.round(tris)} triangles, ${Math.round(close)} of them close by`); console.log(`# ${P.length} buildings, ${Math.round(tris)} triangles, ${Math.round(close)} close by`);
});

test('the raised pavements lie between the streets, right side up, and nothing solid stands on the tarmac', () => {
  const ground = (x: number, y: number) => drawnGround(world, x, y);
  for (const b of BLOCKS) {
    for (let x = b.x0; x <= b.x1; x += 2) for (const y of [b.y0, b.y1]) assert.ok(city.kerb(x, y, 12) < 0.2 && city.kerb(x, y, 12) > (Math.min(x - b.x0, b.x1 - x) < 4 ? -1.7 : -0.2) /* corners are round, and the raised kerb lies over the tarmac there */, `the edge at ${x}, ${y} is ${city.kerb(x, y, 12)} m from the tarmac`);
    const g = blockGeometry(b, ground), a = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index!.array; let area = 0;
    for (let i = 0; i < ix.length; i += 3) { const [q, r, s] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], u = [0, 1, 2].map((k) => a[r + k] - a[q + k]), v = [0, 1, 2].map((k) => a[s + k] - a[q + k]), c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; assert.ok(c[0] * n[q] + c[1] * n[q + 1] + c[2] * n[q + 2] > -1e-3, 'inside out'); if (n[q + 1] > 0.5) area += c[1] / 2; }
    const whole = (b.x1 - b.x0) * (b.y1 - b.y0); assert.ok(area > whole - 12 && area < whole, `${area} m2 of ${whole}`); assert.ok(ix.length / 3 < 6000);
  }
});

test('the raised pavements get wet where the streets do', () => {
  const shader = () => { const s = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; paveMaterial(SQUARE.plaza).onBeforeCompile(s as never, null as never); return s; };
  assert.deepEqual(shader().uniforms.uRoadRain, { value: 0 }); const s = look('?look=next', shader); assert.equal(s.uniforms.uRoadRain, roadRain); for (const bit of ['gWet = smoothstep', 'mix(0.86, 0.48, gWet)', 'totalEmissiveRadiance += STREETLIT']) assert.ok(s.fragmentShader.includes(bit), bit); for (const gone of ['#include <roughnessmap_fragment>', '#include <emissivemap_fragment>']) assert.ok(!s.fragmentShader.includes(gone), gone);
});
