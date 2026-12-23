// Charging stations, the wallet, and what the dock does for nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { crippled, sound } from '../src/sim/damage.ts';
import { FREE_CHARGE, FREE_MEND, PACK, Purse, chargeCost, repairCost, stationAt, stations } from '../src/sim/stations.ts';
import type { Sim } from '../src/sim/sim.ts';

const world = loadWorld(), docks = world.meta.places.filter((p) => p.mode === 'dock');
const tied = (cash: number, charge: number): { sim: Sim; purse: Purse } => { const sim = makeSim(world, { density: 0, seed: 2 }), purse = new Purse(); purse.cash = cash; sim.startAtBerth(stations(world)[0].berths[0]); sim.charge = charge; return { sim, purse }; };
const run = (sim: Sim, purse: Purse, sec: number) => { const said: string[] = []; for (let i = 0; i < sec * 30; i++) { sim.step(); const r = purse.step(sim); if (r) said.push(r); } return said; };

test('every harbour has a station with berths, and power reaches a boat tied up there', () => {
  const s = stations(world); assert.equal(s.length, docks.length); for (const q of s) { assert.ok(q.berths.length, q.name); assert.ok(q.price > 0.3 && q.price < 0.8, `${q.name} ${q.price}`); for (const b of q.berths) assert.ok(stationAt(world, b.x, b.y), q.name); }
});
test('a charge costs what the meter says and stops at the limit', () => {
  const { sim, purse } = tied(500, 0.5), price = stationAt(world, sim.boat.x, sim.boat.y)!.price; purse.limit = 0.8; const said = run(sim, purse, 200);
  assert.ok(Math.abs(sim.charge - 0.8) < 0.002, `${sim.charge}`); assert.ok(Math.abs(500 - purse.cash - 0.3 * PACK * price) < 0.5, `${purse.cash}`); assert.ok(Math.abs(purse.power - chargeCost(0.5, 0.8, price)) < 0.5); assert.deepEqual(said, ['charged']);
});
test('with no money the dock still gives enough to get going, and the wallet never goes below zero', () => {
  const { sim, purse } = tied(3, 0.05); sim.body = { ...sound(), hull: 0.2, motors: 0.2, steering: 0.2 }; purse.repairing = true; run(sim, purse, 900);
  assert.equal(purse.cash, 0); assert.ok(sim.charge >= FREE_CHARGE - 0.002 && sim.charge < FREE_CHARGE + 0.02, `${sim.charge}`); assert.ok(sim.body.hull >= FREE_MEND - 0.002 && sim.body.hull < 0.6, `${sim.body.hull}`); assert.ok(!crippled(sim.body));
});
test('paid repairs finish the job for the price quoted', () => {
  const { sim, purse } = tied(5000, 1); sim.body = { ...sound(), hull: 0.6, motors: 0.7 }; const quote = repairCost(sim.body); purse.step(sim); purse.repairing = true; const said = run(sim, purse, 200);
  assert.ok(said.includes('repaired')); assert.equal(repairCost(sim.body), 0); assert.ok(Math.abs(purse.work - quote) <= 2, `${purse.work} vs ${quote}`);
});
test('turning money off makes everything free again', () => { const { sim, purse } = tied(100, 0.5); purse.on = false; sim.body.hull = 0.7; run(sim, purse, 260); assert.equal(purse.cash, 100); assert.equal(sim.charge, 1); assert.equal(sim.body.hull, 1); });
