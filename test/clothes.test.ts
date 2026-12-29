import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Wardrobe, OUTFITS } from '../src/render/real/clothes.ts';
import { TOWN, personGeometry, personMaterial } from '../src/render/real/city.ts';
import { drawing } from '../src/render/level.ts';

test('a full pavement gets distinct outfits even with identical seeds and keeps them as people leave', () => {
  const people = Array.from({ length: TOWN.full.people }, () => ({ look: 0.62 }));
  const kit = new Wardrobe(people.length);
  kit.update(people);
  const first = Array.from(kit.style.array);
  assert.equal(new Set(first).size, people.length);
  assert.ok(first.every(i => i >= 0 && i < OUTFITS));
  assert.equal(new Set(first.slice(0,12).map(i => i % 12)).size, 12);
  assert.equal(new Set(first.slice(0,12).map(i => Math.floor(i / 60))).size, 4);
  const version = kit.style.version;
  kit.update(people);
  assert.equal(kit.style.version, version);
  kit.update([{ look: 0.62 }, ...people.slice(0,-1)]);
  assert.deepEqual(Array.from(kit.style.array).slice(1), first.slice(0,-1));
  assert.equal(new Set(kit.style.array).size, people.length);
});

test('town clothing and gestures share the instanced body, with a separate unchanged default material', t => {
  const original = drawing.level;
  t.after(() => { drawing.level = original; });
  assert.equal(TOWN.light.people, 0);
  for (const level of ['full', 'balanced'] as const) {
    drawing.level = level;
    const keys = new Set<string>();
    for (const dressed of [false, true]) {
      const g = personGeometry(dressed), m = personMaterial(dressed);
      const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
      m.onBeforeCompile(shader as never, {} as THREE.WebGLRenderer);
      keys.add(m.customProgramCacheKey());
      assert.equal(shader.vertexShader.includes('attribute float aDress'), dressed);
      assert.equal(shader.vertexShader.includes('vec3 transformed = dressedPosition'), dressed);
      assert.equal(shader.fragmentShader.includes('vTailor'), dressed);
      assert.equal(g.groups.length, 0);
      const { position, aP } = g.attributes;
      assert.ok(position.count <= 540 * 3);
      assert.equal(aP.count, position.count);
      const tags = new Set<number>();
      for (let i = 0; i < aP.count; i++) {
        tags.add(aP.getX(i));
        if (aP.getX(i) === 5) assert.equal(aP.getY(i), 3);
      }
      assert.equal(tags.size, dressed ? 10 : 5);
      m.dispose();
      g.dispose();
    }
    assert.equal(keys.size, 2);
  }
});
