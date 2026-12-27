// What a sunk boat leaves on the water: rafts for whoever was aboard, and debris, all of it only for show.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { Flotsam, MOST, raftsOf, sunkBy } from '../src/sim/flotsam.ts';
import type { Sim } from '../src/sim/sim.ts';
import type { Kind, Vessel } from '../src/sim/traffic.ts';
import { solidsNear } from '../src/sim/contact.ts';
import { Floats } from '../src/render/flotsam.ts';
import * as THREE from 'three';

const world = loadWorld();
const [X, Y] = (() => { for (let x = 0; x < 6000; x += 100) for (let y = -2000; y < 6000; y += 100) if (world.depth(x, y) > 10 && world.clearance(x, y) > 240 && !solidsNear(world, x, y, 260).length) return [x, y]; throw new Error('no open water'); })();
const boat = (kind: Kind, x = X, y = Y, len = 10, beam = 3): Vessel => ({ id: 9000, kind, x, y, h: 1.57, spd: 0, vx: 0, vy: 0, len, beam, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false });
const calm = (at = 200) => { const sim = makeSim(world, { density: 0, seed: 2, wind: 0, tide: 0 }); sim.moored = null; Object.assign(sim.boat, { x: X + at, y: Y, h: 0, vx: 0, vy: 0, r: 0 }); return sim; };
const run = (sim: Sim, s: number) => { for (let i = 0; i < s * 30; i++) sim.step(); };
const sink = (sim: Sim, kind: Kind) => { const v = boat(kind); v.body = { hull: 0, motors: 1, steering: 1, bow: 1, port: 0, starboard: 0, stern: 0, water: 1 }; sim.traffic.list.push(v); sim.step(); return v; };

test('a boat that goes down leaves her crew in a raft clear of her, and debris that comes up over time', () => {
  const sim = calm(), v = sink(sim, 'sailboat'), all = sim.flotsam.list, up = () => all.filter((b) => b.t >= 0).length;
  const raft = all.filter((b) => b.k === 'raft'); assert.equal(raft.length, 1); assert.ok(Math.hypot(raft[0].x - v.x, raft[0].y - v.y) > 4); assert.equal(sunkBy(raft[0]), 0);
  assert.match(sim.events.find((e) => e.type === 'sank')!.msg, /safe in the life raft$/); const early = up(); run(sim, 30); assert.ok(up() > early + 5, `${early} then ${up()}`);
});
test('an empty boat at her mooring leaves no raft', () => { const sim = calm(); sink(sim, 'moored'); assert.ok(sim.flotsam.list.length > 5); assert.ok(sim.flotsam.list.every((b) => b.k !== 'raft')); assert.match(sim.events.find((e) => e.type === 'sank')!.msg, /Nobody was aboard/); });
test('it all goes in the end, but a raft waits until nobody is looking', () => {
  const sim = calm(); sink(sim, 'powerboat'); const all = sim.flotsam.list; run(sim, 330); assert.ok(all.length >= 1 && all.every((b) => b.k === 'raft'), `${all.length} left`);
  sim.boat.x += 900; run(sim, 10); assert.equal(all.length, 0);
});
test('there is never too much of it', () => { const f = new Flotsam(); for (let i = 0; i < 12; i++) f.spill(boat('ferry', X, Y, 40, 11)); assert.equal(f.list.length, MOST); assert.equal(raftsOf('ferry'), 4); });
test('she goes through it unhurt and pushes it out of her way', () => {
  const sim = calm(0); sim.boat.y = Y - 40; sim.boat.vy = 9; sim.flotsam.spill(boat('powerboat')); for (const b of sim.flotsam.list) Object.assign(b, { x: X + 0.4, y: Y, vx: 0, vy: 0, t: 5 });
  for (let i = 0; i < 30 * 10; i++) { sim.boat.vx = 0; sim.boat.vy = 9; sim.boat.r = 0; sim.step(); } assert.equal(sim.stats.collisions, 0); assert.equal(sim.body.hull, 1);
  for (const b of sim.flotsam.list) assert.ok(Math.abs(b.x - sim.boat.x) > sim.spec.beam / 2, `${b.k} ${(b.x - sim.boat.x).toFixed(1)} m off her track`);
});
test('it stays in the water', () => {
  const sim = calm(), f = sim.flotsam; let x = X; while (world.depth(x, Y) > 1.5 && x > X - 60_000) x -= 5; f.spill(boat('ferry', x + 40, Y, 40, 11)); const env = { cx: -1, cy: 0, wx: -8, wy: 0, t: 0, sea: 1 };
  const own = { x: x + 100, y: Y, h: 0, vx: 0, vy: 0 }; for (let i = 0; i < 30 * 100; i++) f.step(world, env, own, 10, 3, false, [], 1 / 30); for (const b of f.list) if (b.t > 1) assert.ok(world.clearance(b.x, b.y) > -2, `${b.k} at ${world.clearance(b.x, b.y)}`);
});
test('drawn as one mesh a sort, small enough for a weak machine, and as nothing when there is none', () => {
  const f = new Floats(() => new THREE.MeshBasicMaterial({ vertexColors: true })), v = new Flotsam(), flat = () => 0; v.spill(boat('ship', X, Y, 290, 40)); for (const b of v.list) b.t = 5;
  f.update(v.list, X, Y, 0, 0, flat); let tri = 0, calls = 0; for (const g of f.group.children as THREE.InstancedMesh[]) if (g.visible) { calls++; tri += (g.count * g.geometry.attributes.position.count) / 3; } assert.ok(calls <= 9 && tri < 90_000, `${calls} calls, ${tri} triangles`);
  f.update([], X, Y, 0, 0, flat); f.update([], X, Y, 0, 0, flat); assert.equal(f.group.visible, false);
});
