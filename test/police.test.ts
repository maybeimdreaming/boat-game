// The harbor patrol: who gets stopped, what it costs, and what running leads to.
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
test('nobody is stopped for keeping to the limit', () => { for (const r of RUNS.slice(0, 6)) { const q = at(r); drive(q, () => { const b = q.sim.boat; return slowly(q, Math.min(20, zoneLimit(world.clearance(b.x, b.y))))(); }, 90); assert.ok(!q.said.includes('speeding') && !q.said.includes('police'), q.said.join()); } });
test('stopping when told to costs a ticket and nothing worse', () => {
  let n = 0; for (const r of RUNS) { const q = at(r); q.law.heat = 10; drive(q, slowly(q, zoneLimit(world.clearance(r[0], r[1])) + 9), 60, () => q.law.state === 'chase'); if (q.law.state !== 'chase') continue; n++; const fine = q.law.fine; drive(q, slowly(q, 0), 150, () => q.law.state === 'leave');
    assert.ok(q.said.includes('ticket'), `${r} ${q.said.join()} gap ${q.law.gap.toFixed(0)}`); assert.equal(q.sim.over, null); assert.equal(q.sim.stats.collisions, 0, 'they came alongside without touching'); assert.ok(fine >= 50 && fine < 200, String(fine)); drive(q, () => 0, 120); assert.equal(q.law.state, 'off'); }
  assert.ok(n >= 6, `only ${n} were stopped`);
});
test('running ends the trip when they catch up', () => {
  let caught = 0, got = 0; for (const r of RUNS) { const q = at(r); q.law.heat = 10; drive(q, () => 1, 260, (s) => !!s.over || q.said.includes('escaped')); if (!q.said.includes('police')) continue; if (q.sim.over?.kind === 'police') caught++; else got++; } assert.ok(caught >= 5 && caught > got, `caught ${caught}, got away ${got}`);
});
test('the self-driving is never stopped, and pulls over if you hand it the helm mid-chase', () => {
  let q = at(RUNS[0]); for (const r of RUNS) { q = at(r); q.law.heat = 10; drive(q, slowly(q, zoneLimit(world.clearance(r[0], r[1])) + 9), 60, () => q.law.state === 'chase'); if (q.law.state === 'chase') break; } assert.equal(q.law.state, 'chase'); const p = world.meta.places.find((v) => v.n === 'Sausalito')!; q.sim.manual = { throttle: 0, rudder: 0, sway: 0, yaw: 0 }; q.sim.setDestination(q.sim.resolve(p.x, p.y, p.n, 'dock')); assert.ok(q.sim.engage());
  let ticket = false; for (let i = 0; i < 180 * 30 && !ticket; i++) { q.sim.step(); ticket = q.sim.events.some((e) => e.type === 'ticket'); } assert.ok(ticket); assert.ok(q.sim.ap.engaged); const x = q.sim.boat.x, y = q.sim.boat.y; for (let i = 0; i < 60 * 30; i++) q.sim.step(); assert.ok(Math.hypot(q.sim.boat.x - x, q.sim.boat.y - y) > 100, 'she carries on afterwards'); assert.equal(q.law.heat, 0);
});
test('the boat stays whole when the patrol leaves or is switched off nearby', () => {
  // They used to be taken off the water while still counted as making waves, which left her position as not a number.
  let left = 0, off = 0; for (const [i, r] of RUNS.entries()) {
    const q = at(r, 3 + i); q.law.heat = 9; drive(q, () => (q.law.state === 'off' ? 1 : 0), 60, () => q.law.state !== 'off' && Math.hypot(q.law.v.vx, q.law.v.vy) > 4); if (q.law.state === 'off') continue;
    if (i % 2) { drive(q, () => 0, 1); q.law.clear(); q.sim.police = null; off++; drive(q, () => 0.3, 5); } else { drive(q, slowly(q, 0), 150, () => q.law.state === 'leave'); q.law.v.halt = 0; const v = q.law.v; for (let k = 0; k < 30 * 100 && q.law.state === 'leave'; k++) { q.sim.boat.x = v.x + 40; q.sim.boat.y = v.y + 40; q.sim.step(); if (!Number.isFinite(q.sim.boat.x + q.sim.boat.heave)) break; } left++; }
    assert.ok(Number.isFinite(q.sim.boat.x + q.sim.boat.y + q.sim.boat.heave), `${r} ${i % 2 ? 'switched off' : 'left'}`);
  } assert.ok(left >= 3 && off >= 3, `${left} left, ${off} switched off`);
});
