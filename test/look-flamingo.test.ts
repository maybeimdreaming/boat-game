// Unit tests for C-04b (Flamingo Coast streets: pastel Art Deco pavilions, hibiscus hedges, coral-stone walls/patios, striped umbrellas).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { PLACES } from '../src/places.ts';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { unpackCity } from '../src/render/real/land.ts';
import {
  FlamingoStreets,
  geometryTris,
  hasFlamingoStreets,
  hedgeGeometry,
  patioWallGeometry,
  pavilionGeometry,
  umbrellaGeometry,
} from '../src/render/real/look-flamingo.ts';
import { City, unpackStreets } from '../src/sim/city.ts';
import { findsOf } from '../src/sim/finds.ts';
import { loadWorld } from './load.ts';

const open = (f: string) => new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`../public/data/${f}`, import.meta.url))));

let cachedFlamingo: City | null = null;
function loadFlamingoCity(): City {
  if (cachedFlamingo) return cachedFlamingo;
  const p = PLACES.find((q) => q.id === 'flamingo')!;
  const w = loadWorld('flamingo');
  cachedFlamingo = new City(w, unpackStreets(open(p.streets!)), unpackCity(open(p.city)));
  return cachedFlamingo;
}

function withEnv(search: string, level: Level, fn: () => void) {
  const g = globalThis as unknown as Record<string, unknown>;
  const prevLoc = g.location;
  const prevLevel = drawing.level;
  g.location = { search };
  drawing.level = level;
  try {
    fn();
  } finally {
    g.location = prevLoc;
    drawing.level = prevLevel;
  }
}

test('C-04b: FlamingoStreets activates only on flamingo with ?look=next and non-Light level', () => {
  const city = loadFlamingoCity();
  const w = city.world;

  withEnv('', 'full', () => {
    assert.equal(hasFlamingoStreets(w), false);
    const fs0 = new FlamingoStreets(w, city, false);
    assert.equal(fs0.active, false);
    assert.equal(fs0.group.children.length, 0);
    fs0.update(855, -7130);
    assert.equal(fs0.counts().total, 0);
    fs0.dispose();
  });

  withEnv('?look=old', 'full', () => {
    assert.equal(hasFlamingoStreets(w), false);
    const fsOld = new FlamingoStreets(w, city, false);
    assert.equal(fsOld.active, false);
    fsOld.dispose();
  });

  withEnv('?look=next', 'light', () => {
    assert.equal(hasFlamingoStreets(w), false);
    const fsLight = new FlamingoStreets(w, city, true);
    assert.equal(fsLight.active, false);
    assert.equal(fsLight.group.children.length, 0);
    fsLight.dispose();
  });

  const foghorn = loadWorld('foghorn');
  withEnv('?look=next', 'full', () => {
    assert.equal(hasFlamingoStreets(foghorn), false);
    const fsOther = new FlamingoStreets(foghorn, city, false);
    assert.equal(fsOther.active, false);
    fsOther.dispose();
  });

  withEnv('?look=next', 'balanced', () => {
    assert.equal(hasFlamingoStreets(w), true);
    const fsBal = new FlamingoStreets(w, city, true);
    assert.equal(fsBal.active, true);
    assert.equal(fsBal.range, 260);
    assert.equal(fsBal.group.children.length, 4);
    assert.ok(fsBal.maxTriangles <= 14_000, `Balanced max tris ${fsBal.maxTriangles} > 14000`);
    fsBal.dispose();
  });

  withEnv('?look=next', 'full', () => {
    assert.equal(hasFlamingoStreets(w), true);
    const fsFull = new FlamingoStreets(w, city, false);
    assert.equal(fsFull.active, true);
    assert.equal(fsFull.range, 360);
    assert.equal(fsFull.group.children.length, 4);
    assert.ok(fsFull.maxTriangles <= 22_000, `Full max tris ${fsFull.maxTriangles} > 22000`);
    fsFull.dispose();
  });
});

test('C-04b: roadside lots populate cleanly off roads/water/buildings, track camera, and dispose cleanly', () => {
  const city = loadFlamingoCity();
  const w = city.world;
  const hotel = findsOf('flamingo').find((f) => f.kind === 'hotel')!;

  withEnv('?look=next', 'full', () => {
    const dresser = new FlamingoStreets(w, city, false);
    assert.equal(dresser.group.children.length, 4);
    for (const child of dresser.group.children) {
      assert.ok(child instanceof THREE.InstancedMesh, 'each batched category is an InstancedMesh');
    }

    // Populate around busy Flamingo Coast street district & coastal spot
    dresser.update(hotel.x, hotel.y);
    const c1 = dresser.counts();
    assert.ok(c1.pavilions > 0, `expected pastel Art Deco pavilions, got ${c1.pavilions}`);
    assert.ok(c1.hedges > 0, `expected tropical hibiscus hedges, got ${c1.hedges}`);
    assert.ok(c1.patios > 0, `expected coral-stone walls/patios, got ${c1.patios}`);
    assert.ok(c1.umbrellas > 0, `expected striped resort umbrellas, got ${c1.umbrellas}`);
    assert.ok(c1.triangles <= 22_000, `visible triangles ${c1.triangles} exceeded 22k budget`);

    // Move to waterfront street spot and verify lazy patch refresh
    dresser.update(-5550, 900);
    const c2 = dresser.counts();
    assert.ok(c2.total > 0, `expected waterfront street lots around (-5550, 900), got ${c2.total}`);
    assert.ok(c2.triangles <= 22_000);

    // Every generated item across all loaded cells must stay clear of roads, water, structures, and houses
    const loaded = dresser.loadedItems();
    const allItems = [...loaded.pavilions, ...loaded.hedges, ...loaded.patios, ...loaded.umbrellas];
    assert.ok(allItems.length >= 20, `expected plenty of placed roadside items, got ${allItems.length}`);
    for (const it of allItems) {
      assert.ok(Number.isFinite(it.x) && Number.isFinite(it.y) && Number.isFinite(it.z));
      assert.ok(w.height(it.x, it.y) > 0.6, `item below/at water at (${it.x}, ${it.y})`);
      assert.ok(city.kerbs.edge(it.x, it.y) > 2.2, `item too close to kerb (${city.kerbs.edge(it.x, it.y)}) at (${it.x}, ${it.y})`);
      assert.ok(w.structDist(it.x, it.y, 16) > 8, `item too close to structure at (${it.x}, ${it.y})`);
      assert.ok(!city.housed(it.x, it.y, 0), `item inside building at (${it.x}, ${it.y})`);
    }

    // Moving far out over open ocean culls everything
    dresser.update(w.halfX - 200, 0);
    const cSea = dresser.counts();
    assert.equal(cSea.total, 0, 'open sea camera should cull all roadside props');
    assert.equal(cSea.triangles, 0);

    // Moving back to town repopulates
    dresser.update(hotel.x, hotel.y);
    assert.ok(dresser.counts().total > 0);

    // Clean & idempotent disposal
    dresser.dispose();
    assert.equal(dresser.group.children.length, 0);
    dresser.dispose();
    dresser.update(hotel.x, hotel.y);
    assert.equal(dresser.counts().total, 0);
  });
});

test('C-04b: all four architectural/tropical geometries have valid attributes and lean triangle counts', () => {
  const specs = [
    { name: 'pavilion', geo: pavilionGeometry(), maxTris: 180 },
    { name: 'hedge', geo: hedgeGeometry(), maxTris: 90 },
    { name: 'patioWall', geo: patioWallGeometry(), maxTris: 110 },
    { name: 'umbrella', geo: umbrellaGeometry(), maxTris: 75 },
  ];
  for (const { name, geo, maxTris } of specs) {
    const tris = geometryTris(geo);
    assert.ok(tris > 10 && tris <= maxTris, `${name}: expected 10 < ${tris} <= ${maxTris} tris`);
    assert.ok(geo.attributes.position && geo.attributes.normal && geo.attributes.color && geo.attributes.aPart, `${name} attributes`);
    assert.ok(geo.boundingSphere && Number.isFinite(geo.boundingSphere.radius) && geo.boundingSphere.radius > 0.5, `${name} bounds`);
    const pos = geo.attributes.position.array as Float32Array;
    for (let i = 0; i < pos.length; i++) assert.ok(Number.isFinite(pos[i]), `${name} finite position`);
    geo.dispose();
  }
});
