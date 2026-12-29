// The roads as they are drawn, looked at from straight above: a junction has to be all tarmac with a kerb round it, whatever the angle.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PLACES } from '../src/places.ts';
import { Kerbs, chains, crossroads } from '../src/sim/kerbs.ts';
import type { Course } from '../src/sim/kerbs.ts';
import { FAULTS, Shapes } from '../tools/road-shapes.ts';
import { loadWorld } from './load.ts';

const street = (id: number, p: number[], o: Partial<Course> = {}): Course => ({ id, half: 4, pave: 1.5, round: 3, x: p.filter((_, i) => !(i & 1)), y: p.filter((_, i) => i & 1), ends: [{ disc: 4, joined: false }, { disc: 0, joined: true }], ...o });
test('two streets that meet at any angle share one kerb, with no sharp point between them', () => {
  for (let deg = 10; deg <= 170; deg += 10) {
    const a = (deg * Math.PI) / 180, K = new Kerbs([street(0, [-200, 0, 200, 0], { ends: undefined }), street(1, [Math.cos(a) * 200, Math.sin(a) * 200, 0, 0])]);
    for (let s = 0; s < 120; s += 0.5) { assert.ok(K.edge(Math.cos(a) * s, Math.sin(a) * s) < -3, `${deg}: something across the side street`); assert.ok(K.edge(s - 60, 0) < -3, `${deg}: something across the main one`); }
    // Going out between the two, pavement starts only where there is room to stand on it, and then does not stop again.
    for (const b of [a / 2, (a + Math.PI) / 2]) { const half = b === a / 2 ? a / 2 : (Math.PI - a) / 2; let first = 0; for (let s = 0; s < 150; s += 0.1) { const on = K.edge(Math.cos(b) * s, Math.sin(b) * s) > 0; if (on && !first) first = s; assert.ok(on || !first, `${deg}: pavement in bits`); } if (half < 0.8) assert.ok(first * Math.sin(half) - 4 > 0.55, `${deg}: a point ${(2 * (first * Math.sin(half) - 4)).toFixed(1)} m wide`); assert.ok(first * Math.sin(half) - 4 < 2.2, `${deg}: too much tarmac`); }
  }
});
test('plain stretches and the shapes between them cover a crossing once, with nothing left out', () => {
  const K = new Kerbs([street(0, [-100, 0, 100, 0], { ends: undefined }), street(1, [30, 95, -30, -95], { ends: undefined })]), f = K.fill(-100, -100, 100, 100, 2), area = (p: number[]) => { let a = 0; for (let i = 0; i < p.length; i += 2) { const k = (i + 2) % p.length; a += p[i] * p[k + 1] - p[k] * p[i + 1]; } return a / 2; }; const mid = f.tar.filter((t) => t.rim.every((v) => Math.abs(v) < 60)); /* the rest are road ends */ assert.ok(mid.length === 1 && f.tar.length <= 3 && mid[0].holes.length === 0 && area(mid[0].rim) > 8 * 8 && area(mid[0].rim) < 500, 'one piece of tarmac in the middle');
  for (const id of [0, 1]) { const R = K.runs(id); assert.equal(R.length, 2); for (const r of R) { assert.ok(r.side && r.lane[0] <= r.side[0] && r.lane[1] >= r.side[1]); assert.equal(r.meet.filter(Boolean).length, 1, 'a junction at one end, nothing at the other'); } }
});
for (const { id } of PLACES.filter((p) => p.ready)) test(`${id}: roads that carry on are one line, and every place where they meet has a shape`, () => {
  const roads = loadWorld(id).meta.roads!, all = chains(roads), X = crossroads(all); assert.deepEqual(all.flatMap((c) => c.parts.map((q) => q.road)).sort((a, b) => a - b), roads.map((_, i) => i)); const by = new Map<number, number>(); for (const c of all) for (const e of c.e!) by.set(e, (by.get(e) ?? 0) + 1); assert.ok(X.zones.length > 5); all.forEach((c, i) => { const L = c.s[c.s.length - 1]; assert.ok(X.cut[i][0] >= 0 && X.cut[i][1] <= L + 1e-6 && X.cut[i][0] <= X.cut[i][1]); if (!c.own && c.gate === undefined && by.get(c.e![0])! > 2) assert.ok(X.cut[i][0] > 0, `${roads[c.parts[0].road].n} runs into a junction`); });
});
// A share of each map every time. All of it: node tools/road-shapes.ts
const MOST: Record<(typeof FAULTS)[number], number> = { 'pavement or grass in the road': 0.03, 'a line painted through a junction': 0, 'tarmac with no kerb': 0.03, 'a splinter of pavement': 0.12, 'a step in the road': 0.03, 'something standing in the road': 0, 'a building in the road': 0.03, 'wheels off the drawn road': 0.2 };
for (const { id } of PLACES.filter((p) => p.ready)) test(`${id}: no malformed roads in the streets as they are drawn`, async () => {
  const S = await Shapes.open(id), all = S.squares(), every = Math.ceil(all.length / 60), some = all.filter((_, i) => i % every === 3 % every), spots = some.flatMap(([i, j]) => S.look(i, j)); FAULTS.forEach((f, k) => { const l = spots.filter((s) => s.what === k), big = l.filter((s) => s.size > (k === 7 ? 30 : k ? 4 : 1.5)); assert.equal(big.length, 0, `${f}: ${big.map((s) => `${s.x}, ${s.y} (${s.size} m2)`).join('; ')}`); assert.ok(l.length <= Math.ceil(MOST[f] * some.length), `${f} in ${l.length} places of ${some.length} squares: ${l.slice(0, 6).map((s) => `${s.x}, ${s.y}`).join('; ')}`); });
});
for (const { id } of PLACES.filter((p) => p.ready)) test(`${id}: crossings and stop lines reach from kerb to kerb, and streets with no other paint have none`, async () => {
  const S = await Shapes.open(id), c = S.city, all = S.squares(); let seen = 0;
  for (const [i, j] of all.filter((_, n) => n % 7 === 2)) for (const q of c.strips(i, j)) {
    if (q.walk || q.kind === 2) continue; if (q.kind !== 1) { assert.equal(q.stop, 0); continue; }
    for (const at of [0.7, 2.9]) for (let n = 1; n < q.rows.length; n++) { const a = q.rows[n - 1], b = q.rows[n]; if (a.j === b.j || (a.j - at) * (b.j - at) > 0) continue; const t = (at - a.j) / (b.j - a.j), x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t; seen++; for (const o of [-1, 1]) assert.ok(c.kerbs.edge(x + a.nx * o * (q.half + 0.4), y + a.ny * o * (q.half + 0.4)) > 0, `a crossing at ${Math.round(x)}, ${Math.round(y)} ends in the road`); }
  } assert.ok(seen > 200, `${seen}`);
});
test('the junction on the Turnpike that started this is whole', async () => { const S = await Shapes.open('flamingo'), spots = [[-58, -26], [-57, -26], [-58, -27], [-57, -27]].flatMap(([i, j]) => S.look(i, j)); assert.deepEqual(spots.filter((s) => s.what < 7 && s.size > 1.5), []); });
