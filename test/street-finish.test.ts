import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { LEVELS, drawing } from '../src/render/level.ts';
import { streetMaterial } from '../src/render/real/city.ts';
import { StreetFinish, roadRain, signGlow } from '../src/render/real/wetstreet.ts';

test('town streets get wet and mirror shops on the two higher tiers, and ?look=old keeps their painted light', t => {
  const original = drawing.level, eye = new T.Vector3(1, 5, 10), way = new T.Vector3(0, 0, -1);
  t.after(() => { drawing.level = original; Reflect.deleteProperty(globalThis, 'location'); });
  for (const level of LEVELS) for (const enabled of [false, true]) {
    drawing.level = level;
    Object.assign(globalThis, { location: { search: enabled ? '' : '?look=old' } });
    const finish = enabled ? new StreetFinish() : null;
    const mat = streetMaterial(finish);
    const shader = { ...T.ShaderLib.standard, uniforms: {} as Record<string, T.IUniform> };
    mat.onBeforeCompile(shader as never, {} as T.WebGLRenderer);
    const src = shader.fragmentShader;
    assert.ok(src.includes('totalEmissiveRadiance += STREETLIT'));
    assert.equal(src.includes('#define STREETLIT 0.0'), enabled && level !== 'light', 'the painted light goes out only where real lamps shine');
    assert.equal(src.includes('float wetRoad'), enabled);
    assert.equal(src.includes('uniform vec4 uFront'), enabled && level !== 'light');
    if (enabled) {
      assert.equal(shader.uniforms.uRoadRain, roadRain);
      assert.match(src, /#include <roughnessmap_fragment>\s+roughnessFactor = mix/);
      if (level !== 'light') {
        finish!.update([{ s: { x: 1, y: 2, z: 3, a: Math.PI, w: 5, name: 1, look: .5 } }]);
        finish!.aim(eye, way);
        const centres = shader.uniforms.uFront.value as T.Vector4[];
        assert.equal(centres.length, level === 'balanced' ? 5 : 12);
        assert.ok(centres[0].w > 0);
        const glow = shader.uniforms.uGlow.value as T.Vector3[];
        assert.deepEqual(glow[0].toArray(), signGlow(.5));
        finish!.update([{ s: { x: 1, y: 2, z: 3, a: Math.PI, w: 5, name: 1, look: .5, glow: [.1, .2, .3] } }]);
        finish!.aim(eye, way);
        assert.deepEqual(glow[0].toArray(), [.1, .2, .3], 'a sign that knows its own colour keeps it');
        // A sign must fade out at every edge. A cut to its rectangle made it lie on the road like a sticker.
        assert.match(src, /float span = smoothstep\(/);
        assert.match(src, /float board = exp\(/);
        assert.doesNotMatch(src, /greaterThan\(abs/);
        finish!.aim(new T.Vector3(1, 5, -30), way);
        assert.equal(centres[0].w, 0, 'a shop seen from behind lights no street');
        finish!.aim(eye, way);
        assert.ok(centres[0].w > 0);
        finish!.update([]);
        finish!.aim(eye, way);
        assert.equal(centres[0].w, 0);
      }
    }
    mat.dispose();
  }
});
