import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { shaded } from '../src/render/real/shade.ts';

test('shaded() injects sunK and skyK into lit Three.js materials', () => {
  const out = shaded(THREE.ShaderLib.standard.fragmentShader, 'landSun(vWp, n, 1.0)', 'skyOpen(vWp, n)');
  assert.match(out, /float sunK = landSun\(vWp, n, 1\.0\), skyK = skyOpen\(vWp, n\);/);
  assert.match(out, /directLight\.color \*= sunK;/);
  assert.match(out, /reflectedLight\.indirectDiffuse \*= skyK;/);
});

test('shaded() leaves unlit ShaderLib.basic (LineBasicMaterial / MeshBasicMaterial) untouched so skyK is never undeclared', () => {
  const src = THREE.ShaderLib.basic.fragmentShader;
  assert.equal(src.includes('#include <aomap_fragment>'), true);
  assert.equal(src.includes('#include <lights_fragment_begin>'), false);
  const out = shaded(src, '1.0', '1.0');
  assert.equal(out, src);
  assert.equal(out.includes('skyK'), false);
  assert.equal(out.includes('sunK'), false);
});
