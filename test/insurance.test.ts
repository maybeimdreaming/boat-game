// The insurance everyone pays for in a room: what it costs, when it is taken, and what it covers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DAY, MOST_ACCIDENTS, Policy, premium, share } from '../src/sim/insurance.ts';
import { BOAT_PRICES, Garage } from '../src/sim/upgrades.ts';

const day = (p: Policy, price: number) => { let n = 0; for (let i = 0; i < DAY; i++) if (p.tick(1, price)) n++; return n; };

test('a dearer boat and a worse record cost more, up to a point', () => {
  const by = (['runabout', 'yacht', 'launch', 'catamaran'] as const).map((id) => premium(BOAT_PRICES[id], 0)); assert.deepEqual(by, [10, 24, 33, 46]);
  assert.ok(premium(2400, 1) > premium(2400, 0)); assert.equal(premium(2400, 99), premium(2400, MOST_ACCIDENTS)); assert.ok(premium(2400, 99) < 110);
});
test('a bill comes once a day, and a clean day takes an accident off', () => {
  const p = new Policy(); p.accident(); p.accident(); assert.equal(day(p, 950), 1); assert.equal(p.due, premium(950, 2)); assert.equal(p.accidents, 2, 'not on the day itself');
  p.due = 0; assert.equal(day(p, 950), 1); assert.equal(p.accidents, 1); day(p, 950); day(p, 950); assert.equal(p.accidents, 0);
});
test('changing to a cheap boat just before the bill saves next to nothing', () => {
  const p = new Policy(); for (let i = 0; i < DAY - 60; i++) p.tick(1, 2400); for (let i = 0; i < 60; i++) p.tick(1, 0); assert.ok(p.due >= premium(2400, 0) - 2);
});
test('it pays most of the bill when somebody else is to blame, and nothing otherwise', () => {
  assert.equal(share(400, 'Mo', false), 100); assert.equal(share(400, 'Mo', true), 400); assert.equal(share(400), 400);
});
test('it is saved with the career, starts from old claims, and survives rubbish', () => {
  const g = new Garage(); g.policy.accident(); g.policy.tick(600, 950); g.policy.due = 24; const h = new Garage(g.save()); assert.deepEqual(h.policy.save(), g.policy.save());
  h.reset(); assert.equal(h.policy.accidents, 0); assert.equal(h.policy.due, 0);
  assert.equal(new Garage(JSON.stringify({ v: 1, incidents: { claims: 3 } })).policy.accidents, 3);
  const bad = Policy.load({ accidents: 1e9, t: -5, run: NaN, due: 'x' }); assert.equal(bad.accidents, MOST_ACCIDENTS); assert.equal(bad.t, 0); assert.equal(bad.run, 0); assert.equal(bad.due, 0);
});
