// Unit tests for N-04c (beaches & dunes), C-04f (photo-dressed landmarks), and F-01a/b/c (regional colour grading & eye adaptation).
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  beachClutter,
  driftwoodMaterial,
  driftwoodShape,
  duneGrassMaterial,
  duneGrassShape,
  wrackMaterial,
  wrackShape,
} from '../src/render/real/beach.ts';
import { EyeAdapt, GRADE_PRESETS, applyGrade, gradeFor, uGrade } from '../src/render/real/grade.ts';
import { landmarkPaint } from '../src/render/real/landmarks.ts';
import { loadWorld } from './load.ts';

test('N-04c: beachClutter populates driftwood, dune grass, and tidal wrack on gentle natural shores', () => {
  const world = loadWorld('foghorn');
  const cells = beachClutter(world, () => true, 1.0);
  assert.ok(cells.length > 0, 'Foghorn Bay should produce coastal beach clutter cells');

  let totalDrift = 0;
  let totalTufts = 0;
  let totalWrack = 0;
  for (const c of cells) {
    const out = c.make();
    assert.equal(out.drift.length % 16, 0);
    assert.equal(out.tufts.length % 16, 0);
    assert.equal(out.wrack.length % 16, 0);
    totalDrift += out.drift.length / 16;
    totalTufts += out.tufts.length / 16;
    totalWrack += out.wrack.length / 16;
  }
  assert.ok(totalDrift > 0, 'expected driftwood logs along sandy shores');
  assert.ok(totalTufts > 0, 'expected dune grass tufts along sandy berms');
  assert.ok(totalWrack > 0, 'expected tidal wrack mounds along tide line');

  // Verify geometries & materials build and dispose cleanly
  const geos = [driftwoodShape(), duneGrassShape(), wrackShape()];
  const mats = [driftwoodMaterial(), duneGrassMaterial(), wrackMaterial()];
  for (const g of geos) {
    assert.ok(g.attributes.position.count > 12);
    assert.ok(g.boundingSphere && Number.isFinite(g.boundingSphere.radius));
    g.dispose();
  }
  for (const m of mats) m.dispose();
});

test('C-04f: landmarkPaint supplies photo-dressed architectural materials for every sight slot', () => {
  const paint = landmarkPaint();
  for (const key of ['white', 'dark', 'red', 'steel', 'wood', 'blue', 'teal', 'pink', 'yellow'] as const) {
    assert.ok(paint[key], `landmarkPaint must define ${key}`);
    paint[key].dispose();
  }
});

test('F-01a/b/c: gradeFor distinguishes all four maps and weather, and EyeAdapt glides smoothly without pumping', () => {
  for (const id of ['foghorn', 'flamingo', 'great-leaks', 'empire-harbor'] as const) {
    assert.ok(GRADE_PRESETS[id]);
  }
  const flamingo = gradeFor('flamingo', 35, 0, 0);
  const empire = gradeFor('empire-harbor', 35, 0, 0);
  const storm = gradeFor('foghorn', 25, 0.85, 0.9);
  const golden = gradeFor('foghorn', 5, 0, 0);

  // Flamingo is warmer & more vibrant than moody Empire Harbor
  assert.ok(flamingo.sat > empire.sat);
  // Golden hour warms highlights relative to stormy rain
  assert.ok(golden.gain[0] > storm.gain[0]);
  // Storms deepen contrast & trim saturation
  assert.ok(storm.sat < golden.sat);
  assert.ok(storm.contrast > flamingo.contrast);

  applyGrade(golden);
  assert.equal(uGrade.uGradeCon.value, golden.contrast);

  // EyeAdapt smoothly stops down into glare and recovers more slowly in shade (no abrupt jumps)
  const eye = new EyeAdapt();
  const base = eye.update(0, 30, 0, 0, 0, 0, true);
  assert.equal(base, 1.0);
  const glare1 = eye.update(0.2, 30, 1.0, 0, 0, 0, false);
  assert.ok(glare1 < base && glare1 > 0.84, `expected gentle glare stop-down, got ${glare1}`);
  const settled = eye.update(0, 30, 1.0, 0, 0, 0, true);
  const recover1 = eye.update(0.2, 30, 0, 0, 0, 0.8, false);
  assert.ok(recover1 > settled && recover1 < 1.05, `expected smooth shade recovery, got ${recover1}`);
});
