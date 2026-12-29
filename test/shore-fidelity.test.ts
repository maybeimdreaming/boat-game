import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { drawing, type Level } from '../src/render/level.ts';
import { facade } from '../src/render/real/facade.ts';
import { groundMaterial } from '../src/render/real/ground.ts';
import { treeMaterial } from '../src/render/real/trees.ts';

// Exercise the actual Three.js patch points so a renamed chunk cannot silently drop the detail.
function shaders(level: Level) {
  const saved = drawing.level;
  const low = level !== 'full';
  // The ground of ?look=old. The one that took its place is in earth.test.ts.
  function former<T>(make: () => T): T { const g = globalThis as { location?: unknown }, was = g.location; g.location = { search: '?look=old' }; try { return make(); } finally { g.location = was; } }
  function patch(material: THREE.Material) {
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
    material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], {} as THREE.WebGLRenderer);
    const key = material.customProgramCacheKey();
    material.dispose();
    return { key, source: shader.fragmentShader };
  }
  try {
    drawing.level = level;
    return {
      walls: patch(facade({}, low)), ground: former(() => patch(groundMaterial({}, low))),
      near: patch(treeMaterial(false, low)), far: patch(treeMaterial(true, low)),
    };
  } finally {
    drawing.level = saved;
  }
}

test('virtual rooms, sand relief and detailed bark and leaves stay on nearby full-quality surfaces', () => {
  const full = shaders('full');
  assert.match(full.walls.source, /visibleRoom > 0\.0 && pane > 0\.0/);
  assert.match(full.walls.source, /\* roomLight/);
  assert.match(full.walls.source, /brickSlope = sign/);
  assert.match(full.ground.source, /fwidth\(phase\)/);
  assert.match(full.ground.source, /\* sandSlope/);
  assert.match(full.near.source, /float shoots/);
  assert.match(full.near.source, /float groove/);
  assert.doesNotMatch(full.far.source, /float shoots|float groove/);
  for (const level of ['balanced', 'light'] as const) {
    for (const shader of Object.values(shaders(level))) {
      assert.doesNotMatch(shader.source, /insideRoom|brickSlope = sign|sandSlope|float shoots|float groove/);
    }
  }
});

test('shore shaders have separate cache entries and reuse existing texture samples', () => {
  const full = shaders('full'), balanced = shaders('balanced'), light = shaders('light');
  const keys = new Set([...Object.values(full), ...Object.values(balanced), ...Object.values(light)].map(s => s.key));
  assert.equal(keys.size, 12);
  const reads = (s: string) => s.match(/texture(?:2D|Grad|Lod)?\(/g)?.length ?? 0;
  for (const name of ['walls', 'near', 'far', 'ground'] as const) {
    // Ground already uses two additional height reads for stone and terrain normals.
    const extra = name === 'ground' ? 2 : 0;
    assert.ok(reads(full[name].source) <= reads(balanced[name].source) + extra, name);
  }
});
