import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { PLACES } from '../src/places.ts';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { bounced, disposeBounce, loadBounce, makeBounceTexture, parseBounce, uBounce } from '../src/render/real/bounce.ts';

test('parseBounce decodes every committed *-bounce.bin file into linear RGBA8', () => {
  for (const place of PLACES) {
    const gz = fs.readFileSync(new URL(`../public/data/${place.id}-bounce.bin`, import.meta.url));
    const raw = zlib.gunzipSync(gz);
    const grid = parseBounce(raw);
    assert.ok(grid.width > 0 && grid.height > 0, `${place.id} dimensions`);
    assert.equal(grid.data.byteLength, grid.width * grid.height * 4, `${place.id} RGBA length`);
    let nonZero = 0;
    for (let i = 0; i < grid.data.length; i += 4) {
      assert.equal(grid.data[i + 3], 255);
      if (grid.data[i] || grid.data[i + 1] || grid.data[i + 2]) nonZero++;
    }
    assert.ok(nonZero > 0, `${place.id} has non-zero bounce samples`);
  }
});

test('parseBounce rejects malformed headers and length mismatches', () => {
  assert.throws(() => parseBounce(new Uint8Array(8)), /short/i);
  const badMagic = new Uint8Array(15);
  badMagic.set([0x42, 0x4e, 0x43, 0x32, 1, 0, 0, 0, 1, 0, 0, 0, 10, 20, 30]);
  assert.throws(() => parseBounce(badMagic), /header/i);
  const badLen = new Uint8Array(14);
  badLen.set([0x42, 0x4e, 0x43, 0x31, 1, 0, 0, 0, 1, 0, 0, 0, 10, 20]);
  assert.throws(() => parseBounce(badLen), /length/i);
  const zeroDim = new Uint8Array(12);
  zeroDim.set([0x42, 0x4e, 0x43, 0x31, 0, 0, 0, 0, 1, 0, 0, 0]);
  assert.throws(() => parseBounce(zeroDim), /dimensions/i);
});

test('makeBounceTexture configures linear non-flipped clamped filtering', () => {
  const raw = new Uint8Array(12 + 3 * 2 * 2);
  raw.set([0x42, 0x4e, 0x43, 0x31, 2, 0, 0, 0, 2, 0, 0, 0, 100, 80, 60, 120, 90, 70, 80, 70, 50, 90, 85, 65]);
  const tex = makeBounceTexture(parseBounce(raw));
  assert.equal(tex.minFilter, THREE.LinearFilter);
  assert.equal(tex.magFilter, THREE.LinearFilter);
  assert.equal(tex.wrapS, THREE.ClampToEdgeWrapping);
  assert.equal(tex.wrapT, THREE.ClampToEdgeWrapping);
  assert.equal(tex.flipY, false);
  assert.equal(tex.generateMipmaps, false);
  assert.equal(tex.colorSpace, THREE.NoColorSpace);
  tex.dispose();
});

test('bounced() and loadBounce() gate on next() && !light() and clean up on dispose', async () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const wasLoc = g.location;
  const wasFetch = g.fetch;
  const wasLevel = drawing.level as Level;
  let fetches = 0;
  try {
    g.fetch = async () => {
      fetches++;
      const gz = fs.readFileSync(new URL('../public/data/test-cove-bounce.bin', import.meta.url));
      return new Response(gz, { status: 200 });
    };

    // Default look (no ?look=next): disabled, zero fetches.
    g.location = { search: '' };
    drawing.level = 'full';
    assert.equal(bounced(), false);
    assert.equal(await loadBounce('test-cove', 1000, 1000), false);
    assert.equal(fetches, 0);
    assert.equal(uBounce.uBounceOn.value, 0);

    // Light level even with ?look=next: disabled, zero fetches.
    g.location = { search: '?look=next' };
    drawing.level = 'light';
    assert.equal(bounced(), false);
    assert.equal(await loadBounce('test-cove', 1000, 1000), false);
    assert.equal(fetches, 0);
    assert.equal(uBounce.uBounceOn.value, 0);

    // Balanced/Full with ?look=next: loads gzipped BNC1 and updates uniforms.
    drawing.level = 'balanced';
    assert.equal(bounced(), true);
    assert.equal(await loadBounce('test-cove', 2000, 1000), true);
    assert.equal(fetches, 1);
    assert.equal(uBounce.uBounceOn.value, 1);
    assert.ok(Math.abs(uBounce.uBounceBox.value.x - 1 / 4000) < 1e-9);
    assert.ok(Math.abs(uBounce.uBounceBox.value.y - 1 / 2000) < 1e-9);

    // Dispose resets uniforms cleanly.
    disposeBounce();
    assert.equal(uBounce.uBounceOn.value, 0);
    assert.equal(uBounce.uBounceBox.value.x, 0);

    // Offline / 404 fails gracefully without throwing.
    g.fetch = async () => new Response(null, { status: 404 });
    assert.equal(await loadBounce('missing-place', 1000, 1000), false);
    assert.equal(uBounce.uBounceOn.value, 0);
  } finally {
    disposeBounce();
    g.location = wasLoc;
    g.fetch = wasFetch;
    drawing.level = wasLevel;
  }
});
