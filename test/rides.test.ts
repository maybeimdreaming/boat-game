// Ride-Share: offers, fares, the trip out and back, and what passengers think of it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { CREW, OFFER, Rides, fareFor, heads, listed, partyName, reachOf, stops, waiting, worth, type Ride } from '../src/sim/rides.ts';
import { DT } from '../src/sim/sim.ts';
import { stations } from '../src/sim/stations.ts';

const world = loadWorld(), seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const set = (seed: number, at = 'Pier 39') => { const sim = makeSim(world, { density: 0, seed }), rides = new Rides(seeded(seed)); sim.startAtBerth(stations(world).find((s) => s.name === at)!.berths[0]); rides.on = true; return { sim, rides }; };
const until = (x: ReturnType<typeof set>, want: string, sec: number) => { const said: string[] = []; for (let i = 0; i < sec * 30; i++) { x.sim.step(); const r = x.rides.step(x.sim, 1 / 30); if (r) said.push(r); if (r === want) return said; } return [...said, `never ${want}`]; };

test('fares rise with distance and with the size of the party', () => { assert.ok(fareFor(4, 2) > fareFor(2, 2)); assert.ok(fareFor(4, 5) > fareFor(4, 2) * 1.5); assert.ok(fareFor(4, 2, 1.5) > fareFor(4, 2)); assert.equal(partyName({ name: 'Ada', people: [1, 2, 3] as never }), 'Ada and 2 others'); assert.equal(partyName({ name: 'Ada', people: [1] as never }), 'Ada'); });
test('nobody asks for a lift until Ride-Share is on, and an offer runs out', () => { const x = set(1); x.rides.on = false; assert.deepEqual(until(x, 'offer', 40), ['never offer']); x.rides.on = true; assert.deepEqual(until(x, 'offer', 60), ['offer']); assert.deepEqual(until(x, 'gone', OFFER + 2), ['gone']); assert.equal(x.rides.ride, null); });
/** Cuts an offer down to one party bound for one place. */
const only = (r: Ride, from: string, to: string) => { const at = (n: string) => world.meta.places.find((p) => p.n === n)!; r.from = at(from); r.to = at(to); r.parties.length = 1; r.parties[0].to = r.to; };
test('most trips carry several parties to different docks, all within the seats and all paying', () => {
  const { sim, rides } = set(5); rides.count = 10; let shared = 0, apart = 0; for (let i = 0; i < 200; i++) {
    rides.ride = null; while (!rides.ride) rides.step(sim, 1); const r = rides.ride as unknown as Ride; if (r.parties.length > 1) shared++; if (stops(r).length > 1) apart++; assert.ok(heads(r.parties) >= 1 && heads(r.parties) <= CREW); assert.equal(r.to, r.parties[0].to); assert.equal(new Set(r.parties.map((p) => p.name)).size, r.parties.length);
    for (const p of r.parties) { assert.notEqual(p.to.n, r.from.n); assert.ok(p.people.length >= 1); assert.ok(p.fare >= 15 && p.fare < 400, `${p.fare}`); } assert.equal(stops(r).length, r.parties.filter((p, k) => p.to !== r.parties[k - 1]?.to).length, 'each dock is visited once');
  } assert.ok(shared > 130 && shared < 185, `${shared}`); assert.ok(apart > 110, `${apart}`); assert.equal(listed(['Ada', 'Ben', 'Cleo']), 'Ada, Ben and Cleo');
});
test('the boat fetches a party, takes them across and is paid with a tip', () => {
  const x = set(3); until(x, 'offer', 60); only(x.rides.ride!, 'Alcatraz Landing', 'Pier 39'); x.rides.accept(x.sim); assert.ok(x.sim.ap.engaged); const said = until(x, 'paid', 2400);
  assert.deepEqual(said.filter((s) => s !== 'chat'), ['boarding', 'aboard', 'paid']); const p = x.rides.last!; assert.equal(p.to, 'Pier 39'); assert.ok(p.stars >= 4, `${p.stars}`); assert.ok(p.tip > 0); assert.equal(x.rides.total, p.fare + p.tip); assert.equal(x.rides.count, 1);
});
test('a shared trip calls at each dock in turn, and everyone pays where they get off', () => {
  const x = set(5); until(x, 'offer', 60); const r = x.rides.ride!; while (r.parties.length < 2) r.parties.push({ ...r.parties[0], name: 'Zed' }); r.parties.length = 2; r.joins = 9; const [a, b] = r.parties, at = (n: string) => world.meta.places.find((p) => p.n === n)!; r.from = at('Pier 39'); r.to = a.to = at('Alcatraz Landing'); b.to = at('Ferry Building'); const due = worth(r.parties); x.rides.accept(x.sim);
  assert.ok(until(x, 'paid', 1500).includes('paid')); const first = x.rides.last!; assert.deepEqual([first.to, first.fare, x.rides.count], ['Alcatraz Landing', a.fare, 0]); assert.deepEqual(waiting(r), [b]); assert.ok(x.rides.busy);
  assert.deepEqual(until(x, 'next', 30), ['next']); assert.equal(x.sim.ap.goal!.name, 'Ferry Building'); assert.ok(x.sim.ap.engaged); assert.ok(until(x, 'paid', 2400).includes('paid')); const second = x.rides.last!; assert.equal(second.to, 'Ferry Building'); assert.equal(first.fare + second.fare, due); assert.equal(x.rides.count, 1); assert.equal(x.rides.busy, false); assert.equal(x.rides.total, due + first.tip + second.tip);
});
test('a rough trip costs stars and the tip, and a cancelled one pays nothing', () => {
  const x = set(4); until(x, 'offer', 60); only(x.rides.ride!, 'Pier 39', 'Alcatraz Landing'); x.rides.accept(x.sim); assert.ok(until(x, 'aboard', 40).includes('aboard')); const r = x.rides.ride!; x.sim.stats.collisions += 2; x.sim.body.hull = 0.75; x.rides.step(x.sim, 1 / 30); assert.ok(r.parties[0].stars < 3, `${r.parties[0].stars}`);
  x.rides.cancel(x.sim); assert.ok(r.void); assert.ok(until(x, 'left', 2000).includes('left')); assert.equal(x.rides.total, 0); assert.ok(x.rides.rating < 5);
});
test('the first rides are short hops from where you are, and longer ones come later', () => {
  const { sim, rides } = set(6), len = () => { rides.ride = null; while (!rides.ride) rides.step(sim, 1); return rides.ride as unknown as Ride; }; for (let i = 0; i < 40; i++) { const r = len(); assert.equal(r.from.n, 'Pier 39'); for (const p of r.parties) assert.ok(p.nmi < 1.8, `${p.nmi}`); assert.ok(r.parties.length <= 2); assert.equal(r.away, 0); }
  assert.ok(reachOf(4) > reachOf(0)); rides.count = 10; let far = 0; for (let i = 0; i < 80; i++) far = Math.max(far, ...len().parties.map((p) => p.nmi)); assert.ok(far > 4, `${far}`);
});
test('it can all be done by hand, with self-driving switched off', () => {
  const x = set(7); x.sim.selfDriving = false; until(x, 'offer', 60); only(x.rides.ride!, 'Pier 39', 'Alcatraz Landing'); x.rides.accept(x.sim); assert.equal(x.sim.ap.engaged, false); assert.ok(until(x, 'aboard', 40).includes('aboard')); const r = x.rides.ride!; assert.equal(x.sim.ap.engaged, false); assert.equal(x.sim.ap.goal!.name, r.to.n); assert.equal(x.rides.astray(x.sim), null);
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
test('requests thin out while they are turned down, and pick up again once one is taken', () => {
  const x = set(2), wait = () => { let s = 0; while (!x.rides.ride) { x.rides.step(x.sim, 1); s++; } return s; }; wait(); x.rides.decline(); const a = wait(); x.rides.decline(); wait(); x.rides.decline(); const c = wait(); assert.ok(a >= 20, `${a}`); assert.ok(c > a * 1.8, `${a} ${c}`); x.rides.accept(x.sim); x.rides.cancel(x.sim); wait(); x.rides.decline(); assert.ok(wait() < 40);
});
/** Under way on a trip with two stops, with somebody sure to be waiting at the first of them. */
const joining = () => {
  let sure = false; const R = seeded(5), sim = makeSim(world, { density: 0, seed: 5 }), rides = new Rides(() => (sure ? 0.1 : R())), x = { sim, rides }, at = (n: string) => world.meta.places.find((p) => p.n === n)!; sim.startAtBerth(stations(world).find((s) => s.name === 'Pier 39')!.berths[0]); rides.on = true; rides.count = 10; until(x, 'offer', 60);
  const r = rides.ride!; r.from = at('Pier 39'); r.parties = ['Alcatraz Landing', 'Ferry Building'].map((n, i) => ({ ...r.parties[0], name: `P${i}`, people: r.parties[0].people.slice(0, 1), to: at(n) })); r.to = r.parties[0].to; rides.accept(sim); until(x, 'aboard', 40); sure = true; assert.ok(until(x, 'paid', 1500).includes('paid')); return { x, r };
};
test('somebody new can take the empty seats at a stop, and pays like the rest', () => {
  const { x, r } = joining(), who = waiting(r).find((p) => !p.on)!; assert.ok(who, 'somebody is waiting'); assert.equal(r.joins, 1); assert.equal(r.from.n, 'Alcatraz Landing'); assert.notEqual(who.to.n, 'Alcatraz Landing'); assert.ok(heads(waiting(r)) <= CREW);
  assert.deepEqual(until(x, 'joined', 30), ['joined']); const y = set(9); y.rides.load(x.rides.save(), y.sim); assert.deepEqual(JSON.parse(y.rides.save()), JSON.parse(x.rides.save())); assert.deepEqual(until(x, 'next', 30), ['next']); assert.ok(waiting(r).every((p) => p.on)); assert.ok(x.sim.ap.engaged); const all = worth(r.parties);
  let got = x.rides.last!.fare; for (let k = 0; k < 5 && x.rides.count < 11; k++) { until(x, 'paid', 3000); got += x.rides.last!.fare; } assert.equal(x.rides.count, 11); assert.equal(got, worth(r.parties)); assert.ok(got >= all); assert.ok(r.joins <= 2);
});
test('casting off early, or calling it off, leaves behind whoever had not got on', () => {
  const a = joining(); a.x.sim.castOff(); a.x.sim.boat.x += 30; a.x.rides.step(a.x.sim, DT); assert.equal(a.r.leg, 'ride'); assert.ok(waiting(a.r).length === 1 && waiting(a.r)[0].on);
  const b = joining(); until(b.x, 'joined', 30); const had = b.x.rides.total; b.x.rides.cancel(b.x.sim); assert.ok(b.r.void); assert.deepEqual(until(b.x, 'left', 5), ['left']); assert.equal(b.x.rides.total, had);
});
