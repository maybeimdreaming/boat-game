import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from 'three';
import { LEVELS, drawing } from '../src/render/level.ts';
import { models } from '../src/render/real/models.ts';

test('pier models decode locally on each tier without GPU compression extensions', async t => {
  const calls: string[] = [];
  const RequestBase = Request;
  t.mock.method(globalThis, 'Request', class extends RequestBase {
    constructor(url: string, options: RequestInit) { super(new URL(url, 'https://local.invalid/'), options); }
  });
  const nativeFetch = fetch;
  t.mock.method(globalThis, 'fetch', async (request: Request) => {
    if (String(request).startsWith('data:')) return nativeFetch(request);
    const path = new URL(request.url).pathname;
    calls.push(path);
    return new Response(readFileSync('public' + path));
  });
  const original = drawing.level;
  if (!('ProgressEvent' in globalThis)) {
    Object.assign(globalThis, { ProgressEvent: Event });
    t.after(() => { Reflect.deleteProperty(globalThis, 'ProgressEvent'); });
  }
  Object.assign(globalThis, { location: { search: '?look=next' } });
  t.after(() => { drawing.level = original; Reflect.deleteProperty(globalThis, 'location'); });
  for (const level of LEVELS) {
    drawing.level = level;
    const kit = models({ extensions: { has: () => false }, capabilities: { getMaxAnisotropy: () => 1 } } as unknown as T.WebGLRenderer);
    const [car, dock, second] = await Promise.all([kit.load('car'), kit.load('dock'), kit.load('dock')]);
    assert.notEqual(dock, second);
    assert.equal(car.children.length, 8);
    assert.equal(dock.children.length, 11);
    const wood = (dock.getObjectByName('teak') as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>).material;
    assert.equal(wood.map?.mipmaps?.length, 11);
    assert.equal(wood.map?.colorSpace, T.SRGBColorSpace);
    const shader = { ...T.ShaderLib.standard, uniforms: {} };
    wood.onBeforeCompile(shader as never, {} as T.WebGLRenderer);
    const fragment = shader.fragmentShader;
    assert.match(fragment, /#include <roughnessmap_fragment>\s+roughnessFactor = clamp/);
    assert.ok(fragment.includes('#include <map_fragment>'));
    assert.ok(fragment.indexOf('#include <map_fragment>') < fragment.indexOf('sampledDiffuseColor.a'));
    await kit.dispose();
  }
  assert.equal(calls.length, 9);
});
