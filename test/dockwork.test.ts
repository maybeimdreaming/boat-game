// The new docks (look=next): decks that never lie in each other nor leave a hole, on the outlines the world says are solid, and clutter that keeps clear.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { layDocks } from '../src/render/real/dockwork.ts';
import type { Run } from '../src/render/real/dockwork.ts';
import { mess } from '../src/render/real/clutter.ts';
import { SKIN, plated } from '../src/render/real/steelwork.ts';
import { LAY, Pieces, grained } from '../src/render/real/timber.ts';
import { stations } from '../src/sim/stations.ts';
import type { Seg } from '../src/sim/world.ts';
import { loadWorld } from './load.ts';

const inRun = (q: Run, x: number, y: number, m = 0) => { const u = (x - q.x) * q.tx + (y - q.y) * q.ty, v = (x - q.x) * q.ty - (y - q.y) * q.tx; return u > -m && u < q.l + m && Math.abs(v) < q.r + m; };
const inSeg = (g: Seg, x: number, y: number, m: number) => { const l = Math.hypot(g.bx - g.ax, g.by - g.ay), tx = (g.bx - g.ax) / l, ty = (g.by - g.ay) / l, u = (x - g.ax) * tx + (y - g.ay) * ty, v = (x - g.ax) * ty - (y - g.ay) * tx; return u > -m && u < l + m && Math.abs(v) < g.r + m; };
for (const id of ['foghorn', 'flamingo', 'great-leaks', 'empire-harbor']) test(`${id}: docks are planked once, all over`, () => {
  const w = loadWorld(id), { runs, platforms, rims } = layDocks(w), G = 60, grid = new Map<string, Run[]>(); assert.ok(runs.length > 100 && rims.length > 200);
  for (const q of runs) { const k = new Set<string>(); for (let d = 0; ; d += 20) { const t = Math.min(d, q.l), i = Math.floor((q.x + q.tx * t) / G), j = Math.floor((q.y + q.ty * t) / G); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) k.add(`${i + a},${j + b}`); if (t === q.l) break; } for (const s of k) { const l = grid.get(s); if (l) l.push(q); else grid.set(s, [q]); } }
  const at = (x: number, y: number) => grid.get(`${Math.floor(x / G)},${Math.floor(y / G)}`) ?? []; let n = 0, twice = 0, holes = 0, beyond = 0;
  for (const g of w.segs) { if (g.s.k !== 'pier' || g.s.c) continue; const L = Math.hypot(g.bx - g.ax, g.by - g.ay); if (L < 1) continue; const tx = (g.bx - g.ax) / L, ty = (g.by - g.ay) / L; for (let d = 0.1; d < L; d += 0.7) for (const s of [-0.9, -0.4, 0.1, 0.6, 0.93]) { const x = g.ax + tx * d + ty * s * g.r, y = g.ay + ty * d - tx * s * g.r, l = at(x, y).filter((q) => Math.abs(q.h - g.s.h) < 0.02), two = l.filter((q) => inRun(q, x, y, -0.03)); n++; if (two.some((q, i) => two.some((o, k) => k > i && o.h === q.h))) twice++; if (!l.some((q) => inRun(q, x, y, 0.03)) && !platforms.length) holes++; else if (platforms.length && !l.some((q) => inRun(q, x, y, 0.03)) && w.structDist(x, y, 3) > 0) holes++; } }
  for (const q of runs) for (const d of [0.02, q.l - 0.02]) for (const s of [-0.95, 0.95]) { const x = q.x + q.tx * d + q.ty * s * q.r, y = q.y + q.ty * d - q.tx * s * q.r; if (!inSeg(q.of, x, y, q.r) && !platforms.length) beyond++; }
  console.log(id, n, 'places', twice, 'twice', holes, 'holes'); assert.ok(twice < n * 0.004, `${twice} of ${n} places have two decks at one height`); assert.ok(holes < n * 0.002, `${holes} holes in ${n}`); assert.equal(beyond, 0);
});
test('what lies about keeps out of berths and stays on the docks', () => {
  const w = loadWorld('foghorn'), l = mess(w); assert.ok(l.length > 150); assert.equal(mess(w), l);
  for (const q of l) { assert.ok(w.structDist(q.x, q.y, 3) < 0.05); for (const s of stations(w)) for (const b of s.berths) assert.ok(Math.hypot(b.x - q.x, b.y - q.y) > 9); }
});
test('shapes get what the wood and the steel ask of them', () => {
  const g = new Pieces().beam([0, 0, 0], [4, 0, 0], 0.2, 0.3).geometry(), t = g.attributes.aT, n = g.attributes.normal, p = g.attributes.position; assert.equal(p.count, 36);
  for (let i = 0; i < p.count; i++) { assert.ok(n.getX(i) * (p.getX(i) - 2) + n.getY(i) * p.getY(i) + n.getZ(i) * p.getZ(i) > 0, 'faces look outward'); if (Math.abs(n.getX(i)) < 0.5) assert.ok(Math.abs(t.getY(i) - 2) < 1e-6, 'grain runs along'); }
  const s = plated(new THREE.BoxGeometry(0.4, 6, 1)), a = s.attributes.aP, m = s.attributes.normal; for (let i = 0; i < a.count; i++) if (Math.abs(m.getX(i)) > 0.5) assert.deepEqual([a.getX(i), a.getY(i), a.getZ(i)], [0.5, 3, SKIN.riveted]);
  assert.equal(plated(new THREE.CylinderGeometry(1, 1, 2, 16)).attributes.aP.getZ(0), SKIN.plain); assert.equal(grained(new THREE.CylinderGeometry(1, 1, 2, 16)).attributes.aT.getW(0), LAY.pole);
});
