// S-01b: storm fronts, rain curtain, and multi-pulse lightning flashes.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { StormFront, flashEnvelope, stormStrength } from '../src/render/real/storm.ts';
import { samplers } from './glsl.ts';

const uniforms = () => ({
  uNoise: { value: null },
  uKey: { value: new THREE.Vector3(0, 1, 0) },
  uAmb: { value: new THREE.Vector3(0.4, 0.45, 0.55) },
  uHor: { value: new THREE.Vector3(0.4, 0.5, 0.6) },
  uCl: { value: new THREE.Vector3(1, 1, 1) },
  uCd: { value: new THREE.Vector3(0.3, 0.35, 0.45) },
  uT: { value: 0 },
  uHaze: { value: 0.0001 },
  uNight: { value: 0 },
});

test('stormStrength stays zero in fair weather, restrained in fog, and strong in rain/squalls', () => {
  assert.equal(stormStrength(0, 14000, 0), 0);
  assert.equal(stormStrength(0.4, 14000, 0), 0);
  const fog = stormStrength(0.68, 280, 0);
  const rain = stormStrength(1, 1300, 0);
  const squall = stormStrength(1, 840, 0.8);
  assert.ok(fog < 0.25, `fog should stay modest (${fog})`);
  assert.ok(rain > 0.85, `rain should build a strong front (${rain})`);
  assert.equal(squall, 1);
});

test('flashEnvelope produces a multi-pulse flicker and decays cleanly to zero', () => {
  assert.equal(flashEnvelope(-0.1), 0);
  const peak1 = flashEnvelope(0.012, 3);
  const dip1 = flashEnvelope(0.075, 3);
  const peak2 = flashEnvelope(0.105, 3);
  const dip2 = flashEnvelope(0.19, 3);
  const peak3 = flashEnvelope(0.227, 3);
  assert.ok(peak1 > 0.9, `first stroke peak (${peak1})`);
  assert.ok(dip1 < peak1 * 0.45, `dip after first stroke (${dip1})`);
  assert.ok(peak2 > dip1 * 1.8, `second restrike rises (${peak2} vs ${dip1})`);
  assert.ok(peak3 > dip2 * 1.2, `third restrike rises (${peak3} vs ${dip2})`);
  assert.equal(flashEnvelope(0.7, 3), 0);
});

test('StormFront uses 0 draw calls when clear, 1 when raining, and 2 only during a strike', () => {
  const s = new StormFront(uniforms());
  // Fair weather: everything hidden.
  assert.equal(s.update(1 / 60, 1, 0, 0, 0, 14000, 0), 0);
  assert.equal(s.group.visible, false);
  assert.equal(s.curtain.visible, false);
  assert.equal(s.boltMesh.visible, false);

  // Rain without strike: curtain visible (1 draw call), bolt hidden.
  const fl0 = s.update(1 / 60, 2, 100, -200, 1, 1300, 0);
  assert.equal(fl0, 0);
  assert.equal(s.group.visible, true);
  assert.equal(s.curtain.visible, true);
  assert.equal(s.boltMesh.visible, false);

  // Strike triggers: both curtain and bolt visible (2 draw calls), flash > 0.5.
  const fl1 = s.update(0.012, 2.012, 100, -200, 1, 900, 0.9);
  assert.ok(fl1 > 0.5, `flash should spike on strike (${fl1})`);
  assert.equal(s.curtain.visible, true);
  assert.equal(s.boltMesh.visible, true);

  // After 0.7 s with bolt decayed, bolt hides again.
  let flEnd = fl1;
  for (let i = 0; i < 4; i++) flEnd = s.update(0.2, 2.2 + i * 0.2, 100, -200, 1, 900, 0);
  assert.equal(flEnd, 0);
  assert.equal(s.boltMesh.visible, false);

  // Verify shader sampler counts stay minimal.
  assert.deepEqual(samplers(s.curtain.material.fragmentShader), ['uNoise']);
  assert.deepEqual(samplers(s.boltMesh.material.fragmentShader), []);
  s.dispose();
});
