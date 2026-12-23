// The police lockdown: when she is locked, and above all that nothing leaves her that way.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { MARK, words } from '../src/render/lockmark.ts';
import { Deckster } from '../src/sim/deckster.ts';
import { Police } from '../src/sim/police.ts';
import { Rides } from '../src/sim/rides.ts';
import { read, restore, save } from '../src/sim/save.ts';
import type { Sim } from '../src/sim/sim.ts';
import { stations } from '../src/sim/stations.ts';
import { rng } from '../src/sim/traffic.ts';

const world = loadWorld('flamingo'), berth = stations(world).find((s) => s.name === 'Pelican Cut Marina')!.berths[0];
/** Out at sea in open water, stopped. */
const sea = (seed = 3) => { const sim = makeSim(world, { density: 0, seed }), law = (sim.police = new Police()); sim.startAtBerth(berth); sim.moored = null; Object.assign(sim.boat, { x: 7000, y: 3000, h: 1 }); sim.step(); return { sim, law }; };
const run = (sim: Sim, sec: number, until = () => false) => { for (let i = 0; i < sec * 30; i++) { sim.step(); if (until()) return i / 30; } return -1; };
const moves = (sim: Sim) => { const b = sim.boat, x = b.x, y = b.y; sim.manual.throttle = 1; run(sim, 12); sim.manual.throttle = 0; return Math.hypot(b.x - x, b.y - y) > 25; };

test('they creep up in the dark, and are alongside within seconds of being called', () => {
  const { sim, law } = sea(); for (let i = 0; i < 18 * 30; i++) { law.shadow(sim); sim.step(); } assert.equal(law.raid!.phase, 'lurking'); assert.equal(law.holding, false, 'nothing is locked yet'); for (const { v } of law.raid!.posts) { assert.equal(law.lit(v), false, 'lights out'); const d = Math.hypot(v.x - sim.boat.x, v.y - sim.boat.y); assert.ok(d > 200 && d < 420, `${d}`); }
  law.surround(sim); assert.ok(law.holding); for (const { v } of law.raid!.posts) assert.ok(law.lit(v)); const t = run(sim, 60, () => law.raid?.phase === 'aboard'); assert.ok(t > 5 && t < 20, `${t} s`); assert.ok(run(sim, 20, () => !law.holding) > 0); assert.equal(sim.stats.collisions, 0); assert.ok(moves(sim));
});
test('if he thinks better of it, so do they', () => { const { sim, law } = sea(); for (let i = 0; i < 90; i++) { law.shadow(sim); sim.step(); } assert.ok(law.raid); const t = run(sim, 100, () => !law.raid); assert.ok(t > 0, 'they go'); assert.equal(law.holding, false); });
test('locked: no throttle, no self-driving, no lines and no anchor', () => { const { sim, law } = sea(), b = sim.boat, x = b.x, y = b.y; law.surround(sim); assert.ok(law.holding); sim.manual.throttle = 1; sim.manual.rudder = 1; run(sim, 6); assert.ok(law.holding && Math.hypot(b.x - x, b.y - y) < 12); sim.setDestination(sim.resolve(berth.x, berth.y, 'Home', 'dock')); assert.equal(sim.engage(), false); assert.equal(sim.tieSpot(), null); assert.equal(sim.anchorSpot(), null); });
test('switching the patrol off, starting again, a tow and a reload all unlock her there and then', () => {
  for (const how of ['cheat', 'restart', 'reload', 'clear']) { let { sim, law } = sea(); law.surround(sim); run(sim, 4); assert.ok(law.holding, how);
    if (how === 'cheat') { law.clear(); sim.police = null; } else if (how === 'restart') sim.restart(); else if (how === 'clear') law.clear(); else { const s = read(JSON.stringify(save(sim, law)), world)!, n = sea(9); restore(n.sim, s, n.law); ({ sim, law } = n); }
    sim.step(); assert.equal(law.holding, false, how); if (sim.moored) sim.castOff(); assert.ok(how === 'restart' || moves(sim), `${how}: she answers the helm`); }
});
test('even when they cannot reach her, or she sinks, it ends', () => {
  const { sim, law } = sea(); law.surround(sim); for (const p of law.raid!.posts) p.r = 5000; assert.ok(run(sim, 70, () => !law.holding) > 0, 'nobody is held for ever'); assert.ok(moves(sim)); const n = sea(5); n.law.surround(n.sim); run(n.sim, 2); n.sim.over = { kind: 'sunk', title: '', detail: '', t: n.sim.t }; n.sim.step(); assert.equal(n.law.holding, false);
});
test('with the patrol switched off in the middle of it, he goes home like any other time', async () => {
  const { sim, law } = sea(), rides = new Rides(rng(3)), guest = (rides.guest = new Deckster(rng(4), null, '3')); sim.startAtBerth(berth); rides.on = true; let r: string | null = null; const go = async (sec: number, want: string) => { for (let i = 0; i < sec * 30; i++) { sim.step(); r = rides.step(sim, 1 / 30); if (r === want) return true; if (i % 200 === 0) await null; } return false; };
  assert.ok(await go(60, 'offer')); rides.accept(sim); assert.ok(await go(4500, 'bust')); assert.ok(law.holding); await go(3, ''); law.clear(); sim.police = null; rides.step(sim, 1 / 30); assert.equal(rides.ride?.odd?.stage, 'back'); await go(20, 'paid'); assert.ok(sim.ap.engaged, 'she sets off for home'); assert.equal(guest.caught, false);
});
test('the sign says what is going on, in shapes the page and the boat can both draw', () => { assert.deepEqual(words(false, 243), ['Police emergency lockdown', 'Controls locked. Patrol boats 240 m away']); assert.match(words(true, 14)[1], /alongside/); for (const d of Object.values(MARK)) assert.match(d, /^M[\d.\s\-a-zA-Z]+$/); });
