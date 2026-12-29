// The photo-real surfaces: that every file is there, listed and small enough, that Light fetches none of them, and that the shaders fit together.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as T from 'three';
import { LEVELS, drawing } from '../src/render/level.ts';
import { air, byWater } from '../src/render/real/atmosphere.ts';
import { CARDS, SURFACES, dress, dropSurfaces, files, plant, sheet } from '../src/render/real/surfaces.ts';
import type { PictureName, SurfaceName, Wear } from '../src/render/real/surfaces.ts';

const names = [...Object.keys(SURFACES), 'sprigs'] as PictureName[], dir = new URL('../public/', import.meta.url), size = (f: string) => fs.statSync(new URL(f, dir)).size;
/** Width and height from the head of a WebP or a JPEG. */
function pixels(file: string): [number, number] {
  const b = fs.readFileSync(new URL(file, dir));
  if (file.endsWith('.webp')) { const kind = b.toString('latin1', 12, 16); if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1]; assert.equal(kind, 'VP8 '); return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; }
  for (let i = 2; ;) { const mark = b[i + 1]; if (mark === 0xc0 || mark === 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); }
}
const at = <V>(level: typeof drawing.level, go: () => V): V => { const was = drawing.level; drawing.level = level; try { return go(); } finally { drawing.level = was; } };

test('every surface has its pictures at both sizes, listed with where they come from', () => {
  const said = fs.readFileSync(new URL('textures/SOURCES.txt', dir), 'utf8'), known = new Set(['SOURCES.txt']);
  for (const n of names) {
    const long = n in SURFACES && SURFACES[n as SurfaceName].m[0] > SURFACES[n as SurfaceName].m[1] * 1.5, want: [number, number] = [1024, long ? 512 : 1024];
    for (const [level, k] of [['full', 1], ['balanced', 2]] as const) for (const f of files(n, level)) { assert.deepEqual(pixels(f), [want[0] / k, want[1] / k], f); known.add(f.slice(9)); assert.ok(said.includes(f.slice(9)), `${f} is not in SOURCES.txt`); }
  }
  for (const f of fs.readdirSync(new URL('textures/', dir))) assert.ok(known.has(f), `${f} belongs to no surface`);
});
test('they stay within the download limits of the graphics plan, even for a place that used every one', () => {
  const all = (level: 'full' | 'balanced') => names.flatMap((n) => files(n, level)).reduce((a, f) => a + size(f), 0) / 1e6;
  assert.ok(all('full') < 23, `${all('full').toFixed(1)} MB on Full`); assert.ok(all('balanced') < 6, `${all('balanced').toFixed(1)} MB on Balanced`); for (const n of names) { assert.equal(files(n, 'light').length, 0); for (const f of files(n, 'full')) assert.ok(size(f) < 640_000, `${f}: ${size(f)}`); }
  // They wait until something wears them, and are never part of the first download.
  assert.match(fs.readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8'), /const data = pub\.filter\([^;]*startsWith\('textures\/'\)/);
});
test('the plants stand inside the picture', () => { for (const [x, y, w, h] of Object.values(CARDS)) assert.ok(x >= 0 && y >= 0 && x + w <= 1 && y + h <= 1); });

test('shaders fit together on every level, after air() and byWater(), and Light is left alone', () => {
  const ways: Wear[] = [{}, { by: 'ground', vary: true }, { by: 'uv', metres: [4, 1], turn: true }, { tint: 0.5, size: 2, bump: 0.5 }, { over: 0.7 }], keys = new Set<string>();
  const built = (m: T.Material) => { const s = { ...T.ShaderLib.standard, uniforms: {} as Record<string, T.IUniform> }; m.onBeforeCompile(s as never, {} as T.WebGLRenderer); return s; };
  for (const level of LEVELS) at(level, () => {
    for (const base of [air, byWater]) for (const n of ['deck', 'paint', 'rock'] as const) for (const o of ways) {
      const plain = base(new T.MeshStandardMaterial()), before = built(plain).fragmentShader, m = dress(base(new T.MeshStandardMaterial()), n, o), s = built(m);
      if (level === 'light') { assert.equal(s.fragmentShader, before); assert.equal(m.customProgramCacheKey(), plain.customProgramCacheKey()); continue; }
      assert.equal(s.fragmentShader.split('void sfTake(').length, 2); assert.equal(s.fragmentShader.split('sfN = vec3(0.0)').length, 2); assert.ok(s.uniforms.uSfC && s.uniforms.uSfD && s.uniforms.uSfK); assert.equal(s.vertexShader.split('vSfP = (modelMatrix').length, 2);
      assert.ok(!/undefined|NaN/.test(s.fragmentShader)); const [a, b] = ['{', '}'].map((c) => s.fragmentShader.split(c).length); assert.equal(a, b);
      assert.notEqual(m.customProgramCacheKey(), plain.customProgramCacheKey()); if (level === 'full') keys.add(m.customProgramCacheKey());
    }
    const p = plant(air(new T.MeshStandardMaterial({ side: T.DoubleSide }))); assert.equal(p.visible, level !== 'light'); if (level !== 'light') assert.match(built(p).fragmentShader, /discard;/);
  });
  assert.equal(keys.size, 2 * 3 * ways.length); dropSurfaces();
});
test('pictures are fetched once, take over when they arrive, and are asked for again after a failure', async (t) => {
  const asked: string[] = []; let broken = true; Object.assign(globalThis, { document: { baseURI: 'https://local.invalid/game/' }, createImageBitmap: async () => ({ width: 4, height: 4 }) }); t.after(() => { Reflect.deleteProperty(globalThis, 'document'); Reflect.deleteProperty(globalThis, 'createImageBitmap'); dropSurfaces(); });
  t.mock.method(globalThis, 'fetch', async (u: URL) => { asked.push(String(u)); return new Response('x', { status: broken ? 404 : 200 }); }); dropSurfaces();
  await at('balanced', async () => { const s = sheet('rust'); assert.equal(s.have.value, 0); assert.equal(await s.ready, false); assert.equal(s.have.value, 0); });
  broken = false; asked.length = 0;
  const s = at('balanced', () => sheet('rust')); assert.equal(at('balanced', () => sheet('rust')), s); assert.equal(await s.ready, true); assert.equal(s.have.value, 1); assert.equal(s.map.value.colorSpace, T.SRGBColorSpace); assert.equal(s.detail.value.colorSpace, T.NoColorSpace);
  assert.deepEqual(asked, ['https://local.invalid/game/textures/rust-s.webp', 'https://local.invalid/game/textures/rust-s-d.jpg']);
  asked.length = 0; assert.equal(await at('light', () => sheet('rust')).ready, false); assert.equal(asked.length, 0);
});
