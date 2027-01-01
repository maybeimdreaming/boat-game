import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { drawing, LEVELS } from '../src/render/level.ts';
import { Traffic } from '../src/render/real/streets.ts';
import { Fleet } from '../src/render/real/fleet.ts';
import { facing, lookFrom } from '../src/render/real/inview.ts';
import { loadWorld } from './load.ts';

test('every moving car is drawn exactly once during approach and retreat, in the shape for its distance', t => {
  const world = loadWorld('test-cove'), original = drawing.level;
  t.after(() => { drawing.level = original; Reflect.deleteProperty(globalThis, 'location'); });
  for (const level of LEVELS) for (const search of ['', '?look=next', '?look=old']) {
    drawing.level = level;
    Object.assign(globalThis, { location: { search } });
    const traffic = new Traffic(world), modelled = search !== '?look=old' && level !== 'light';
    assert.equal(!!traffic.fleet, modelled);
    const all = modelled ? (traffic.mesh.children as T.InstancedMesh[]) : [traffic.mesh as T.InstancedMesh], batches = all.filter((b) => b.geometry.attributes.aDrive || !modelled), heavyBatches = all.filter((b) => b.geometry.attributes.aPart), size = (b: T.InstancedMesh) => b.geometry.index?.count ?? b.geometry.attributes.position.count;
    assert.equal(batches.length, modelled ? (level === 'full' ? 12 : 8) : 1);
    const step = (x: number, y: number) => {
      traffic.update(1/60, x, y, () => true);
      assert.ok(traffic.all.length > 0);
      const positions = (x: number, y: number) => [Math.fround(x), Math.fround(-y)].join(',');
      const drawn = [...batches, ...heavyBatches].flatMap(b => Array.from({ length: b.count }, (_,i) => {
        const m = b.instanceMatrix.array;
        return positions(m[i*16+12], -m[i*16+14]);
      }));
      assert.deepEqual(drawn.sort(), traffic.all.map(c => positions(c.x,c.y)).sort());
      if (modelled) assert.equal(traffic.fleet!.shown + (traffic.heavy?.shown ?? 0), traffic.all.length);
    };
    step(-340,-52);
    const car = traffic.all[0], finest = () => batches.filter((b) => size(b) > 5000).reduce((n, b) => n + b.count, 0);
    for (const seed of [.05,.35,.65,.95]) {
      car.look = seed;
      step(car.x,car.y);
      if (modelled) assert.ok(finest() > 0, 'the one beside you is drawn in full');
      step(car.x,car.y+400);
      if (modelled) assert.equal(finest(), 0, 'and none far off is');
    }
    if (modelled) {
      const shader = { ...T.ShaderLib.standard, uniforms: {} };
      (batches[0].material as T.Material).onBeforeCompile(shader as never, {} as T.WebGLRenderer);
      assert.match(shader.vertexShader, /aWheel/); assert.match(shader.vertexShader, /aDrive/); assert.match(shader.fragmentShader, /metalnessFactor/);
    }
  }
});

test('cars behind the camera are left out, and those in front or beside the edge are not', t => {
  t.after(() => lookFrom()); const f = new Fleet(20, 0, true), put = (x: number, y: number) => { const m = new T.Matrix4().setPosition(x, 0, -y); f.add(m.elements, 0, 0.5, 0, 0, 0); };
  const all = () => { f.start(0, 0); for (const [x, y] of [[0, 40], [0, -40], [30, 40], [-70, 10], [2, -2]]) put(x, y); f.finish(); return f.shown; };
  lookFrom(); assert.equal(all(), 5); const cam = new T.PerspectiveCamera(50, 16 / 9, 0.1, 100); cam.position.set(0, 2, 0); cam.lookAt(0, 2, -10); cam.updateMatrixWorld(); lookFrom(cam); assert.equal(all(), 3); const north = facing();
  cam.lookAt(0, 2, 10); lookFrom(cam); assert.equal(all(), 2); assert.notEqual(facing(), north); cam.lookAt(0.01, -10, 0); lookFrom(cam); assert.equal(all(), 5, 'from above, everything round about shows');
});
