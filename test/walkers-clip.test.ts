import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import { PLACES } from '../src/places.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { Walkers } from '../src/render/walkers.ts';
import { City, PATCH, unpackStreets } from '../src/sim/city.ts';
import type { Thing, ThingKind } from '../src/sim/city.ts';
import { loadWorld } from './load.ts';

const open = (f: string) => new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url))));
const towns = new Map<string, City>();
const town = (id: string) => {
  let t = towns.get(id);
  if (!t) {
    const p = PLACES.find((q) => q.id === id)!;
    t = new City(loadWorld(id), unpackStreets(open(p.streets!)), unpackCity(open(p.city)));
    towns.set(id, t);
  }
  return t;
};

const busyPatches = (c: City, n: number) => {
  const l: [number, number, number][] = [];
  for (let i = Math.floor(-c.world.halfX / PATCH); i * PATCH < c.world.halfX; i++) {
    for (let j = Math.floor(-c.world.halfY / PATCH); j * PATCH < c.world.halfY; j++) {
      const s = c.shops(i, j).length;
      if (s) l.push([s, i, j]);
    }
  }
  return l.sort((a, b) => b[0] - a[0]).slice(0, n);
};

const PROP_BOX: Partial<Record<ThingKind, readonly [number, number]>> = {
  car: [0.95, 2.22],
  shelter: [1.72, 0.78],
  stand: [1.32, 0.98],
  cart: [0.92, 0.48],
  bench: [0.92, 0.30],
};

function propSurfaceDist(px: number, py: number, t: Thing): number {
  const dx = px - t.x, dy = py - t.y;
  const box = PROP_BOX[t.kind];
  if (box) {
    const s = Math.sin(t.a), c = Math.cos(t.a);
    const lx = -dx * c + dy * s, lz = dx * s + dy * c;
    const ex = Math.max(0, Math.abs(lx) - box[0]), ez = Math.max(0, Math.abs(lz) - box[1]);
    return Math.hypot(ex, ez);
  }
  return Math.hypot(dx, dy) - Math.max(t.r, 0.32);
}

const off = { x: 0, y: 0, h: 0, vx: 0, vy: 0, len: 13, beam: 5, on: false };

for (const id of ['empire-harbor', 'flamingo'] as const) {
  test(`${id}: pedestrians never clip buildings, water, roadways, street furniture, or each other`, () => {
    const c = town(id);
    const patches = busyPatches(c, 2);
    assert.ok(patches.length >= 2, `${id} has busy downtown patches`);
    const waterfront = c.world.meta.places.find((pl) => pl.mode === 'dock');
    const centers: [number, number][] = patches.map(([, i, j]) => [(i + 0.5) * PATCH, (j + 0.5) * PATCH]);
    if (waterfront) centers.push([waterfront.x, waterfront.y]);

    let totalSamples = 0;
    let movedWalkers = 0;
    let idleObserved = 0;
    let turnsObserved = 0;

    for (const [cx, cy] of centers) {
      const w = new Walkers(c, 60, 150);
      const initialGait = new Map<object, number>();
      const lastDir = new Map<object, number>();

      for (let t = 0; t < 180; t++) {
        w.step(0.1, cx, cy, off);
        for (let a = 0; a < w.list.length; a++) {
          const p = w.list[a];
          totalSamples++;
          if (!initialGait.has(p)) initialGait.set(p, p.gait);
          const prevDir = lastDir.get(p);
          if (prevDir !== undefined && prevDir !== p.dir) turnsObserved++;
          lastDir.set(p, p.dir);
          if ((p.pose ?? 0) < 0) idleObserved++;

          assert.equal(c.housed(p.x, p.y, 0.45), false, `${id} walker inside building at (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
          assert.ok(c.world.height(p.x, p.y) > 0.30, `${id} walker in water (${c.world.height(p.x, p.y).toFixed(2)}m) at (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
          assert.ok(c.world.structDist(p.x, p.y, 4) >= 0.40, `${id} walker clipped structure at (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
          assert.ok(c.kerbs.edge(p.x, p.y) >= 0.24, `${id} walker on tarmac (edge=${c.kerbs.edge(p.x, p.y).toFixed(2)}) at (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);

          for (const th of c.around(p.x, p.y, 3.0)) {
            const d = propSurfaceDist(p.x, p.y, th);
            assert.ok(d >= 0.30, `${id} walker clipped ${th.kind} (dist=${d.toFixed(2)}m) at (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
          }
          for (let b = a + 1; b < w.list.length; b++) {
            const q = w.list[b];
            const dist = Math.hypot(p.x - q.x, p.y - q.y);
            assert.ok(dist >= 0.45, `${id} walkers overlapped (${dist.toFixed(2)}m) at (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
          }
        }
      }

      for (const p of w.list) {
        if (p.gait - (initialGait.get(p) ?? p.gait) > 2) movedWalkers++;
      }
    }

    assert.ok(totalSamples > 10000, `${id} sampled ${totalSamples} walker-frames`);
    assert.ok(movedWalkers > 40, `${id} walkers actively walked (${movedWalkers})`);
    assert.ok(idleObserved > 0, `${id} idle gestures still play`);
    assert.ok(turnsObserved > 0, `${id} walkers still turn cleanly`);
  });
}

test('walkers deflect around street furniture and parked cars, and turn at blocked narrow corridors', () => {
  // Northbound street along x = 0, half-width = 4, right pavement x in [4, 6.7], building wall at x >= 6.8.
  const props: Thing[] = [
    { kind: 'tree', x: 5.4, y: 30, z: 3, a: 0, r: 0.4, h: 6, look: 0.5, solid: false },
    { kind: 'bench', x: 4.9, y: 42, z: 3, a: Math.PI / 2, r: 0.9, h: 0.9, look: 0.2, solid: false },
    { kind: 'car', x: 2.8, y: 50, z: 3, a: 0, r: 2.3, h: 1.5, look: 0.4, solid: false },
    // Bus shelter blocking almost the whole right sidewalk at y = 70.
    { kind: 'shelter', x: 5.5, y: 70, z: 3, a: Math.PI / 2, r: 1.8, h: 2.6, look: 0.7, solid: false },
  ];
  const mockCity = {
    long: () => 120,
    walk: () => [5, 115],
    at: (_: number, s: number) => [0, s],
    width: () => 4,
    housed: (x: number, _y: number, pad = 0) => x > 6.8 - pad,
    kerbs: { edge: (x: number) => Math.abs(x) - 4 },
    around: (x: number, y: number, r: number) => props.filter((t) => Math.hypot(t.x - x, t.y - y) < r),
    world: { height: () => 3, structDist: () => 20 },
  } as unknown as City;

  const w = new Walkers(mockCity, 1, 150);
  w.list.push({ x: 5.4, y: 20, z: 3, a: 0, look: 0.5, gait: 0, fright: 0, lane: 0, s: 20, dir: 1, side: 1, out: 1.4, v: 1.5 });
  let maxY = 20;
  let turnedAtShelter = false;
  for (let i = 0; i < 450; i++) {
    w.step(0.1, 0, 40, off);
    const p = w.list[0];
    maxY = Math.max(maxY, p.y);
    if (p.y > 60 && p.dir === -1) turnedAtShelter = true;
    assert.equal(mockCity.housed(p.x, p.y, 0.45), false, `clipped building at (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
    assert.ok(mockCity.kerbs.edge(p.x, p.y) >= 0.24, `stepped into road at (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
    for (const th of props) {
      const d = propSurfaceDist(p.x, p.y, th);
      assert.ok(d >= 0.30, `clipped ${th.kind} (dist=${d.toFixed(2)}m) at (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
    }
  }
  assert.ok(maxY > 56, `walker deflected past tree, bench, and parked car (reached y=${maxY.toFixed(1)})`);
  assert.ok(turnedAtShelter, 'walker turned around cleanly at impassable shelter');
});

test('opposing walkers separate smoothly and pass without overlapping or leaving the pavement', () => {
  const mockCity = {
    long: () => 120,
    walk: () => [5, 115],
    at: (_: number, s: number) => [0, s],
    width: () => 4,
    housed: (x: number, _y: number, pad = 0) => x > 6.9 - pad,
    kerbs: { edge: (x: number) => Math.abs(x) - 4 },
    around: () => [],
    world: { height: () => 3, structDist: () => 20 },
  } as unknown as City;

  const w = new Walkers(mockCity, 2, 150);
  w.list.push(
    { x: 5.4, y: 40, z: 3, a: 0, look: 0.2, gait: 0, fright: 0, lane: 0, s: 40, dir: 1, side: 1, out: 1.4, v: 1.4 },
    { x: 5.4, y: 50, z: 3, a: Math.PI, look: 0.8, gait: 0, fright: 0, lane: 0, s: 50, dir: -1, side: 1, out: 1.4, v: 1.4 },
  );
  let minDist = Infinity;
  for (let i = 0; i < 150; i++) {
    w.step(0.1, 0, 45, off);
    const [a, b] = w.list;
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    minDist = Math.min(minDist, dist);
    assert.ok(dist >= 0.45, `walkers clipped into each other (dist=${dist.toFixed(2)}m)`);
    for (const p of w.list) {
      assert.equal(mockCity.housed(p.x, p.y, 0.45), false, 'separation pushed walker into wall');
      assert.ok(mockCity.kerbs.edge(p.x, p.y) >= 0.24, 'separation pushed walker into road');
    }
  }
  assert.ok(minDist >= 0.45, `min separation ${minDist.toFixed(2)}m`);
  assert.ok(w.list[0].y > 50 && w.list[1].y < 40, 'both walkers successfully passed each other');
});

test('fleeing the land-boat keeps walkers safe from both the hull and building facades', () => {
  const c = town('empire-harbor');
  const [[, i, j]] = busyPatches(c, 1);
  const cx = (i + 0.5) * PATCH, cy = (j + 0.5) * PATCH;
  const w = new Walkers(c, 50, 150);
  for (let t = 0; t < 80; t++) w.step(0.1, cx, cy, off);
  assert.ok(w.list.length >= 30);

  let scared = 0;
  let insideHouseWhileFleeing = 0;
  for (let k = 0; k < 4; k++) {
    const target = w.list[(k * 7) % w.list.length];
    const h = k * 1.3;
    const v = 12;
    const boat = { ...off, on: true, h, vx: Math.sin(h) * v, vy: Math.cos(h) * v, x: target.x - Math.sin(h) * 30, y: target.y - Math.cos(h) * 30 };
    for (let t = 0; t < 120; t++) {
      boat.x += boat.vx / 30;
      boat.y += boat.vy / 30;
      w.step(1 / 30, cx, cy, boat);
      for (const q of w.list) {
        const dx = q.x - boat.x, dy = q.y - boat.y;
        const f = dx * Math.sin(h) + dy * Math.cos(h);
        const r = dx * Math.cos(h) - dy * Math.sin(h);
        assert.ok(Math.abs(f) >= boat.len / 2 || Math.abs(r) >= boat.beam / 2, 'walker ended up under boat');
        if (q.fright > 0.5) {
          scared++;
          if (c.housed(q.x, q.y, 0.45)) insideHouseWhileFleeing++;
        }
      }
    }
  }
  assert.ok(scared > 0, 'walkers reacted with fright to approaching boat');
  assert.equal(insideHouseWhileFleeing, 0, `${insideHouseWhileFleeing} frightened walkers clipped into buildings`);
});
