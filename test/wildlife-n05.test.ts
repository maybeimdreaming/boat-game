// Unit tests for N-05: sculpted coastal gulls, countershaded dolphins, and shoreline harbor seals.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  CoastalLife,
  SEAL_CULL_DIST,
  buildDolphinGeometry,
  buildSculptedGullGeometry,
  buildSealGeometry,
  pickSealHabitats,
} from '../src/render/real/wildlife.ts';
import { loadWorld } from './load.ts';

test('N-05: sculpted gull, dolphin, and seal geometries have vertex colors and finite bounds', () => {
  const gull = buildSculptedGullGeometry();
  const dolphin = buildDolphinGeometry(true);
  const seal = buildSealGeometry();

  for (const [name, g] of [
    ['gull', gull],
    ['dolphin', dolphin],
    ['seal', seal],
  ] as const) {
    assert.ok(g.attributes.position && g.attributes.position.count > 60, `${name} should have sculpted geometry`);
    assert.ok(g.attributes.normal, `${name} must have normals`);
    assert.ok(g.attributes.color, `${name} must carry vertex colors for plumage/countershading`);
    assert.ok(g.boundingSphere && Number.isFinite(g.boundingSphere.radius) && g.boundingSphere.radius > 0.3);
    g.dispose();
  }
});

test('N-05: CoastalLife owns gulls cleanly and upgrades wildlife strictly when fresh is true', () => {
  const world = loadWorld('foghorn');
  const legacy = new CoastalLife(world, false);
  const upgraded = new CoastalLife(world, true);

  assert.equal(legacy.detailed, false);
  assert.equal(legacy.gullCount, 16);
  assert.equal(legacy.seals.length, 0, 'seals must not spawn when ?look=next is off');

  assert.equal(upgraded.detailed, true);
  assert.equal(upgraded.gullCount, 24);
  assert.ok(upgraded.seals.length >= 1, `expected coastal harbor seal colonies on Foghorn Bay, got ${upgraded.seals.length}`);

  // Verify gulls show by day and hide at night in both modes
  const p = world.meta.places[0];
  legacy.update(2.5, 0.016, p.x, p.y, 0.0, 0, () => 0);
  upgraded.update(2.5, 0.016, p.x, p.y, 0.0, 0, () => 0);
  const legGulls = (legacy as unknown as { gulls: THREE.InstancedMesh }).gulls;
  const upGulls = (upgraded as unknown as { gulls: THREE.InstancedMesh }).gulls;
  assert.equal(legGulls.visible, true);
  assert.equal(upGulls.visible, true);

  legacy.update(3.5, 0.016, p.x, p.y, 0.85, 0, () => 0);
  upgraded.update(3.5, 0.016, p.x, p.y, 0.85, 0, () => 0);
  assert.equal(legGulls.visible, false);
  assert.equal(upGulls.visible, false);

  legacy.dispose();
  upgraded.dispose();
  assert.equal(legacy.group.children.length, 0);
  assert.equal(upgraded.group.children.length, 0);
  assert.equal(upgraded.seals.length, 0);
});

test('N-05: pickSealHabitats selects quiet low shorelines beside water and culls beyond SEAL_CULL_DIST', () => {
  const world = loadWorld('foghorn');
  const habitats = pickSealHabitats(world, 4);
  assert.ok(habitats.length >= 1, 'Foghorn Bay should yield coastal seal haul-out sites');
  for (const h of habitats) {
    assert.ok(world.inside(h.x, h.y));
    assert.ok(h.h >= 0.14 && h.h <= 0.95, `seal haul-out elevation out of range: ${h.h}`);
    assert.ok(world.structDist(h.x, h.y, 36) >= 26, 'seals must stay clear of piers/structures');
    assert.ok(world.depth(h.waterX, h.waterY) >= 1.1, 'swimming seal must be in water');
  }

  const life = new CoastalLife(world, true);
  const col = life.seals[0];
  const sealMesh = (life as unknown as { sealMesh: THREE.InstancedMesh }).sealMesh;
  assert.ok(sealMesh);

  // Near colony: visible and matrices populated
  life.update(1.5, 0.016, col.cx + 30, col.cy, 0.1, 0, () => 0.15);
  assert.equal(sealMesh.visible, true);

  // Far away: culled
  life.update(2.0, 0.016, col.cx + SEAL_CULL_DIST + 200, col.cy, 0.1, 0, () => 0.15);
  assert.equal(sealMesh.visible, false);

  life.dispose();
});
