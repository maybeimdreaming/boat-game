// Unit tests for F-02a (Light graphics upgrade behind ?look=next: lean.ts & sealight.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { lean } from '../src/render/real/lean.ts';
import { LightSea } from '../src/render/real/sealight.ts';
import { waterPaletteFor } from '../src/render/real/ocean.ts';
import { loadWorld } from './load.ts';

function withLook<T>(search: string, level: Level, fn: () => T): T {
  const g = globalThis as unknown as Record<string, unknown>;
  const prevLoc = g.location;
  const prevLevel = drawing.level;
  g.location = { search };
  drawing.level = level;
  try {
    return fn();
  } finally {
    g.location = prevLoc;
    drawing.level = prevLevel;
  }
}

test('F-02a: lean() adds hemisphere sky/water bounce and skyBase specular strictly behind ?look=next', () => {
  const makeShader = () => ({
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    uniforms: {} as Record<string, THREE.IUniform>,
  });

  const def = withLook('', 'light', () => {
    const s = makeShader();
    lean(s);
    return s.fragmentShader;
  });
  const nxt = withLook('?look=next', 'light', () => {
    const s = makeShader();
    lean(s);
    return s.fragmentShader;
  });

  assert.doesNotMatch(def, /\bwBounce\b/, 'default Light shader must stay untouched');
  assert.match(nxt, /\bwBounce\b/, '?look=next Light shader adds hemisphere/water bounce');
  assert.match(nxt, /skyBase\(normalize\(gr\)\)/, '?look=next Light shader uses full skyBase reflections');
  // Zero extra sampler declarations added by F-02a
  assert.equal((nxt.match(/\buniform\s+sampler/g) ?? []).length, (def.match(/\buniform\s+sampler/g) ?? []).length);
});

test('F-02a: LightSea applies per-map W-04e regional palettes and harbor calming strictly behind ?look=next', () => {
  const foghorn = loadWorld('foghorn');
  const flamingo = loadWorld('flamingo');
  const leaks = loadWorld('great-leaks');

  withLook('', 'light', () => {
    const sea = new LightSea(flamingo);
    const mat = sea.mesh.material as THREE.ShaderMaterial;
    assert.equal(mat.uniforms.uWShallow, undefined, 'default LightSea keeps legacy water uniforms');
    assert.doesNotMatch(mat.fragmentShader, /\buWShallow\b/);
    sea.mesh.geometry.dispose();
    mat.dispose();
  });

  withLook('?look=next', 'light', () => {
    const seas = [foghorn, flamingo, leaks].map((w) => ({ w, sea: new LightSea(w) }));
    try {
      for (const { w, sea } of seas) {
        const mat = sea.mesh.material as THREE.ShaderMaterial;
        const pal = waterPaletteFor(w.meta.id);
        assert.ok(mat.uniforms.uWShallow, `${w.meta.id} binds regional uWShallow`);
        assert.equal(mat.uniforms.uWBed.value, pal.bedLimit);
        assert.equal(mat.uniforms.uWHarbor.value, pal.harborDark);
        assert.match(mat.fragmentShader, /float harbor = 1\.0 - smoothstep/);
        // Strictly <= 2 samplers (uZ + uNoise) in LightSea fragment shader
        const samplers = mat.fragmentShader.match(/\buniform\s+sampler2D\b/g) ?? [];
        assert.ok(samplers.length <= 2, `LightSea must stay <= 2 samplers, got ${samplers.length}`);
      }
      // Verify distinct regional palettes across maps
      const flShallow = (seas[1].sea.mesh.material as THREE.ShaderMaterial).uniforms.uWShallow.value as THREE.Vector3;
      const fgShallow = (seas[0].sea.mesh.material as THREE.ShaderMaterial).uniforms.uWShallow.value as THREE.Vector3;
      assert.ok(flShallow.distanceTo(fgShallow) > 0.04, 'Flamingo and Foghorn LightSea palettes must be visually distinct');
    } finally {
      for (const { sea } of seas) {
        sea.mesh.geometry.dispose();
        (sea.mesh.material as THREE.Material).dispose();
      }
    }
  });
});
