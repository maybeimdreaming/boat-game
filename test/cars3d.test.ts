import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { CARS, PART, carBody, kindOf } from '../src/render/real/cars3d.ts';
import { coachwork } from '../src/render/real/coachwork.ts';

const MOST = { 0: 400, 1: 2500, 2: 6600 }, TALL = [[1.30, 1.45], [1.40, 1.75], [1.80, 2.30], [1.55, 1.95]];
for (const kind of [0, 1, 2, 3] as const) for (const detail of [0, 1, 2] as const) {
  test(`traffic body ${kind} at detail ${detail} fits its lane and batches into one indexed draw`, () => {
    const g = carBody(kind, detail);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    assert.ok(min.y > -1e-6 && min.y < 0.25);
    if (detail) assert.ok(min.y < 0.012, 'its wheels touch the road');
    assert.ok(max.z - min.z <= 4.95 && max.x - min.x <= 2.15);
    assert.ok(max.y > TALL[kind][0] && max.y < TALL[kind][1], String(max.y));
    assert.equal(g.groups.length, 0);
    assert.ok(g.index && g.index.count / 3 <= MOST[detail], String(g.index!.count / 3));
    const { position, normal, aK, aT, aWheel } = g.attributes;
    for (const attr of [position, normal, aK, aT, aWheel]) {
      assert.equal(attr.count, position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
    assert.deepEqual([aK.itemSize, aT.itemSize, aWheel.itemSize], [1, 4, 2]);
    const wheels = new Map<string, Set<number>>();
    for (let i = 0; i < position.count; i++) {
      const k = aK.getX(i), z = position.getZ(i);
      const y0 = aWheel.getX(i), z0 = aWheel.getY(i);
      if (!y0) {
        assert.equal(z0, 0);
        assert.notEqual(k, PART.tyre, 'tyres must rotate');
        continue;
      }
      assert.ok([PART.tyre, PART.rim].includes(k as never));
      assert.ok(Math.hypot(position.getY(i) - y0, z - z0) <= y0 + 1e-6);
      const key = [Math.sign(position.getX(i)), y0, z0].join('/');
      if (!wheels.has(key)) wheels.set(key, new Set());
      wheels.get(key)!.add(k);
    }
    assert.equal(wheels.size, detail ? 4 : 0, 'far off, the wheels are painted on');
    for (const parts of wheels.values()) assert.ok(parts.has(PART.tyre) && parts.has(PART.rim));
    for (let i = 0; i < g.index!.count; i += 3) {
      const a = g.index!.getX(i), b = g.index!.getX(i+1), c = g.index!.getX(i+2);
      for (const attr of [aK, aWheel]) {
        assert.equal(attr.getX(a), attr.getX(b));
        assert.equal(attr.getX(a), attr.getX(c));
      }
    }
    g.dispose();
  });
}

test('every kind of car turns up, lamps are where the body has room for them, and all share one shader', () => {
  const seen = new Set<number>(); for (let i = 0; i < 400; i++) seen.add(kindOf((i * 0.6180339) % 1)); assert.deepEqual([...seen].sort(), [0, 1, 2, 3]);
  for (const C of CARS) for (const l of [C.lamp, C.tail]) assert.ok(l.every(Number.isFinite) && l[1] > C.low);
  const keys = new Set<string>(); for (const far of [true, false]) for (const kind of [0, 1, 2, 3]) { const m = coachwork(kind, far), s = { ...THREE.ShaderLib.standard, uniforms: {} }; m.onBeforeCompile(s as never, {} as THREE.WebGLRenderer); keys.add(m.customProgramCacheKey()); assert.match(s.vertexShader, /attribute vec3 aDrive/); m.dispose(); } assert.equal(keys.size, 1);
});
