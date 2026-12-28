import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { boatById } from '../src/sim/boats.ts';
import type { World } from '../src/sim/world.ts';
import { Ocean, seaGeometry } from '../src/render/real/ocean.ts';
import { LIGHT_SEA, LightSea } from '../src/render/real/sealight.ts';

const world = {
  w: 8, h: 8, z: new Int16Array(64), clear: new Uint8Array(64),
  meta: {}, open: new Uint8Array([255]), halfX: 40, halfY: 40,
} as unknown as World;

test('staggered sea rings use the nearest diagonal and face up at all three mesh budgets', () => {
  for (const { rings, seg } of [LIGHT_SEA, { rings: 110, seg: 140 }, { rings: 190, seg: 260 }]) {
    const g = seaGeometry(rings, seg), p = g.attributes.position, idx = g.index!;
    assert.equal(p.count, 1 + rings * seg);
    assert.equal(idx.count, 3 * seg * (2 * rings - 1));
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const ring = (i: number) => Math.floor((i - 1) / seg);
    for (let j = 0; j < idx.count; j += 3) {
      a.fromBufferAttribute(p, idx.getX(j));
      b.fromBufferAttribute(p, idx.getX(j + 1));
      c.fromBufferAttribute(p, idx.getX(j + 2));
      assert.ok((b.z - a.z) * (c.x - a.x) > (b.x - a.x) * (c.z - a.z));
      for (let k = 0; k < 3; k++) {
        const i = idx.getX(j + k), l = idx.getX(j + (k + 1) % 3);
        if (!i || !l || ring(i) === ring(l)) continue;
        const delta = Math.atan2(p.getZ(i), p.getX(i)) - Math.atan2(p.getZ(l), p.getX(l));
        assert.ok(Math.cos(delta) >= Math.cos(1.01 * Math.PI / seg));
      }
    }
    g.dispose();
  }
});

test('only full water enables fine sand shading', () => {
  for (const full of [false, true]) {
    const sea = new Ocean(world, { full, rings: 5, seg: 12, reflect: full ? 6 : 4 });
    const mat = sea.mesh.material as THREE.ShaderMaterial;
    assert.equal(!!mat.defines.FINE_SEA, full);
  }
});

test('light wake ages by simulation time and clears on dry land, jumps and rewind', () => {
  const sea = new LightSea(world), wake = sea.mesh.children[0] as THREE.Mesh;
  const step = (y: number, t: number, speed = 0) => sea.update(0, y, 0, t, null, 0, new THREE.Color(), [0, 0, 0], speed);
  sea.setHull(boatById('catamaran'));
  assert.equal((wake.material as THREE.ShaderMaterial).uniforms.uHullMode.value, 1);
  step(0, 0, 8);
  step(8, 1, 8);
  const foam = wake.geometry.attributes.aW;
  assert.ok(wake.visible);
  assert.equal(foam.getY(6), 8 / 128);
  const fresh = foam.getZ(6);
  step(8, 7);
  const old = foam.getZ(6);
  assert.ok(old > 0 && old < fresh);
  step(8, 7);
  assert.equal(foam.getZ(6), old);
  step(8, 16);
  assert.ok(!wake.visible);
  step(16, 17, 9);
  step(200, 18);
  assert.ok(!wake.visible);
  step(208, 19, 9);
  step(208, 1);
  assert.ok(!wake.visible);
  step(216, 2, 9);
  sea.dry = true;
  step(224, 3, 9);
  assert.ok(!wake.visible);
  sea.dry = false;
  step(224, 4);
  assert.ok(!wake.visible);
});

test('light water picks up rainfall and returns to dry weather without extra passes', () => {
  const sea = new LightSea(world), mat = sea.mesh.material as THREE.ShaderMaterial;
  const acc = new THREE.Color();
  sea.update(0, 0, 0, 0, null, 0, acc, [0, 0, 0], 0, 0.8);
  assert.equal(mat.uniforms.uRain.value, 0.8);
  sea.update(0, 0, 0, 1, null, 0, acc, [0, 0, 0], 0);
  assert.equal(mat.uniforms.uRain.value, 0);
  assert.equal(sea.mesh.children.length, 1);
});
