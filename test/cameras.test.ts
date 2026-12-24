// What the self-driving can see, and that it knows about nothing else.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { CAMERAS, Eyes } from '../src/sim/cameras.ts';
import type { Kind, Vessel } from '../src/sim/traffic.ts';
import { wrap } from '../src/sim/world.ts';

const world = loadWorld(), DIM: Partial<Record<Kind, [number, number]>> = { log: [5, 0.8], kayak: [4.5, 0.8], powerboat: [9, 3], sailboat: [11, 3.4], ship: [290, 40], ferry: [40, 11] };
/** Open water with a clear mile all round. */
const O = (() => { for (let x = -9000; x < 9000; x += 200) for (let y = -9000; y < 9000; y += 200) { let ok = world.clearance(x, y) > 200; for (let a = 0; a < 6.28 && ok; a += 0.2) for (let s = 100; s <= 1500 && ok; s += 100) ok = world.depth(x + Math.sin(a) * s, y + Math.cos(a) * s) > 1; if (ok) return { x, y, h: 0.7 }; } throw new Error('no open water'); })();
const put = (kind: Kind, d: number, bearing: number, id = 1, h = 0, spd = 0): Vessel => { const a = O.h + bearing; return { id, kind, x: O.x + Math.sin(a) * d, y: O.y + Math.cos(a) * d, h, spd, vx: Math.sin(h) * spd, vy: Math.cos(h) * spd, len: DIM[kind]![0], beam: DIM[kind]![1], name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false }; };
const look = (list: Vessel[], light = 1, e = new Eyes()) => { e.light = light; for (let i = 0; i < 20; i++) e.step(world, O, list, 1 / 30); return e; };

test('the cameras between them look every way round', () => { for (let a = -Math.PI; a < Math.PI; a += 0.02) assert.ok(CAMERAS.some((c) => Math.abs(wrap(a - c.a)) < c.fov / 2), `${a.toFixed(2)}`); });
test('big things are seen from further off, and small ones only ahead or close by', () => {
  const far = (kind: Kind, b: number, light = 1) => { let d = 20; while (d < 6000 && look([put(kind, d + 10, b)], light).sees(1)) d += 10; return d; };
  assert.ok(far('ship', 0) > 3000); assert.ok(far('sailboat', 0) > 1500); assert.ok(far('log', 0) > 300 && far('log', 0) < 700, `log ${far('log', 0)}`); assert.ok(far('log', Math.PI / 2) < far('log', 0) / 2); assert.ok(far('powerboat', Math.PI) > 400);
  assert.ok(far('log', 0, 0) < far('log', 0) / 2, 'an unlit log is hard to see at night'); assert.ok(far('log', 0, 0) > 110, `but still in time to stop: ${far('log', 0, 0)}`); assert.equal(far('powerboat', 0, 0), far('powerboat', 0), 'boats carry lights');
});
test('nothing is seen through a hill or a ship', () => {
  const ship = put('ship', 600, 0, 2, O.h + Math.PI / 2), kayak = put('kayak', 760, 0, 1); assert.ok(look([put('sailboat', 760, 0)]).sees(1)); const e = look([ship, kayak]); assert.ok(e.sees(2)); assert.ok(!e.sees(1));
  let hidden = 0; const eye = { x: 0, y: 0, h: 0 }; for (let x = -9000; x < 9000 && hidden < 5; x += 300) for (let y = -9000; y < 9000 && hidden < 5; y += 300) { if (world.depth(x, y) < 3) continue; for (let a = 0; a < 6; a += 1) { const tx = x + Math.sin(a) * 1300, ty = y + Math.cos(a) * 1300; if (world.depth(tx, ty) < 3) continue; let top = -99; for (let s = 100; s < 1200; s += 20) top = Math.max(top, world.height(x + Math.sin(a) * s, y + Math.cos(a) * s)); if (top < 40) continue; const q = new Eyes(), v = { ...put('sailboat', 1, 0), x: tx, y: ty }; for (let i = 0; i < 20; i++) q.step(world, { ...eye, x, y, h: a }, [v], 1 / 30); assert.ok(!q.sees(1), 'behind a hill'); hidden++; } } assert.ok(hidden >= 5);
});
test('something that goes out of sight is remembered for a little while, moving as it was', () => {
  const v = put('powerboat', 300, 0.2, 1, 1, 6), e = look([v]); assert.ok(e.sees(1)); const x = e.list[0].x; for (let i = 0; i < 30 * 5; i++) e.step(world, O, [], 1 / 30); assert.ok(!e.sees(1)); assert.equal(e.list.length, 1); assert.ok(Math.abs(e.list[0].x - x - v.vx * 5) < 3); for (let i = 0; i < 30 * 10; i++) e.step(world, O, [], 1 / 30); assert.equal(e.list.length, 0);
});
test('the driver goes round what it sees, and has no other way of knowing', async () => {
  // The same trip twice, with a moored boat on the route: once with the cameras working and once with them covered.
  const trip = async (blind: boolean) => { const sim = makeSim(world, { density: 0, seed: 4, wind: 3, tide: 0 }), p = world.meta.places.find((q) => q.n === 'Argyle Pier')!; sim.harm = 0; sim.setDestination(sim.resolve(p.x, p.y, p.n, 'dock')); assert.ok(sim.engage()); for (let i = 0; i < 30 * 200 && !(sim.ap.phase === 'cruise' && sim.ap.path && sim.stats.distance > 600); i++) { sim.step(); if (i % 60 === 0) await null; }
    const [x, y] = sim.ap.path!.at(sim.ap.s + 420); sim.traffic.list.push({ ...put('sailboat', 1, 0), kind: 'moored', x, y }); if (blind) sim.eyes.step = () => {}; for (let i = 0; i < 30 * 90; i++) sim.step(); return sim.stats; };
  const sees = await trip(false), blind = await trip(true); assert.equal(sees.collisions, 0); assert.ok(sees.minSep > 8, `${sees.minSep} m clear`); assert.ok(blind.collisions > 0 || blind.minSep < 3, `covered, she still missed it by ${blind.minSep} m`);
});
