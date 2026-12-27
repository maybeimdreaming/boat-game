import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { City } from '../src/render/real/city.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { StreetMap } from '../src/sim/city.ts';
import type { Site } from '../src/sim/city.ts';
import { Shore } from '../src/sim/shore.ts';
import { segDist } from '../src/sim/world.ts';
import { loadWorld } from './load.ts';

const raw = (name: string) => readFileSync(new URL('../public/data/' + name + '.bin', import.meta.url));
const sites = (id: string): Site[] => JSON.parse(gunzipSync(raw(id + '-streets')).toString());

for (const id of ['foghorn', 'empire-harbor', 'flamingo', 'great-leaks']) {
  test(id + ' street fixtures clear the ground, roads and building outlines', () => {
    const w = loadWorld(id), town = unpackCity(gunzipSync(raw(id + '-city')));
    const shore = new Shore(w, town), all = sites(id), map = new StreetMap(all);
    assert.deepEqual(new Set(all.map(s => s.kind)), new Set(['bench', 'pair', 'stop', 'crossing', 'stall', 'car']));
    for (const s of all) {
      const { x, y, radius: r } = s;
      if (s.kind === 'crossing') {
        assert.ok(shore.ground(x, y, s.z).paved);
        continue;
      }
      assert.ok(w.height(x, y) > 0.9);
      assert.equal(shore.inside(x, y, -Infinity), null);
      for (const { p } of shore.near(x, y, r))
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
          assert.ok(segDist(x, y, p[i], p[i+1], p[j], p[j+1]) >= r - 0.001);
      for (const { p, half } of w.meta.roads ?? [])
        for (let i = 2; i < p.length; i += 2)
          assert.ok(segDist(x, y, p[i-2], p[i-1], p[i], p[i+1]) > half + r + 0.6);
      for (const other of map.nearby(x, y, 8)) if (other !== s && other.radius)
        assert.ok(Math.hypot(x - other.x, y - other.y) > r + other.radius);
    }
  });
}

test('street details load only ashore, reuse one batch and vanish on return to water', async t => {
  const city = new City(), id = 'great-leaks', bytes = raw(id + '-streets');
  const { x, y } = sites(id).find(s => s.kind === 'stall')!;
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, './data/great-leaks-streets.bin');
    calls++;
    return new Response(new Uint8Array(bytes));
  });
  city.update(null, x, y);
  assert.equal(calls, 0);
  assert.equal(city.group.children.length, 0);
  for (let i = 0; i < 100 && !city.group.visible; i++) {
    city.update(id, x, y);
    await new Promise(done => setTimeout(done, 10));
  }
  assert.equal(calls, 1);
  assert.ok(city.group.visible);
  const batch = city.group.children[0] as THREE.InstancedMesh;
  assert.ok(batch.count > 0 && batch.count <= 1024);
  const version = batch.instanceMatrix.version;
  city.update(id, x + 1, y);
  assert.equal(batch.instanceMatrix.version, version);
  city.update(id, x + 40, y);
  assert.equal(city.group.children.length, 1);
  assert.equal(city.group.children[0], batch);
  city.update(null, x, y);
  assert.equal(city.group.visible, false);
});
