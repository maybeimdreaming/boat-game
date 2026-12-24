// Every place in the list has what the game needs, and a boat can use the ones that are drawn in code.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { PLACES, keyFor, placeInfo } from '../src/places.ts';
import { unpack } from '../src/sim/world.ts';
import { bake, check } from '../tools/kit/place.ts';
import cove from '../tools/places/test-cove.ts';
import { loadWorld, makeSim, runLeg } from './load.ts';

const data = new URL('../public/data/', import.meta.url);
test('the list names files that are there, and only one place shares the old saves', () => {
  for (const p of PLACES) for (const f of [p.map, p.bin, p.city, p.land, p.landSmall]) assert.ok(fs.statSync(new URL(f, data)).size > 500, `${p.id}: ${f}`);
  assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length); assert.equal(keyFor(PLACES[0], 'trip'), 'trip'); assert.notEqual(keyFor(placeInfo('test-cove'), 'trip'), 'trip'); assert.equal(placeInfo('nowhere'), PLACES[0]); assert.ok(PLACES[0].ready);
});
test('no two places overlap in the shared frame', () => {
  const at = PLACES.map((p) => { const m = loadWorld(p.id).meta, [x, y] = m.at ?? [0, 0]; return { id: p.id, x, y, X: (m.w * m.dx) / 2, Y: (m.h * m.dy) / 2 }; });
  for (const a of at) for (const b of at) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= a.X + b.X || Math.abs(a.y - b.y) >= a.Y + b.Y, `${a.id} and ${b.id}`);
});
test('a small place drawn with the kit can be baked, checked and sailed', () => {
  const { world, meta, bin } = bake(cove); assert.deepEqual(check({ world, meta }, cove.start), []); assert.deepEqual(unpack(meta, bin).z, world.z);
  assert.ok(world.shelter(1150, -1150) > world.shelter(-560, 300)); // the swell stays outside
  const sim = makeSim(world, { seed: 5, density: 0.2, tide: 0.25, wind: 6 }); for (const to of ['East Dock', 'Cove Anchorage', 'West Dock']) { const l = runLeg(sim, to, 1800); assert.ok(l.ok, `${to}: ${l.note} ${l.end}`); assert.equal(l.collisions + l.groundings, 0, `${to}: ${l.note}`); }
});
test('every dock in the first place can be used, and its police stations stand by docks', () => {
  const w = loadWorld(PLACES[0].id), docks = w.meta.places.filter((p) => p.mode === 'dock'), police = (w.meta.sights ?? []).filter((s) => s.k === 'police');
  assert.ok(docks.length >= 16, `${docks.length} docks`); assert.ok(police.length >= 6); for (const s of police) assert.ok(docks.some((d) => d.n === s.dock), `${s.dock}`);
  const sim = makeSim(w, { seed: 3 }); for (const d of docks) assert.ok(sim.resolve(d.x, d.y, d.n, 'dock', 60), `${d.n} has no berth`);
});
