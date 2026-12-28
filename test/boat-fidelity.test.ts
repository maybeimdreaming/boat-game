import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BOATS } from '../src/sim/boats.ts';
import { drawing, LEVELS } from '../src/render/level.ts';
import { Fused, glowSet, yachtFinish } from '../src/render/real/finish.ts';
import { teakTexture } from '../src/render/real/textures.ts';
import { Yacht } from '../src/render/real/yacht.ts';

test('fused models switch index size before the WebGL restart sentinel', () => {
  for (const count of [65535, 65538]) {
    const source = new THREE.BufferGeometry();
    source.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    source.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const model = new Fused().add({ c: 0xffffff, r: 0.5 }, source).geometry();
    const indices = model.index!.array;
    assert.equal(indices.BYTES_PER_ELEMENT, count === 65535 ? 2 : 4);
    assert.equal(indices[count - 1], count - 1);
    model.dispose();
    source.dispose();
  }
});

test('teak uses one filtered colour and roughness tile per boat, with capped size per tier', () => {
  const previous = drawing.level;
  try {
    for (const level of LEVELS) {
      drawing.level = level;
      const tile = teakTexture(level), other = teakTexture(level);
      const material = yachtFinish(glowSet(), tile);
      const width = { light: 128, balanced: 256, full: 512 }[level];
      assert.notEqual(tile, other);
      assert.equal(tile.image.data, other.image.data);
      assert.deepEqual([tile.image.width, tile.image.height], [width, width * 4]);
      assert.equal(tile.colorSpace, THREE.SRGBColorSpace);
      assert.equal(tile.generateMipmaps, true);
      assert.equal(tile.minFilter, THREE.LinearMipmapLinearFilter);
      assert.equal(tile.wrapS, THREE.RepeatWrapping);
      assert.equal(tile.wrapT, THREE.RepeatWrapping);
      const pixels = tile.image.data as Uint8Array;
      let caulk = 0, wood = 0;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] > 190) caulk++;
        else if (pixels[i] > 90) wood++;
      }
      assert.equal(wood + caulk, tile.image.width * tile.image.height);
      assert.ok(caulk > wood * 0.03 && caulk < wood * 0.13);
      const shader = { ...THREE.ShaderLib.physical, uniforms: {} };
      material.onBeforeCompile(shader as never, {} as never);
      assert.equal(shader.fragmentShader.match(/texture2D\(uTeak,/g)?.length, 1);
      assert.match(shader.fragmentShader, /roughnessFactor = plank\.a/);
      assert.equal(shader.fragmentShader.includes('float stitch'), level !== 'light');
      material.dispose();
      tile.dispose();
      other.dispose();
    }
  } finally {
    drawing.level = previous;
  }
});

test('all player boats scale geometry within the tier budget and batch fittings into existing meshes', () => {
  // Canvas drawing is unrelated to mesh generation. Stub text metrics and pixels for the helm and flag.
  const ctx: unknown = new Proxy(() => {}, {
    get: (_, key) => {
      if (key === 'measureText') return () => ({ width: 10 });
      if (key === 'createImageData' || key === 'getImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
      return ctx;
    },
    apply: () => ctx,
  });
  const env = globalThis as unknown as Record<string, unknown>;
  const doc = env.document, previous = drawing.level;
  env.document = { createElement: () => ({ getContext: () => ctx }) };
  const counts = new Map<string, number>();
  try {
    for (const level of LEVELS) {
      drawing.level = level;
      for (const spec of BOATS) {
        const boat = new Yacht(spec.id);
        let meshes = 0, triangles = 0;
        boat.group.traverse(node => {
          if (!(node instanceof THREE.Mesh) || node.material !== (boat as unknown as { uber: THREE.Material }).uber) return;
          meshes++;
          const geometry: THREE.BufferGeometry = node.geometry;
          for (const name of ['position', 'normal', 'uv']) assert.ok(geometry.getAttribute(name).array.every(Number.isFinite));
          triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3;
        });
        boat.dispose();
        const label = level + ' ' + spec.id;
        assert.equal(meshes, spec.id === 'runabout' ? 8 : 6, label); // her two engines turn, so each is a mesh of its own
        assert.ok(triangles > (counts.get(spec.id) ?? 0), label);
        assert.ok(triangles <= { light: 21100, balanced: 61000, full: 80000 }[level], label);
        counts.set(spec.id, triangles);
      }
    }
  } finally {
    drawing.level = previous;
    if (doc === undefined) delete env.document;
    else env.document = doc;
  }
});
