// Charging stations, the wallet, and what the dock does for nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { crippled, sound } from '../src/sim/damage.ts';
import { FREE_CHARGE, FREE_MEND, PACK, Purse, START_CASH, chargeCost, repairCost, stationAt, stations } from '../src/sim/stations.ts';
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
test('unplugged, the dock gives enough to get going for nothing', () => {
  const { sim, purse } = tied(0, 0.05); purse.auto = false; sim.body = { ...sound(), hull: 0.2, motors: 0.2, steering: 0.2 }; purse.step(sim); run(sim, purse, 900);
  assert.equal(purse.cash, 0); assert.equal(purse.ask, null); assert.ok(sim.charge >= FREE_CHARGE - 0.002 && sim.charge < FREE_CHARGE + 0.02, `${sim.charge}`); assert.ok(sim.body.hull >= FREE_MEND - 0.002 && sim.body.hull < 0.6, `${sim.body.hull}`); assert.ok(!crippled(sim.body));
});
test('running out while charging asks once, stops until answered, and adds one fee for the stop', () => {
  const { sim, purse } = tied(5, 0.2); run(sim, purse, 60); assert.equal(purse.ask?.what, 'charging'); assert.ok(purse.cash > -0.1, `${purse.cash}`); const held = purse.cash, at = sim.charge; run(sim, purse, 5); assert.equal(purse.cash, held); assert.ok(sim.charge - at < 0.01);
  assert.ok(purse.answer(true)); assert.equal(purse.level, 1); run(sim, purse, 400); assert.equal(purse.level, 1, 'one fee a stop'); assert.ok(sim.charge > 0.99); assert.ok(Math.abs(-purse.cash - (purse.power - 5) - 25) < 0.5, `${purse.cash}`);
});
test('in debt every further bill carries a growing fee and makes things harder', () => {
  const p = new Purse(); p.cash = 100; let paid = 0; p.bill(60, 'x', (n) => (paid = n)); assert.deepEqual([paid, p.cash, p.ask], [60, 40, null]); p.bill(100, 'tow', (n) => (paid = n)); assert.ok(p.ask); assert.equal(p.cash, 40); p.answer(true); assert.deepEqual([paid, p.cash, p.level], [125, -85, 1]);
  p.bill(10, 'x', (n) => (paid = n)); assert.deepEqual([paid, p.cash, p.level, p.ask], [45, -130, 2, null]); assert.ok(p.hard > 1.07); p.earn(200); p.bill(100, 'x'); assert.ok(p.ask, 'asks again after getting back into the black'); assert.equal(p.answer(false), false); for (let i = 0; i < 40; i++) { p.cash = -1; p.bill(1, 'x'); } assert.ok(p.hard < 1.5 && p.fee < 150);
  p.reset(); assert.deepEqual([p.level, p.cash, p.hard], [0, START_CASH, 1]);
});
test('paid repairs finish the job for the price quoted', () => {
  const { sim, purse } = tied(5000, 1); sim.body = { ...sound(), hull: 0.6, motors: 0.7 }; const quote = repairCost(sim.body); purse.step(sim); purse.repairing = true; const said = run(sim, purse, 200);
  assert.ok(said.includes('repaired')); assert.equal(repairCost(sim.body), 0); assert.ok(Math.abs(purse.work - quote) <= 2, `${purse.work} vs ${quote}`);
});
test('turning money off makes everything free again', () => { const { sim, purse } = tied(100, 0.5); purse.on = false; sim.body.hull = 0.7; run(sim, purse, 260); assert.equal(purse.cash, 100); assert.equal(sim.charge, 1); assert.equal(sim.body.hull, 1); });
test('saying no ends the game, and the dock stops billing', () => {
  const { sim, purse } = tied(1, 0.2); run(sim, purse, 30); assert.ok(purse.ask); assert.equal(purse.answer(false), false); sim.bankrupt(); assert.equal(sim.over?.kind, 'broke'); run(sim, purse, 30); assert.equal(purse.ask, null); assert.equal(purse.level, 0); purse.reset(); sim.restart(); purse.step(sim); assert.equal(sim.over, null); assert.equal(purse.cash, START_CASH);
});
test('in debt the dock charges slowly for nothing, and only charges on credit when asked', () => {
  const { sim, purse } = tied(-40, 0.1); purse.step(sim); run(sim, purse, 60); assert.equal(purse.cash, -40); assert.equal(purse.level, 0); assert.ok(sim.charge > 0.1 && sim.charge < 0.16, `${sim.charge}`); purse.lend = true; const said = run(sim, purse, 60); assert.deepEqual(said, ['fee']); assert.ok(sim.charge > 0.22); assert.ok(purse.cash < -65);
});
test('moored at a dock with no charging station does not trickle-charge', () => {
  const sim = makeSim(world, { density: 0, seed: 2 }), purse = new Purse();
  // Synthetic berth far from every harbor station.
  sim.startAtBerth({ x: 99999, y: 99999, h: 0, ox: 1, oy: 0, off: 20 });
  sim.charge = 0.15;
  assert.equal(stationAt(world, sim.boat.x, sim.boat.y), null);
  purse.step(sim);
  assert.equal(sim.shore.charge, 0);
  run(sim, purse, 30);
  assert.equal(sim.charge, 0.15);
});
