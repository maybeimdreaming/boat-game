import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeInfo } from '../src/places.ts';
import { stations } from '../src/sim/stations.ts';
import { loadWorld, makeSim, runLeg } from './load.ts';

const world = loadWorld('great-leaks'),
  info = placeInfo(world.meta.id);
const { places, labels, routes } = world.meta;

test('all five lakes are connected and every destination can be selected', () => {
  assert.ok(info.ready);
  assert.equal(info.name, world.meta.name);
  const sim = makeSim(world, { seed: 5, density: 0 });
  for (const name of ['Lake Verdigris', 'Lake Pippin', 'Lantern Lake', 'Looking Glass Lake', 'Lake Whistle']) {
    const lake = labels.find((q) => q.n === name);
    assert.ok(lake && world.reachable(lake.x, lake.y), name);
  }
  assert.equal(new Set(places.map((p) => p.n)).size, places.length);
  for (const name of [info.start, ...info.favourites])
    assert.ok(
      places.some((p) => p.n === name),
      name,
    );
  for (const p of places) {
    assert.ok(world.reachable(p.x, p.y) || p.mode === 'dock', p.n);
    assert.ok(sim.resolve(p.x, p.y, p.n, p.mode), p.n);
  }
  const ports = stations(world);
  assert.ok(ports.length >= 30);
  for (const port of ports) assert.ok(port.berths.length >= 3, port.name);
});

test('the shipping lanes and the opening spans are navigable', () => {
  for (const r of routes) {
    assert.ok(r.p.length >= 10, r.n);
    for (let i = 0; i < r.p.length; i += 2) assert.ok(world.reachable(r.p[i], r.p[i + 1]), r.n);
  }
  for (const { d } of world.gates) {
    assert.ok(world.reachable((d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2), d.n);
  }
});

test('cast off in Lantern Lake, dock across the ferry run and head through Bell Strait to Lake Verdigris', () => {
  const sim = makeSim(world, { seed: 7, wind: 5, tide: 0.2 });
  for (const to of ['Wick Island', 'Lamplight Market', 'Rivet Works']) {
    const leg = runLeg(sim, to);
    assert.ok(leg.ok, to + ' ' + leg.note + ' ' + leg.end);
    assert.equal(leg.collisions + leg.groundings, 0, to);
  }
});

test('enter the Broken Whistle through the inlet and anchor in its bowl', () => {
  const sim = makeSim(world, { seed: 3, wind: 6, tide: 0.6 }, 'Sandglass');
  const leg = runLeg(sim, 'Whistle Bowl');
  assert.ok(leg.ok, leg.note + ' ' + leg.end);
  assert.equal(leg.collisions + leg.groundings, 0);
  assert.ok(sim.anchor);
});
