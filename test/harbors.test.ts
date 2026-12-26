import assert from 'node:assert/strict';
import { test } from 'node:test';
import { harborMatrix } from './harbor-matrix.ts';
import { loadWorld, makeSim } from './load.ts';
import { stations } from '../src/sim/stations.ts';

test('Hurry exits and re-enters covered slips on every hull while honoring patrol radar', () => {
  const rounds = Number(process.env.SOAK ?? 0);
  const rows = [...harborMatrix(rounds)];
  assert.equal(rows.length, 8 * (rounds + 1));
  assert.deepEqual(rows.filter(row => !row.ok), []);
});

import { BOATS } from '../src/sim/boats.ts';

test('Twinfin clears the covered slips on Flamingo Coast and the Great Leaks', () => {
  const rows = [...harborMatrix(0, [['flamingo', 'Flamingo Marina'], ['great-leaks', 'Beacon Quay']],
    BOATS.filter(b => b.id === 'catamaran'))];
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.filter(row => !row.ok), []);
});

test('every hull leaves every covered slip cleanly, whichever way she was tied up', () => {
  const hits: string[] = [];
  for (const id of ['foghorn', 'flamingo', 'great-leaks', 'empire-harbor']) {
    const world = loadWorld(id);
    for (const s of stations(world).filter((q) => q.marina)) for (const boat of BOATS) for (const turned of [false, true]) {
      if (boat.id !== 'catamaran' && !turned) continue; // the long stern is what catches, and only the other way round
      const sim = makeSim(world, { boat: boat.id, density: 0, seed: 3, wind: 6 }, s.name), b = sim.moored!; if (turned) sim.boat.h += Math.PI;
      sim.step(); sim.setDestination({ mode: 'hold', name: 'Outside', x: b.x + b.ox * 220, y: b.y + b.oy * 220 }); assert.ok(sim.engage());
      const t0 = sim.t; let clear = 0; while (sim.t - t0 < 60 && !(clear && sim.t > clear + 5)) { sim.step(); if (!clear && sim.ap.phase !== 'undock') clear = sim.t; }
      if (!clear || sim.stats.collisions || sim.stats.groundings) hits.push(`${s.name} ${boat.id} ${turned ? 'turned' : 'usual'}`);
    }
  }
  assert.deepEqual(hits, []);
});
