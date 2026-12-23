// A trip written down and picked up again.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { Police } from '../src/sim/police.ts';
import { read, restore, save } from '../src/sim/save.ts';
import type { Sim } from '../src/sim/sim.ts';

const world = loadWorld(), at = (n: string) => world.meta.places.find((p) => p.n === n)!;
const run = async (sim: Sim, sec: number, until: () => boolean = () => false) => { for (let i = 0; i < sec * 30 && !until(); i++) { sim.step(); if (i % 100 === 0) await null; } };
const again = (sim: Sim, law?: Police): { sim: Sim; law: Police; self: boolean } => { const s = read(JSON.stringify(save(sim, law)), world); assert.ok(s); const next = makeSim(world, { seed: 99 }), l = new Police(); return { sim: next, law: l, self: restore(next, s, l) }; };

test('half way across, she carries on and arrives', async () => {
  const sim = makeSim(world, { seed: 3 }), p = at('Pier 39'); sim.setDestination(sim.resolve(p.x, p.y, p.n, 'dock')); assert.ok(sim.engage()); await run(sim, 900, () => sim.stats.distance > 2500); sim.body.hull = 0.8; sim.body.bow = 0.2;
  const r = again(sim); assert.ok(r.self); assert.equal(r.sim.moored, null); assert.ok(Math.hypot(r.sim.boat.x - sim.boat.x, r.sim.boat.y - sim.boat.y) < 0.02); assert.ok(Math.abs(r.sim.charge - sim.charge) < 1e-3); assert.equal(r.sim.body.hull, 0.8); assert.equal(r.sim.ap.goal!.name, 'Pier 39');
  assert.ok(r.sim.engage()); await run(r.sim, 2400, () => !!r.sim.moored); assert.ok(r.sim.moored, r.sim.ap.status); assert.equal(r.sim.stats.collisions, 0); assert.ok(Math.hypot(r.sim.boat.x - p.x, r.sim.boat.y - p.y) < 520);
});
test('tied up, at anchor, and when the trip was over', async () => {
  const sim = makeSim(world, { seed: 4 }, 'Berkeley Marina'); sim.charge = 0.42; const a = again(sim).sim; assert.ok(a.moored); assert.ok(Math.hypot(a.boat.x - sim.boat.x, a.boat.y - sim.boat.y) < 0.02); assert.equal(a.charge, 0.42); await run(a, 5); assert.ok(a.moored); assert.ok(a.charge > 0.42);
  const p = at('Paradise Cove'), g = sim.resolve(p.x, p.y, p.n, 'anchor')!; sim.moored = null; Object.assign(sim.boat, { x: g.x, y: g.y }); assert.ok(sim.anchorHere()); const b = again(sim).sim; assert.ok(b.anchor); assert.ok(Math.abs(b.anchor.x - sim.anchor!.x) < 0.02); assert.ok(b.home);
  sim.caught(); const c = again(sim).sim; assert.equal(c.over?.kind, 'police'); assert.ok(c.restart()); assert.equal(c.over, null); assert.ok(c.moored); assert.ok(Math.hypot(c.boat.x - at('Berkeley Marina').x, c.boat.y - at('Berkeley Marina').y) < 520, 'back to the dock she left');
});
test('tickets are remembered, and leaving in the middle of a chase does not shake the patrol', async () => {
  const sim = makeSim(world, { seed: 5 }), law = new Police(); law.tickets = 2; law.worst = 9; law.state = 'chase'; const g = sim.resolve(at('Paradise Cove').x, at('Paradise Cove').y, '', 'anchor')!; sim.moored = null; Object.assign(sim.boat, { x: g.x, y: g.y }); const r = again(sim, law); assert.equal(r.law.tickets, 2); assert.equal(r.law.fine, law.fine); r.sim.police = r.law; r.sim.step(); assert.equal(r.law.state, 'chase'); assert.ok(r.law.gap < 450);
});
test('the tide carries on from where it was', async () => { const sim = makeSim(world, { seed: 6, tide: 0.3 }); await run(sim, 300); const r = again(sim).sim; await run(r, 1); assert.ok(Math.abs(r.env().cx - sim.env().cx) < 0.01); });
test('anything missing, damaged or from another map is left alone', () => {
  const good = JSON.stringify(save(makeSim(world))); assert.ok(read(good, world)); for (const bad of [null, '', 'null', '{}', '[]', good.slice(0, 50), good.replace('San Francisco Bay', 'Elsewhere'), good.replace(/"at":\[[^\]]*\]/, '"at":[1e9,0,0]'), good.replace(/"at":\[[^\]]*\]/, '"at":["x",0,0]'), good.replace(/"hull":1/, '"hull":null'), good.replace(/"moored":\[/, '"moored":[7,')]) assert.equal(read(bad, world), null, String(bad).slice(0, 60));
});
