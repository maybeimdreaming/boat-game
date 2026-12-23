import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { air, byWater } from '../src/render/real/atmosphere.ts';
import { SHADE_GLSL } from '../src/render/real/shade.ts';

// The shade is worked into three's own lighting code by replacing pieces of text, which would fail without a word if a new version of three changed them.
const compiled = (m: THREE.Material, lib: { vertexShader: string; fragmentShader: string }) => { const s = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader }; m.onBeforeCompile(s as never, null as never); return s; };
for (const [name, m, lib] of [['shore', air(new THREE.MeshStandardMaterial(), 'test'), THREE.ShaderLib.standard], ['boat', byWater(new THREE.MeshPhysicalMaterial()), THREE.ShaderLib.physical]] as const) test(`the ${name} material feels the shade of the land`, () => {
  const s = compiled(m, lib), f = s.fragmentShader; for (const k of ['uShade', 'uTop', 'uShadeO']) assert.ok(k in s.uniforms, k);
  assert.equal(f.split('directLight.color *= sunK;').length, 2, 'the sun is dimmed once'); assert.equal(f.split('indirectDiffuse *= skyK').length, 2, 'so is the light of the sky'); assert.ok(f.indexOf('float sunK') < f.indexOf('directLight.color *= sunK')); assert.ok(f.includes(SHADE_GLSL.trim().split('\n')[0]));
});
test('sweeping toward the sun finds how high the shade reaches', () => {
  // The same doubling steps as the shader, along one line: a 40 m wall at cell 100, sun to the right at a slope of 1 in 2, 4 m cells.
  const n = 256, H = Float32Array.from({ length: n }, (_, i) => (i === 100 ? 40 : 0)); let a = H; for (let k = 1; k < n; k *= 2) a = a.map((v, i) => Math.max(v, i + k < n ? a[i + k] - k * 4 * 0.5 : -50));
  assert.equal(a[100], 40); assert.equal(a[95], 30); assert.equal(a[81], 2); assert.equal(a[79], 0); assert.equal(a[101], 0);
});
