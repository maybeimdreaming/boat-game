// The harbor patrol: who sees you, who gets stopped, what it costs, and what running leads to.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { zoneLimit } from '../src/sim/autopilot.ts';
import { Police } from '../src/sim/police.ts';
import type { Sim } from '../src/sim/sim.ts';

const world = loadWorld(), KN = 0.514444;
/** Places near shore with a long clear run out to open water. */
const RUNS = (() => { const o: [number, number, number][] = []; for (let x = -9000; x < 9000 && o.length < 14; x += 370) for (let y = -9000; y < 9000 && o.length < 14; y += 370) { const c = world.clearance(x, y); if (c < 45 || c > 80 || !world.reachable(x, y)) continue; for (let a = 0; a < 6.2; a += 0.5) { let ok = true; for (let s = 0; s < 5200 && ok; s += 25) ok = world.clearance(x + Math.sin(a) * s, y + Math.cos(a) * s) > 28 && world.depth(x + Math.sin(a) * s, y + Math.cos(a) * s) > 3; if (ok) { o.push([x, y, a]); break; } } } return o; })();
const at = ([x, y, h]: [number, number, number], seed = 3): { sim: Sim; law: Police; said: string[] } => { const sim = makeSim(world, { density: 0, seed, wind: 0, tide: 0 }), law = new Police(); sim.police = law; sim.moored = null; Object.assign(sim.boat, { x, y, h, vx: 0, vy: 0, r: 0 }); return { sim, law, said: [] }; };
/** Holds a course, at full power or none, for up to `sec` seconds. */
const drive = (q: ReturnType<typeof at>, throttle: () => number, sec: number, until: (s: Sim) => boolean = () => false) => { let n = q.sim.events.length; const h0 = q.sim.boat.h; for (let i = 0; i < sec * 30 && !until(q.sim); i++) { const b = q.sim.boat, e = Math.atan2(Math.sin(h0 - b.h), Math.cos(h0 - b.h)); q.sim.manual = { throttle: throttle(), rudder: Math.max(-1, Math.min(1, e * 3 - b.r * 4)), sway: 0, yaw: 0 }; q.sim.step(); if (n > q.sim.events.length) n = 0; for (; n < q.sim.events.length; n++) q.said.push(q.sim.events[n].type); } };
const slowly = (q: ReturnType<typeof at>, kn: number) => () => { const b = q.sim.boat; return Math.max(-0.6, Math.min(1, (kn * KN - b.vx * Math.sin(b.h) - b.vy * Math.cos(b.h)) * 0.8)); };

test('there are places to try it', () => assert.ok(RUNS.length >= 8, String(RUNS.length)));
/** Puts one of the patrols in open water about `r` metres off, on their rounds. */
const post = (q: ReturnType<typeof at>, r: number): boolean => { q.sim.step(); const b = q.sim.boat, u = q.law.units[0]; for (let k = 0; k < 24; k++) { const a = b.h + Math.PI + (k % 2 ? 1 : -1) * k * 0.13, x = b.x + Math.sin(a) * r, y = b.y + Math.cos(a) * r; let ok = true; for (let s = 0; s <= r && ok; s += 12) ok = world.clearance(b.x + Math.sin(a) * s, b.y + Math.cos(a) * s) > 20; if (ok) { Object.assign(u, { x, y, h: b.h, spd: 0 }); for (const o of q.law.units.slice(1)) Object.assign(o, { x: 1e7, y: 1e7 }); return true; } } return false; };
/** Speeds until they come, with a patrol near enough to see it. */
const stopped = (r: [number, number, number], full = false, seed = 3): ReturnType<typeof at> | null => { for (let k = 0; k < 10; k++) { const q = trap([r[0] + k, r[1], r[2]], full, seed); if (q) return q; } return null; };
const trap = (r: [number, number, number], full: boolean, seed: number) => { const q = at(r, seed); if (!post(q, 280)) return null; drive(q, full ? () => 1 : slowly(q, zoneLimit(world.clearance(r[0], r[1])) + 11), 60, () => q.law.state === 'chase'); return q.law.state === 'chase' ? q : null; };

test('nobody is stopped for keeping to the limit', () => { for (const r of RUNS.slice(0, 6)) { const q = at(r); post(q, 200); drive(q, () => { const b = q.sim.boat; return slowly(q, Math.min(20, zoneLimit(world.clearance(b.x, b.y))))(); }, 90); assert.ok(!q.said.some((e) => ['speeding', 'police', 'reported'].includes(e)), q.said.join()); } });
test('speeding with nobody about goes unseen', () => { let n = 0; for (const r of RUNS.slice(0, 6)) { const q = at(r); q.sim.step(); for (const u of q.law.units) Object.assign(u, { x: 1e7, y: 1e7 }); drive(q, () => 1, 60); if (q.said.includes('police')) n++; } assert.equal(n, 0); });
test('the patrols go about their rounds without hitting anything', () => {
  const sim = makeSim(world, { seed: 5 }), law = new Police(); sim.police = law; sim.step(); const from = law.units.map((u) => [u.x, u.y]); assert.ok(law.units.every((u) => world.clearance(u.x, u.y) > 40)); let worst = 99; for (let i = 0; i < 30 * 600; i++) { sim.step(); if (i % 30 === 0) for (const u of law.units) worst = Math.min(worst, world.clearance(u.x, u.y)); }
  assert.ok(worst > 8, `${worst} m from the shore`); assert.ok(law.units.filter((u, i) => Math.hypot(u.x - from[i][0], u.y - from[i][1]) > 60).length >= 4, 'they get about'); assert.equal(sim.traffic.list.filter((v) => v.kind === 'patrol').length, law.units.length); law.clear(); for (let i = 0; i < 30; i++) sim.step(); assert.equal(sim.traffic.list.filter((v) => v.kind === 'patrol').length, law.units.length, 'and are not there twice');
});
test('every patrol minds a harbor of its own, so most docks have one near', () => {
  const sim = makeSim(world, { density: 0, seed: 8 }), law = new Police(); sim.police = law; sim.step(); const docks = world.meta.places.filter((p) => p.mode === 'dock'), near = (u: { x: number; y: number }, r: number) => docks.filter((p) => Math.hypot(p.x - u.x, p.y - u.y) < r);
  const minded = () => docks.filter((p) => law.units.some((u) => Math.hypot(p.x - u.x, p.y - u.y) < 2000)).length; assert.ok(law.units.filter((u) => near(u, 1700).length).length >= law.units.length - 1); assert.ok(minded() >= docks.length * 0.7, `${minded()} of ${docks.length}`);
  for (let i = 0; i < 30 * 300; i++) sim.step(); assert.ok(minded() >= docks.length * 0.7, `${minded()} of ${docks.length} after five minutes`);
});
test('a bigger place has more of them, with one at every police station', () => {
  const w = loadWorld('flamingo'), sim = makeSim(w, { density: 0, seed: 8 }), law = new Police(); sim.police = law; sim.step(); const docks = w.meta.places.filter((p) => p.mode === 'dock'), by = (q: { x: number; y: number }, r: number) => law.units.some((u) => Math.hypot(q.x - u.x, q.y - u.y) < r); assert.ok(law.units.every((u) => u.x < 1e6), 'all of them have somewhere to be'); assert.ok(law.units.length > 20, `${law.units.length}`); assert.ok(docks.filter((p) => by(p, 2000)).length >= docks.length * 0.8);
  const base = w.meta.sights!.filter((q) => q.k === 'police'); assert.ok(base.length > 0); for (const q of base) assert.ok(by(q, 2600), `nobody near ${q.dock}`); assert.equal(new Set(law.units.map((u) => u.id)).size, law.units.length);
});
test('after a ticket they let her be for a while', () => {
  const q = RUNS.map((r) => stopped(r)).find((v) => !!v)!; drive(q, slowly(q, 0), 150, () => q.law.state === 'leave'); assert.ok(q.said.includes('ticket')); drive(q, () => 0, 90); q.said.length = 0; const b = q.sim.boat, u = q.law.units[0]; assert.equal(q.law.state, 'off');
  for (let s = 0; s < 120; s++) { Object.assign(u, { x: b.x + 150, y: b.y, spd: 0 }); q.law.heat = 9; drive(q, () => 0, 1); } assert.ok(!q.said.includes('police') && !q.said.includes('reported'), q.said.join());
});
test('stopping when told to costs a ticket and nothing worse', () => {
  let n = 0; for (const r of RUNS) { const q = stopped(r); if (!q) continue; n++; const fine = q.law.fine; drive(q, slowly(q, 0), 150, () => q.law.state === 'leave');
    assert.ok(q.said.includes('ticket'), `${r} ${q.said.join()} gap ${q.law.gap.toFixed(0)}`); assert.equal(q.sim.over, null); assert.equal(q.sim.stats.collisions, 0, 'they came alongside without touching'); assert.ok(fine >= 25 && fine < 100, String(fine)); drive(q, () => 0, 120); assert.equal(q.law.state, 'off'); }
  assert.ok(n >= 6, `only ${n} were stopped`);
});
test('running ends the trip when they catch up', () => {
  let caught = 0, got = 0; for (const r of RUNS) { const q = stopped(r, true); if (!q) continue; drive(q, () => 1, 260, (s) => !!s.over || q.said.includes('escaped')); if (q.sim.over?.kind === 'police') caught++; else got++; } assert.ok(caught >= 5 && caught > got, `caught ${caught}, got away ${got}`);
});
test('the self-driving pulls over and gets a ticket like anyone else, then carries on', () => {
  const q = RUNS.map((r) => stopped(r)).find((v) => !!v)!; assert.ok(q); const p = world.meta.places.find((v) => v.n === 'Pepperwood')!; q.sim.manual = { throttle: 0, rudder: 0, sway: 0, yaw: 0 }; q.sim.setDestination(q.sim.resolve(p.x, p.y, p.n, 'dock')); assert.ok(q.sim.engage());
  let ticket = false; for (let i = 0; i < 180 * 30 && !ticket; i++) { q.sim.step(); ticket = q.sim.events.some((e) => e.type === 'ticket'); } assert.ok(ticket); assert.ok(q.sim.ap.engaged); const x = q.sim.boat.x, y = q.sim.boat.y; for (let i = 0; i < 60 * 30; i++) q.sim.step(); assert.ok(Math.hypot(q.sim.boat.x - x, q.sim.boat.y - y) > 100, 'she carries on afterwards');
});
test('other people call it in, and the patrol that comes does not always find you', () => {
  let called = 0, met = 0, missed = 0; for (const [i, r] of RUNS.entries()) {
    const q = at(r, 20 + i); if (!post(q, 1500) && !post(q, 1000)) continue; const b = q.sim.boat; for (let k = 0; k < 6; k++) q.sim.traffic.list.push({ id: 900 + k, kind: 'moored', x: b.x + 60 * Math.cos(k), y: b.y + 60 * Math.sin(k), h: 0, spd: 0, vx: 0, vy: 0, len: 10, beam: 3, name: '', seg: 0, dir: 1, wait: 0, cruise: 0, off: 0, seen: false });
    for (let s = 0; s < 400 && q.law.state === 'off'; s++) { q.law.heat = 9; q.sim.stats.collisions++; Object.assign(b, { x: r[0], y: r[1], vx: 0, vy: 0 }); drive(q, () => 0, 1); } if (q.law.state !== 'called') continue; called++; assert.ok(q.said.includes('reported')); assert.notEqual(q.law.witness, 'patrol');
    if (i % 2) { Object.assign(b, { x: 1500, y: -1200 }); q.sim.stats.collisions = 0; } drive(q, () => 0, 260, () => q.law.state !== 'called'); if (q.said.includes('police')) met++; if (q.said.includes('missed')) missed++;
  } assert.ok(called >= 5, `${called} called in`); assert.ok(met >= 2, `${met} found`); assert.ok(missed >= 1, `${missed} missed`);
});
test('the boat stays whole when the patrol leaves or is switched off nearby', () => {
  // They used to be taken off the water while still counted as making waves, which left her position as not a number.
  let left = 0, off = 0; for (const [i, r] of RUNS.entries()) {
    const q = stopped(r, true, 3 + i); if (!q) continue; if (off < left) { drive(q, () => 0, 1); q.law.clear(); q.sim.police = null; off++; drive(q, () => 0.3, 5); } else { drive(q, slowly(q, 0), 150, () => q.law.state === 'leave'); drive(q, () => 0, 100); left++; }
    assert.ok(Number.isFinite(q.sim.boat.x + q.sim.boat.y + q.sim.boat.heave), `${r} ${left} left, ${off} switched off`);
  } assert.ok(left >= 3 && off >= 3, `${left} left, ${off} switched off`);
});

import { Garage } from '../src/sim/upgrades.ts';

test('radar tiers shorten patrol sight and speed up loss of contact', () => {
  for (const [tier, scale, escape] of [[0, 1, 1], [1, 0.65, 1.25], [2, 0.4, 1.7]]) {
    const { sim, law } = at(RUNS[0]);
    const garage = new Garage();
    for (let i = 0; i < tier; i++) garage.install('stealth');
    sim.setGarage(garage);
    law.step(sim, 1 / 30);
    const probe = law as unknown as { rnd: () => number; noticed(s: Sim, what: string): string | null; lost: number };
    const random = probe.rnd;
    probe.rnd = () => 0;
    const { x, y, h } = sim.boat;
    for (const u of law.units) u.x = x + 3000;
    for (const delta of [-1, 1]) {
      const d = 1100 * scale + delta;
      Object.assign(law.v, { x: x + Math.sin(h) * d, y: y + Math.cos(h) * d });
      assert.equal(probe.noticed(sim, 'speeding') === 'patrol', delta < 0);
    }
    probe.rnd = random;
    law.state = 'chase';
    law.v.x = x + 2000;
    law.step(sim, 0.1);
    assert.ok(Math.abs(probe.lost - escape * 0.1) < 1e-8);
  }
});

test('only Mk II bends a clear route away from a police station', () => {
  const { sim } = at(RUNS[0]);
  const { x, y, h } = sim.boat;
  const path = Array.from({ length: 101 }, (_, i) => [x + Math.sin(h) * i * 10, y + Math.cos(h) * i * 10]).flat();
  const station = { k: 'police' as const, x: path[100] + 80 * Math.cos(h), y: path[101] - 80 * Math.sin(h) };
  const original = world.meta.sights;
  try {
    world.meta.sights = [station];
    const garage = new Garage();
    sim.setGarage(garage);
    const route = () => (sim.ap as unknown as { clearOf(p: number[]): number[] }).clearOf(path);
    const standard = route();
    garage.install('stealth');
    assert.deepEqual(route(), standard);
    garage.install('stealth');
    const bent = route();
    assert.ok(Math.hypot(bent[100] - station.x, bent[101] - station.y) > 80);
    assert.deepEqual(bent.slice(0, 2), path.slice(0, 2));
    assert.deepEqual(bent.slice(-2), path.slice(-2));
  } finally { world.meta.sights = original; }
});
