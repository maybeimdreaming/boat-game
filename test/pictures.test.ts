// Reading other vessels out of the cameras' pictures.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { CAMERAS, Eyes } from '../src/sim/cameras.ts';
import { Painter } from '../src/sim/picture.ts';
import { read } from '../src/sim/reader.ts';
import type { Kind, Vessel } from '../src/sim/traffic.ts';

const world = loadWorld(), DIM: Partial<Record<Kind, [number, number]>> = { log: [5, 0.8], kayak: [4.5, 0.8], powerboat: [9, 3], sailboat: [11, 3.4], ship: [290, 40], ferry: [40, 11], swimmer: [1.8, 0.6], pot: [0.6, 0.6], container: [6.1, 2.4], barge: [68, 18], towline: [105, 0.6], mark: [1.4, 1.4] }, DAY = { light: 1, clear: 9000 };
const O = (() => { for (let x = -9000; x < 9000; x += 200) for (let y = -9000; y < 9000; y += 200) { let ok = world.clearance(x, y) > 200 && !world.meta.navaids.some((n) => Math.hypot(n.x - x, n.y - y) < 1800) && !world.meta.structures.some((s) => Math.hypot(s.p[0] - x, s.p[1] - y) < 1800); for (let a = 0; a < 6.28 && ok; a += 0.2) for (let s = 100; s <= 1200 && ok; s += 100) ok = world.depth(x + Math.sin(a) * s, y + Math.cos(a) * s) > 1; if (ok) return { x, y, h: 0.7 }; } throw new Error('no open water'); })();
const put = (kind: Kind, d: number, bearing: number, id = 1, h = O.h + Math.PI / 2, spd = 0): Vessel => { const a = O.h + bearing; return { id, kind, x: O.x + Math.sin(a) * d, y: O.y + Math.cos(a) * d, h, spd, vx: Math.sin(h) * spd, vy: Math.cos(h) * spd, len: DIM[kind]![0], beam: DIM[kind]![1], name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false }; };
/** Watches for `sec` seconds while everything moves as it says. */
const watch = (list: Vessel[], sec: number, light = 1, clear = 9000) => { const e = new Eyes(); e.pictures = true; e.light = light; e.sight = clear * 2.2; for (let i = 0; i < sec * 30; i++) { for (const v of list) { v.x += v.vx / 30; v.y += v.vy / 30; } e.step(world, O, list, 1 / 30); } return e; };

test('an empty sea has nothing in it, by day, by night or in fog', () => { for (const [l, c] of [[1, 9000], [0, 9000], [1, 500]]) assert.equal(watch([], 6, l, c).list.length, 0, `light ${l}, clear ${c}`); });
test('one boat at a time is found, placed and recognised', () => {
  for (const [kind, d, b, slack] of [['powerboat', 120, 0.1, 6], ['sailboat', 300, -0.15, 25], ['kayak', 60, 0.05, 4], ['log', 70, 0, 4], ['ferry', 400, 0.6, 40], ['powerboat', 90, 2.4, 8], ['sailboat', 150, Math.PI, 15]] as const) {
    const v = put(kind, d, b), e = watch([v], 5); assert.equal(e.list.length, 1, `${kind} at ${d}: ${e.list.length} found`); const f = e.list[0], m = Math.hypot(f.x - v.x, f.y - v.y); assert.ok(m < slack, `${kind} at ${d} m is ${m.toFixed(1)} m out`); assert.equal(f.kind, kind); assert.equal(f.spd, 0, 'lying still'); assert.ok(kind === 'ferry' ? f.id === v.id : f.id > 10_000, 'it does not know which of the game\u2019s boats it is, unless she says so by radio, as big ones must'); }
});
test('small things low in the water are found, and a swimmer is known for one', () => {
  for (const [kind, d, as] of [['swimmer', 90, 'swimmer'], ['swimmer', 160, 'swimmer'], ['pot', 70, 'log'], ['container', 120, 'log'], ['mark', 110, 'mark'], ['barge', 220, 'barge'], ['towline', 200, 'towline']] as const) { const v = put(kind, d, 0), e = watch([v], 5); assert.equal(e.list.length, 1, `${kind} at ${d}: ${e.list.length} found`); assert.equal(e.list[0].kind, as, kind); assert.ok(Math.hypot(e.list[0].x - v.x, e.list[0].y - v.y) < 12, kind); }
});
test('a ship close by that fills whole pictures is still one ship, and does not pass for the sky', () => {
  for (const [d, light] of [[90, 1], [90, 0.15], [160, 0.15]]) { const ship = put('ship', d, -0.4, 1, O.h + 0.6, 5.5), sail = put('sailboat', d * 0.6, 0.5, 2), e = watch([ship, sail], 4, light); const s = e.list.filter((v) => v.kind === 'ship' || v.kind === 'ferry'); assert.equal(s.length, 1, `${s.length} ships at ${d} m, light ${light}`); assert.ok(Math.hypot(s[0].x - ship.x, s[0].y - ship.y) < 3); assert.equal(s[0].len, 290); const near = e.list.filter((v) => Math.hypot(v.x - sail.x, v.y - sail.y) < 8); assert.equal(near.length, 1, `the sailboat in front of her, light ${light}`); }
});
test('course and speed come from following it', () => { const v = put('powerboat', 260, 0.25, 1, O.h - Math.PI / 2, 7), f = watch([v], 9).list[0]; assert.ok(f); assert.ok(Math.hypot(f.vx - v.vx, f.vy - v.vy) < 1.5, `${f.vx.toFixed(1)}, ${f.vy.toFixed(1)} against ${v.vx.toFixed(1)}, ${v.vy.toFixed(1)}`); });
test('two boats side by side are two, and one behind a ship is not seen', () => {
  assert.equal(watch([put('powerboat', 150, -0.08, 1), put('sailboat', 170, 0.1, 2)], 5).list.length, 2); const e = watch([put('ship', 500, 0, 1), put('powerboat', 640, 0, 2)], 5); assert.equal(e.list.length, 1); assert.equal(e.list[0].kind, 'ship');
});
test('fog and darkness hide what they should', () => { assert.equal(watch([put('powerboat', 600, 0)], 5, 1, 9000).list.length, 1); assert.equal(watch([put('powerboat', 600, 0)], 5, 1, 120).list.length, 0); assert.equal(watch([put('powerboat', 90, 0)], 5, 1, 120).list.length, 1); assert.equal(watch([put('powerboat', 200, 0)], 5, 0).list.length, 1, 'boats carry lights'); });
test('the reader is given nothing but the picture', () => {
  const p = new Painter(CAMERAS), v = put('powerboat', 100, 0), pic = p.take(0, world, O, [v], DAY); assert.equal(read(pic, 0, O).length, 1); pic.px.set(p.take(0, world, O, [], DAY).px); assert.equal(read(pic, 0, O).length, 0); // paint her out, and she is gone
});
test('she drives a crossing by the pictures alone', async () => {
  const sim = makeSim(world, { seed: 6, tide: 0.25, wind: 6 }), p = world.meta.places.find((q) => q.n === 'Fort Thimble')!; sim.eyes.pictures = true; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.ok(sim.engage()); for (let i = 0; i < 30 * 1200; i++) { sim.step(); if (i % 60 === 0) await null; if (!sim.ap.engaged) break; }
  assert.ok(sim.moored, sim.ap.status); assert.equal(sim.stats.collisions + sim.stats.groundings, 0);
});
test('anyone may look at the pictures without her steering by them, even while time stands still', () => {
  const e = new Eyes(), v = put('powerboat', 120, 0.1); for (let i = 0; i < 60; i++) e.step(world, O, [v], 1 / 30); assert.equal(e.pics.length, 0, 'she steers by what she could see'); const at = { ...O }, all = e.look(world, at, [v], 1000); assert.equal(all.length, CAMERAS.length); assert.ok(all.every((q) => q.n === 1 && q.px.some((c) => c > 0)), 'all of them at once the first time');
  for (let t = 1000; t < 2000; t += 16) e.look(world, at, [v], t); assert.ok(all.every((q) => q.n >= 3 && q.n <= 5), all.map((q) => q.n).join()); const k = [...e.tracks.values()][0], [x0, y0, x1, y1] = e.frame(k, O)!, found = read(all[k.cam], k.cam, O).sort((a, b) => b.box[2] - b.box[0] - a.box[2] + a.box[0])[0].box; assert.ok(Math.abs(x0 - found[0]) < 8 && Math.abs(x1 - found[2]) < 8 && Math.abs(y0 - found[1]) < 6 && Math.abs(y1 - found[3]) < 6, `${[x0, y0, x1, y1].map(Math.round)} against ${found.map(Math.round)}`);
});
test('boats with ids of any sign are painted: the fleet moored at a marina counts down from zero', () => { for (const id of [-1, -2, -7]) assert.doesNotThrow(() => watch([{ ...put('powerboat', 120, 0), id }], 2)); });
