import assert from 'node:assert/strict';
import test from 'node:test';
import { carBody } from '../src/render/real/cars3d.ts';

for (const kind of [0, 1, 2] as const) {
  test(`traffic body ${kind} fits its lane and batches into one indexed draw`, () => {
    const g = carBody(kind);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    assert.ok(Math.abs(min.y) < 1e-6);
    assert.ok(max.z - min.z <= 4.8 && max.x - min.x <= 2.15);
    assert.ok(max.y > [1.30, 1.45, 2][kind] && max.y < [1.45, 1.6, 2.3][kind]);
    assert.equal(g.groups.length, 0);
    assert.ok(g.index && g.index.count / 3 < 3500);
    const { position, normal, uv, aK, aWheel } = g.attributes;
    for (const attr of [position, normal, uv, aK, aWheel]) {
      assert.equal(attr.count, position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
    assert.equal(aK.itemSize, 1);
    assert.equal(aWheel.itemSize, 2);
    assert.deepEqual(new Set(aK.array), new Set([0,1,2,3,4,5,6,7,8,9]));
    const wheels = new Map<string, Set<number>>();
    for (let i = 0; i < position.count; i++) {
      const k = aK.getX(i), z = position.getZ(i);
      if (k === 2) assert.ok(z > 2, 'headlamps face forward');
      if (k === 3) assert.ok(z < -2, 'tail lamps face aft');
      const y0 = aWheel.getX(i), z0 = aWheel.getY(i);
      if (!y0) {
        assert.equal(z0, 0);
        assert.notEqual(k, 4, 'tyres must rotate');
        continue;
      }
      assert.ok([4,5,6].includes(k));
      assert.ok(Math.hypot(position.getY(i) - y0, z - z0) <= y0 + 1e-6);
      const key = [Math.sign(position.getX(i)), y0, z0].join('/');
      if (!wheels.has(key)) wheels.set(key, new Set());
      wheels.get(key)!.add(k);
    }
    assert.equal(wheels.size, 4);
    for (const parts of wheels.values()) assert.ok(parts.has(4) && parts.has(5));
    for (let i = 0; i < g.index.count; i += 3) {
      const a = g.index.getX(i), b = g.index.getX(i+1), c = g.index.getX(i+2);
      for (const attr of [aK, aWheel]) {
        assert.equal(attr.getX(a), attr.getX(b));
        assert.equal(attr.getX(a), attr.getX(c));
      }
    }
    g.dispose();
  });
}
