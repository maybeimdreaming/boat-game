import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BOATS, boatById } from '../src/sim/boats.ts';
import { BAG_STOW, Bags } from '../src/render/bags.ts';
import { Splash } from '../src/render/real/splash.ts';
import { Water } from '../src/render/simple-water.ts';
import { MAX_WORLD_TEX, downsampleU8, downsampleZHalf, fitImageSize, fitStep } from '../src/render/texfit.ts';
import { loadWorld } from './load.ts';

test('world texture fitting clamps Great Leaks and Flamingo dimensions to <= 4096', () => {
  for (const id of ['foghorn', 'flamingo', 'great-leaks'] as const) {
    const w = loadWorld(id);
    const stC = fitStep(w.w, w.h, MAX_WORLD_TEX, 1);
    const cFit = downsampleU8(w.clear, w.w, w.h, stC);
    assert.ok(cFit.tw <= MAX_WORLD_TEX && cFit.th <= MAX_WORLD_TEX, `${id} clear ${cFit.tw}x${cFit.th}`);
    assert.equal(cFit.data.length, cFit.tw * cFit.th);

    const stZ = fitStep(w.w, w.h, MAX_WORLD_TEX, 1);
    const zFit = downsampleZHalf(w.z, w.w, w.h, stZ, THREE.DataUtils.toHalfFloat);
    assert.ok(zFit.tw <= MAX_WORLD_TEX && zFit.th <= MAX_WORLD_TEX, `${id} z ${zFit.tw}x${zFit.th}`);
    assert.equal(zFit.data.length, zFit.tw * zFit.th);

    const water = new Water(w, 4096);
    const clearImg = water.waveU.uClear.value.image;
    assert.ok(clearImg.width <= 4096 && clearImg.height <= 4096, `${id} Water uClear ${clearImg.width}x${clearImg.height}`);
  }
});

test('fitImageSize scales oversized land photos while preserving aspect ratio', () => {
  assert.equal(fitImageSize(4096, 4096, 4096), null);
  assert.deepEqual(fitImageSize(4608, 6144, 4096), [3072, 4096]);
  assert.deepEqual(fitImageSize(5120, 2560, 4096), [4096, 2048]);
});

test('downsamplers preserve elevation and clearance averages accurately', () => {
  const srcU8 = new Uint8Array([10, 30, 50, 70, 90, 110, 130, 150, 20, 40, 60, 80, 100, 120, 140, 160]);
  const outU8 = downsampleU8(srcU8, 4, 4, 2);
  assert.equal(outU8.tw, 2);
  assert.equal(outU8.th, 2);
  assert.deepEqual([...outU8.data], [60, 100, 70, 110]);

  const srcZ = new Int16Array([-100, -100, -200, -200, -100, -100, -200, -200, 40, 40, 80, 80, 40, 40, 80, 80]);
  const outZ = downsampleZHalf(srcZ, 4, 4, 2, THREE.DataUtils.toHalfFloat);
  assert.equal(outZ.tw, 2);
  assert.equal(outZ.th, 2);
  assert.ok(Math.abs(THREE.DataUtils.fromHalfFloat(outZ.data[0]) - -10) < 0.05);
  assert.ok(Math.abs(THREE.DataUtils.fromHalfFloat(outZ.data[1]) - -20) < 0.05);
  assert.ok(Math.abs(THREE.DataUtils.fromHalfFloat(outZ.data[2]) - 4) < 0.05);
  assert.ok(Math.abs(THREE.DataUtils.fromHalfFloat(outZ.data[3]) - 8) < 0.05);
});

test('Bags and Splash adapt to all four boats and dispose cleanly', () => {
  const mat = new THREE.MeshBasicMaterial();
  const splash = new Splash();
  for (const spec of BOATS) {
    assert.ok(BAG_STOW[spec.id], `missing BAG_STOW for ${spec.id}`);
    assert.ok(BAG_STOW[spec.id].pile.length >= 5);
    const boat = new THREE.Group();
    const bags = new Bags(mat, boat, spec.id);
    assert.equal(boat.children.length, BAG_STOW[spec.id].pile.length + 1);
    for (const child of boat.children) {
      assert.equal(child.position.y, BAG_STOW[spec.id].sole);
    }
    bags.dispose();
    assert.equal(boat.children.length, 0);
    assert.equal(bags.group.children.length, 0);

    splash.setBoat(spec);
    const u = (splash.mesh.material as THREE.ShaderMaterial).uniforms;
    assert.ok(Math.abs((u.uScale.value as THREE.Vector2).x - spec.length / 12.5) < 1e-6);
    assert.ok(Math.abs((u.uScale.value as THREE.Vector2).y - spec.beam / 4.0) < 1e-6);
    assert.equal(u.uCat.value, spec.id === 'catamaran' ? 1 : 0);
  }
  mat.dispose();
});

test('Ocean clamps Great Leaks textures, extends horizon to 25 km, and switches catamaran hull mode', async () => {
  const prevDoc = globalThis.document;
  const fakeCtx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1,
    fillRect() {}, clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {},
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {},
  };
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }),
  };
  try {
    const { Ocean } = await import('../src/render/real/ocean.ts');
    const w = loadWorld('great-leaks');
    const ocean = new Ocean(w, { reflect: 0, rings: 110, seg: 64, full: true, maxTex: 4096 });
    const mat = ocean.mesh.material as THREE.ShaderMaterial;
    const zImg = mat.uniforms.uZ.value.image;
    const cImg = mat.uniforms.uClear.value.image;
    assert.ok(zImg.width <= 4096 && zImg.height <= 4096, `uZ ${zImg.width}x${zImg.height}`);
    assert.ok(cImg.width <= 4096 && cImg.height <= 4096, `uClear ${cImg.width}x${cImg.height}`);

    const pos = ocean.mesh.geometry.attributes.position;
    let maxR = 0;
    for (let i = 0; i < pos.count; i++) maxR = Math.max(maxR, Math.hypot(pos.getX(i), pos.getZ(i)));
    assert.ok(maxR >= 25_000, `expected >= 25000m ocean horizon, got ${maxR.toFixed(1)}m`);

    ocean.setHull(boatById('catamaran'));
    assert.equal(mat.uniforms.uHullMode.value, 1);
    ocean.setHull(boatById('runabout'));
    assert.equal(mat.uniforms.uHullMode.value, 0);
    assert.ok(Math.abs((mat.uniforms.uHullScale.value as THREE.Vector2).x - 9.4 / 12.5) < 1e-6);
  } finally {
    (globalThis as unknown as { document: unknown }).document = prevDoc;
  }
});
