// Gigs: charters, parcels, cruises, tows and busy harbors.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { GIG_KINDS, Gigs, HOOK_NEAR, SWING, UNLOCK, unmanned, type GigKind } from '../src/sim/gigs.ts';
import { remoteness, viewpoints } from '../src/sim/gigs-places.ts';
import { Rides, fareFor, heads, partyName, type Ride } from '../src/sim/rides.ts';
import type { BoatId } from '../src/sim/boats.ts';
import { DT, type Sim } from '../src/sim/sim.ts';
import { CAREER_GLOBAL_KEYS } from '../src/sim/slots.ts';
import { TRANSFER_KEYS } from '../src/sim/progress.ts';
import { stations } from '../src/sim/stations.ts';
import { rng } from '../src/sim/traffic.ts';
import type { World } from '../src/sim/world.ts';

const world = loadWorld(), at = (n: string, w = world) => stations(w).find((s) => s.name === n)!.berths[0];
interface X { sim: Sim; rides: Rides; gigs: Gigs }
const set = (seed: number, kind: GigKind | null, boat: BoatId = 'yacht', w: World = world): X => {
  const sim = makeSim(w, { density: 0, seed, boat }), rides = new Rides(rng(seed)), gigs = (rides.gigs = new Gigs(rng(seed + 1), null, kind)); rides.on = true; rides.count = 10; rides.seats = sim.spec.seats; return { sim, rides, gigs };
};
const run = (x: X, sec: number, done: (r: string | null) => boolean) => { const said: string[] = []; for (let i = 0; i < sec * 30; i++) { x.sim.step(); const r = x.rides.step(x.sim, DT); if (r) said.push(r); if (done(r)) return said; } assert.fail(`never got there: ${said.join()} ${x.rides.ride?.gig?.stage} ${x.rides.ride?.leg} ${x.sim.ap.status} ${x.sim.events.slice(-4).map((e) => e.msg).join('; ')}`); };
const offer = (x: X): Ride => { run(x, 120, (r) => r === 'offer'); return x.rides.ride!; };
const clean = (x: X) => assert.deepEqual([x.sim.stats.collisions, x.sim.stats.groundings], [0, 0]);

test('nobody new gets a gig, and each kind has its own conditions', () => {
  const x = set(1, null), kinds = () => [...x.gigs.odds(x.sim, x.rides).keys()]; x.rides.count = 0; assert.deepEqual(kinds(), []); assert.equal(x.gigs.find(x.sim, x.rides), null);
  x.rides.count = UNLOCK.parcel; assert.deepEqual(kinds(), ['parcel']); x.rides.count = 20; (x.sim.env() as { sea: number }).sea = 0.5; assert.deepEqual(kinds(), ['vip', 'parcel', 'cruise']); x.rides.rating = 4.4; assert.deepEqual(kinds(), ['parcel', 'cruise']);
  (x.sim.env() as { sea: number }).sea = 1.3; assert.deepEqual(kinds(), ['parcel', 'salvage'], 'rough water strands people and puts off cruises');
  const calm = set(1, null, 'launch'); calm.rides.count = 20; (calm.sim.env() as { sea: number }).sea = 0.5; assert.ok(calm.gigs.odds(calm.sim, calm.rides).has('salvage'), 'the tug gets calls in any weather');
  const evening = set(1, null); (evening.sim.env() as { sea: number }).sea = 0.5; const day = evening.gigs.odds(evening.sim, evening.rides).get('cruise')!; evening.gigs.hour = 18; assert.ok(evening.gigs.odds(evening.sim, evening.rides).get('cruise')! > day);
});
test('without a drill, gigs mix in with ordinary rides', () => {
  const x = set(3, null); let gigs = 0; const seen = new Set<GigKind>(); for (let i = 0; i < 160; i++) { x.rides.ride = null; while (!x.rides.ride) x.rides.step(x.sim, 1); const g = (x.rides.ride as Ride).gig; if (g) { gigs++; seen.add(g.kind); } }
  assert.ok(gigs > 30 && gigs < 100, `${gigs}`); assert.ok(seen.has('vip') && seen.has('parcel') && seen.has('cruise'));
});
for (const id of ['foghorn', 'flamingo', 'great-leaks', 'empire-harbor']) test(`${id} has work of every kind, within the battery and the seats`, () => {
  const w = id === world.meta.id ? world : loadWorld(id); for (const kind of GIG_KINDS) for (const boat of ['runabout', 'launch'] as const) {
    const x = set(4, kind, boat, w); let n = 0; for (let i = 0; i < 8; i++) { const r = x.gigs.find(x.sim, x.rides); if (!r) continue; n++; assert.equal(r.gig!.kind, kind); const p = r.parties[0]; assert.ok(p.fare > 20 && p.fare < 900, `${kind} ${p.fare}`); assert.equal(heads(r.parties) === 0, unmanned(r.gig)); assert.ok(heads(r.parties) <= x.rides.seats); const c = x.gigs.card(r)!; assert.ok(c.title && c.sub && !/undefined|NaN/.test(c.title + c.way + c.sub), JSON.stringify(c)); for (const q of [r.gig!.spot, r.gig!.see]) if (q) assert.ok(w.reachable(q.x, q.y)); }
    assert.ok(n >= 5, `${kind} in ${boat}: ${n} of 8`);
  } assert.ok(viewpoints(w).length > 0);
});

test('a parcel run is collected, delivered and paid, with more for being on time and for the right boat', () => {
  const x = set(5, 'parcel', 'runabout'), r = offer(x), p = r.parties[0]; assert.equal(partyName(p), p.name); x.rides.accept(x.sim); const said = run(x, 3600, (e) => e === 'paid'); assert.ok(said.includes('boarding') && said.includes('aboard')); clean(x);
  const l = x.rides.last!; assert.equal(l.to, r.gig!.home.n); assert.equal(l.why, 'Delivered on time'); assert.equal(l.tip, Math.round(p.fare * 0.4)); assert.equal(x.gigs.done.parcel, 1); assert.equal(x.rides.people, 0); run(x, 60, () => !x.rides.ride);
  const a = set(6, 'parcel', 'runabout').gigs, y = set(6, 'parcel', 'yacht'); const z = set(6, 'parcel', 'runabout'); assert.ok(a.find(z.sim, z.rides)!.parties[0].fare > y.gigs.find(y.sim, y.rides)!.parties[0].fare);
});
test('a late or battered parcel earns less', () => {
  const x = set(5, 'parcel'), r = offer(x); x.rides.accept(x.sim); run(x, 3600, (e) => e === 'aboard'); x.sim.stats.collisions += 3; x.rides.step(x.sim, DT); r.clock = r.parties[0].due + 600; x.sim.ap.disengage(); x.sim.startAtBerth(at(r.gig!.home.n)); assert.equal(x.rides.step(x.sim, DT), 'paid'); assert.ok(x.rides.last!.stars < 4); assert.equal(x.rides.last!.tip, 0); assert.ok(x.rides.rating < 5);
});
test('a cruise passes its landmark, lies to an anchor for a while, and comes home by itself', () => {
  const x = set(7, 'cruise'), r = offer(x), g = r.gig!; x.rides.accept(x.sim); run(x, 5400, () => g.stage === 'wait'); assert.ok(x.sim.anchor || x.sim.ap.phase === 'hold'); const t = x.sim.t; run(x, SWING + 5, () => g.stage === 'back'); assert.ok(x.sim.t - t >= SWING - 1); assert.ok(x.sim.ap.engaged, 'she was driving, so she carries on'); run(x, 5400, (e) => e === 'paid'); clean(x); assert.equal(x.rides.last!.to, g.home.n); assert.ok(x.rides.last!.stars >= 4); assert.equal(x.gigs.done.cruise, 1);
});
test('a cruise can be sailed by hand, and the clock stops if the anchor comes up early', () => {
  const x = set(7, 'cruise'); x.sim.selfDriving = false; const r = offer(x), g = r.gig!; x.sim.startAtBerth(at(r.from.n)); x.rides.accept(x.sim); run(x, 60, (e) => e === 'aboard'); const go = (p: { x: number; y: number }) => { x.sim.moored = null; Object.assign(x.sim.boat, { x: p.x, y: p.y, vx: 0, vy: 0, r: 0 }); };
  if (g.see) { go(g.see); run(x, 5, () => g.stage === 'anchor'); } go(g.spot!); run(x, 2, () => r.say === 'Drop the anchor here'); assert.ok(x.sim.anchorHere()); run(x, 5, () => g.stage === 'wait'); run(x, 12, () => g.t > 10); x.sim.weighAnchor(); const held = g.t; for (let i = 0; i < 90; i++) x.rides.step(x.sim, DT); assert.ok(Math.abs(g.t - held) < 0.2); assert.equal(g.stage, 'wait'); assert.ok(x.sim.anchorHere()); run(x, SWING, () => g.stage === 'back'); assert.equal(x.sim.ap.engaged, false); x.sim.weighAnchor(); x.sim.startAtBerth(at(g.home.n)); assert.equal(x.rides.step(x.sim, DT), 'paid');
});
for (const boat of ['launch', 'yacht'] as const) test(`a stranded boat is found, taken in tow and brought in by the ${boat}`, () => {
  const x = set(8, 'salvage', boat), r = offer(x), g = r.gig!, n = x.sim.traffic.list.length; x.rides.accept(x.sim); x.rides.step(x.sim, DT); assert.equal(r.leg, 'ride'); assert.equal(x.sim.traffic.list.length, n + 1); assert.equal(x.sim.towing, false);
  run(x, 3600, () => g.stage === 'hook'); assert.ok(Math.hypot(x.sim.boat.x - g.hull!.x, x.sim.boat.y - g.hull!.y) < HOOK_NEAR); run(x, 60, () => g.stage === 'tow'); assert.ok(x.sim.towing && x.sim.ap.engaged); assert.ok(!x.sim.berthBlockers().includes(x.sim.astern!.v), 'the cameras do not dodge what is on the line');
  let top = 0, far = 0; run(x, 5400, (e) => { if (x.sim.astern) { top = Math.max(top, x.sim.speedKn); far = Math.max(far, Math.hypot(x.sim.boat.x - x.sim.astern.v.x, x.sim.boat.y - x.sim.astern.v.y)); } return e === 'paid'; }); clean(x); assert.ok(top < (boat === 'launch' ? 16 : 12), `${top}`); assert.ok(far < 90, `${far}`);
  assert.equal(x.sim.astern, null); assert.equal(x.sim.traffic.list.length, n); assert.equal(x.gigs.done.salvage, 1); assert.ok(x.rides.last!.fare === r.parties[0].fare && x.rides.last!.tip > 0);
});
test('a VIP pays well over the usual, minds every bump, and shares with nobody', () => {
  const x = set(9, 'vip'), r = offer(x), p = r.parties[0]; assert.ok(p.fare > fareFor(p.nmi, p.people.length) * 2); x.rides.accept(x.sim); const said = run(x, 5400, (e) => e === 'paid'); clean(x); assert.ok(!said.includes('call') && !said.includes('joined')); assert.equal(r.parties.length, 1); assert.ok(x.rides.last!.stars >= 4.5); assert.ok(x.rides.last!.tip >= p.fare * 0.35); assert.equal(x.gigs.done.vip, 1);
  const cost = (vip: boolean) => { const y = set(9, 'vip'), q = offer(y); y.rides.accept(y.sim); run(y, 3600, (e) => e === 'aboard'); if (!vip) delete q.gig; y.sim.stats.collisions++; y.rides.step(y.sim, DT); return 5 - q.parties[0].stars; }; assert.ok(cost(true) > cost(false));
});

test('every kind is written down mid-job and picked up again after a reload', () => {
  for (const kind of GIG_KINDS) {
    const x = set(10, kind), r = offer(x); assert.equal(x.rides.save(), ''); x.rides.accept(x.sim); run(x, 5400, () => (kind === 'salvage' ? r.gig!.stage === 'tow' : kind === 'cruise' ? r.gig!.stage === 'wait' : r.leg === 'ride')); x.rides.step(x.sim, DT); delete r.say; const s = x.rides.save(), y = set(11, kind); y.rides.load(s, y.sim); assert.deepEqual(JSON.parse(y.rides.save()), JSON.parse(s), kind);
    if (kind === 'salvage') { assert.ok(y.sim.towing); assert.equal(y.sim.astern!.v.x, r.gig!.hull!.x); }
    const j = JSON.parse(s); for (const bad of [{ ...j, gig: { ...j.gig, kind: 'piracy' } }, { ...j, gig: { ...j.gig, stage: 'sideways' } }, { ...j, gig: { ...j.gig, home: { n: 'Atlantis' } } }, { ...j, gig: { ...j.gig, t: null } }]) { const z = set(12, kind); z.rides.load(JSON.stringify(bad), z.sim); assert.equal(z.rides.ride, null); assert.equal(z.sim.astern, null); }
  }
  const g = new Gigs(Math.random, '{"parcel":4,"cruise":-1,"vip":"x"}'); assert.deepEqual(g.done, { vip: 0, parcel: 4, cruise: 0, salvage: 0 }); assert.equal(new Gigs(Math.random, g.save()).done.parcel, 4); for (const t of ['{', 'null', '3']) assert.equal(new Gigs(Math.random, t).done.parcel, 0);
  assert.ok((CAREER_GLOBAL_KEYS as readonly string[]).includes('gigs') && (TRANSFER_KEYS as readonly string[]).includes('gigs'));
});
test('cancelling a tow lets her go, and losing the boat does too', () => {
  for (const how of ['cancel', 'sunk'] as const) { const x = set(8, 'salvage'), r = offer(x), n = x.sim.traffic.list.length; x.rides.accept(x.sim); run(x, 3600, () => r.gig!.stage === 'tow'); if (how === 'cancel') x.rides.cancel(x.sim); else x.sim.over = { kind: 'sunk', title: '', detail: '', t: x.sim.t }; x.rides.step(x.sim, DT); assert.equal(x.rides.ride, null); assert.equal(x.sim.astern, null); assert.equal(x.sim.towing, false); assert.equal(x.sim.traffic.list.length, n); assert.equal(x.rides.total, 0); assert.ok(x.rides.rating < 5); }
});
test('cancelling a cruise puts them ashore at the next dock, unpaid', () => { const x = set(7, 'cruise'); offer(x); x.rides.accept(x.sim); run(x, 3600, (e) => e === 'aboard'); x.rides.cancel(x.sim); assert.ok(x.rides.ride!.void); run(x, 3600, (e) => e === 'left'); assert.equal(x.rides.total, 0); });
test('a busy harbor pays more for a while, and shows on the map until somebody asks', () => {
  const x = set(13, null); x.rides.on = true; x.rides.ride = null; x.gigs.tick(x.sim, x.rides, 200); const s = x.gigs.surge!; assert.ok(s && s.mult >= 1.4 && s.mult <= 2); assert.deepEqual(x.rides.pins, [{ at: s.at, ask: false, hot: true }]);
  let hot = 0; for (let i = 0; i < 60; i++) { x.rides.ride = null; while (!x.rides.ride) x.rides.step(x.sim, 0, 1); const r = x.rides.ride as Ride; if (!r.gig && r.from === s.at) { hot++; assert.equal(r.busy, s.mult); } } assert.ok(hot > 10, `${hot}`); x.gigs.tick(x.sim, x.rides, 600); assert.equal(x.gigs.surge, null);
});
test('islands and dead ends come out as the remotest docks', () => { const docks = world.meta.places.filter((p) => p.mode === 'dock'), l = docks.map((p) => remoteness(p, docks)); assert.ok(Math.max(...l) > Math.min(...l) * 2); });
