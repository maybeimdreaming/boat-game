// Swimmers, crab pots, races, tows and the rest: put somewhere sensible, seen by the cameras, steered round, and costly to hit.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { DT } from '../src/sim/sim.ts';
import type { Sim } from '../src/sim/sim.ts';
import type { Kind, Vessel } from '../src/sim/traffic.ts';

const world = loadWorld(), place = (n: string) => world.meta.places.find((p) => p.n === n)!, run = (sim: Sim, sec: number, each: () => void = () => {}) => { for (let i = 0; i < sec / DT; i++) { sim.step(); each(); } };
const cruising = (seed = 2, profile: 'Standard' | 'Hurry' = 'Standard') => { const sim = makeSim(world, { density: 0, seed }), p = place('Argyle Pier'); sim.ap.profile = profile; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.ok(sim.engage()); run(sim, 200); assert.ok(sim.speedKn > 19); return sim; };
const drop = (sim: Sim, kind: Kind, ahead: number, side: number, len: number, beam: number, spd = 0, turn = 0): Vessel => { const [x, y, tx, ty] = sim.ap.path!.at(sim.ap.s + ahead), h = Math.atan2(tx, ty) + turn, v: Vessel = { id: 9000 + sim.traffic.list.length, kind, x: x + ty * side, y: y - tx * side, h, spd, vx: Math.sin(h) * spd, vy: Math.cos(h) * spd, len, beam, name: '', seg: 0, dir: 1, wait: 0, cruise: spd, off: 0, seen: false, own: true }; sim.traffic.list.push(v); return v; };
const clean = (sim: Sim, why: string) => assert.equal(sim.stats.collisions + sim.stats.groundings, 0, `${why}: ${JSON.stringify(sim.events.slice(-3))}`);

test('they are put in fitting places, the same ones for the same seed', () => {
  const kinds: Kind[] = ['swimmer', 'pot', 'container', 'dredger', 'tug', 'barge', 'towline', 'jetski', 'mark']; for (const seed of [1, 2, 3]) {
    const a = makeSim(world, { density: 0, seed, hazards: 1 }), b = makeSim(world, { density: 0, seed, hazards: 1 }), all = a.traffic.list; assert.deepEqual(all.map((v) => [v.kind, v.x, v.y]), b.traffic.list.map((v) => [v.kind, v.x, v.y])); for (const k of kinds) assert.ok(all.some((v) => v.kind === k), `${seed}: no ${k}`);
    for (const v of all) { assert.ok(world.depth(v.x, v.y) > 0.8, `${v.kind} ashore`); if (v.kind === 'swimmer') { assert.ok(world.clearance(v.x, v.y) < 90); for (const p of world.meta.places) assert.ok(Math.hypot(p.x - v.x, p.y - v.y) > 330, `swimming at ${p.n}`); } }
  }
});
test('twenty minutes on, nobody has run aground and the tow is still in one piece', () => {
  const sim = makeSim(world, { density: 0, seed: 4, hazards: 1 }), tug = sim.traffic.list.find((v) => v.kind === 'tug')!, barge = sim.traffic.list.find((v) => v.kind === 'barge')!, at = [tug.x, tug.y]; let i = 0;
  run(sim, 1200, () => { if (i++ % 60) return; for (const v of sim.traffic.list) assert.ok(world.depth(v.x, v.y) > 0.3, `${v.kind} aground`); const d = Math.hypot(tug.x - barge.x, tug.y - barge.y); assert.ok(d < 160 && d > 40, `${d}`); }); assert.ok(Math.hypot(tug.x - at[0], tug.y - at[1]) > 150, 'she has got somewhere');
});
test('the self-driving goes round a swimmer, with room to spare', () => { for (const [ahead, side, turn] of [[260, 0, 1.6], [200, 6, 0], [300, -10, 4.7]]) for (const profile of ['Standard', 'Hurry'] as const) { const sim = cruising(2, profile), v = drop(sim, 'swimmer', ahead, side, 1.8, 0.9, 0.8, turn); let least = 1e9; run(sim, 60, () => { v.x += v.vx * DT; v.y += v.vy * DT; least = Math.min(least, sim.separation(v)); }); clean(sim, 'swimmer'); assert.ok(least > 8, `${least} m`); } });
test('it threads a string of crab pots and steers clear of a container', () => { const sim = cruising(); for (let i = -3; i <= 3; i++) drop(sim, 'pot', 200 + i * 12, i * 40, 0.6, 0.6); drop(sim, 'container', 520, 0, 12.2, 2.4, 0, 1.2); run(sim, 90); clean(sim, 'pots'); assert.equal(sim.fouled, 0); });
test('it never goes between a tug and the barge behind it', () => {
  for (const seed of [2, 3]) { const sim = cruising(seed), side = seed === 2 ? 1 : -1, sp = 2.7, mk = (k: Kind, back: number, len: number, beam: number) => drop(sim, k, 420, side * (60 - back), len, beam, sp, side * 1.571); const all = [mk('tug', 0, 26, 9), mk('towline', 65.5, 105, 0.6), mk('barge', 152, 68, 18)]; let least = 1e9; run(sim, 150, () => { for (const v of all) { v.x += v.vx * DT; v.y += v.vy * DT; } least = Math.min(least, sim.separation(all[1])); }); clean(sim, 'tow'); assert.ok(least > 5, `${least} m from the line`); }
});
test('a crab pot fouls the propeller for a while, and hitting a swimmer ends the trip', () => {
  const sim = makeSim(world, { density: 0, seed: 3, wind: 2, tide: 0 }); sim.moored = null; Object.assign(sim.boat, { x: 1500, y: 900, h: 0, vx: 0, vy: 6, r: 0 }); const put = (kind: Kind, len: number, y: number) => sim.traffic.list.push({ id: 1, kind, x: 1500, y, h: 0, spd: 0, vx: 0, vy: 0, len, beam: 0.9, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false, own: true });
  sim.manual.throttle = 0.5; put('pot', 0.9, 925); run(sim, 6); assert.ok(sim.fouled > 0); assert.ok(sim.events.some((e) => e.type === 'fouled')); assert.ok(sim.body.hull > 0.97); const slow = sim.speedKn; sim.traffic.list.length = 0; run(sim, 30); assert.ok(sim.fouled <= 0); assert.ok(sim.speedKn > slow + 2);
  put('swimmer', 1.8, sim.boat.y + 30); run(sim, 8); assert.equal(sim.over?.kind, 'incident'); assert.match(sim.over!.title, /swimmer/);
});
test('nobody swims or races in the dark', () => { const sim = makeSim(world, { density: 0, seed: 5, hazards: 1 }); Object.assign(sim.boat, { x: 0, y: 0 }); const n = (k: Kind) => sim.traffic.list.filter((v) => v.kind === k).length, had = n('swimmer'); sim.eyes.light = 0; run(sim, 5); assert.equal(n('swimmer') + n('jetski'), 0); assert.ok(n('pot') > 0); sim.eyes.light = 1; run(sim, 5); assert.equal(n('swimmer'), had); });
