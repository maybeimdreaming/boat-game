import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { drawing, LEVELS } from '../src/render/level.ts';
import { Traffic } from '../src/render/real/streets.ts';
import { loadWorld } from './load.ts';

test('every moving car belongs to exactly one batch during approach and retreat', t => {
  const world = loadWorld('test-cove'), original = drawing.level;
  t.after(() => { drawing.level = original; Reflect.deleteProperty(globalThis, 'location'); });
  for (const level of LEVELS) for (const preview of [true, false]) {
    drawing.level = level;
    Object.assign(globalThis, { location: { search: preview ? '?look=next' : '' } });
    const traffic = new Traffic(world);
    const batches = [traffic.mesh, ...traffic.mesh.children as T.InstancedMesh[]];
    const detail = preview && level !== 'light';
    assert.equal(batches.length, detail ? 4 : 1);
    const step = (x: number, y: number) => {
      traffic.update(1/60, x, y, () => true);
      assert.ok(traffic.all.length > 0);
      const positions = (x: number, y: number) => [Math.fround(x), Math.fround(-y)].join(',');
      const drawn = batches.flatMap(b => Array.from({ length: b.count }, (_,i) => {
        const m = b.instanceMatrix.array;
        return positions(m[i*16+12], -m[i*16+14]);
      }));
      assert.deepEqual(drawn.sort(), traffic.all.map(c => positions(c.x,c.y)).sort());
    };
    step(-340,-52);
    const car = traffic.all[0];
    for (const [i,seed] of [.15,.58,.93].entries()) {
      car.look = seed;
      step(car.x,car.y);
      if (detail) assert.ok(batches[i+1].count > 0);
      step(car.x,car.y+180);
      assert.equal(traffic.mesh.count,traffic.all.length);
    }
    if (detail) {
      const material = batches[1].material as T.Material;
      const shader = { ...T.ShaderLib.standard, uniforms: {} };
      material.onBeforeCompile(shader as never, {} as T.WebGLRenderer);
      assert.match(shader.vertexShader, /mat2 turnWheel/);
      assert.match(shader.fragmentShader, /metalnessFactor = vK/);
      assert.match(shader.fragmentShader, /4\.\*vBrake/);
    }
  }
});
