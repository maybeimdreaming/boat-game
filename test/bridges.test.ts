// Drawbridges: solid when down, open to the horn or the clock, never down on anyone, and no trouble to the self-driving.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim, runLeg } from './load.ts';
import { read, restore, save } from '../src/sim/save.ts';
import type { Sim } from '../src/sim/sim.ts';
import { Planner, tolls } from '../src/sim/planner.ts';

const world = loadWorld(), run = (sim: Sim, sec: number, until: () => boolean = () => false) => { for (let i = 0; i < sec * 30 && !until(); i++) sim.step(); };
/** Puts her `m` metres up the channel from a bridge, on the open-water side, pointing at it. */
const facing = (sim: Sim, i: number, m: number, v = 0) => { const b = sim.bridges.list[i], k = world.clearance(b.x + b.nx * 90, b.y + b.ny * 90) > world.clearance(b.x - b.nx * 90, b.y - b.ny * 90) ? 1 : -1, h = Math.atan2(-b.nx * k, -b.ny * k); sim.moored = null; Object.assign(sim.boat, { x: b.x + b.nx * k * m, y: b.y + b.ny * k * m, h: (h + 6.2832) % 6.2832, vx: Math.sin(h) * v, vy: Math.cos(h) * v, r: 0 }); return b; };

test('a shut drawbridge stops the boat, and an open one lets her through', () => {
  const sim = makeSim(world, { density: 0, seed: 3, wind: 3, tide: 0 }), b = facing(sim, 0, 40); sim.manual.throttle = 0.4; run(sim, 30, () => sim.stats.collisions > 0); assert.equal(sim.stats.collisions, 1, 'hit it'); assert.match(sim.events.at(-1)!.msg, /drawbridge/);
  sim.manual.throttle = 0; facing(sim, 0, 60); assert.ok(sim.horn()); run(sim, 90, () => b.state === 'open'); assert.equal(b.state, 'open'); facing(sim, 0, 45); const hits = sim.stats.collisions; sim.manual.throttle = 0.35; run(sim, 40, () => Math.hypot(sim.boat.x - b.x, sim.boat.y - b.y) < 6); assert.ok(Math.hypot(sim.boat.x - b.x, sim.boat.y - b.y) < 6, 'under it'); assert.equal(sim.stats.collisions, hits);
});
test('it never comes down on a boat underneath', () => {
  const sim = makeSim(world, { density: 0, seed: 3, wind: 0, tide: 0 }), b = facing(sim, 1, 0); b.state = 'closing'; b.up = 0.9; sim.bridges.step(sim, 1 / 30); assert.equal(b.state, 'opening'); run(sim, 200); assert.equal(b.state, 'open'); assert.equal(sim.stats.collisions, 0);
});
test('a timetabled bridge opens by itself and does not answer a horn', () => {
  const sim = makeSim(world, { density: 0, seed: 3 }), b = sim.bridges.list.find((q) => q.d.every)!, seen = new Set<string>(); facing(sim, sim.bridges.list.indexOf(b), 200); sim.anchor = { x: sim.boat.x, y: sim.boat.y, horiz: 20, depth: 8 }; sim.horn(); assert.equal(b.asked, false); for (let i = 0; i < b.d.every! * 30; i++) { sim.step(); seen.add(b.state); } assert.deepEqual([...seen].sort(), ['closing', 'open', 'opening', 'shut', 'warning']);
});
test('the self-driving asks, waits, and goes through, in and out, at every pace', () => {
  for (const [seed, profile] of [[1, 'Sloth'], [2, 'Chill'], [3, 'Standard'], [4, 'Hurry']] as const) {
    const sim = makeSim(world, { seed, tide: 0.25 * seed, wind: 5 }, 'South Beach Harbor'); sim.ap.profile = profile; let up = 0; const b = sim.bridges.list[0], was = sim.step.bind(sim); let least = 1; sim.step = () => { was(); up = Math.max(up, b.up); if (Math.abs(b.from(sim.boat.x, sim.boat.y)[0]) < 14 && Math.abs(b.from(sim.boat.x, sim.boat.y)[1]) < b.half) least = Math.min(least, b.up); };
    for (const to of ['China Basin', 'South Beach Harbor']) { up = 0; const l = runLeg(sim, to, 2400); console.log(profile, to, l.ok, l.sec, l.collisions, l.groundings, l.minSep, l.sepKind, l.note, l.end); assert.ok(l.ok, `${profile} ${to}: ${l.note} ${l.end}`); assert.equal(l.collisions + l.groundings, 0, l.note); assert.equal(up, 1, 'it opened'); } assert.ok(least > 0.9, `went under it at ${least}`);
  }
});
test('a saved trip brings the bridge back as it was', () => {
  const sim = makeSim(world, { density: 0, seed: 2 }), b = facing(sim, 0, 80); sim.horn(); run(sim, 45, () => b.up > 0.4); const text = JSON.stringify(save(sim)), next = makeSim(world, { density: 0, seed: 9 }), s = read(text, world)!; restore(next, s); assert.equal(next.bridges.list[0].state, 'opening'); assert.ok(Math.abs(next.bridges.list[0].up - b.up) < 0.01); assert.equal(next.bridges.list[1].state, sim.bridges.list[1].state);
  restore(next, { ...s, bridges: [[9, 9]] as number[][] }); delete (s as { bridges?: unknown }).bridges; restore(next, s);
});
test('the route planner goes round a drawbridge when that costs little', () => {
  const w = 60, h = 60, clear = new Uint8Array(w * h).fill(120), toll = new Uint8Array(w * h); for (let r = 0; r < 40; r++) toll[r * w + 30] = 25; const p = new Planner({ w, h, dx: 10, dy: 10, clear, toll }).plan(-200, 0, 200, 0)!, free = new Planner({ w, h, dx: 10, dy: 10, clear }).plan(-200, 0, 200, 0)!;
  const low = (q: number[]) => { let m = 1e9; for (let i = 1; i < q.length; i += 2) m = Math.min(m, q[i]); return m; }; assert.ok(low(free) > -20); assert.ok(low(p) < -55, `${low(p)}`); assert.ok(tolls(world)!.some((v) => v > 0));
});
