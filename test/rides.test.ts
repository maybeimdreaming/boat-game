// Ride-Share: offers, fares, the trip out and back, and what passengers think of it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { OFFER, Rides, fareFor, partyName, reachOf, type Ride } from '../src/sim/rides.ts';
import { DT } from '../src/sim/sim.ts';
import { stations } from '../src/sim/stations.ts';

const world = loadWorld(), seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const set = (seed: number, at = 'Pier 39') => { const sim = makeSim(world, { density: 0, seed }), rides = new Rides(seeded(seed)); sim.startAtBerth(stations(world).find((s) => s.name === at)!.berths[0]); rides.on = true; return { sim, rides }; };
const until = (x: ReturnType<typeof set>, want: string, sec: number) => { const said: string[] = []; for (let i = 0; i < sec * 30; i++) { x.sim.step(); const r = x.rides.step(x.sim, 1 / 30); if (r) said.push(r); if (r === want) return said; } return [...said, `never ${want}`]; };

test('fares rise with distance and with the size of the party', () => { assert.ok(fareFor(4, 2) > fareFor(2, 2)); assert.ok(fareFor(4, 5) > fareFor(4, 2) * 1.5); assert.ok(fareFor(4, 2, 1.5) > fareFor(4, 2)); assert.equal(partyName({ name: 'Ada', people: [1, 2, 3] as never }), 'Ada and 2 others'); assert.equal(partyName({ name: 'Ada', people: [1] as never }), 'Ada'); });
test('nobody asks for a lift until Ride-Share is on, and an offer runs out', () => { const x = set(1); x.rides.on = false; assert.deepEqual(until(x, 'offer', 40), ['never offer']); x.rides.on = true; assert.deepEqual(until(x, 'offer', 60), ['offer']); assert.deepEqual(until(x, 'gone', OFFER + 2), ['gone']); assert.equal(x.rides.ride, null); });
test('every offer joins two different harbours, fits aboard and pays', () => { const { sim, rides } = set(5); for (let i = 0; i < 120; i++) { rides.ride = null; while (!rides.ride) rides.step(sim, 1); const r = rides.ride as unknown as Ride; assert.notEqual(r.from.n, r.to.n); assert.ok(r.people.length >= 1 && r.people.length <= 6); assert.ok(r.fare >= 20 && r.fare < 500, `${r.fare}`); } });
test('the boat fetches a party, takes them across and is paid with a tip', () => {
  const x = set(3); until(x, 'offer', 60); const r = x.rides.ride!, said: string[] = []; r.from = world.meta.places.find((p) => p.n === 'Alcatraz Landing')!; r.to = world.meta.places.find((p) => p.n === 'Pier 39')!; x.rides.accept(x.sim); assert.ok(x.sim.ap.engaged); said.push(...until(x, 'paid', 2400));
  assert.deepEqual(said.filter((s) => s !== 'chat'), ['boarding', 'aboard', 'paid']); const p = x.rides.last!; assert.equal(p.to, 'Pier 39'); assert.ok(p.stars >= 4, `${p.stars}`); assert.ok(p.tip > 0); assert.equal(x.rides.total, p.fare + p.tip); assert.equal(x.rides.count, 1);
});
test('a rough trip costs stars and the tip, and a cancelled one pays nothing', () => {
  const x = set(4); until(x, 'offer', 60); x.rides.ride!.from = world.meta.places.find((p) => p.n === 'Pier 39')!; x.rides.ride!.to = world.meta.places.find((p) => p.n === 'Alcatraz Landing')!; x.rides.accept(x.sim); assert.ok(until(x, 'aboard', 40).includes('aboard')); const r = x.rides.ride!; x.sim.stats.collisions += 2; x.sim.body.hull = 0.75; x.rides.step(x.sim, 1 / 30); assert.ok(r.stars < 3, `${r.stars}`);
  x.rides.cancel(x.sim); assert.ok(r.void); assert.ok(until(x, 'left', 2000).includes('left')); assert.equal(x.rides.total, 0); assert.ok(x.rides.rating < 5);
});
test('the first rides are short hops from where you are, and longer ones come later', () => {
  const { sim, rides } = set(6), len = () => { rides.ride = null; while (!rides.ride) rides.step(sim, 1); return rides.ride as unknown as Ride; }; for (let i = 0; i < 40; i++) { const r = len(); assert.equal(r.from.n, 'Pier 39'); assert.ok(r.nmi < 1.8, `${r.nmi}`); assert.equal(r.away, 0); }
  assert.ok(reachOf(4) > reachOf(0)); rides.count = 10; let far = 0; for (let i = 0; i < 80; i++) far = Math.max(far, len().nmi); assert.ok(far > 4, `${far}`);
});
test('it can all be done by hand, with self-driving switched off', () => {
  const x = set(7); x.sim.selfDriving = false; until(x, 'offer', 60); x.rides.accept(x.sim); assert.equal(x.sim.ap.engaged, false); assert.ok(until(x, 'aboard', 40).includes('aboard')); const r = x.rides.ride!; assert.equal(x.sim.ap.engaged, false); assert.equal(x.sim.ap.goal!.name, r.to.n); assert.equal(x.rides.astray(x.sim), null);
  // Somewhere else first: the way back is offered, and nobody is taken there without being asked.
  x.sim.startAtBerth(stations(world).find((s) => s.name !== r.to.n && s.name !== r.from.n)!.berths[0]); x.sim.setDestination(null); assert.deepEqual(until(x, 'paid', 30).filter((s) => s !== 'chat'), ['never paid']); assert.equal(x.rides.astray(x.sim)!.n, r.to.n); x.rides.back(x.sim); assert.equal(x.sim.ap.goal!.name, r.to.n); assert.equal(x.sim.ap.engaged, false);
  x.sim.startAtBerth(stations(world).find((s) => s.name === r.to.n)!.berths[0]); assert.ok(until(x, 'paid', 5).includes('paid')); assert.ok(!/driving/i.test(x.rides.last!.said));
});
test('a ride is written down and picked up again after a reload', () => {
  const x = set(8); until(x, 'offer', 60); assert.equal(x.rides.save(), ''); x.rides.accept(x.sim); until(x, 'aboard', 40); const s = x.rides.save(), y = set(9); y.rides.load(s, y.sim); assert.deepEqual(JSON.parse(y.rides.save()), JSON.parse(s)); for (const bad of [null, '', '{', '{"leg":"ride"}', s.replace(x.rides.ride!.to.n, 'Atlantis')]) { const z = set(9); z.rides.load(bad, z.sim); assert.equal(z.rides.ride, null); }
});
test('one bad ride does not ruin a good name, and losing the boat costs the fare', () => {
  const x = set(4); x.rides.count = 0; until(x, 'offer', 60); x.rides.accept(x.sim); until(x, 'aboard', 40); x.sim.over = { kind: 'sunk', title: '', detail: '', t: x.sim.t }; x.rides.step(x.sim, DT); assert.equal(x.rides.ride, null); assert.equal(x.rides.total, 0); assert.ok(x.rides.rating < 4.5 && x.rides.rating > 3.5, `${x.rides.rating}`);
});
