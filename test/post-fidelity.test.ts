import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Post } from '../src/render/real/post.ts';

test('wide bloom stays bounded independently of scene resolution and orientation', () => {
  const post = new Post(4, 7, true);
  const { mips, ups } = post as unknown as { mips: THREE.WebGLRenderTarget[]; ups: THREE.WebGLRenderTarget[] };
  for (const [w, h, bw, bh] of [[3840, 2160, 1280, 720], [2160, 3840, 720, 1280], [1920, 1080, 960, 540], [8, 8, 4, 4]]) {
    post.resize(w, h);
    assert.deepEqual([post.main.width, post.main.height, post.main.samples], [w, h, 4]);
    for (const chain of [mips, ups]) chain.forEach((target, i) => {
      assert.equal(target.width, Math.max(2, bw >> i));
      assert.equal(target.height, Math.max(2, bh >> i));
    });
    const bytes = [...mips, ...ups].reduce((sum, t) => sum + t.width * t.height * 8, 0);
    assert.ok(bytes < 19 * 1024 ** 2);
  }
});
