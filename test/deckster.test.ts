// SPOILERS. The passenger with errands of his own: who gets asked, the way out and back, and how it ends.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { Deckster, LOOK, NAME, REAL, SPOT, nowhere, upright, watched } from '../src/sim/deckster.ts';
import { readLook } from '../src/sim/look.ts';
import { Police } from '../src/sim/police.ts';
import { Rides, waiting, type Ride } from '../src/sim/rides.ts';
import { read, restore, save } from '../src/sim/save.ts';
import type { Sim } from '../src/sim/sim.ts';
import type { Text } from '../src/sim/texts.ts';
import { stations } from '../src/sim/stations.ts';
import { rng } from '../src/sim/traffic.ts';

const world = loadWorld('flamingo'), bare = loadWorld('test-cove') /* has no police station */, HOME = 'Pelican Cut Marina', at = (n: string) => world.meta.places.find((p) => p.n === n)!;
interface Game { sim: Sim; rides: Rides; guest: Deckster; law: Police; said: string[]; news: string[]; texts: Text[] }
const game = (done: number, seed = 3, density = 0): Game => { const sim = makeSim(world, { density, seed, weather: density > 0, hazards: density }), rides = new Rides(rng(seed)), law = new Police(), guest = new Deckster(rng(seed + 1), null, String(done)); sim.police = law; sim.startAtBerth(stations(world).find((s) => s.name === HOME)!.berths[0]); rides.on = true; rides.guest = guest; return { sim, rides, guest, law, said: [], news: [], texts: [] }; };
const play = async (g: Game, sec: number, want: string | (() => boolean)) => { for (let i = 0; i < sec * 30; i++) { g.sim.step(); const r = g.rides.step(g.sim, 1 / 30); if (r) { g.said.push(r); if (r === 'bust' || r === 'taken') g.news.push(g.guest.news.title); g.texts.push(...g.rides.texts.splice(0)); } if (typeof want === 'string' ? r === want : want()) return true; if (i % 200 === 0) await null; } return false; };
const offered = async (g: Game) => { assert.ok(await play(g, 60, 'offer')); assert.equal(g.rides.ride!.parties[0].name, NAME); assert.ok(g.rides.ride!.odd); };
const where = (g: Game) => `${g.rides.ride?.leg} ${g.rides.ride?.odd?.stage} ${g.sim.ap.status} ${g.sim.boat.x.toFixed(0)},${g.sim.boat.y.toFixed(0)} ${g.said.join()}`;

test('he only waits where there is a police station in sight, and his spots are far out in deep water', () => {
  const docks = watched(world); assert.ok(docks.length >= 3 && docks.includes(at(HOME)), docks.map((p) => p.n).join()); for (const p of docks) assert.ok(nowhere(world, p, 24_000, rng(2)), p.n); assert.deepEqual(watched(bare), []); const R = rng(4), seen = new Set<string>();
  for (let i = 0; i < 12; i++) { const p = nowhere(world, at(HOME), 20_000, R)!; assert.ok(p); seen.add(`${p.x},${p.y}`); assert.ok(world.depth(p.x, p.y) > 20 && world.clearance(p.x, p.y) >= 240 && Math.hypot(p.x - at(HOME).x, p.y - at(HOME).y) > 2500); } assert.ok(seen.size > 6, 'a different one each time');
});
test('he turns up now and then, never first, never twice running, and never where there is no station', () => {
  let odd = 0, twice = 0, last = -9; const sim = makeSim(world, { density: 0, seed: 2 }), rides = new Rides(rng(5)), guest = (rides.guest = new Deckster(rng(6))); rides.on = true; sim.startAtBerth(stations(world).find((s) => s.name === HOME)!.berths[0]);
  for (let i = 0; i < 300; i++) { rides.ride = null; rides.rest = 0; while (!rides.ride) { rides.rest = 0; rides.step(sim, 1); } const r = rides.ride as Ride; if (r.odd) { odd++; assert.ok(rides.count >= 2); if (i - last < 2) twice++; last = i; rides.tipped(r, r.parties[0], 0, '', ''); (guest as unknown as { last: number }).last = rides.count; } else rides.count++; }
  assert.ok(odd > 25 && odd < 80, `${odd} of 300`); assert.equal(twice, 0); const b = makeSim(bare, { density: 0 }); rides.reset(); rides.count = 9; for (let i = 0; i < 60; i++) { rides.ride = null; assert.equal(guest.find(b, rides), null); }
});
test('out to sea, a few bags over the side, home again, and a big tip', async () => {
  const g = game(0); await offered(g); const o = g.rides.ride!.odd!, from = g.sim.boat.x; g.rides.accept(g.sim); assert.ok(await play(g, 400, 'aboard'), where(g)); assert.equal(g.sim.ap.goal?.name, SPOT, 'the spot is in the GPS'); assert.equal(upright(g.rides.ride), false);
  assert.ok(await play(g, 3000, 'dump'), where(g)); assert.ok(g.sim.boat.x > from + 3000 && Math.hypot(g.sim.boat.x - o.spot.x, g.sim.boat.y - o.spot.y) < 150); assert.ok(upright(g.rides.ride)); assert.equal(g.rides.astray(g.sim), null);
  assert.ok(await play(g, 60, () => o.stage === 'back')); assert.ok(o.gone >= 3 && o.gone === o.bags); assert.equal(g.guest.bags.length, o.bags); for (const b of g.guest.bags) assert.ok(Math.hypot(b.x - g.sim.boat.x, b.y - g.sim.boat.y) < 40); assert.equal(g.law.raid, null); assert.ok(g.sim.ap.engaged, 'she sets off for home by herself');
  assert.ok(await play(g, 3500, 'paid'), where(g)); assert.equal(g.sim.stats.collisions + g.sim.stats.groundings, 0); const l = g.rides.last!; assert.ok(l.tip >= 200 && l.tip > l.fare * 1.2, `${l.fare} and ${l.tip}`); assert.equal(g.guest.done, 1); assert.equal(g.rides.count, 1); assert.equal(g.rides.reviews[0].name, NAME); assert.ok(await play(g, 60, () => !g.rides.ride));
  assert.ok(g.said.filter((s) => s === 'said').length >= 3); assert.deepEqual(g.news, [], 'nothing of his goes on the driving display'); const l2 = g.texts; assert.equal(l2.length, 6); assert.ok(l2.every((t) => t.who === NAME && !t.text.includes(REAL)), 'nobody says his name'); assert.ok(l2[1].note?.startsWith(SPOT)); assert.ok(l2.at(-1)!.stars === 5 && l2.at(-1)!.tip! >= 200);
});
test('once he has been noticed they are waiting: surrounded, taken off, and she is left there with the battery as it was and nothing for it', async () => {
  for (const [seed, density] of [[3, 0], [8, 1]]) {
    const g = game(3, seed, density); await offered(g); const o = g.rides.ride!.odd!; g.rides.accept(g.sim); assert.ok(await play(g, 4500, 'bust'), where(g)); assert.equal(o.gone, o.bags, 'after the bags'); const { sim, law, rides } = g, b = sim.boat, charge = sim.charge, x = b.x, y = b.y; assert.ok(law.raid); assert.equal(sim.ap.engaged, false); rides.cancel(sim); assert.equal(rides.ride?.void, false, 'too late to call it off');
    sim.manual.throttle = 1; assert.ok(await play(g, 90, () => law.raid?.phase === 'aboard'), 'they get there'); assert.equal(sim.engage(), false); assert.ok(Math.hypot(b.x - x, b.y - y) < 120, 'she stays put'); const round = law.raid!.posts.map(({ v }) => Math.atan2(v.x - b.x, v.y - b.y)).sort((p, q) => p - q); assert.equal(round.length, 4); round.forEach((a, i) => { const next = round[(i + 1) % 4] + (i === 3 ? 2 * Math.PI : 0); assert.ok(next - a < 2.6, 'on every side'); }); for (const { v } of law.raid!.posts) assert.ok(Math.hypot(v.x - b.x, v.y - b.y) < 45);
    assert.ok(await play(g, 30, 'taken')); sim.manual.throttle = 0; assert.equal(rides.ride, null); assert.ok(law.raid!.prisoner); assert.ok(g.news.at(-1)!.startsWith(REAL)); assert.equal(g.news.length, 2); const last = g.texts.at(-1)!; assert.ok(last.who === REAL && last.after! > 0); assert.ok(g.texts.slice(0, -1).every((t) => t.who === NAME)); assert.ok(Math.abs(sim.charge - charge) < 1e-4, `${charge} to ${sim.charge}`); assert.equal(rides.total, 0); assert.equal(rides.tips, 0); assert.equal(rides.count, 0); assert.equal(sim.over, null); assert.ok(world.depth(b.x, b.y) > 20); assert.equal(law.tickets, 0);
    assert.ok(await play(g, 120, () => !law.raid), 'and off they go'); assert.equal(sim.stats.collisions, 0); const p = at(HOME); sim.setDestination(sim.resolve(p.x, p.y, p.n, 'dock')); assert.ok(sim.engage(), 'she is free to go'); assert.ok(g.guest.caught); assert.equal(g.guest.find(sim, rides), null, 'and that was the last of him');
  }
});
test('it takes three or four errands, and with the patrol switched off nobody ever comes', async () => {
  const n = new Set(Array.from({ length: 40 }, (_, i) => new Deckster(rng(i)).limit)); assert.deepEqual([...n].sort(), [3, 4]); const g = game(9); g.sim.police = null; await offered(g); g.rides.accept(g.sim); assert.ok(await play(g, 4500, 'dump')); assert.ok(await play(g, 60, () => g.rides.ride?.odd?.stage === 'back')); assert.equal(g.guest.caught, false);
});
test('the count is remembered, an older game starts at none, and a new game starts again', () => {
  const a = new Deckster(rng(1)); a.done = 2; a.limit = 4; const b = new Deckster(rng(2), a.save()); assert.deepEqual([b.done, b.limit, b.caught], [2, 4, false]); b.caught = true; assert.equal(new Deckster(rng(3), b.save()).caught, true); b.reset(); assert.deepEqual([b.done, b.caught], [0, false]);
  for (const bad of [null, '', 'x|y', '1|2', 'NaN|3|0|0', '1.5|3|0|0']) assert.deepEqual([new Deckster(rng(1), bad).done, new Deckster(rng(1), bad).caught], [0, false], String(bad)); const d = new Deckster(rng(1), '2|3|0|5', '7'); assert.equal(d.done, 7); assert.equal(d.save(), '2|3|0|5', 'trying it out changes nothing');
});
test('put down half way, he is still aboard, still bound for the same spot, and leaving does not save him', async () => {
  const again = (g: Game): Game => { const s = read(JSON.stringify(save(g.sim, g.law)), world)!, n = game(0, 9); assert.ok(s); n.guest = n.rides.guest = new Deckster(rng(7), [g.guest.done, 3, 0, 0].join('|')); const self = restore(n.sim, s, n.law); n.rides.load(g.rides.save(), n.sim); if (self) n.sim.engage(); return n; };
  const g = game(3); await offered(g); const spot = g.rides.ride!.odd!.spot; g.rides.accept(g.sim); assert.ok(await play(g, 400, 'aboard')); assert.ok(await play(g, 900, () => g.sim.boat.x > 4000), where(g)); const h = again(g); assert.equal(h.rides.ride?.odd?.stage, 'out'); assert.deepEqual([h.rides.ride!.to.x, h.rides.ride!.to.y], [spot.x, spot.y]); assert.equal(waiting(h.rides.ride!).length, 1); assert.equal(h.guest.done, 3);
  assert.ok(await play(h, 3000, 'bust'), where(h)); assert.ok(await play(h, 8, () => false) === false); const k = again(h); assert.equal(k.rides.ride?.odd?.stage, 'dump'); assert.ok(await play(k, 20, 'bust'), where(k)); assert.ok(await play(k, 120, 'taken')); assert.ok(k.guest.caught);
  const plain = new Rides(rng(1)); plain.load(g.rides.save(), g.sim); assert.equal(plain.ride, null, 'nonsense to anyone who does not know him');
});
test('he keeps his hood up and his sunglasses on, also after a reload', () => { assert.equal(LOOK.hat, 'hood'); assert.ok(LOOK.glasses); assert.deepEqual(readLook(JSON.stringify(LOOK)), LOOK); });
test('steering by hand works too', async () => {
  const g = game(0); await offered(g); g.sim.selfDriving = false; g.rides.accept(g.sim); assert.ok(await play(g, 60, 'aboard'), where(g)); const o = g.rides.ride!.odd!, b = g.sim.boat; assert.equal(g.sim.ap.goal?.name, SPOT); g.sim.moored = null; Object.assign(b, { x: o.spot.x + 60, y: o.spot.y, vx: 6, vy: 0 }); await play(g, 0.2, () => false); assert.equal(g.rides.ride!.say, 'Stop the boat here'); Object.assign(b, { vx: 0, vy: 0 });
  assert.ok(await play(g, 5, 'dump')); assert.ok(await play(g, 60, () => o.stage === 'back')); assert.equal(g.sim.ap.goal?.name, HOME); assert.equal(g.sim.ap.engaged, false); const q = stations(world).find((s) => s.name === HOME)!.berths[0]; g.sim.startAtBerth(q); assert.ok(await play(g, 5, 'paid')); assert.equal(g.guest.done, 1);
});
test('Deckster is exclusive to Flamingo Coast and never spawns on foghorn or great-leaks, even in drill mode', () => {
  for (const [id, dock] of [['foghorn', 'Argyle Pier'], ['great-leaks', 'Beacon Quay']] as const) {
    const w = loadWorld(id), sim = makeSim(w, { density: 0, seed: 2 }), rides = new Rides(rng(3));
    sim.startAtBerth(stations(w).find((s) => s.name === dock)!.berths[0]);
    rides.on = true; rides.count = 10;
    assert.ok(watched(w).length > 0, `${id} has watched police docks`);
    const normal = new Deckster(rng(4)), drill = new Deckster(rng(5), null, '0');
    for (let i = 0; i < 40; i++) {
      assert.equal(normal.find(sim, rides), null, `normal mode must not spawn on ${id}`);
      assert.equal(drill.find(sim, rides), null, `drill mode must not spawn on ${id}`);
    }
    assert.equal(normal.revive({ stage: 'out', t: 0, spot: { n: SPOT, x: 0, y: 0, mode: 'anchor', sub: '' }, home: w.meta.places[0], bags: 3, gone: 0, tip: 200, said: 0 }, w), null);
  }
});
