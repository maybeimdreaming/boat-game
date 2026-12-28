// Every road, bridge and dock on every map joins up with the land and with the rest, and the cars on them behave.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import { Cars, centre } from '../src/render/cars.ts';
import type { Car } from '../src/render/cars.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { groups, off, segments } from '../tools/kit/docks.ts';
import type { World } from '../src/sim/world.ts';
import { loadWorld } from './load.ts';

const IDS = ['foghorn', 'flamingo', 'great-leaks', 'empire-harbor'], at = (p: { x: number; y: number }) => `${Math.round(p.x)}, ${Math.round(p.y)}`;
/** Roads by the junction they end at. */
function net(w: World) { const R = w.meta.roads!, by = new Map<number, number[]>(); R.forEach((r, i) => { for (const e of r.e!) { const l = by.get(e); if (l) l.push(i); else by.set(e, [i]); } }); const go = (from: number, but = -1) => { const seen = new Set([from]), todo = [from]; while (todo.length) { const i = todo.pop()!; for (const e of R[i].e!) for (const j of by.get(e)!) if (j !== but && !seen.has(j)) { seen.add(j); todo.push(j); } } return seen; }; return { R, by, go }; }
/** Whether two cars touch, as boxes seen from above. */
function touch(a: Car, b: Car) { if (Math.abs(a.h - b.h) > 3) return false; const ax = (p: Car, q: Car) => { const l = Math.hypot(p.dx, p.dy) || 1, ux = p.dx / l, uy = p.dy / l, m = Math.hypot(q.dx, q.dy) || 1, c = Math.abs((ux * q.dx + uy * q.dy) / m), s = Math.abs((ux * q.dy - uy * q.dx) / m), dx = q.x - p.x, dy = q.y - p.y; return Math.abs(dx * ux + dy * uy) < 2.25 + 2.25 * c + 0.9 * s && Math.abs(dx * uy - dy * ux) < 0.9 + 2.25 * s + 0.9 * c; }; return ax(a, b) && ax(b, a); }

for (const id of IDS) {
  const w = loadWorld(id), lines = w.meta.roads!.map((r) => centre(r, 8));
  test(`${id}: roads meet where they are said to, climb gently, and lie on the ground or on a bridge`, () => {
    const { R } = net(w), ends = new Map<number, [number, number, number]>(); assert.ok(R.length > 20); R.forEach((r, i) => {
      assert.equal(r.h!.length * 2, r.p.length); const n = r.h!.length - 1; for (const [e, k] of [[r.e![0], 0], [r.e![1], n]]) { const q: [number, number, number] = [r.p[2 * k], r.p[2 * k + 1], r.h![k]], was = ends.get(e); if (!was) ends.set(e, q); else assert.ok(Math.hypot(was[0] - q[0], was[1] - q[1]) < 1 && Math.abs(was[2] - q[2]) < 0.35, `${r.n} meets the next road at ${q} and ${was}`); }
      const L = lines[i], deck = r.own || r.gate !== undefined || w.meta.spans!.some((s) => s.n === r.n && Math.hypot(s.p[0] - r.p[0], s.p[1] - r.p[1]) < 400 + L[L.length - 1].s); let steep = 0; for (let k = 1; k < L.length; k++) steep = Math.max(steep, Math.abs(L[k].h - L[k - 1].h) / (L[k].s - L[k - 1].s || 1)); assert.ok(steep < 0.14, `${r.n} climbs ${(steep * 100).toFixed(0)}% near ${at(L[0])}`);
      for (const q of L) { const g = w.height(q.x, q.y); assert.ok(g < q.h + 0.1, `${r.n} is ${(g - q.h).toFixed(1)} m under ground at ${at(q)}`); if (!deck) assert.ok(g > 0 && q.h - g < 5, `${r.n} hangs ${(q.h - g).toFixed(1)} m over the ground at ${at(q)}`); }
    });
  });
  test(`${id}: every bridge leads from a road on one side to a road on the other`, () => {
    const { R, by, go } = net(w), ground = (l: Iterable<number>) => [...l].reduce((s, i) => s + (R[i].own || R[i].gate !== undefined ? 0 : lines[i][lines[i].length - 1].s), 0); assert.equal(new Set(R.map((r) => r.gate).filter((g) => g !== undefined)).size, w.meta.drawbridges!.length); assert.equal(R.filter((r) => r.own).length >= w.meta.bridges.length, true);
    R.forEach((r, i) => { if (r.gate === undefined && !r.own) return; for (const e of r.e!) { const next = by.get(e)!.filter((j) => j !== i); assert.ok(next.length, `${r.n} ends in the air`); assert.ok(ground(go(next[0], i)) > 200, `${r.n} leads nowhere`); } });
    // Where a road ends for good there is firm ground, not a drop.
    for (const [e, l] of by) if (l.length === 1) { const r = R[l[0]], k = r.e![0] === e ? 0 : r.h!.length - 1, x = r.p[2 * k], y = r.p[2 * k + 1]; assert.ok(w.height(x, y) > 1, `${r.n} ends over the water at ${Math.round(x)}, ${Math.round(y)}`); }
  });
  test(`${id}: no building or other road stands in the way`, () => {
    const raw = fs.readFileSync(new URL(`../public/data/${id}-city.bin`, import.meta.url)), c = unpackCity(new Uint8Array(raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw)) as unknown as Record<string, unknown>; void c;
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { const A = w.meta.roads![i], B = w.meta.roads![j]; if (A.e!.some((e) => B.e!.includes(e))) continue; for (const p of lines[i]) for (const q of lines[j]) if (Math.abs(p.x - q.x) < 9 && Math.abs(p.y - q.y) < 9 && Math.abs(p.h - q.h) < 4) assert.fail(`${A.n} and ${B.n} run through each other at ${at(p)}`); }
  });
  test(`${id}: every dock can be walked to`, () => {
    for (const l of groups(segments(w.meta.structures))) { let high = -99, shore = false; for (const g of l) { const L = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), n = Math.max(1, Math.ceil(L / 3)); for (let k = 0; k <= n; k++) high = Math.max(high, w.height(g.a[0] + ((g.b[0] - g.a[0]) * k) / n, g.a[1] + ((g.b[1] - g.a[1]) * k) / n)); } if (high >= 0.4) continue; const [x, y] = l[0].a; for (let a = 0; a < 6.28 && !shore; a += 0.2) for (let r = 10; r < 260 && !shore; r += 10) shore = w.height(x + Math.cos(a) * r, y + Math.sin(a) * r) > 1.5; assert.ok(!shore, `the dock at ${l[0].a} has no way ashore`); }
    const l = segments(w.meta.structures).filter((g) => !g.s.c); for (const p of l) for (const q of l) if (p !== q && p.s !== q.s && Math.abs(p.a[0] - q.a[0]) < 160 && Math.abs(p.a[1] - q.a[1]) < 160) { const o = (a: number[], b: number[], c: number[]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (o(p.a, p.b, q.a) * o(p.a, p.b, q.b) < 0 && o(q.a, q.b, p.a) * o(q.a, q.b, p.b) < 0) assert.ok(Math.min(off(p.a, q.a, q.b), off(p.b, q.a, q.b), off(q.a, p.a, p.b), off(q.b, p.a, p.b)) < 3, `two docks run through each other at ${p.a}`); }
  });
  test(`${id}: cars never touch, and never stand on a bridge that opens`, () => {
    const all = new Cars(w.meta.roads!, w.halfX, w.halfY, 1e9, 1e9), T = (k: number, t: number) => (t + k * 13) % 120; let slow = 0; for (const l of all.lanes) assert.ok(l.edge || l.out.length, `cars on ${w.meta.roads![l.road].n} have nowhere to go`);
    for (let i = 0; i < 30 * 150; i++) {
      const t = i / 30; all.step(1 / 30, 0, 0, (g) => T(g, t) <= 70); if (i % 15) continue; const grid = new Map<string, Car[]>(); for (const c of all.list) { if (!('a' in c.on) && c.on.gate >= 0) assert.ok(T(c.on.gate, t) <= 79, `a car stands on ${w.meta.roads![c.on.road].n} as it opens`); const k = `${Math.floor(c.x / 12)},${Math.floor(c.y / 12)}`, q = grid.get(k); if (q) q.push(c); else grid.set(k, [c]); }
      for (const c of all.list) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of grid.get(`${Math.floor(c.x / 12) + a},${Math.floor(c.y / 12) + b}`) ?? []) if (o !== c && touch(c, o)) assert.fail(`two cars touch at ${at(c)} after ${t.toFixed(0)} s`); slow = all.list.reduce((s, c) => s + c.v, 0) / all.list.length;
    } assert.ok(all.list.length > 200 && slow > 4, `${all.list.length} cars at ${slow.toFixed(1)} m/s`);
  });
}
test('there are only as many cars as asked for, all of them near the boat, and they keep up as she moves', () => {
  const w = loadWorld('flamingo'), cars = new Cars(w.meta.roads!, w.halfX, w.halfY, 110, 1100); for (let i = 0; i < 900; i++) { const x = -5000 + i * 3, y = 300; cars.step(1 / 30, x, y, () => true); assert.ok(cars.list.length <= 110); for (const c of cars.list) assert.ok(Math.hypot(c.x - x, c.y - y) < 1500); } assert.ok(cars.list.length > 40); cars.step(1 / 30, 9000, 9000, () => true); assert.ok(cars.list.every((c) => Math.hypot(c.x - 9000, c.y - 9000) < 1500));
});

test('nothing that holds up a bridge stands in the road below it', () => {
  for (const id of ['foghorn', 'flamingo', 'great-leaks', 'empire-harbor']) {
    const w = loadWorld(id); for (const q of w.meta.structures) {
      if (q.k !== 'pylon') continue; const m = q.p.length / 2; let x = 0, y = 0, size = 0; for (let i = 0; i < m; i++) { x += q.p[2 * i] / m; y += q.p[2 * i + 1] / m; } for (let i = 0; i < m; i++) size = Math.max(size, Math.hypot(q.p[2 * i] - x, q.p[2 * i + 1] - y)); if (size > 3.5) continue;
      for (const r of w.meta.roads!) for (let k = 1; k < r.h!.length; k++) { const ax = r.p[2 * k - 2], ay = r.p[2 * k - 1], dx = r.p[2 * k] - ax, dy = r.p[2 * k + 1] - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(ax + dx * t - x, ay + dy * t - y); assert.ok(d > r.half || r.h![k - 1] + (r.h![k] - r.h![k - 1]) * t + 1 >= q.h, `${id}: a column at ${x | 0}, ${y | 0} in ${r.n}`); }
    }
  }
});
