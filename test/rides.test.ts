// Schlooper: offers, fares, the trip out and back, and what passengers think of it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { CREW, OFFER, Rides, fareFor, heads, listed, partyName, plan, reachOf, waiting, worth, type Party, type Ride } from '../src/sim/rides.ts';
import { DT } from '../src/sim/sim.ts';
import { Purse, stations } from '../src/sim/stations.ts';

const world = loadWorld(), seeded = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const set = (seed: number, at = 'Argyle Pier') => { const sim = makeSim(world, { density: 0, seed }), rides = new Rides(seeded(seed)); sim.startAtBerth(stations(world).find((s) => s.name === at)!.berths[0]); rides.on = true; return { sim, rides }; };
const until = (x: ReturnType<typeof set>, want: string, sec: number) => { const said: string[] = []; for (let i = 0; i < sec * 30; i++) { x.sim.step(); const r = x.rides.step(x.sim, 1 / 30); if (r) said.push(r); if (r === want) return said; } return [...said, `never ${want}`]; };

test('fares rise with distance and with the size of the party', () => { assert.ok(fareFor(4, 2) > fareFor(2, 2)); assert.ok(fareFor(4, 5) > fareFor(4, 2) * 1.5); assert.ok(fareFor(4, 2, 1.5) > fareFor(4, 2)); assert.equal(partyName({ name: 'Ada', people: [1, 2, 3] as never }), 'Ada and 2 others'); assert.equal(partyName({ name: 'Ada', people: [1] as never }), 'Ada'); });
test('nobody asks for a lift until Schlooper is on, and an offer runs out', () => { const x = set(1); x.rides.on = false; assert.deepEqual(until(x, 'offer', 40), ['never offer']); x.rides.on = true; assert.deepEqual(until(x, 'offer', 60), ['offer']); assert.deepEqual(until(x, 'gone', OFFER + 2), ['gone']); assert.equal(x.rides.ride, null); });
/** Cuts an offer down to one party bound for one place. */
const only = (r: Ride, from: string, to: string) => { const at = (n: string) => world.meta.places.find((p) => p.n === n)!; r.from = at(from); r.to = at(to); r.parties.length = 1; r.parties[0].from = r.from; r.parties[0].to = r.to; r.way = [r.to]; };
test('most trips carry several parties to different docks, all within the seats and all paying', () => {
  const { sim, rides } = set(5); rides.count = 10; let shared = 0, apart = 0; for (let i = 0; i < 200; i++) {
    rides.ride = null; while (!rides.ride) rides.step(sim, 1); const r = rides.ride as unknown as Ride; if (r.parties.length > 1) shared++; if (r.way.length > 1) apart++; assert.ok(heads(r.parties) >= 1 && heads(r.parties) <= CREW); assert.equal(r.to, r.parties[0].to); assert.equal(new Set(r.parties.map((p) => p.name)).size, r.parties.length);
    for (const p of r.parties) { assert.notEqual(p.to.n, r.from.n); assert.ok(p.people.length >= 1); assert.ok(p.fare >= 15 && p.fare < 400, `${p.fare}`); } assert.equal(r.way.length, r.parties.filter((p, k) => p.to !== r.parties[k - 1]?.to).length, 'each dock is visited once');
  } assert.ok(shared > 130 && shared < 185, `${shared}`); assert.ok(apart > 110, `${apart}`); assert.equal(listed(['Ada', 'Ben', 'Cleo']), 'Ada, Ben and Cleo');
});
test('the boat fetches a party, takes them across and is paid with a tip', () => {
  const x = set(3); until(x, 'offer', 60); only(x.rides.ride!, 'Foghorn Rock', 'Argyle Pier'); x.rides.accept(x.sim); assert.ok(x.sim.ap.engaged); const said = until(x, 'paid', 2400);
  assert.deepEqual(said.filter((s) => !['chat', 'call', 'gone'].includes(s)), ['boarding', 'aboard', 'paid']); const p = x.rides.last!; assert.equal(p.to, 'Argyle Pier'); assert.ok(p.stars >= 4, `${p.stars}`); assert.ok(p.tip > 0); assert.equal(x.rides.total, p.fare + p.tip); assert.equal(x.rides.count, 1);
});
test('a shared trip calls at each dock in turn, and everyone pays where they get off', () => {
  const x = set(5); until(x, 'offer', 60); const r = x.rides.ride!; while (r.parties.length < 2) r.parties.push({ ...r.parties[0], name: 'Zed' }); r.parties.length = 2; r.joins = 9; const [a, b] = r.parties, at = (n: string) => world.meta.places.find((p) => p.n === n)!; r.from = at('Argyle Pier'); r.to = a.to = at('Foghorn Rock'); b.to = at('Fort Thimble'); a.from = b.from = r.from; r.way = [a.to, b.to]; const due = worth(r.parties); x.rides.accept(x.sim);
  assert.ok(until(x, 'paid', 1500).includes('paid')); const first = x.rides.last!; assert.deepEqual([first.to, first.fare, x.rides.count], ['Foghorn Rock', a.fare, 0]); assert.deepEqual(waiting(r), [b]); assert.ok(x.rides.busy);
  assert.deepEqual(until(x, 'next', 30), ['next']); assert.equal(x.sim.ap.goal!.name, 'Fort Thimble'); assert.ok(x.sim.ap.engaged); assert.ok(until(x, 'paid', 2400).includes('paid')); const second = x.rides.last!; assert.equal(second.to, 'Fort Thimble'); assert.equal(first.fare + second.fare, due); assert.equal(x.rides.count, 1); assert.equal(x.rides.busy, false); assert.equal(x.rides.total, due + first.tip + second.tip);
});
test('a rough trip costs stars and the tip, and a cancelled one pays nothing', () => {
  const x = set(4); until(x, 'offer', 60); only(x.rides.ride!, 'Argyle Pier', 'Foghorn Rock'); x.rides.accept(x.sim); assert.ok(until(x, 'aboard', 40).includes('aboard')); const r = x.rides.ride!; x.sim.stats.collisions += 2; x.sim.body.hull = 0.75; x.rides.step(x.sim, 1 / 30); assert.ok(r.parties[0].stars < 3, `${r.parties[0].stars}`);
  x.rides.cancel(x.sim); assert.ok(r.void); assert.ok(until(x, 'left', 2000).includes('left')); assert.equal(x.rides.total, 0); assert.ok(x.rides.rating < 5);
});
test('the first rides are short hops from her own dock or one nearby, and longer ones come later', () => {
  const { sim, rides } = set(6), len = () => { rides.ride = null; while (!rides.ride) rides.step(sim, 1); return rides.ride as unknown as Ride; }; let home = 0; for (let i = 0; i < 60; i++) { const r = len(); if (r.from.n === 'Argyle Pier') home++; else { assert.ok(r.away > 0.5 && r.away < 2.6, `${r.away}`); } for (const p of r.parties) assert.ok(p.nmi < 1.85, `${p.nmi}`); assert.ok(r.parties.length <= 2); } assert.ok(home > 15 && home < 45, `${home} of 60 at her own dock`);
  assert.ok(reachOf(4) > reachOf(0)); rides.count = 10; let far = 0; for (let i = 0; i < 80; i++) far = Math.max(far, ...len().parties.map((p) => p.nmi)); assert.ok(far > 4, `${far}`);
});
test('it can all be done by hand, with self-driving switched off', () => {
  const x = set(7); x.sim.selfDriving = false; until(x, 'offer', 60); only(x.rides.ride!, 'Argyle Pier', 'Foghorn Rock'); x.rides.accept(x.sim); assert.equal(x.sim.ap.engaged, false); assert.ok(until(x, 'aboard', 40).includes('aboard')); const r = x.rides.ride!; assert.equal(x.sim.ap.engaged, false); assert.equal(x.sim.ap.goal!.name, r.to.n); assert.equal(x.rides.astray(x.sim), null);
  // Somewhere else first: the way back is offered, and nobody is taken there without being asked.
  x.sim.startAtBerth(stations(world).find((s) => s.name !== r.to.n && s.name !== r.from.n)!.berths[0]); x.sim.setDestination(null); assert.deepEqual(until(x, 'paid', 30).filter((s) => s !== 'chat'), ['never paid']); assert.equal(x.rides.astray(x.sim)!.n, r.to.n); x.rides.back(x.sim); assert.equal(x.sim.ap.goal!.name, r.to.n); assert.equal(x.sim.ap.engaged, false);
  x.sim.startAtBerth(stations(world).find((s) => s.name === r.to.n)!.berths[0]); assert.ok(until(x, 'paid', 5).includes('paid')); assert.ok(!/driving/i.test(x.rides.last!.said));
});
test('a ride is written down and picked up again after a reload', () => {
  const x = set(8); until(x, 'offer', 60); only(x.rides.ride!, 'Argyle Pier', 'Bellwether'); assert.equal(x.rides.save(), ''); x.rides.accept(x.sim); until(x, 'aboard', 40); const s = x.rides.save(), y = set(9); y.rides.load(s, y.sim); assert.deepEqual(JSON.parse(y.rides.save()), JSON.parse(s)); for (const bad of [null, '', '{', '{"leg":"ride"}', s.replace(x.rides.ride!.to.n, 'Atlantis')]) { const z = set(9); z.rides.load(bad, z.sim); assert.equal(z.rides.ride, null); }
});
test('one bad ride does not ruin a good name, and losing the boat costs the fare', () => {
  const x = set(4); x.rides.count = 0; until(x, 'offer', 60); only(x.rides.ride!, 'Argyle Pier', 'Bellwether'); x.rides.accept(x.sim); until(x, 'aboard', 40); x.sim.over = { kind: 'sunk', title: '', detail: '', t: x.sim.t }; x.rides.step(x.sim, DT); assert.equal(x.rides.ride, null); assert.equal(x.rides.total, 0); assert.ok(x.rides.rating < 4.5 && x.rides.rating > 3.5, `${x.rides.rating}`);
});
test('requests thin out while they are turned down, and pick up again once one is taken', () => {
  const x = set(2), wait = () => { let s = 0; while (!x.rides.ride) { x.rides.step(x.sim, 1); s++; } return s; }; wait(); x.rides.decline(); const a = wait(); x.rides.decline(); wait(); x.rides.decline(); const c = wait(); assert.ok(a >= 20, `${a}`); assert.ok(c > a * 1.8, `${a} ${c}`); only(x.rides.ride!, 'Argyle Pier', 'Bellwether'); x.rides.accept(x.sim); x.rides.cancel(x.sim); wait(); x.rides.decline(); assert.ok(wait() < 40);
});
/** Under way on a trip with two stops, with somebody sure to be waiting at the first of them. */
const joining = () => {
  let sure = false; const R = seeded(5), sim = makeSim(world, { density: 0, seed: 5 }), rides = new Rides(() => (sure ? 0.1 : R())), x = { sim, rides }, at = (n: string) => world.meta.places.find((p) => p.n === n)!; sim.startAtBerth(stations(world).find((s) => s.name === 'Argyle Pier')!.berths[0]); rides.on = true; rides.count = 10; until(x, 'offer', 60);
  const r = rides.ride!; r.from = at('Argyle Pier'); r.parties = ['Foghorn Rock', 'Fort Thimble'].map((n, i) => ({ ...r.parties[0], name: `P${i}`, people: r.parties[0].people.slice(0, 1), from: r.from, to: at(n) })); r.to = r.parties[0].to; r.way = r.parties.map((p) => p.to); rides.accept(sim); until(x, 'aboard', 40); sure = true; assert.ok(until(x, 'paid', 1500).includes('paid')); return { x, r };
};
test('somebody new can take the empty seats at a stop, and pays like the rest', () => {
  const { x, r } = joining(), who = waiting(r).find((p) => !p.on)!; assert.ok(who, 'somebody is waiting'); assert.equal(r.joins, 1); assert.equal(r.from.n, 'Foghorn Rock'); assert.notEqual(who.to.n, 'Foghorn Rock'); assert.ok(heads(waiting(r)) <= CREW);
  assert.deepEqual(until(x, 'joined', 30), ['joined']); const y = set(9); y.rides.load(x.rides.save(), y.sim); assert.deepEqual(JSON.parse(y.rides.save()), JSON.parse(x.rides.save())); assert.deepEqual(until(x, 'next', 30), ['next']); assert.ok(waiting(r).every((p) => p.on)); assert.ok(x.sim.ap.engaged); const all = worth(r.parties);
  let got = x.rides.last!.fare; for (let k = 0; k < 5 && x.rides.count < 11; k++) { until(x, 'paid', 3000); got += x.rides.last!.fare; } assert.equal(x.rides.count, 11); assert.equal(got, worth(r.parties)); assert.ok(got >= all); assert.ok(r.joins <= 2);
});
test('casting off early, or calling it off, leaves behind whoever had not got on', () => {
  const a = joining(); a.x.sim.castOff(); a.x.sim.boat.x += 30; a.x.rides.step(a.x.sim, DT); assert.equal(a.r.leg, 'ride'); assert.ok(waiting(a.r).length === 1 && waiting(a.r)[0].on);
  const b = joining(); until(b.x, 'joined', 30); const had = b.x.rides.total; b.x.rides.cancel(b.x.sim); assert.ok(b.r.void); assert.deepEqual(until(b.x, 'left', 5), ['left']); assert.equal(b.x.rides.total, had);
});
test('while she is out with room to spare, somebody at a nearby dock can ask to be picked up too', () => {
  const sim = makeSim(world, { density: 0, seed: 3 }), rides = new Rides(seeded(3)), x = { sim, rides }; sim.startAtBerth(stations(world).find((s) => s.name === 'Argyle Pier')!.berths[0]); rides.on = true; rides.count = 10; until(x, 'offer', 60); const r = rides.ride!; only(r, 'Argyle Pier', 'Bellwether'); r.parties[0].people.length = 1; rides.accept(sim); until(x, 'aboard', 40);
  assert.ok(until(x, 'call', 400).includes('call')); const c = rides.call!, was = r.parties[0]; assert.notEqual(c.party.from.n, 'Argyle Pier'); assert.notEqual(c.party.from.n, 'Bellwether'); assert.ok(c.away < 5000 && c.party.people.length <= 5); assert.deepEqual(rides.pins.map((p) => [p.at.n, p.ask]), [[c.party.from.n, true]]);
  const before = plan(sim.boat, [was]).off.get(was)!, after = plan(sim.boat, [was, c.party]).off.get(was)!; assert.ok(after - before <= Math.max(1800, before * 0.35), 'nobody aboard goes far out of the way'); rides.accept(sim); assert.equal(rides.call, null); assert.equal(waiting(r).length, 2); assert.ok(r.way.includes(c.party.from)); assert.deepEqual(rides.pins.map((p) => p.ask), [false]); assert.equal(sim.ap.goal!.name, r.to.n);
  for (let k = 0; k < 6 && rides.count < 11; k++) until(x, 'paid', 3000); assert.equal(rides.count, 11); assert.ok(r.parties.every((p) => p.on && p.out)); assert.equal(rides.total >= worth(r.parties), true);
});
test('a request that is turned down or forgotten changes nothing for those aboard', () => {
  const x = set(3); x.rides.count = 10; until(x, 'offer', 60); const r = x.rides.ride!; only(r, 'Argyle Pier', 'Bellwether'); r.parties[0].people.length = 1; x.rides.accept(x.sim); until(x, 'aboard', 40); until(x, 'call', 400); assert.ok(x.rides.call); x.rides.decline(); assert.equal(x.rides.call, null); assert.equal(r.parties.length, 1); assert.equal(r.leg, 'ride');
  const said = until(x, 'gone', 600); if (said.includes('gone')) assert.equal(r.parties.length, 1); assert.ok(x.rides.ride === r);
});
test('the way round picks people up before it drops them', () => {
  const at = (n: string) => world.meta.places.find((p) => p.n === n)!, P = (from: string, to: string, on: boolean) => ({ name: from, people: [], from: at(from), to: at(to), nmi: 1, fare: 1, on, out: false }) as unknown as Party, a = P('Pepperwood', 'Bellwether', true), b = P('Juniper Cove', 'Bellwether', false);
  assert.deepEqual(plan(at('Fort Thimble'), [a, b]).way.map((p) => p.n), ['Juniper Cove', 'Bellwether']); assert.deepEqual(plan(at('Fort Thimble'), [a]).way.map((p) => p.n), ['Bellwether']); assert.deepEqual(plan(at('Fort Thimble'), []).way, []);
});
test('with people aboard she leaves as soon as the battery will get them there, not when it is full', () => {
  const go = (cash: number, limit: number) => {
    const x = set(3), purse = new Purse(); purse.cash = cash; purse.limit = limit; x.sim.ap.profile = 'Hurry'; until(x, 'offer', 60); only(x.rides.ride!, 'Argyle Pier', 'Pepperwood'); x.sim.charge = 0.12; x.rides.accept(x.sim); let told = 0, left = 0, at = 0, t = 0;
    for (; t < 1500 && !x.rides.last; t += DT) { x.sim.step(); purse.step(x.sim); x.rides.step(x.sim, DT); told = Math.max(told, x.rides.topUp); if (!left && !x.sim.moored) { left = t; at = x.sim.charge; } } assert.ok(x.rides.last, `dropped off, with $${cash} and a limit of ${limit}`); assert.equal(x.sim.stats.failures, 0); assert.ok(x.sim.charge > 0.04, `${x.sim.charge} left`); assert.ok(at < 0.4, `left at ${at}`); assert.ok(told > 0.12 && told < 0.4, `${told}`); return left;
  };
  assert.ok(go(500, 1) < 100); go(0, 1); go(500, 0.4); // nothing in hand, or a low charge limit, must not keep them waiting for ever
});
test('a tow in the middle of a ride keeps them aboard, costs them the time, and she can carry on from the marina', () => {
  const x = set(3); until(x, 'offer', 60); only(x.rides.ride!, 'Argyle Pier', 'Foghorn Rock'); x.rides.accept(x.sim); assert.ok(until(x, 'aboard', 60).includes('aboard')); until(x, 'nothing', 60); const r = x.rides.ride!, before = r.clock; x.sim.ap.disengage(); x.rides.step(x.sim, DT); x.sim.body.hull = 0.3;
  const n = x.sim.tow(); x.rides.towed(x.sim, 500); assert.ok(stations(world).find((s) => s.name === n)!.marina); assert.equal(x.rides.ride, r); assert.ok(r.clock >= before + 500); assert.ok(x.rides.texts.length > 0, 'they have something to say about it');
  assert.equal(x.rides.astray(x.sim)!.n, 'Foghorn Rock'); x.rides.back(x.sim); assert.ok(until(x, 'paid', 3000).includes('paid'));
});
