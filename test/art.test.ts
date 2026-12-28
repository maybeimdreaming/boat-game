import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { drawing } from '../src/render/level.ts';
import { MODELS, SKINS } from '../src/render/real/art-list.ts';
import { modelFile, skinFiles, wear, whole } from '../src/render/real/art.ts';
import type { ModelName, SkinName } from '../src/render/real/art.ts';

const M = MODELS as Record<string, { full: number; balanced: number; light: number }>; const skins = Object.keys(SKINS) as SkinName[], models = Object.keys(MODELS) as ModelName[], from = fs.readFileSync('public/art/SOURCES.txt', 'utf8'), size = (f: string) => fs.statSync(`public/${f}`).size;
test('every surface and model is there in each size, with its source, and nothing else is', () => {
  const want = new Set<string>(); for (const n of skins) { for (const l of ['full', 'balanced'] as const) for (const f of skinFiles(n, l)) want.add(f); assert.ok(from.includes(`skins/${n} - `), n); assert.equal(skinFiles(n, 'light').length, 0); }
  for (const n of models) { for (const l of ['full', 'balanced', 'light'] as const) want.add(modelFile(n, l)); assert.ok(from.includes(`models/${n} - `), n); }
  const got = ['skins', 'models'].flatMap((d) => (fs.existsSync(`public/art/${d}`) ? fs.readdirSync(`public/art/${d}`).map((f) => `art/${d}/${f}`) : [])); assert.deepEqual(got.sort(), [...want].sort());
});
test('files are what they say and stay small', () => {
  for (const n of skins) for (const l of ['full', 'balanced'] as const) for (const f of skinFiles(n, l)) { assert.equal(fs.readFileSync(`public/${f}`).subarray(1, 7).toString('latin1'), 'KTX 20', f); assert.ok(size(f) < (l === 'full' ? 1.6e6 : 0.45e6), `${f} ${size(f)}`); }
  for (const n of models) { assert.ok(size(modelFile(n, 'light')) < 40e3, n); assert.ok(M[n].light < M[n].balanced && M[n].balanced < M[n].full, n); }
});
test('light graphics leave a material alone', () => {
  const was = drawing.level, s = () => ({ vertexShader: '', fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} }); try {
    drawing.level = 'light'; const a = s(); wear(a, skins[0]); assert.ok(a.fragmentShader === THREE.ShaderLib.standard.fragmentShader);
    drawing.level = 'full'; const b = s(); wear(b, skins[0]); assert.equal(Object.keys(b.uniforms).length, 3); assert.ok(b.fragmentShader.includes('roughnessFactor = mix(roughnessFactor, sR_'));
  } finally { drawing.level = was; }
});
test('a model becomes one shape that knows its materials', () => {
  const g = new THREE.Group(), a = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()), b = a.clone(); b.material = new THREE.MeshStandardMaterial(); b.material.userData.k = 3; b.position.x = 5; g.add(a, b); const w = whole(g); w.computeBoundingBox();
  assert.equal(w.boundingBox!.max.x, 5.5); assert.equal(w.index!.count, 72); assert.deepEqual([...new Set(w.attributes.aK.array)], [0, 3]);
});
