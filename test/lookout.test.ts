// What she makes of a harbor through the cameras, and the driving that follows from it: piers are not boats, a sailboat is not a whale, and whales get room.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAMERAS, Eyes } from '../src/sim/cameras.ts';
import type { Kind, Vessel } from '../src/sim/traffic.ts';
import { stations } from '../src/sim/stations.ts';
import type { World } from '../src/sim/world.ts';
import { PLACES } from '../src/places.ts';
import { Gym } from '../src/sim/practice.ts';
import { loadWorld, makeSim } from './load.ts';

const world = loadWorld(), HAZE: [string, number, number][] = [['by day', 1, 14_000], ['in the dark', 0.03, 14_000], ['in rain', 1, 1300], ['in fog', 1, 285]];
const SIZE: Partial<Record<Kind, [number, number]>> = { powerboat: [9, 3], sailboat: [11, 3.4], whale: [13, 3.5], moored: [10, 3.2] };
const vessel = (kind: Kind, x: number, y: number, h = 0, spd = 0, id = 900): Vessel => ({ id, kind, x, y, h, spd, vx: Math.sin(h) * spd, vy: Math.cos(h) * spd, len: SIZE[kind]![0], beam: SIZE[kind]![1], name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false });
/** Goes past at 4 m/s for a while with the cameras running, and returns the last of what she believes is out there. */
const pass = (w: World, o: { x: number; y: number; h: number }, others: Vessel[], sec: number, light: number, sight: number, each?: (e: Eyes) => void) => {
  const e = new Eyes(); e.pictures = true; e.light = light; e.sight = sight; for (let i = 0; i < sec * 30; i++) { o.x += Math.sin(o.h) * 0.13; o.y += Math.cos(o.h) * 0.13; for (const v of others) { v.x += v.vx / 30; v.y += v.vy / 30; } e.step(w, o, others, 1 / 30); if (i % 30 === 29) each?.(e); } return e;
};

test('the piers and the shore of an empty harbor are not taken for boats', () => {
  let looks = 0, ghosts = 0; for (const st of stations(world).slice(0, 6)) for (const [, light, sight] of HAZE) { const b = st.berths[0], out = { x: b.x + b.ox * (b.off + 12), y: b.y + b.oy * (b.off + 12), h: b.h }; pass(world, out, [], 6, light, sight, (e) => { looks++; ghosts += e.list.length; }); }
  assert.ok(ghosts / looks < 0.4, `${(ghosts / looks).toFixed(2)} at a time`); // nearly fourteen before she checked against the chart
});
test('a boat lying off the piers is still seen', () => {
  for (const [name, light, sight] of HAZE) { const b = stations(world)[0].berths[0], o = { x: b.x + b.ox * 60, y: b.y + b.oy * 60, h: b.h }, v = vessel('powerboat', o.x + Math.sin(o.h) * 70, o.y + Math.cos(o.h) * 70, o.h + 1.5); if (world.clearance(v.x, v.y) < 25) continue; const e = pass(world, o, [v], 5, light, sight); assert.ok(e.list.some((q) => Math.hypot(q.x - v.x, q.y - v.y) < 9), name); }
});
test('boats are not taken for whales, tugs or ferries, whatever the light and the weather', () => {
  const O = (() => { for (let x = -9000; x < 9000; x += 300) for (let y = -9000; y < 9000; y += 300) { let ok = true; for (let a = 0; a < 6.28 && ok; a += 0.4) for (let s = 0; s <= 800 && ok; s += 100) ok = world.clearance(x + Math.sin(a) * s, y + Math.cos(a) * s) > 60; if (ok) return { x, y, h: 0.7 }; } throw new Error('no open water'); })();
  for (const [name, light, sight] of HAZE) for (const kind of ['powerboat', 'sailboat', 'moored', 'whale'] as const) {
    if (kind === 'whale' && light < 1) continue; // nothing shows a whale in the dark until she is close
    const o = { ...O }, v = vessel(kind, o.x + Math.sin(o.h) * 110, o.y + Math.cos(o.h) * 110, o.h + 1.2, 0, 901), e = pass(world, o, [v], 5, light, sight), f = e.list.find((q) => Math.hypot(q.x - v.x, q.y - v.y) < 12); assert.ok(f, `${kind} ${name}: not seen`);
    if (kind === 'whale') assert.equal(f.kind, 'whale', name); else assert.ok(f.kind === 'powerboat' || f.kind === 'sailboat' || f.kind === 'moored', `${kind} ${name} taken for a ${f.kind}`);
  } assert.equal(CAMERAS.length, 7);
});
test('a route from a berth starts from the water beside it, not from the far side of the pier', () => {
  const w = loadWorld('empire-harbor'), sim = makeSim(w, { seed: 23, density: 0 }, 'Ironworks Wharf'), p = w.meta.places.find((q) => q.n === 'Narrows Ferry Terminal')!; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); assert.ok(sim.ap.path, sim.ap.status); assert.ok(!sim.events.some((e) => e.type === 'takeover'));
});
test('a whale on the route is given its hundred yards', () => {
  const sim = makeSim(world, { seed: 3, density: 0, tide: 0.25, wind: 5 }), p = world.meta.places.find((q) => q.n === 'Argyle Pier')!; sim.setDestination(sim.resolve(p.x, p.y, p.n, p.mode)); sim.engage(); while (sim.ap.phase !== 'cruise' || sim.ap.s < 1200) sim.step();
  const at = sim.ap.path!.at(sim.ap.s + 420), v = vessel('whale', at[0], at[1], 1); sim.traffic.list.push(v); let least = 1e9; const from = sim.ap.s; while (sim.ap.s < from + 900 && sim.t < 900) { sim.step(); least = Math.min(least, sim.separation(v)); } assert.ok(least > 80, `${least.toFixed(0)} m`); assert.equal(sim.stats.collisions, 0);
});
test('waiting, she holds her place against the current, and never waits long for something that is not going anywhere', () => {
  const gym = Gym.fleet(PLACES.filter((p) => p.ready).map((p) => loadWorld(p.id))), run = (n: number) => { const { sim, from, dist, limit } = gym.setup('sail', n, true), g = sim.ap.goal; sim.ap.setGoal(g); let still = 0, most = 0; while (sim.t < limit && sim.ap.engaged && sim.ap.phase === 'cruise' && sim.ap.s - from < dist) { sim.step(); still = sim.speedKn < 0.8 && !sim.ap.waiting ? still + 1 / 30 : 0; most = Math.max(most, still); } return { sim, most }; };
  assert.equal(run(8500184).sim.stats.collisions, 0, 'set down on a bridge pier'); // three knots of tide under a bridge
  for (const n of [9100371, 9100849]) { const { sim, most } = run(n); assert.ok(most < 25, `${n}: ${most.toFixed(0)} s in front of driftwood`); assert.equal(sim.stats.collisions, 0); }
});
