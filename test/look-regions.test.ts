// Unit tests for C-04c (Foghorn Bay's streets) and C-04d (The Great Leaks' streets).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { placeInfo } from '../src/places.ts';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { unpackCity } from '../src/render/real/land.ts';
import {
  FOGHORN_BUDGET_FULL,
  FoghornStreets,
  foghornBollardGeometry,
  foghornCottageGeometry,
  foghornHedgeGeometry,
} from '../src/render/real/look-foghorn.ts';
import {
  LEAKS_BUDGET,
  LeaksStreets,
  leaksBannerLampGeometry,
  leaksGazeboGeometry,
  leaksMillGeometry,
} from '../src/render/real/look-leaks.ts';
import { City, unpackStreets } from '../src/sim/city.ts';
import type { World } from '../src/sim/world.ts';
import { loadWorld } from './load.ts';

function loadCityFor(id: string): { world: World; city: City } {
  const world = loadWorld(id);
  const info = placeInfo(id);
  const rawCity = fs.readFileSync(new URL(`../public/data/${info.city}`, import.meta.url));
  const cityData = unpackCity(new Uint8Array(rawCity[0] === 0x1f ? zlib.gunzipSync(rawCity) : rawCity));
  const rawStreets = fs.readFileSync(new URL(`../public/data/${info.streets}`, import.meta.url));
  const streets = unpackStreets(new Uint8Array(zlib.gunzipSync(rawStreets)));
  return { world, city: new City(world, streets, cityData) };
}

function withEnv<T>(look: string, level: Level, fn: () => T): T {
  const g = globalThis as unknown as Record<string, unknown>;
  const prevLoc = g.location;
  const prevLevel = drawing.level;
  g.location = { search: look };
  drawing.level = level;
  try {
    return fn();
  } finally {
    g.location = prevLoc;
    drawing.level = prevLevel;
  }
}

function assertAllClearOfRoadsAndWater(group: THREE.Group, world: World, city: City, label: string) {
  let checked = 0;
  for (const child of group.children) {
    assert.ok(child instanceof THREE.InstancedMesh, `${label}: expected InstancedMesh`);
    const mesh = child as THREE.InstancedMesh;
    const mat = mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < mesh.count; i++) {
      const x = mat[i * 16 + 12];
      const y = -mat[i * 16 + 14];
      const edge = city.kerbs.edge(x, y);
      const h = world.height(x, y);
      assert.ok(edge > 2.2, `${label} #${i} at (${x.toFixed(1)}, ${y.toFixed(1)}) kerb edge ${edge.toFixed(2)} <= 2.2`);
      assert.ok(h > 0.6, `${label} #${i} at (${x.toFixed(1)}, ${y.toFixed(1)}) height ${h.toFixed(2)} <= 0.6`);
      checked++;
    }
  }
  assert.ok(checked > 0, `${label}: expected at least one placed instance`);
}

test('C-04c: FoghornStreets populates cottages, cedar fences/cypress hedges, and harbor bollards cleanly within budget', () => {
  const { world, city } = loadCityFor('foghorn');

  withEnv('?look=next', 'full', () => {
    const streets = new FoghornStreets(world, city, false);
    assert.equal(streets.active, true);
    assert.equal(streets.group.children.length, 4); // the hedges' leaves are a mesh of their own

    // Verify theoretical full-capacity triangle cap stays within what Full may have
    const capTris = streets.group.children.reduce((sum, o) => {
      const m = o as THREE.InstancedMesh;
      return sum + (m.geometry.attributes.position.count / 3) * m.instanceMatrix.count;
    }, 0);
    assert.ok(capTris <= FOGHORN_BUDGET_FULL, `Foghorn max-capacity tris ${capTris} exceeds ${FOGHORN_BUDGET_FULL}`);

    // Inspect several Foghorn Bay waterfront & hillside districts
    for (const placeName of ['Pepperwood', 'Market Wharf', 'Argyle Pier']) {
      const p = world.meta.places.find((q) => q.n === placeName)!;
      streets.update(p.x, p.y);
      const st = streets.stats();
      assert.ok(st.cottages > 0, `expected cottages near ${placeName}`);
      assert.ok(st.hedges > 0, `expected cedar fences & cypress hedges near ${placeName}`);
      assert.ok(st.bollards > 0, `expected harbor bollards & crab-trap stacks near ${placeName}`);
      assert.ok(st.visibleTris <= FOGHORN_BUDGET_FULL, `${placeName}: visibleTris ${st.visibleTris} > ${FOGHORN_BUDGET_FULL}`);
      assertAllClearOfRoadsAndWater(streets.group, world, city, `foghorn:${placeName}`);
    }

    streets.dispose();
    assert.equal(streets.group.children.length, 0);
    assert.equal(streets.stats().active, false);
    // Double dispose is safe
    streets.dispose();
  });

  // Verify standalone geometry builders produce finite bounding spheres and tag attributes
  for (const g of [foghornCottageGeometry(), foghornHedgeGeometry(), foghornBollardGeometry()]) {
    assert.ok(g.attributes.position.count >= 24);
    assert.ok(g.attributes.color && g.attributes.aTag);
    assert.ok(g.boundingSphere && Number.isFinite(g.boundingSphere.radius));
    g.dispose();
  }
});

test('C-04d: LeaksStreets populates grain silos/brick mills, lakeside gazebos/planters, and banners/lamps cleanly within budget', () => {
  const { world, city } = loadCityFor('great-leaks');

  withEnv('?look=next', 'full', () => {
    const streets = new LeaksStreets(world, city, false);
    assert.equal(streets.active, true);
    assert.equal(streets.group.children.length, 3);

    // Verify theoretical full-capacity triangle cap stays <= 12k
    const capTris = streets.group.children.reduce((sum, o) => {
      const m = o as THREE.InstancedMesh;
      return sum + (m.geometry.attributes.position.count / 3) * m.instanceMatrix.count;
    }, 0);
    assert.ok(capTris <= LEAKS_BUDGET, `Great Leaks max-capacity tris ${capTris} exceeds ${LEAKS_BUDGET}`);

    // Inspect several Great Leaks harbor towns
    for (const placeName of ['Beacon Quay', 'Lamplight Market', 'Rivet Works']) {
      const p = world.meta.places.find((q) => q.n === placeName)!;
      streets.update(p.x, p.y);
      const st = streets.stats();
      assert.ok(st.mills > 0, `expected grain silos & brick mills near ${placeName}`);
      assert.ok(st.gazebos > 0, `expected lakeside gazebos & brick planters near ${placeName}`);
      assert.ok(st.banners > 0, `expected Great Lakes banners & double-globe lamps near ${placeName}`);
      assert.ok(st.visibleTris <= LEAKS_BUDGET, `${placeName}: visibleTris ${st.visibleTris} > ${LEAKS_BUDGET}`);
      assertAllClearOfRoadsAndWater(streets.group, world, city, `great-leaks:${placeName}`);
    }

    streets.dispose();
    assert.equal(streets.group.children.length, 0);
    assert.equal(streets.stats().active, false);
    streets.dispose();
  });

  for (const g of [leaksMillGeometry(), leaksGazeboGeometry(), leaksBannerLampGeometry()]) {
    assert.ok(g.attributes.position.count >= 24);
    assert.ok(g.attributes.color && g.attributes.aTag);
    assert.ok(g.boundingSphere && Number.isFinite(g.boundingSphere.radius));
    g.dispose();
  }
});

test('C-04c/C-04d: regional street dressers stay empty on other worlds, without ?look=next, and on Light', () => {
  const foghorn = loadCityFor('foghorn');
  const leaks = loadCityFor('great-leaks');
  const flamingo = loadCityFor('flamingo');

  // Cross-world isolation under ?look=next on Full
  withEnv('?look=next', 'full', () => {
    const fogOnLeaks = new FoghornStreets(leaks.world, leaks.city);
    assert.equal(fogOnLeaks.active, false);
    assert.equal(fogOnLeaks.group.children.length, 0);
    fogOnLeaks.update(-4525, 3875);
    assert.equal(fogOnLeaks.stats().visibleTris, 0);
    fogOnLeaks.dispose();

    const fogOnFlamingo = new FoghornStreets(flamingo.world, flamingo.city);
    assert.equal(fogOnFlamingo.active, false);
    assert.equal(fogOnFlamingo.group.children.length, 0);
    fogOnFlamingo.dispose();

    const leaksOnFoghorn = new LeaksStreets(foghorn.world, foghorn.city);
    assert.equal(leaksOnFoghorn.active, false);
    assert.equal(leaksOnFoghorn.group.children.length, 0);
    leaksOnFoghorn.update(-3946, -2143);
    assert.equal(leaksOnFoghorn.stats().visibleTris, 0);
    leaksOnFoghorn.dispose();

    const leaksOnFlamingo = new LeaksStreets(flamingo.world, flamingo.city);
    assert.equal(leaksOnFlamingo.active, false);
    assert.equal(leaksOnFlamingo.group.children.length, 0);
    leaksOnFlamingo.dispose();
  });

  // Disabled without ?look=next
  withEnv('', 'full', () => {
    const f = new FoghornStreets(foghorn.world, foghorn.city);
    const l = new LeaksStreets(leaks.world, leaks.city);
    assert.equal(f.active, false);
    assert.equal(l.active, false);
    assert.equal(f.group.children.length, 0);
    assert.equal(l.group.children.length, 0);
    f.dispose();
    l.dispose();
  });

  // Disabled on Light even with ?look=next
  withEnv('?look=next', 'light', () => {
    const f = new FoghornStreets(foghorn.world, foghorn.city, true);
    const l = new LeaksStreets(leaks.world, leaks.city, true);
    assert.equal(f.active, false);
    assert.equal(l.active, false);
    assert.equal(f.group.children.length, 0);
    assert.equal(l.group.children.length, 0);
    f.dispose();
    l.dispose();
  });
});
