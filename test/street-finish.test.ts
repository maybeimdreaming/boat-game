import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { LEVELS, drawing } from '../src/render/level.ts';
import { streetMaterial } from '../src/render/real/city.ts';
import { StreetFinish, roadRain } from '../src/render/real/wetstreet.ts';

test('town streets retain the original lighting and only mirror shops on the two higher tiers', t => {
  const original = drawing.level;
  t.after(() => { drawing.level = original; });
  for (const level of LEVELS) for (const enabled of [false, true]) {
    drawing.level = level;
    const finish = enabled ? new StreetFinish() : null;
    const names = new T.Texture(), mat = streetMaterial(finish, names);
    const shader = { ...T.ShaderLib.standard, uniforms: {} as Record<string, T.IUniform> };
    mat.onBeforeCompile(shader as never, {} as T.WebGLRenderer);
    const src = shader.fragmentShader;
    assert.ok(src.includes('totalEmissiveRadiance += uNight'));
    assert.equal(src.includes('float wetRoad'), enabled);
    assert.equal(src.includes('textureLod(uLetters'), enabled && level !== 'light');
    if (enabled) {
      assert.equal(shader.uniforms.uRoadRain, roadRain);
      assert.match(src, /#include <roughnessmap_fragment>\s+roughnessFactor = mix/);
      if (level !== 'light') {
        finish!.update([{ s: { x: 1, y: 2, z: 3, a: 0, w: 5, name: 1, look: .5 } }]);
        const centres = shader.uniforms.uFront.value as T.Vector4[];
        assert.equal(centres.length, level === 'balanced' ? 3 : 6);
        assert.ok(centres[0].w > 0);
        finish!.update([]);
        assert.equal(centres[0].w, 0);
      }
    }
    mat.dispose();
    names.dispose();
  }
});
