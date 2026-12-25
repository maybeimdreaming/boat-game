// Things that once went wrong, found by going over the whole game at once. Each of these failed before it was put right.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { PROFILES } from '../src/sim/autopilot.ts';
import { sound } from '../src/sim/damage.ts';
import { Deckster } from '../src/sim/deckster.ts';
import { Hunt } from '../src/sim/hunt.ts';
import { Police } from '../src/sim/police.ts';
import { FOUND } from '../src/sim/reader.ts';
import { Rides, waiting, type Ride } from '../src/sim/rides.ts';
import { read, restore, save } from '../src/sim/save.ts';
import { Sim } from '../src/sim/sim.ts';
import { Purse, stations } from '../src/sim/stations.ts';
import { DAY_PRICE, Subscription } from '../src/sim/subscription.ts';
import { Hazards } from '../src/sim/hazards.ts';
import { Traffic, rng } from '../src/sim/traffic.ts';
import { Weather } from '../src/sim/weather.ts';

const world = loadWorld(), coast = loadWorld('flamingo'), at = (n: string, w = world) => w.meta.places.find((p) => p.n === n)!;
const calm = (w = world) => makeSim(w, { density: 0, seed: 3, wind: 2, tide: 0 }), run = (sim: Sim, sec: number, until: () => boolean = () => false) => { for (let i = 0; i < sec * 30 && !until(); i++) sim.step(); };
const berth = (n: string, w = world) => stations(w).find((s) => s.name === n)!.berths[0], put = (sim: Sim, x: number, y: number, h = 0) => { sim.moored = sim.anchor = null; Object.assign(sim.boat, { x, y, h, vx: 0, vy: 0, r: 0 }); };

test('news is read once, however much of it there has been', () => {
  const sim = calm(); let n = 0; const seen: string[] = []; for (let i = 0; i < 950; i++) { sim.emit('ticket', String(i)); if (i % 7 === 0 || i === 949) for (n = Math.max(n, sim.dropped); n < sim.dropped + sim.events.length; n++) seen.push(sim.events[n - sim.dropped].msg); } assert.equal(seen.length, 950); assert.equal(new Set(seen).size, 950); assert.ok(sim.events.length <= 200);
});
test('once she is mended and charged at a dock she counts as quick again', () => {
  const sim = calm(), full = sim.ap.cruiseKn; sim.ap.limpKn = 8; run(sim, 1); assert.equal(sim.ap.cruiseKn, full); sim.body.hull = 0.2; run(sim, 1); assert.ok(sim.ap.cruiseKn < 13, 'but not while she is broken'); sim.body = sound(); run(sim, 1); assert.equal(sim.ap.cruiseKn, full);
});
test('a line round the propeller is cut away at the dock too, and a tow or a new start clears it', () => {
  const sim = calm(); sim.fouled = 5; run(sim, 6); assert.equal(sim.fouled, 0); assert.equal(sim.events.at(-1)!.msg, 'Propeller clear'); sim.fouled = 20; sim.restart(); assert.equal(sim.fouled, 0); sim.fouled = 20; sim.tow(); assert.equal(sim.fouled, 0);
});
test('changing the speed profile on the way counts for the rest of the route', () => {
  const go = (first: keyof typeof PROFILES, then: keyof typeof PROFILES) => { const sim = calm(), p = at('Argyle Pier'); sim.ap.profile = first; sim.setDestination(sim.resolve(p.x, p.y, p.n, 'dock')); sim.ap.profile = then; return sim.ap.eta(); }; assert.equal(go('Chill', 'Hurry'), go('Hurry', 'Hurry')); assert.equal(go('Hurry', 'Chill'), go('Chill', 'Chill')); assert.ok(go('Hurry', 'Hurry') < go('Chill', 'Chill'));
});
test('a route that turns up after the trip was called off is thrown away', async () => {
  const p = at('Argyle Pier'), sim = new Sim(world, { density: 0, seed: 1, plan: (x, y, X, Y) => Promise.resolve([x, y, X, Y]) }); sim.startAtBerth(berth('Pepperwood')); sim.setDestination(sim.resolve(p.x, p.y, p.n, 'dock')); sim.setDestination(null); await new Promise((ok) => setTimeout(ok, 5)); assert.equal(sim.ap.path, null);
});
test('paying for repairs mends the sides as well', () => {
  const sim = calm(), purse = new Purse(); purse.cash = 5000; sim.body = { ...sound(), hull: 0.55, port: 0.675 }; purse.step(sim); purse.repairing = true; let done = false; for (let i = 0; i < 600 * 30 && !done; i++) { sim.step(); done = purse.step(sim) === 'repaired'; } assert.ok(done); assert.deepEqual(sim.body, sound());
});
test('a stop already being paid for on credit stays so after a reload, with no second fee', () => {
  const sim = calm(), purse = new Purse(); purse.cash = -20; sim.charge = 0.2; purse.step(sim); purse.lend = true; for (let i = 0; i < 900; i++) { sim.step(); purse.step(sim); } assert.ok(purse.owing && purse.paid); assert.equal(purse.level, 1);
  const next = new Purse(); next.cash = purse.cash; next.level = purse.level; next.again(sim, purse.paid); const was = sim.charge; for (let i = 0; i < 900; i++) { sim.step(); next.step(sim); } assert.ok(sim.charge > was + 0.05, 'still charging'); assert.equal(next.level, 1); sim.moored = null; next.step(sim); assert.equal(next.owing, false);
});
test('the subscription neither runs out nor renews on the card that says the trip is over', () => {
  const sim = calm(), purse = new Purse(), plan = new Subscription(); purse.cash = 100; plan.left = 0.5; sim.over = { kind: 'sunk', title: '', detail: '', t: 0 }; assert.equal(plan.step(sim, purse, 1), null); assert.equal(purse.cash, 100); sim.over = null; assert.equal(plan.step(sim, purse, 1), 'renewed'); assert.equal(purse.cash, 100 - DAY_PRICE);
});
test('the fine on the card is the fine that is charged, and the peace after a ticket outlasts a reload', () => {
  const sim = calm(), law = (sim.police = new Police()); law.worst = 20; law.heat = 5; sim.over = { kind: 'police', title: '', detail: '', t: 0 }; const fine = law.fine; run(sim, 60); assert.equal(law.fine, fine);
  law.rest = 500; const s = read(JSON.stringify(save(sim, law)), world)!, back = new Police(); restore(calm(), s, back); assert.equal(back.rest, 500); delete s.law!.rest; restore(calm(), s, back); assert.equal(back.rest, 0, 'older saves say nothing about it');
});
test('no patrol goes round and round one spot for want of somewhere to go', () => {
  for (const [x, y] of [[-4525, 17_229], [-7562, 898]]) { // both were found going in circles: one past the edge of its beat with land the way home, one in a tight corner
    const sim = calm(coast), law = new Police(), L = law as unknown as { homes: { x: number; y: number }[]; beats: Map<number, unknown>; round(s: Sim, u: object, dt: number): void }; law.step(sim, 1 / 30); const near = L.homes.map((h, i) => [Math.hypot(h.x - x, h.y - y), i]).sort((a, b) => a[0] - b[0])[0][1], u = law.units[near]; Object.assign(u, { x, y, spd: 0 }); L.beats.delete(u.id);
    let far = 0; for (let i = 0; i < 600 * 30; i++) { L.round(sim, u, 1 / 30); far = Math.max(far, Math.hypot(u.x - x, u.y - y)); } assert.ok(far > 200, `${far.toFixed(0)} m`);
  }
});
test('patrols that close in never start on a pier or the shore', () => {
  for (const [w, names] of [[world, ['Foghorn Rock', 'Argyle Pier', 'Pepperwood', 'Ropewalk Harbor']], [coast, ['Pelican Cut Marina', 'Flamingo Marina']]] as const) for (const n of names) { const sim = calm(w), law = (sim.police = new Police()); sim.startAtBerth(berth(n, w)); law.step(sim, 1 / 30); law.surround(sim); for (const { v } of law.raid!.posts) assert.ok(w.clearance(v.x, v.y) > 8, `${n}: ${w.clearance(v.x, v.y)}`); }
});
test('an errand at sea waits until she is back at the spot, and is off if nobody comes', () => {
  const sim = calm(coast), rides = new Rides(rng(3)), guest = new Deckster(rng(4), null, '3'), law = (sim.police = new Police()); rides.guest = guest; rides.on = true; sim.startAtBerth(berth('Pelican Cut Marina', coast)); const r = (rides.ride = guest.find(sim, rides)) as Ride, o = r.odd!; assert.ok(o); r.leg = 'ride'; r.parties[0].on = true; r.drive = false; put(sim, o.spot.x, o.spot.y);
  const go = (sec: number, until: () => boolean = () => false) => { for (let i = 0; i < sec * 30 && !until(); i++) { sim.step(); rides.step(sim, 1 / 30); } }; go(60, () => o.gone === 1); assert.equal(o.gone, 1); sim.startAtBerth(berth('Pelican Cut Marina', coast)); go(60); assert.equal(o.gone, 1, 'nothing goes over at a dock'); assert.equal(o.stage, 'out'); assert.equal(law.holding, false);
  put(sim, o.spot.x, o.spot.y); go(90, () => law.holding); assert.ok(law.holding); assert.equal(o.gone, o.bags); law.clear(); go(1); assert.equal(guest.caught, false, 'called off'); assert.equal(o.stage, 'back');
});
const riding = (seed: number) => { const sim = calm(), rides = new Rides(rng(seed)); rides.on = true; sim.startAtBerth(berth('Argyle Pier')); while (!rides.ride) { rides.rest = 0; rides.step(sim, 1); } return { sim, rides, r: rides.ride as Ride }; };
test('calling a ride off takes any request and any wait for charge with it', () => {
  const { sim, rides, r } = riding(5); r.leg = 'ride'; for (const p of r.parties) p.on = false; rides.call = { party: r.parties[0], extra: 0, away: 0, t: 0 }; rides.topUp = 0.5; rides.cancel(sim); assert.deepEqual([rides.ride, rides.call, rides.topUp], [null, null, 0]);
});
test('a reload while the last of them step off leaves no ride behind, and a ticket from before is not held against this one', () => {
  const { sim, rides, r } = riding(6); r.leg = 'leave'; for (const p of r.parties) p.on = p.out = true; const text = rides.save(), next = new Rides(); next.load(text, sim); assert.equal(next.ride, null);
  const y = riding(7); y.r.leg = 'board'; y.r.t = 99; y.r.from = y.r.parties[0].from; y.rides.step(y.sim, 1 / 30); assert.equal(y.r.leg, 'ride'); y.sim.police = new Police(); y.sim.police.tickets = 3; y.rides.step(y.sim, 1 / 30); assert.ok(waiting(y.r).every((p) => p.stars === 5 && !p.lost.ticket)); y.sim.police.tickets = 4; y.rides.step(y.sim, 1 / 30); assert.ok(waiting(y.r).filter((p) => p.on).every((p) => p.lost.ticket), 'this one is');
});
test('every squall is announced, not only the first that misses', () => {
  const w = new Weather(world, 1), cells = (w as unknown as { cells: object[] }).cells; let said = 0; for (let k = 0; k < 3; k++) { cells.length = 0; (w as unknown as { next: number; left: number }).next = 1e6; (w as unknown as { left: number }).left = 1e6; cells.push({ k: 'squall', x: -2500, y: 645, r: 600, vx: 8, vy: 0, age: 0, life: 600 }); for (let t = 0; t < 800; t += 0.2) if (w.step(0.2, 0, 0) === 'Squall on the way') said++; } assert.equal(said, 3);
});
test('a bridge stays up for somebody waiting close by, without fuss, and closes when they go', () => {
  const sim = makeSim(world, { density: 0, seed: 3, wind: 0, tide: 0 }), b = sim.bridges.list[0], hold = () => put(sim, b.x + b.nx * 36, b.y + b.ny * 36, 0); b.state = 'open'; b.up = 1; b.t = 0; const was = sim.events.length; for (let i = 0; i < 200 * 30; i++) { hold(); sim.bridges.step(sim, 1 / 30); assert.equal(b.state, 'open'); } assert.equal(sim.events.length, was); put(sim, b.x + b.nx * 300, b.y + b.ny * 300); for (let i = 0; i < 60 * 30; i++) sim.bridges.step(sim, 1 / 30); assert.equal(b.state, 'shut');
});
test('the horn is meant for the bridge ahead that is still down', () => {
  const sim = makeSim(coast, { density: 0, seed: 1 }), [a, b] = ['Market Bridge', 'Second Street Bridge'].map((n) => sim.bridges.list.find((q) => q.d.n === n)!), k = 0.2, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, h = Math.atan2(b.x - x, b.y - y); assert.equal(sim.bridges.horn(x, y, undefined, h), b); assert.equal(sim.bridges.horn(x, y, undefined, h + Math.PI), a); a.state = 'open'; assert.equal(sim.bridges.horn(x, y), b);
});
test('a jet ski chased at the shore does not ride up it', () => {
  const tr = new Traffic(coast, 1, 0), h = new Hazards(coast, tr, 1, 1), skis = tr.list.filter((v) => v.kind === 'jetski'); let least = 99; assert.ok(skis.length > 5);
  for (const v of skis) { const own = { x: v.x - 120, y: v.y, vx: 0, vy: 0 }; for (let i = 0; i < 20 * 180; i++) { const dx = v.x - own.x, dy = v.y - own.y, d = Math.hypot(dx, dy) || 1, sp = d > 40 ? 10 : 3; own.vx = (dx / d) * sp; own.vy = (dy / d) * sp; own.x += own.vx * 0.05; own.y += own.vy * 0.05; h.step(0.05, own, 1); least = Math.min(least, coast.depth(v.x, v.y)); } } assert.ok(least > 0.3, `${least} m`);
});
test('what the cameras find is never numbered like something in the game', () => { for (const w of [world, coast]) assert.ok(Math.max(...makeSim(w, { seed: 1, hazards: 1 }).traffic.list.map((v) => v.id)) < FOUND); });
test('a road too low to pass under stops the boat, by hand or by herself, and every opening span is clear of it', () => {
  for (const w of [world, coast]) { let low = 0; for (const s of w.meta.spans ?? []) for (let i = 0; i + 5 < s.p.length; i += 3) { const x = (s.p[i] + s.p[i + 3]) / 2, y = (s.p[i + 1] + s.p[i + 4]) / 2, h = Math.min(s.p[i + 2], s.p[i + 5]); if (h - 1.6 < 5 && Math.hypot(s.p[i] - s.p[i + 3], s.p[i + 1] - s.p[i + 4]) > 14) { low++; assert.ok(w.clearance(x, y) < 10, `${s.n} ${x},${y}`); } } assert.ok(low > 50); }
  const s = world.meta.spans!.find((q) => q.n === 'Cutter Bridge')!; let hit = false; for (let i = 0; i + 5 < s.p.length && !hit; i += 3) { const [ax, ay, , bx, by] = s.p.slice(i), x = (ax + bx) / 2, y = (ay + by) / 2, h = Math.atan2(-(by - ay), bx - ax), fx = Math.sin(h), fy = Math.cos(h); if (world.depth(x - fx * 30, y - fy * 30) < 2.5 || world.depth(x, y) < 2.5) continue; const sim = calm(); put(sim, x - fx * 30, y - fy * 30, (h + 6.2832) % 6.2832); sim.manual.throttle = 0.4; run(sim, 25, () => sim.stats.collisions > 0); hit = true; assert.equal(sim.stats.collisions, 1); assert.match(sim.events.at(-1)!.msg, /low bridge|bridge pier/); } assert.ok(hit);
});
test('a riddle takes the answer however it is put', () => {
  const c = { ...new Hunt().clues[0], id: 'x', map: 'x', answers: ['teapot'] }; for (const say of ['teapot', 'A teapot!', 'it\u2019s a teapot', 'You are a teapot', 'you\u2019re the teapot', 'This is my teapot']) { const h = new Hunt([c]); h.load(JSON.stringify({ v: 1, notes: { x: c.leads.length } })); assert.ok(h.answer(c, say), say); } const h = new Hunt([c]); h.load(JSON.stringify({ v: 1, notes: { x: c.leads.length } })); assert.equal(h.answer(c, 'a kettle'), false);
});
test('the cameras can take a picture of the boats parked at a marina', () => {
  const sim = calm(), fleet = sim.parkedFleet(); assert.ok(fleet.length > 0); sim.eyes.pictures = true;
  for (const v of fleet.slice(0, 3)) for (const [dx, dy, h] of [[0, -45, 0], [0, 45, Math.PI], [-45, 0, Math.PI / 2], [45, 0, -Math.PI / 2]]) { sim.moored = null; Object.assign(sim.boat, { x: v.x + dx, y: v.y + dy, h, vx: 0, vy: 0 }); for (let i = 0; i < 40; i++) sim.eyes.step(sim.world, sim.boat, sim.berthBlockers(), 1 / 30); }
});
test('a boat that has visited a dock finds its way out again, not up the beach', () => {
  const sim = makeSim(world, { seed: 6, weather: true, hazards: 1 }), docked = new Set<number>(); for (let i = 0; i < 30 * 400; i++) { sim.traffic.step(1 / 30, { x: 0, y: 0, vx: 0, vy: 0 }); if (i % 15) continue; for (const v of sim.traffic.list) { if (v.dockPhase === 'docked') docked.add(v.id); assert.ok(world.depth(v.x, v.y) > 0.3, `${v.kind} ${v.id} aground at ${v.x.toFixed(0)}, ${v.y.toFixed(0)}, ${Math.round(i / 30)} s`); } } assert.ok(docked.size > 3);
});
