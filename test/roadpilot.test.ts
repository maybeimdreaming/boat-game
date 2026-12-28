// Driving herself on land: finding a way along the roads, keeping to them, and stopping for whatever is in the way.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { Cars } from '../src/render/cars.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { unpackStreets } from '../src/sim/city.ts';
import { read, save } from '../src/sim/save.ts';
import { Shore, rideOf } from '../src/sim/shore.ts';
import type { Sim } from '../src/sim/sim.ts';
import type { Road, World } from '../src/sim/world.ts';
import { loadWorld, makeSim } from './load.ts';

const IDS = ['foghorn', 'flamingo', 'great-leaks', 'empire-harbor'], BOATS = ['runabout', 'yacht', 'catamaran', 'launch'] as const;
const town = (id: string) => { const raw = readFileSync(new URL(`../public/data/${id}-city.bin`, import.meta.url)); return unpackCity(new Uint8Array(raw[0] === 0x1f ? gunzipSync(raw) : raw)); };
const lanes = (id: string) => { const raw = readFileSync(new URL(`../public/data/${id}-streets.bin`, import.meta.url)); return unpackStreets(new Uint8Array(raw[0] === 0x1f ? gunzipSync(raw) : raw)); };
const plain = (w: World) => w.meta.roads!.filter((r) => r.e && r.gate === undefined && !r.own && r.h!.length > 8);
/** Stands her on a road, facing along it. */
const stand = (s: Sim, r: Road, i: number, back = false) => { const h = Math.atan2(r.p[2 * i + 2] - r.p[2 * i], r.p[2 * i + 3] - r.p[2 * i + 1]) + (back ? Math.PI : 0); s.castOff(); Object.assign(s.boat, { x: r.p[2 * i], y: r.p[2 * i + 1], h: (h + 2 * Math.PI) % (2 * Math.PI), heave: r.h![i] + rideOf(s.spec) + 0.15, vx: 0, vy: 0, r: 0 }); s.step(); assert.ok(s.ashore); };
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const block = (s: Sim, land: Shore) => { const b = s.boat; return { x: b.x, y: b.y, h: b.heave - rideOf(s.spec), long: s.spec.length / 2, wide: s.spec.beam / 2 + 0.7, s: Math.sin(b.h), c: Math.cos(b.h), vx: b.vx, vy: b.vy, floor: (x: number, y: number, h: number) => land.ground(x, y, h).z }; };
const bad = (s: Sim) => s.events.filter((e) => ['collision', 'grounding', 'takeover', 'disengage'].includes(e.type)).map((e) => e.msg);

for (const id of IDS) {
  const w = loadWorld(id); let over: Sim | null = null; const land = new Shore(w, town(id), (k) => !over || over.bridges.list[k].state === 'shut', (k) => !over || over.bridges.list[k].up === 0);
  test(`${id}: every boat drives herself across town and parks, on the road all the way`, () => {
    const rnd = random(9), R = plain(w); for (const boat of BOATS) {
      const s = makeSim(w, { boat, density: 0, seed: 3 }); s.setLand(land); let ok = false; for (let k = 0; k < 60 && !ok; k++) { const r = R[Math.floor(rnd() * R.length)], q = R[Math.floor(rnd() * R.length)], j = q.h!.length >> 1, i = 2 + Math.floor(rnd() * (r.h!.length - 5)); if (r === q || r.h![i] - w.height(r.p[2 * i], r.p[2 * i + 1]) > 1) continue; stand(s, r, i); const g = s.reachable(q.p[2 * j], q.p[2 * j + 1], 'Far side'); ok = !!g?.mode && s.byRoad(g.x, g.y) !== null && g.mode === 'hold' && !!g.road && g.road.route.path.length > 1500 && g.road.route.path.length < 9000; if (ok) s.setDestination(g); } assert.ok(ok, 'somewhere to go');
      const P = s.ap.path!, L = P.length, to = s.ap.goal!; assert.ok(s.engage()); let off = 0, top = 0, t = 0; for (; t < (L / 5 + 120) * 30 && s.ap.engaged; t++) { s.step(); if (s.ap.engaged && s.ap.s > 40) off = Math.max(off, Math.abs(P.project(s.boat.x, s.boat.y, s.ap.s)[1])); top = Math.max(top, s.speedKn); }
      assert.deepEqual(bad(s), [], `${boat} on a trip of ${L | 0} m`); assert.ok(!s.ap.engaged && s.events.some((e) => e.type === 'arrived'), `${boat} arrives`); assert.ok(Math.hypot(s.boat.x - to.x, s.boat.y - to.y) < 6 && s.speedKn < 3); assert.ok(off < 4.5, `${boat} strayed ${off.toFixed(1)} m`); assert.ok(top > 15 && top < 42); assert.equal(s.body.hull, 1); assert.equal(s.ap.driver, null);
    }
  });
  test(`${id}: she stops for a drawbridge that is up, and goes over once it is down`, () => {
    const s = makeSim(w, { boat: 'runabout', density: 0, seed: 3 }); over = s; s.setLand(land); const R = w.meta.roads!; let done = false;
    for (const g of R) {
      if (g.gate === undefined || done) continue; const near = (n: number) => R.find((r) => r !== g && r.e?.includes(n) && r.gate === undefined && r.h!.length > 5), a = near(g.e![0]), b = near(g.e![1]); if (!a || !b) continue; const from0 = a.e![1] === g.e![0]; const i = from0 ? Math.max(0, a.h!.length - 5) : 4; if (i < 0) continue; stand(s, a, Math.min(i, a.h!.length - 2), !from0); const k = b.h!.length >> 1; s.setDestination(s.byRoad(b.p[2 * k], b.p[2 * k + 1], 'Over the bridge')); const gate = s.ap.driver?.route.gates.find((q) => q.gate === g.gate); if (!gate || gate.from < 30) continue;
      const B = s.bridges.list[g.gate]; B.asked = true; for (let t = 0; t < 900 && B.state === 'shut'; t++) s.bridges.step(s, 1 / 30); assert.notEqual(B.state, 'shut'); assert.ok(s.engage()); let waited = false; for (let t = 0; t < 30 * 600 && s.ap.engaged; t++) { s.step(); if (B.state !== 'shut') { const at = s.ap.s; assert.ok(B.state === 'warning' || s.wheels.air || at < gate.from + 1 || at > gate.to - 1, `on ${B.d.n} while it is ${B.state}`); waited ||= s.speedKn < 0.5 && s.ap.status === `Waiting for ${B.d.n}`; } } if (!waited) continue; assert.deepEqual(bad(s), []); assert.ok(s.events.some((e) => e.type === 'arrived')); done = true;
    } assert.ok(done, 'a bridge to wait for');
  });
}

test('in traffic she follows, gives way and gets there', () => {
  const w = loadWorld('empire-harbor'), land = new Shore(w, town('empire-harbor')), cars = new Cars(w.meta.roads!, w.halfX, w.halfY, 160, 1500), rnd = random(5), R = plain(w); land.cars = () => [...cars.list, ...cars.loose]; land.aside = (c, to) => cars.aside(c, to); let hard = 0, slowed = 0, there = 0;
  for (const boat of ['yacht', 'runabout'] as const) {
    const s = makeSim(w, { boat, density: 0, seed: 3 }); s.setLand(land); let ok = false; while (!ok) { const r = R[Math.floor(rnd() * R.length)], q = R[Math.floor(rnd() * R.length)], j = q.h!.length >> 1; stand(s, r, r.h!.length >> 1); const g = s.byRoad(q.p[2 * j], q.p[2 * j + 1]); ok = g?.mode === 'hold' && g.road!.route.path.length > 3000 && g.road!.route.path.length < 8000; if (ok) s.setDestination(g); }
    assert.ok(s.engage()); for (let t = 0; t < 30 * 1500 && s.ap.engaged; t++) { cars.block = block(s, land); hard = Math.max(hard, cars.step(1 / 30, s.boat.x, s.boat.y, (k) => s.bridges.list[k].state === 'shut')); s.step(); if (s.ap.status === 'Following a car' || s.ap.status === 'Giving way') slowed++; } assert.deepEqual(bad(s), []); if (s.events.some((e) => e.type === 'arrived')) there++;
  } assert.equal(there, 2); assert.ok(slowed > 30, 'she met somebody'); assert.ok(hard < 14, `ran into somebody at ${hard.toFixed(1)} m/s`);
});

test('she turns round on a bridge without dropping off it, and hands back the helm if she ever is in the water', () => {
  const w = loadWorld('flamingo'), land = new Shore(w, town('flamingo')), R = plain(w); let done = 0;
  const high = R.map((r) => ({ r, i: r.h!.findIndex((h, k) => k > r.h!.length * 0.4 && k < r.h!.length - 1 && h > 5 && w.height(r.p[2 * k], r.p[2 * k + 1]) < 0) })).filter((q) => q.i > 0); assert.ok(high.length > 5);
  for (const boat of BOATS) for (const { r, i } of high.slice(0, 8)) for (const back of [false, true]) {
    const s = makeSim(w, { boat, density: 0, seed: 3 }); s.setLand(land); stand(s, r, i, back); const b = s.boat, sh = Math.sin(b.h), ch = Math.cos(b.h); b.x += ch * r.half * 0.5; b.y -= sh * r.half * 0.5; // on her own side of it, as she drives
    let g: ReturnType<Sim['reachable']> = null; for (const q of R) { const j = q.h!.length >> 1, dx = q.p[2 * j] - b.x, dy = q.p[2 * j + 1] - b.y, D = Math.hypot(dx, dy); if (D > 700 && D < 9000 && (dx * sh + dy * ch) / D < -0.5 && (g = s.reachable(q.p[2 * j], q.p[2 * j + 1], 'Back there'))) break; } if (!g) continue;
    s.setDestination(g); assert.ok(s.engage()); for (let t = 0; t < 900 && s.ap.engaged; t++) { s.step(); assert.ok(b.heave > 1.5 && s.ashore, `${boat} fell off ${r.n}`); } assert.deepEqual(bad(s), []); done++;
  } assert.ok(done > 20, `${done} tried`);
  const { r, i } = high[0], s = makeSim(w, { boat: 'yacht', density: 0, seed: 3 }); s.setLand(land); stand(s, r, i); let g: ReturnType<Sim['reachable']> = null; for (const q of R) if (q !== r && (g = s.reachable(q.p[0], q.p[1]))) break; s.setDestination(g); assert.ok(s.engage()); const k = Math.atan2(r.p[2 * i + 2] - r.p[2 * i], r.p[2 * i + 3] - r.p[2 * i + 1]); s.boat.x += Math.cos(k) * (r.half + 9); s.boat.y -= Math.sin(k) * (r.half + 9);
  for (let t = 0; t < 150 && s.ap.engaged; t++) s.step(); assert.ok(!s.ap.engaged, 'self-driving lets go in the water');
});

test('the helm, the switch and the water all end it, and places without a road are turned down', () => {
  const w = loadWorld('empire-harbor'), land = new Shore(w, town('empire-harbor')), s = makeSim(w, { boat: 'yacht', density: 0, seed: 3 }), R = plain(w), r = R.find((q) => q.h!.length > 20)!, p = w.meta.places.map((q) => ({ x: q.x, y: q.y, n: q.n })); s.setLand(land); stand(s, r, 10);
  const on = land.roadmap.linked(s.boat.x, s.boat.y, s.boat.heave - rideOf(s.spec), p); assert.ok(on.length > 1 && on.length < p.length); for (const q of on) assert.ok(s.reachable(q.x, q.y, q.n), q.n); assert.equal(s.reachable(w.halfX * 4, 0), null);
  s.setDestination(s.reachable(on[1].x, on[1].y, on[1].n)); assert.ok(s.engage()); for (let t = 0; t < 300; t++) s.step(); assert.ok(s.ap.engaged && s.speedKn > 5); s.disengage(); assert.ok(!s.ap.engaged && s.ap.goal); s.boat.vx = s.boat.vy = 0; assert.ok(s.engage(), 'and she can carry on from there');
  const kept = read(JSON.stringify(save(s)), w); assert.ok(kept?.goal && !kept.goal.self && Math.hypot(kept.goal.x - on[1].x, kept.goal.y - on[1].y) < 1, 'a saved trip keeps where she was going, for the water');
  assert.ok(s.setLand(null)); assert.ok(!s.ap.engaged && !s.ap.driver && !s.ashore && !s.ap.goal);
});

for (const id of IDS) test(`${id}: she knows the small streets, and drives on and on with no destination`, () => {
  const w = loadWorld(id), land = new Shore(w, town(id)), all = lanes(id), R = plain(w), rnd = random(7); land.lanes = all;
  { // from the middle of town, nearly every street and road can be driven to
    const r = R.reduce((a, b) => (Math.hypot(a.p[0], a.p[1]) < Math.hypot(b.p[0], b.p[1]) ? a : b)), s = makeSim(w, { boat: 'runabout', density: 0, seed: 3 }); s.setLand(land); stand(s, r, 2); let there = 0, asked = 0;
    for (let k = 0; k < 150; k++) { const q = Math.floor(rnd() * all.kind.length); if (all.kind[q] === 2) continue; const i = (all.from[q] + all.from[q + 1]) >> 1; asked++; if (s.byRoad(all.x[i], all.y[i], 'There')) there++; } assert.ok(there > asked * 0.85, `${there} of ${asked} streets`);
  }
  for (const boat of BOATS) {
    const s = makeSim(w, { boat, density: 0, seed: 3 }); s.setLand(land); const r = R.filter((q) => q.h!.length > 20)[BOATS.indexOf(boat) * 3]; stand(s, r, r.h!.length >> 1); s.ap.setGoal(null); assert.ok(s.engage(), 'off she goes'); assert.ok(s.ap.goal?.mode === 'hold' && s.ap.goal.roam);
    let far = 0, still = 0, most = 0; for (let t = 0; t < 30 * 600; t++) { s.step(); s.charge = 0.8; assert.ok(s.ap.engaged, `${boat} ${s.ap.status} ${bad(s)}`); far += s.speedKn * 0.514 / 30; still = s.speedKn < 0.5 ? still + 1 / 30 : 0; most = Math.max(most, still); }
    assert.deepEqual(bad(s), [], boat); assert.ok(far > 3000, `${boat} went ${far | 0} m`); assert.ok(most < 45, `${boat} stood for ${most | 0} s`); assert.ok(!s.events.some((e) => e.type === 'arrived'), 'she never gets anywhere');
  }
});

test('no destination on the water: she sails on, is saved that way, and taking over ends it', () => {
  const w = loadWorld('foghorn'), s = makeSim(w, { boat: 'yacht', density: 0.5, seed: 4 }); assert.equal(s.ap.goal, null); assert.ok(s.engage()); const roams = () => s.ap.goal?.mode === 'hold' && !!s.ap.goal.roam; assert.ok(roams());
  let far = 0; for (let t = 0; t < 30 * 900; t++) { s.step(); s.charge = 0.8; assert.ok(s.ap.engaged && !s.ashore); far += s.speedKn * 0.514 / 30; } assert.ok(far > 4000, `${far | 0} m`); assert.deepEqual(bad(s), []); assert.ok(roams());
  assert.ok(read(JSON.stringify(save(s)), w)!.goal!.roam); s.disengage(); assert.equal(s.ap.goal, null); assert.ok(s.engage() && roams());
});
