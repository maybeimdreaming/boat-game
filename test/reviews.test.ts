// Reviews: what costs stars, what earns a bigger tip, and that every review says why.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { Rides, waiting, type Ride } from '../src/sim/rides.ts';
import { KEPT, advice, readReviews, reasons, spread, speedTip, tipFor, waitCost, words, type Review, type Trip } from '../src/sim/reviews.ts';
import { stations } from '../src/sim/stations.ts';

const world = loadWorld(), seeded = (s: number) => () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; }, trip = (o: Partial<Trip> = {}): Trip => ({ eta: 300, wait: 290, at: 0, due: 900, held: 0, lost: {}, stars: 5, ...o }), first = <T>(a: readonly T[]) => a[0], say = (p: Trip, clock: number) => reasons(p, clock).map((w) => `${w.good ? '+' : '-'}${w.text}`);
const at = (n: string) => world.meta.places.find((p) => p.n === n)!;
/** A single party from Argyle Pier to Foghorn Rock, already accepted. */
const ride = (seed = 3) => {
  const sim = makeSim(world, { density: 0, seed }), rides = new Rides(seeded(seed)); sim.startAtBerth(stations(world).find((s) => s.name === 'Argyle Pier')!.berths[0]); rides.on = true; while (!rides.ride) { sim.step(); rides.step(sim, 1 / 30); } const r = rides.ride as Ride; r.parties.length = 1; r.from = r.parties[0].from = at('Argyle Pier'); r.to = r.parties[0].to = at('Foghorn Rock'); r.way = [r.to]; r.joins = 9; rides.accept(sim);
  const go = (want: string, sec: number) => { for (let i = 0; i < sec * 30; i++) { sim.step(); if (rides.step(sim, 1 / 30) === want) return true; } return false; }; return { sim, rides, r, p: r.parties[0], go };
};
test('waiting past the estimate costs stars, up to two, and a minute is let go', () => { assert.equal(waitCost(trip({ wait: 350 })), 0); assert.ok(Math.abs(waitCost(trip({ wait: 540 })) - 0.9) < 1e-9); assert.equal(waitCost(trip({ wait: 5000 })), 2); });
test('a review gives its reasons, the worst first, and names what went well', () => {
  assert.deepEqual(say(trip({ wait: 120 }), 600), ['+Picked up 3 min early', '+Arrived 5 min early', '+Smooth ride']); assert.deepEqual(say(trip({ wait: 540, lost: { wait: 0.9, late: 1.4, bump: 0.5 }, held: 240 }), 1500), ['-Arrived 10 min late, after 4 min of charging', '-Picked up 4 min late', '-You bumped into something']); assert.deepEqual(say(trip(), 880), ['+Smooth ride']);
  assert.match(words(trip({ lost: { late: 1 } }), 1500, first, () => true), /said 15 minutes. It took 25/); assert.match(words(trip({ wait: 600, lost: { wait: 1 } }), 900, first, () => true), /10 minutes/);
});
test('stars and pleasant surprises decide the tip', () => { assert.equal(tipFor(100, 2.5, 3), 0); assert.ok(tipFor(100, 5, 0) > tipFor(100, 4, 0)); assert.ok(tipFor(100, 5, 3) > tipFor(100, 5, 0) * 1.5); assert.equal(speedTip(100, 5, 0.9), 0); assert.ok(speedTip(100, 5, 0.7) > 25); assert.equal(speedTip(100, 5, 0.2), 60); assert.equal(speedTip(100, 2.5, 0.5), 0); assert.ok(speedTip(100, 4, 0.7) < speedTip(100, 5, 0.7)); });
test('Hurry beats the estimate and earns a speed tip, and switching to a faster pace late does not count as early', () => {
  const run = (profile: 'Standard' | 'Hurry', start = profile as 'Sloth' | 'Standard' | 'Hurry') => { const x = ride(); x.p.to = x.r.to = at('Pepperwood'); x.r.way = [x.r.to]; x.p.due = (Math.hypot(x.r.to.x - x.r.from.x, x.r.to.y - x.r.from.y) * 1.12) / ((start === 'Sloth' ? 9 : 21) * 0.45) + 110; x.sim.ap.profile = start; assert.ok(x.go('aboard', 60)); x.go('never', 5); x.sim.ap.profile = profile; assert.ok(x.go('paid', 2000)); return { fast: x.rides.last!.fast / x.p.fare, est: x.p.due }; };
  const std = run('Standard'), quick = run('Hurry'), late = run('Hurry', 'Sloth'); assert.ok(std.fast < 0.35, `${std.fast}`); assert.ok(quick.fast > std.fast + 0.1, `${quick.fast} ${std.fast}`); assert.ok(late.fast < quick.fast + 0.05 && late.est < quick.est * 1.1, `${late.fast} ${late.est} ${quick.est}`);
});
test('a good trip gets a good review, and it is kept across a reload', () => {
  const x = ride(); assert.ok(x.go('paid', 1500)); const [v] = x.rides.reviews; assert.ok(v.stars >= 4.5, `${v.stars}`); assert.equal(v.to, 'Foghorn Rock'); assert.ok(v.why.some((w) => w.good)); assert.equal(v.tip, x.rides.last!.tip); assert.equal(x.rides.tips, v.tip); assert.equal(x.rides.people, x.p.people.length);
  const y = new Rides(); y.readLog(x.rides.log()); assert.deepEqual([y.reviews, y.people, y.tips], [x.rides.reviews, x.rides.people, x.rides.tips]); for (const bad of [null, '', '{', '{"reviews":[{"name":1}]}', '[]']) { const z = new Rides(); z.readLog(bad); assert.deepEqual(z.reviews, []); }
});
test('a slow pickup, a late arrival and a bump each show up in the review', () => {
  const x = ride(); x.p.wait = x.p.eta + 400; assert.ok(x.go('aboard', 60)); assert.ok(x.p.stars < 4 && x.p.stars > 2.5, `${x.p.stars}`); x.r.clock = x.p.due + 500; x.go('never', 60); assert.ok((x.p.lost.late ?? 0) > 0.1); x.r.clock += 300; x.p.lost.late = 0.6; x.sim.stats.collisions++; assert.ok(x.go('paid', 1500)); const t = x.rides.reviews[0].why.map((w) => w.text).join('; '); assert.match(t, /Picked up \d+ min late/); assert.match(t, /Arrived \d+ min late/); assert.match(t, /bumped|hit/); assert.ok(x.rides.reviews[0].stars < 3.5); assert.equal(x.rides.reviews[0].tip, 0);
});
test('calling off a ride with people aboard leaves one star, and before they board it costs nothing', () => { const x = ride(); x.rides.cancel(x.sim); assert.equal(x.rides.rating, 5); assert.equal(x.rides.reviews.length, 0); const y = ride(); y.go('aboard', 60); y.rides.cancel(y.sim); assert.equal(y.rides.reviews[0].stars, 1); assert.ok(y.rides.rating < 5); assert.match(y.rides.reviews[0].why[0].text, /cancelled/); });
test('a good name brings requests sooner, and more on each trip', () => {
  const run = (rating: number) => { const sim = makeSim(world, { density: 0, seed: 5 }), rides = new Rides(seeded(5)); rides.on = true; rides.count = 10; let t = 0, n = 0, busy = 0; for (let i = 0; i < 150; i++) { rides.rating = rating; rides.ride = null; while (!rides.ride) { rides.step(sim, 1); t++; } const r = rides.ride as Ride; n += waiting(r).length; if (r.busy > 1) busy++; } return { t, n, busy }; }, good = run(5), bad = run(2.5); assert.ok(good.t < bad.t * 0.8, `${good.t} ${bad.t}`); assert.ok(good.n > bad.n * 1.1, `${good.n} ${bad.n}`); assert.ok(good.busy > bad.busy, `${good.busy} ${bad.busy}`);
});
test('the page can count stars, keep a limit and give advice', () => {
  const v = (stars: number, text: string): Review => ({ name: 'Ada', from: 'A', to: 'B', stars, tip: 0, fast: 0, text: 'x', why: [{ text, good: false }] }), l = [v(5, 'x'), v(4.5, 'Arrived 4 min late'), v(3, 'Arrived 9 min late'), v(1, 'Picked up 3 min late')]; assert.deepEqual(spread(l), [2, 0, 1, 0, 1]); assert.match(advice(l), /late/); assert.equal(advice(l.slice(0, 2)), ''); assert.equal(readReviews(Array.from({ length: 50 }, () => l[0])).length, KEPT);
});
test('unavoidable bridge holds and bad-weather slowdowns extend passenger estimates fairly on Standard', () => {
  const x = ride(); assert.ok(x.go('aboard', 60));
  x.sim.castOff(); x.sim.ap.engaged = true; x.sim.ap.status = 'Waiting for Lift Bridge';
  const before = x.p.due;
  for (let i = 0; i < 60; i++) x.rides.step(x.sim, 1);
  assert.ok(x.p.due >= before + 59, `bridge hold extends due (${before} -> ${x.p.due})`);
  assert.equal(x.p.lost.late ?? 0, 0, 'no late penalty while held by a drawbridge');

  // Poor weather slowdown extends due proportionally when skyKn caps speed below Standard.
  const wxSim = makeSim(world, { density: 0, seed: 3, weather: true });
  wxSim.startAtBerth(stations(world).find((s) => s.name === 'Argyle Pier')!.berths[0]);
  const wxRides = new Rides(seeded(3)); wxRides.on = true;
  while (!wxRides.ride) { wxSim.step(); wxRides.step(wxSim, 1 / 30); }
  const wr = wxRides.ride as Ride; wr.parties.length = 1; wr.from = wr.parties[0].from = at('Argyle Pier'); wr.to = wr.parties[0].to = at('Foghorn Rock'); wr.way = [wr.to]; wr.joins = 9;
  wxRides.accept(wxSim);
  for (let i = 0; i < 60 * 30 && wr.leg !== 'ride'; i++) { wxSim.step(); wxRides.step(wxSim, 1 / 30); }
  wxSim.castOff(); wxSim.ap.engaged = true; wxSim.ap.status = 'Cruising';
  wxSim.weather!.here.sight = 260; wxSim.weather!.here.fog = 0.85; wxSim.weather!.here.squall = 0.5;
  const due0 = wr.parties[0].due;
  for (let i = 0; i < 60; i++) wxRides.step(wxSim, 1);
  assert.ok(wr.parties[0].due > due0 + 15, `severe weather extends due (${due0} -> ${wr.parties[0].due})`);
});
