// Single situations that matter on their own: taking over, sudden obstacles, odd destinations, and staying anchored.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import type { Sim } from '../src/sim/sim.ts';
import type { Kind, Vessel } from '../src/sim/traffic.ts';

const world = loadWorld(), place = (n: string) => world.meta.places.find((p) => p.n === n)!;
const go = (sim: Sim, n: string) => { const p = place(n); sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.ok(sim.engage()); };
const run = (sim: Sim, sec: number, until: () => boolean = () => false) => { for (let i = 0; i < sec * 30 && !until(); i++) sim.step(); };
const spawn = (sim: Sim, kind: Kind, ahead: number, side: number, len: number, beam: number, spd: number, toward: number): Vessel => {
  const [x, y, tx, ty] = sim.ap.path!.at(sim.ap.s + ahead), h = Math.atan2(tx, ty) + toward;
  const v: Vessel = { id: 9000, kind, x: x + ty * side, y: y - tx * side, h, spd, vx: Math.sin(h) * spd, vy: Math.cos(h) * spd, len, beam, name: '', seg: 0, dir: 1, wait: 0, cruise: spd, off: 0, seen: false };
  if (spd) v.goal = [v.x + Math.sin(h) * 5000, v.y + Math.cos(h) * 5000]; sim.traffic.list.push(v); return v;
};
const clean = (sim: Sim) => { assert.equal(sim.stats.collisions, 0, JSON.stringify(sim.events.slice(-3))); assert.equal(sim.stats.groundings, 0); };
const openWater = (sim: Sim) => { go(sim, 'Argyle Pier'); run(sim, 200); assert.ok(sim.speedKn > 19, `${sim.speedKn} kn`); };

test('touching the controls hands over at once and self-driving can resume', () => {
  const sim = makeSim(world, { density: 0, seed: 2 }); openWater(sim);
  sim.manual.rudder = 1; sim.step(); assert.equal(sim.ap.engaged, false); assert.equal(sim.stats.interventions, 1); assert.equal(sim.streak, 0);
  run(sim, 4); sim.manual.rudder = 0; assert.ok(sim.engage(), 'destination is kept'); run(sim, 1500, () => !sim.ap.engaged); assert.ok(sim.moored); clean(sim);
});
test('debris appearing dead ahead is avoided', () => { for (const d of [60, 110, 200]) { const sim = makeSim(world, { density: 0, seed: 2 }); openWater(sim); spawn(sim, 'log', d, 0, 5, 0.8, 0, 1); run(sim, 60); clean(sim); } });
test('a boat stopped across the route is avoided', () => { const sim = makeSim(world, { density: 0, seed: 2 }); openWater(sim); spawn(sim, 'moored', 160, 0, 14, 4, 0, 1.57); run(sim, 60); clean(sim); });
test('head-on and crossing ships are avoided', () => {
  for (const [ahead, side, h] of [[700, 0, Math.PI], [500, 420, -1.57], [500, -420, 1.57]]) { const sim = makeSim(world, { density: 0, seed: 2 }); openWater(sim); const v = spawn(sim, 'ship', ahead, side, 290, 40, 6, h); v.route = undefined; run(sim, 150); clean(sim); }
});
test('any tapped point gives a reachable goal or a clear no', () => {
  const sim = makeSim(world, { density: 0 }); let goals = 0, none = 0;
  for (let x = -10_500; x <= 10_500; x += 1500) for (let y = -9500; y <= 9500; y += 1500) { const g = sim.resolve(x, y); if (!g) { none++; continue; } goals++; assert.ok(world.depth(g.x, g.y) > 1.5, `${g.mode} at ${g.x},${g.y}`); }
  assert.ok(goals > 60 && none > 10, `${goals} goals, ${none} refused`);
});
test('the anchor holds for half an hour in wind and current', () => {
  const sim = makeSim(world, { density: 0, seed: 3, wind: 11, tide: 0.25 }); go(sim, 'Hammock Cove'); run(sim, 1800, () => !sim.ap.engaged); assert.ok(sim.anchor); const a = sim.anchor; run(sim, 1800);
  assert.ok(Math.hypot(sim.boat.x - a.x, sim.boat.y - a.y) < a.horiz + 14, 'dragged'); clean(sim);
});
test('a harbour entrance beside a wall is taken cleanly at every pace', () => {
  for (const [seed, profile] of [[2, 'Hurry'], [6, 'Hurry'], [7, 'Hurry'], [3, 'Standard']] as const) {
    const sim = makeSim(world, { seed }); sim.moored = null; sim.ap.profile = profile; Object.assign(sim.boat, { x: -11_200, y: -6550, h: 1.57, vx: 6, vy: 0 }); go(sim, 'Breaker Harbor'); run(sim, 900, () => !sim.ap.engaged); clean(sim); assert.ok(sim.moored, `${seed} ${profile} ${sim.ap.status}`);
  }
});
