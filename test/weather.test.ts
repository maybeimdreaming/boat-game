// Weather: it changes, it is felt, it hides things, it can be saved, and it never takes more than the boat has.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { read, restore, save } from '../src/sim/save.ts';
import { Weather, gusty, sightIn, skyKn } from '../src/sim/weather.ts';
import type { Sim } from '../src/sim/sim.ts';

const world = loadWorld(), run = (sim: Sim, sec: number) => { for (let i = 0; i < sec * 30; i++) sim.step(); }, out = (sim: Sim, x = 1500, y = 900) => { sim.moored = null; Object.assign(sim.boat, { x, y, h: 0, vx: 0, vy: 0, r: 0 }); };

test('left alone it goes through several kinds of weather, smoothly', () => {
  const w = new Weather(world, 5), seen = new Set<string>(); let last = w.here, jump = 0, most = 0, squalls = 0; for (let t = 0; t < 4 * 3600; t += 0.2) { w.step(0.2, 0, 0); const l = w.here; jump = Math.max(jump, Math.hypot(l.wx - last.wx, l.wy - last.wy)); most = Math.max(most, Math.hypot(l.wx, l.wy)); last = l; seen.add(w.name); squalls += l.squall > 0.5 ? 0.2 : 0; assert.ok(l.sight > 100 && l.sea >= 0.3 && l.sea <= 1.8); }
  assert.ok(seen.size >= 5, [...seen].join()); assert.ok(jump < 0.25, `${jump} m/s in a fifth of a second`); assert.ok(most > 11 && most < 18, `${most}`); assert.ok(squalls > 60 && squalls < 3600, `${squalls} s of squalls`);
});
test('the same seed brings the same weather', () => { const a = new Weather(world, 9), b = new Weather(world, 9); for (let i = 0; i < 20_000; i++) { a.step(0.2, 100, 100); b.step(0.2, 100, 100); } assert.deepEqual(a.here, b.here); assert.notDeepEqual(new Weather(world, 10).climate, null); });
test('a squall shoves a drifting boat, then passes', () => {
  const calm = makeSim(world, { density: 0, seed: 4, tide: 0, weather: true }), wild = makeSim(world, { density: 0, seed: 4, tide: 0, weather: true }); calm.weather!.ask('fair', 0, 0, true); for (const s of [calm, wild]) out(s);
  wild.weather!.ask('squalls', 1500, 900, true); const c = wild.weather!.cells[0]; Object.assign(c, { x: 1500 - Math.sign(c.vx) * 900, y: 900 - c.vy * 90, r: 600, vx: 9, vy: 0, age: 100 }); let top = 0, low = 1e9; for (let i = 0; i < 200 * 30; i++) { calm.step(); wild.step(); top = Math.max(top, Math.hypot(wild.env().wx, wild.env().wy)); low = Math.min(low, wild.weather!.here.sight); }
  const went = (s: Sim) => Math.hypot(s.boat.x - 1500, s.boat.y - 900); assert.ok(top > 13, `${top} m/s`); assert.ok(low < 900, `${low} m`); assert.ok(went(wild) > went(calm) * 1.6 + 20, `${went(wild)} against ${went(calm)}`); assert.ok(wild.events.some((e) => e.type === 'weather'));
});
test('fog hides other boats from the cameras until they are close, and slows her down', () => {
  const see = (fog: boolean) => { const sim = makeSim(world, { density: 0, seed: 4, weather: true }); out(sim); sim.weather!.ask(fog ? 'fog' : 'fair', 1500, 900, true); sim.traffic.list.push({ id: 7001, kind: 'ferry', x: 1500, y: 1700, h: 0, spd: 0, vx: 0, vy: 0, len: 40, beam: 11, name: '', seg: 0, dir: 1, wait: 1e9, cruise: 0, off: 0, seen: false, route: [0, 0, 1, 1] }); run(sim, 2); return sim; };
  assert.equal(see(false).eyes.list.length, 1); const f = see(true); assert.equal(f.eyes.list.length, 0); f.traffic.list[0].y = f.boat.y + 130; run(f, 1); assert.equal(f.eyes.list.length, 1); assert.ok(skyKn(f.weather!.here) <= 12); assert.equal(skyKn(see(false).weather!.here), 99); assert.ok(sightIn(1, 0) < 900 && sightIn(0, 1) < 250);
});
test('gusts never pass what the thrusters can hold', () => { for (let t = 0; t < 100; t += 0.1) assert.ok(Math.hypot(...gusty(14, 9, t, 1)) <= 17.6); });
test('a saved trip keeps its weather, and rubbish in a save is ignored', () => {
  const sim = makeSim(world, { density: 0, seed: 6, weather: true }); sim.weather!.ask('squalls', sim.boat.x, sim.boat.y, true); run(sim, 30); const s = read(JSON.stringify(save(sim)), world)!, next = makeSim(world, { density: 0, seed: 77, weather: true }); restore(next, s); assert.equal(next.weather!.wish, 'squalls'); assert.equal(next.weather!.cells.length, 1); assert.ok(Math.abs(next.weather!.cells[0].x - sim.weather!.cells[0].x) < 0.02);
  const p = next.weather!.pattern; for (const sky of [{}, { p: 'hail' }, { ...s.sky, c: [[1]] }, { ...s.sky, m: 'x' }, null]) restore(next, { ...s, sky } as never); assert.equal(next.weather!.pattern, p); run(next, 2); assert.ok(Number.isFinite(next.boat.x));
});
