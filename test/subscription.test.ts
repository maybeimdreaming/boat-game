// What self-driving costs, and what happens when there isn't the money for it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { DT } from '../src/sim/sim.ts';
import type { Sim } from '../src/sim/sim.ts';
import { Purse, START_CASH } from '../src/sim/stations.ts';
import { DAY, DAY_PRICE, FREE_DAYS, Subscription } from '../src/sim/subscription.ts';

const world = loadWorld(), setup = () => ({ sim: makeSim(world, { density: 0, seed: 2, wind: 4, tide: 0 }), purse: new Purse(), plan: new Subscription() });
const go = (sim: Sim, name: string) => { const p = world.meta.places.find((q) => q.n === name)!; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); return sim.engage(); };

test('the first days are free, then a day is paid for at a time', () => {
  const { sim, purse, plan } = setup(); let paid = 0; for (let t = 0; t < (FREE_DAYS + 2.5) * DAY; t++) if (plan.step(sim, purse, 1) === 'renewed') paid++; assert.equal(paid, 3); assert.equal(purse.cash, START_CASH - 3 * DAY_PRICE); assert.ok(sim.selfDriving);
});
test('it never borrows, never asks to, and comes back by itself with the money', () => {
  const { sim, purse, plan } = setup(); purse.cash = DAY_PRICE - 0.01; plan.left = 1; const said = [1, 2, 3, 4].map(() => plan.step(sim, purse, 1)); assert.deepEqual(said, ['ended', null, null, null]); assert.equal(purse.ask, null); assert.equal(purse.level, 0); assert.equal(purse.cash, DAY_PRICE - 0.01);
  assert.equal(go(sim, 'Argyle Pier'), false); assert.equal(sim.events.at(-1)!.type, 'unpaid'); purse.cash = -40; assert.equal(plan.step(sim, purse, 1), null); assert.equal(sim.selfDriving, false); purse.earn(100); assert.equal(plan.step(sim, purse, 1), 'renewed'); assert.equal(purse.cash, 60 - DAY_PRICE); assert.ok(sim.engage());
});
test('without it she can still be steered, tied up and charged', () => {
  const { sim, purse, plan } = setup(); purse.cash = 0; plan.left = 0; sim.charge = 0.2; const step = (n: number) => { for (let i = 0; i < n; i++) { sim.step(); purse.step(sim); plan.step(sim, purse, DT); } }; step(30); assert.equal(sim.selfDriving, false); purse.ask = null;
  step(30 * 60); assert.ok(sim.charge > 0.2); sim.manual.sway = 1; sim.boat.h += 0; step(60); assert.equal(sim.moored, null); sim.manual.sway = 0; step(90); if (!sim.tieSpot()) { sim.manual.sway = -1; step(150); sim.manual.sway = 0; step(90); } assert.ok(sim.tieUp(), 'ties up by hand'); step(900); assert.ok(sim.moored);
});
test('running out half way across lets her finish the trip first', async () => {
  const { sim, purse, plan } = setup(); purse.cash = 0; plan.left = 60; assert.ok(go(sim, 'Fort Thimble')); const said: string[] = []; for (let i = 0; i < 30 * 1500 && !(sim.moored && said.includes('ended')); i++) { sim.step(); const r = plan.step(sim, purse, DT); if (r) said.push(r); if (i % 100 === 0) await null; }
  assert.deepEqual(said, ['ending', 'ended']); assert.ok(sim.moored); assert.equal(sim.selfDriving, false);
});
test('with money off, or renewal off', () => { const { sim, purse, plan } = setup(); plan.left = 0; purse.on = false; plan.step(sim, purse, 1); assert.ok(sim.selfDriving); purse.on = true; plan.renew = false; assert.equal(plan.step(sim, purse, 1), 'ended'); assert.equal(purse.cash, START_CASH); });
