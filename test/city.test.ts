// The streets of each town up close: where things stand, who walks there, and the places to find.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import { PLACES } from '../src/places.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { roll } from '../src/render/real/finds.ts';
import { words } from '../src/render/real/findkit.ts';
import { MOVERS } from '../src/render/real/oneoffs.ts';
import { Walkers } from '../src/render/walkers.ts';
import { City, NAMES, PATCH, unpackStreets } from '../src/sim/city.ts';
import { AWAY, Finder, ROOM, SAYS, WHAT, YARN, findsOf, solids, wanted } from '../src/sim/finds.ts';
import { Shore } from '../src/sim/shore.ts';
import { loadWorld } from './load.ts';

const open = (f: string) => new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url)))), towns = new Map<string, City>();
const town = (id: string) => { let t = towns.get(id); if (!t) { const p = PLACES.find((q) => q.id === id)!; t = new City(loadWorld(id), unpackStreets(open(p.streets!)), unpackCity(open(p.city))); towns.set(id, t); } return t; };
const ready = PLACES.filter((p) => p.ready).map((p) => p.id);
/** The busiest patches of a town, with its middle first. */
const busy = (c: City, n: number) => { const l: [number, number, number][] = []; for (let i = Math.floor(-c.world.halfX / PATCH); i * PATCH < c.world.halfX; i++) for (let j = Math.floor(-c.world.halfY / PATCH); j * PATCH < c.world.halfY; j++) { const s = c.shops(i, j).length; if (s) l.push([s, i, j]); } return l.sort((a, b) => b[0] - a[0]).filter((_, k) => k % 7 === 0).slice(0, n); };

for (const id of ready) test(`${id}: nothing stands in a road or a building, and shops look out on a street`, () => {
  const c = town(id), B = busy(c, 24); assert.ok(B.length >= 20, 'shops in plenty of places'); const seen = new Set<string>(); let n = 0;
  for (const [, i, j] of B) {
    for (const t of c.things(i, j)) { n++; seen.add(t.kind); assert.ok(t.z > 0.5, 'on dry land'); assert.ok(!c.housed(t.x, t.y), `${t.kind} inside a building at ${t.x}, ${t.y}`); if (t.kind !== 'car') assert.ok(c.kerb(t.x, t.y, 4) > 0.2, `${t.kind} in the road at ${t.x}, ${t.y}`); }
    for (const s of c.shops(i, j)) { assert.ok(s.name >= 0 && s.name < NAMES.length && s.w > 2); assert.ok(c.kerb(s.x, s.y, 9) < 7, 'a street in front'); assert.ok(!c.housed(s.x + Math.sin(s.a) * 1.3, s.y + Math.cos(s.a) * 1.3), 'not facing a wall'); }
  }
  assert.ok(n > 400, `${n} things`); for (const k of ['lamp', 'tree', 'car', 'bench', 'bin', 'hydrant']) assert.ok(seen.has(k), k);
});
for (const id of ready) test(`${id}: every place to find has open, level ground and a way in`, () => {
  const c = town(id), F = findsOf(id); assert.deepEqual(F.map((f) => f.kind).sort(), wanted(id).sort());
  for (const f of F) { const R = ROOM[f.kind], at = `${f.kind} at ${f.x}, ${f.y}`; assert.ok(c.world.height(f.x, f.y) > 1, at); assert.ok(!c.housed(f.x, f.y, R), at); const k = c.kerb(f.x, f.y, R + 20); assert.ok(k >= R && k < R + 18, `${at}: ${k} m to the street`);
    const S = solids(f); for (const s of S) assert.ok(Math.hypot(s.x - f.x, s.y - f.y) < R, at); if (f.kind === 'market') { const [a, b] = S; assert.ok(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r > 8, 'room for a boat between the stalls'); } }
});
test('a town is the same on every visit, and streets have crossings', () => {
  const p = PLACES.find((q) => q.id === 'foghorn')!, a = town('foghorn'), b = new City(a.world, unpackStreets(open(p.streets!)), unpackCity(open(p.city))), [[, i, j]] = busy(a, 1); assert.ok(JSON.stringify(a.things(i, j)) === JSON.stringify(b.things(i, j))); assert.ok(JSON.stringify(a.shops(i, j)) === JSON.stringify(b.shops(i, j)));
  const J = busy(a, 10).flatMap(([, u, v]) => a.strips(u, v)).flatMap((s) => s.rows.map((r) => r.j)); assert.ok(J.some((q) => q < 1) && J.some((q) => q > 20));
});
test('people keep to the pavement, and nobody is ever run over', () => {
  const c = town('empire-harbor'), [[, i, j]] = busy(c, 1), x = (i + 0.5) * PATCH, y = (j + 0.5) * PATCH, off = { x: 0, y: 0, h: 0, vx: 0, vy: 0, len: 13, beam: 5, on: false }, w = new Walkers(c, 60, 150);
  for (let t = 0; t < 200; t++) w.step(0.1, x, y, off); assert.ok(w.list.length > 40, `${w.list.length} people`); assert.ok(w.list.filter((p) => c.kerb(p.x, p.y, 3) > 0.3).length > w.list.length * 0.8);
  // Straight at one after another, flat out.
  let scared = 0; for (let k = 0; k < 6; k++) { const p = w.list[(k * 7) % w.list.length], h = k * 1.1, v = 14, boat = { ...off, on: true, h, vx: Math.sin(h) * v, vy: Math.cos(h) * v, x: p.x - Math.sin(h) * 40, y: p.y - Math.cos(h) * 40 }; for (let t = 0; t < 160; t++) { boat.x += boat.vx / 30; boat.y += boat.vy / 30; w.step(1 / 30, x, y, boat); for (const q of w.list) { const dx = q.x - boat.x, dy = q.y - boat.y; assert.ok(Math.abs(dx * Math.sin(h) + dy * Math.cos(h)) >= boat.len / 2 || Math.abs(dx * Math.cos(h) - dy * Math.sin(h)) >= boat.beam / 2, 'under the boat'); if (q.fright > 0.5) scared++; } } } assert.ok(scared > 0);
});
test('the ball of yarn rolls when pushed, stops, and comes back off a wall', () => {
  const boat = { x: 0, y: -14, h: 0, vx: 0, vy: 6, len: 10, beam: 4, on: true }, b = { x: 0, y: 0, z: 0, vx: 0, vy: 0 }; let far = 0;
  for (let t = 0; t < 3000; t++) { if (t < 60) boat.y += 0.2; else boat.on = false; roll(b, 1 / 30, boat, () => 3, (_x, y) => y > 30); far = Math.max(far, b.y); assert.ok(b.y < 31); } assert.ok(far > 20, `${far}`); assert.equal(b.vy, 0); assert.ok(Math.abs(b.z - 3 - YARN) < 0.2);
});
test('ashore, a small street is as good as a road, and the places to find are solid', () => {
  const c = town('empire-harbor'), g = new Shore(c.world), [[, i, j]] = busy(c, 1), S = c.strips(i, j).find((q) => q.kind === 1)!, { x, y } = S.rows[1], z = c.world.height(x, y); assert.ok(!g.ground(x, y, z).paved); g.streets = (u, v) => c.paved(u, v); assert.ok(g.ground(x, y, z).paved);
  for (const f of findsOf('empire-harbor')) for (const q of solids(f)) g.box(q.x, q.y, q.r * 1.8, q.r * 1.8, -f.a, q.h, WHAT[f.kind]); const f = findsOf('empire-harbor').find((q) => q.kind === 'fountain')!; assert.equal(g.inside(f.x, f.y, c.world.height(f.x, f.y))?.what, 'a fountain');
});
for (const id of ready) test(`${id} has plenty of its own to find, and each is only new once`, () => {
  const F = findsOf(id); assert.ok(F.length >= (id === 'empire-harbor' ? 30 : 20)); for (const [i, f] of F.entries()) { assert.ok(SAYS[f.kind][0] && SAYS[f.kind][1] && WHAT[f.kind]); for (const g of F.slice(i + 1)) assert.ok(Math.hypot(f.x - g.x, f.y - g.y) > ROOM[f.kind] + ROOM[g.kind] + 60, `${f.kind} and ${g.kind}`); }
  const a = new Finder(null), f = F[9]; assert.equal(a.tick(id, f.x, f.y, false, 1), null); assert.equal(a.tick(id, f.x, f.y, true, 1), f); assert.equal(a.tick(id, f.x, f.y, true, 9), null); const b = new Finder(a.save()); assert.equal(b.tick(id, f.x, f.y, true, 9), null); assert.equal(b.count(id), 1); assert.equal(new Finder('{oops').count(id), 0);
});
test('the ducklings keep up with the boat, stay out from under her, and go home again', () => {
  const D = MOVERS.ducks!(), P = D.map((m) => ({ x: m.at[0], y: 0, z: m.at[2], yaw: 0, pitch: 0, roll: 0, u: 0, v: 0, w: 0 })), b = { x: 0, z: 20, d: 20, len: 10, kn: 8, on: true };
  for (let t = 0; t < 600; t++) { b.z += t < 450 ? 4 / 30 : 0; b.d = Math.hypot(b.x, b.z); D.forEach((m, i) => m.tick(P[i], t / 30, 1 / 30, b, P)); for (const p of P) assert.ok(Math.hypot(p.x - b.x, p.z - b.z) > b.len / 2, 'under the boat'); } assert.ok(P[0].z > 55 && P[6].z > 45, `${P[0].z}`);
  b.on = false; for (let t = 0; t < 1200; t++) D.forEach((m, i) => m.tick(P[i], t / 30, 1 / 30, b, P)); assert.ok(Math.hypot(P[0].x + 3, P[0].z - 1.5) < 2);
});
const still = (m: { at: readonly [number, number, number] }) => ({ x: m.at[0], y: m.at[1], z: m.at[2], yaw: 0, pitch: 0, roll: 0, u: 0, v: 0, w: 0 });
test('whatever moves at a find stays put there, with or without a boat driving through', () => {
  for (const [kind, make] of Object.entries(MOVERS)) { if (kind === 'ducks') continue; const M = make!(), P = M.map(still), b = { x: 1.5, z: 60, d: 60, len: 10, kn: 8, on: true };
    for (let t = 0; t < 1500; t++) { b.z -= 0.1; b.d = Math.hypot(b.x, b.z); M.forEach((m, i) => { const note = m.tick(P[i], t / 30, 1 / 30, b, P); assert.ok(note === undefined || (Number.isInteger(note) && note >= 0 && note < 14), `${kind} plays ${note}`); }); for (const p of P) { assert.ok(Object.values(p).every(Number.isFinite), kind); assert.ok(Math.hypot(p.x, p.z) < ROOM[kind as keyof typeof ROOM] + 3, `${kind} wandered off to ${p.x}, ${p.z}`); } } }
});
test('he ducks behind the table when a boat pulls up, and is gone once the patrol has him', () => {
  const M = MOVERS.apartment!(), P = M.map(still), b = { x: 0, z: 90, d: 90, len: 10, kn: 0, on: true }, run = (s: number) => { for (let t = 0; t < s * 30; t++) M.forEach((m, i) => m.tick(P[i], t / 30, 1 / 30, b, P)); };
  run(3); assert.ok(P[0].y > 0 && P[1].y < -10); b.z = b.d = 12; run(1); assert.ok(P[0].y < -0.6); b.z = b.d = 90; run(4); assert.ok(P[0].y > 0); try { AWAY.deckster = true; run(1); assert.ok(P[0].y < -10 && P[1].y > 0); } finally { AWAY.deckster = false; }
});

test('no turned shape at a find is inside out, and M, N and W can be told from H', () => {
  // A lathe's outside has to run from the bottom up, or only its far wall shows.
  for (const f of ['findkit', 'oneoffs', 'finds-flamingo', 'finds-foghorn', 'finds-leaks']) { const s = fs.readFileSync(new URL(`../src/render/real/${f}.ts`, import.meta.url), 'utf8'); for (const m of s.matchAll(/turned\((\[(?:\[-?[\d.]+, -?[\d.]+\](?:, )?)+\])(\.reverse)?/g)) { const p = JSON.parse(m[1]) as [number, number][]; if (m[2]) p.reverse(); const q = [...p, [0, p.at(-1)![1]], [0, p[0][1]]]; let a = 0; q.forEach(([x, y], i) => { const [u, v] = q[(i + 1) % q.length]; a += x * v - u * y; }); assert.ok(a > -0.1, `${f}: ${m[1]}`); } }
  const wide = (c: string) => { let a = 1e9, b = -1e9; for (const g of words(c, 1, 0, 0, 0, [1, 1, 1])) { g.computeBoundingBox(); a = Math.min(a, g.boundingBox!.min.x); b = Math.max(b, g.boundingBox!.max.x); } return b - a; };
  for (const c of 'MNW') assert.ok(wide(c) > wide('H') + 0.1, c);
});
for (const id of ready) test(`${id}: small streets open on to the main roads, with nobody and nothing in the opening`, () => {
  const c = town(id), roads = c.world.meta.roads!, { streets: S } = c; let n = 0, walked = 0, turns = 0, out = 0;
  for (let i = 0; i < S.n; i++) for (const e of [0, 1] as const) {
    const m = c.mouth(i, e); if (!m) continue; n++; const [x, y] = c.at(i, e ? c.long(i) : 0), dx = x - m.x, dy = y - m.y, at = `street ${i} at ${x}, ${y}`; assert.ok(Math.abs(dx * m.ux + dy * m.uy) < m.half * 1.6 + 6, at); assert.ok(Math.abs(dx * m.nx + dy * m.ny) < m.half + 4.5, at); assert.ok(Math.abs(m.nx * m.ux + m.ny * m.uy) < 1e-6 && Number.isFinite(m.h), at);
  }
  assert.ok(n > 40, `${n} openings`); assert.ok(roads.length > 0);
  for (let i = 0; i < S.n; i += 7) { if (S.kind[i] === 2) continue; const [a, b] = c.walk(i); if (b - a < 8) continue; walked++; for (const [s, e] of [[a, 0], [b, 1]] as const) { const m = c.mouth(i, e); if (!m) continue; const [x, y] = c.at(i, s), [u, v] = c.at(i, s + (e ? -1 : 1)), l = Math.hypot(u - x, v - y) || 1, o = c.width(i) + (S.kind[i] === 1 ? 1.75 : 0.95); turns++; /* where they turn round, on either side of the street */ if ([1, -1].some((k) => c.kerbs.edge(x + ((v - y) / l) * k * o, y - ((u - x) / l) * k * o) < 0.1)) out++; } } assert.ok(walked > 20 && out <= turns * 0.03, `${out} of ${turns} walk out into the road`);
});
