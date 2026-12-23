// The rest of the game in a place drawn with the kit: power at the docks, the patrols, Ride-Share, and who else is on the water.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { Police } from '../src/sim/police.ts';
import { Rides } from '../src/sim/rides.ts';
import { rng } from '../src/sim/traffic.ts';
import { stationAt, stations } from '../src/sim/stations.ts';

const world = loadWorld('flamingo'), docks = world.meta.places.filter((p) => p.mode === 'dock');
test('every harbour can charge and hold several boats', () => { const s = stations(world); assert.equal(s.length, docks.length); for (const q of s) { assert.ok(q.berths.length >= 3, q.name); for (const b of q.berths) assert.ok(stationAt(world, b.x, b.y), q.name); } });
test('every road bridge that opens is low enough to matter, or tall enough to pass', () => { for (const d of world.meta.drawbridges!) { assert.ok(d.clear > 2 && d.clear < 12, d.n); assert.ok(world.reachable((d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2), d.n); } });
test('patrols and everyone else stay afloat for ten minutes', () => {
  const sim = makeSim(world, { seed: 5, weather: true, hazards: 1 }), law = new Police(); sim.police = law; sim.step(); let worst = 99; const from = law.units.map((u) => [u.x, u.y]);
  for (let i = 0; i < 30 * 600; i++) { sim.step(); if (i % 60) continue; for (const u of law.units) worst = Math.min(worst, world.clearance(u.x, u.y)); for (const v of sim.traffic.list) assert.ok(world.depth(v.x, v.y) > 0.3, `${v.kind} aground at ${v.x.toFixed(0)}, ${v.y.toFixed(0)}`); }
  assert.ok(worst > 8, `${worst} m from the shore`); assert.ok(law.units.filter((u, i) => Math.hypot(u.x - from[i][0], u.y - from[i][1]) > 60).length >= 4, 'they get about');
});
test('Ride-Share finds passengers from the first dock, takes them, and is paid', () => {
  const sim = makeSim(world, { density: 0, seed: 3 }), rides = new Rides(rng(9)); rides.on = true; const until = (want: string, sec: number) => { for (let i = 0; i < sec * 30; i++) { sim.step(); if (rides.step(sim, 1 / 30) === want) return true; } return false; };
  assert.ok(until('offer', 60)); rides.accept(sim); assert.ok(until('paid', 3000), sim.ap.status); assert.equal(sim.stats.collisions, 0); assert.ok(rides.total > 0);
});
