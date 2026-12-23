// Tying up and anchoring by hand, with no self-driving.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { findBerths } from '../src/sim/berths.ts';
import type { Berth } from '../src/sim/berths.ts';
import type { Sim } from '../src/sim/sim.ts';

const world = loadWorld(), docks = world.meta.places.filter((p) => p.mode === 'dock');
const lie = (b: Berth, out: number, along = 0, turn = 0): Sim => { const sim = makeSim(world, { density: 0, seed: 2, wind: 0, tide: 0 }); sim.moored = null; Object.assign(sim.boat, { x: b.x + b.ox * out + b.oy * along, y: b.y + b.oy * out - b.ox * along, h: b.h + turn, vx: 0, vy: 0, r: 0 }); return sim; };
const run = (sim: Sim, sec: number, until: () => boolean = () => false) => { for (let i = 0; i < sec * 30 && !until(); i++) sim.step(); };

test('she can tie up by hand at every harbour, either way round, and then charges', () => {
  for (const p of docks) for (const turn of [0.3, Math.PI - 0.3]) {
    const b = findBerths(world, p.x, p.y, 450, 1)[0], sim = lie(b, 4, 0, turn); sim.charge = 0.5;
    assert.ok(sim.tieSpot(), p.n); assert.ok(sim.tieUp()); run(sim, 30, () => !!sim.moored); assert.ok(sim.moored, p.n); assert.equal(sim.stats.collisions, 0); assert.equal(sim.events.at(-1)!.type, 'arrived');
    run(sim, 20); assert.ok(sim.charge > 0.54, 'plugged in');
  }
});
test('not while moving fast, lying across the berth, too far off, or with somebody in it', () => {
  const b = findBerths(world, docks[0].x, docks[0].y, 450, 1)[0]; const fast = lie(b, 4); fast.boat.vx = 3; assert.equal(fast.tieSpot(), null); assert.equal(lie(b, 4, 0, 1.4).tieSpot(), null); assert.equal(lie(b, 13).tieSpot(), null);
  const taken = lie(b, 5); assert.ok(taken.tieSpot()); taken.traffic.list.push({ id: 9, kind: 'moored', x: b.x, y: b.y, h: b.h, spd: 0, vx: 0, vy: 0, len: 10, beam: 3, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false }); assert.notDeepEqual(taken.tieSpot(), b);
});
test('touching the controls lets the lines go, and once tied up casts her off', () => {
  const sim = lie(findBerths(world, docks[0].x, docks[0].y, 450, 1)[0], 5); sim.tieUp(); run(sim, 1); sim.manual.sway = 1; sim.step(); assert.equal(sim.tying, null); assert.equal(sim.moored, null);
  sim.manual.sway = 0; run(sim, 4); assert.ok(sim.tieUp()); run(sim, 30, () => !!sim.moored); assert.ok(sim.moored); sim.manual.throttle = 0.5; sim.step(); assert.equal(sim.moored, null);
});
test('the anchor goes down by hand and holds, but not in deep water or under way', () => {
  const p = world.meta.places.find((q) => q.n === 'Paradise Cove')!, sim = makeSim(world, { density: 0, seed: 3, wind: 9, tide: 0.25 }), g = sim.resolve(p.x, p.y, p.n, 'anchor')!; sim.moored = null; Object.assign(sim.boat, { x: g.x, y: g.y, vx: 0, vy: 0, r: 0 });
  assert.ok(sim.anchorHere()); const a = { ...sim.anchor! }; run(sim, 900); assert.ok(Math.hypot(sim.boat.x - a.x, sim.boat.y - a.y) < a.horiz + 14); sim.manual.throttle = 0.5; sim.step(); assert.equal(sim.anchor, null);
  sim.manual.throttle = 0; sim.boat.vx = 4; assert.equal(sim.anchorSpot(), null); sim.boat.vx = 0; let deep: [number, number] | null = null; for (let x = -8000; x < 8000 && !deep; x += 200) for (let y = -8000; y < 8000 && !deep; y += 200) if (world.depth(x, y) > 25 && world.clearance(x, y) > 200) deep = [x, y]; [sim.boat.x, sim.boat.y] = deep!; assert.equal(sim.anchorSpot(), null);
});
