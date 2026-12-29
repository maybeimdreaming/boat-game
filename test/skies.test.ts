// Clouds, night sky, mist and corner shade (S-01a, S-01c, L-02a, L-03b), and what ?look=old brings back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { drawing } from '../src/render/level.ts';
import { Clouds } from '../src/render/real/clouds.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { mistiness } from '../src/render/real/mist.ts';
import { townGlow } from '../src/render/real/nightglow.ts';
import { Post } from '../src/render/real/post.ts';
import { sunAt } from '../src/sim/sun.ts';
import { loadWorld } from './load.ts';

const g = globalThis as { location?: unknown };
const as = <T>(search: string, f: () => T): T => { const was = g.location; g.location = { search }; try { return f(); } finally { g.location = was; } };
const alt = (h: number) => (Math.asin(sunAt(h)[1]) * 180) / Math.PI, mist = (h: number, fog = 0, rain = 0, wind = 4) => mistiness(h, alt(h), fog, rain, wind);

test('mist lies thickest at dawn, and in fog at any hour', () => {
  const dawn = mist(6.4), noon = mist(12.5), dusk = mist(18.2); assert.ok(dawn.low > noon.low * 10 && dawn.wood > noon.wood * 3); assert.ok(dusk.low < dawn.low * 0.5);
  assert.ok(mist(13, 1).low > noon.low * 10 && mist(13, 1).wood > noon.wood * 2); assert.ok(mist(6.4, 0, 0, 12).low < dawn.low * 0.6, 'wind blows it about');
  for (let h = 0; h < 24; h += 0.05) { const a = mist(h), b = mist((h + 0.05) % 24); assert.ok(a.low >= 0 && a.wood > 0 && Math.abs(a.low - b.low) < 0.0008, `it comes and goes gently, ${h.toFixed(2)}`); }
});
test('at dawn a boat 150 m off can still be seen through it', () => { for (let h = 4; h < 10; h += 0.1) assert.ok(Math.exp(-mist(h).low * 1.9 * 150) > 0.3, `${h.toFixed(1)}`); });

const mock = () => { let to: THREE.WebGLRenderTarget | null = null, n = 0; const seen: [number, number][] = []; return { seen, r: { getRenderTarget: () => to, setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { to = t; }, render: () => { n++; if (to) seen.push([to.scissorTest ? to.scissor.z : to.width, to.scissorTest ? to.scissor.w : to.height]); }, compile() {} } as unknown as THREE.WebGLRenderer }; };
const uniforms = () => ({ uNoise: { value: null }, uT: { value: 0 }, uMurk: { value: 0 }, uKey: { value: new THREE.Vector3(0, 1, 0) }, uSkyA: { value: null }, uSkyB: { value: null }, uSkyK: { value: 0 } });
test('the finer cloud map asks no more of any one picture than the old one', () => {
  for (const low of [false, true]) { const work = (look: string) => as(look, () => { const m = mock(), c = new Clouds(m.r, uniforms(), low); c.update(m.r, 0, 0, true); m.seen.length = 0; c.update(m.r, 0, 0, false); assert.equal(m.seen.length, 1); return m.seen[0][0] * m.seen[0][1]; }); assert.ok(work('') <= work('?look=old') * (low ? 1 : 0.6), `low ${low}`); }
});

test('the new corner shade and mist take the place of the old, and stay off when switched off', () => {
  const cam = new THREE.PerspectiveCamera(), count = (look: string, corners: boolean) => as(look, () => { const m = mock(), p = new Post(4, 7, true); p.glow = false; p.corners = corners; p.resize(800, 600); m.seen.length = 0; p.finish(m.r, cam, 1, 0, 0); return m.seen; });
  assert.deepEqual(count('?look=old', true), [[400, 300], [400, 300]]); assert.deepEqual(count('', true), [[400, 300], [400, 300]], 'no more steps than before'); assert.deepEqual(count('', false), []);
  as('?look=old', () => assert.doesNotMatch((new Post(4, 7, true) as unknown as { out: THREE.ShaderMaterial }).out.fragmentShader, /lay\(/)); as('', () => { assert.match((new Post(4, 7, true) as unknown as { out: THREE.ShaderMaterial }).out.fragmentShader, /lay\(/); assert.doesNotMatch((new Post(2, 5, false) as unknown as { out: THREE.ShaderMaterial }).out.fragmentShader, /lay\(/, 'phones have no depth to go by'); });
});

test('every town glows from where it stands', () => {
  for (const p of (JSON.parse(fs.readFileSync(new URL('../src/places.json', import.meta.url), 'utf8')) as { id: string; city: string; hidden?: boolean }[])) {
    const b = fs.readFileSync(new URL(`../public/data/${p.city}`, import.meta.url)), c = unpackCity(new Uint8Array(b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b)), q = townGlow(c), w = loadWorld(p.id);
    assert.ok(q.k > 0 && q.k <= 1 && q.r >= 1400 && q.r <= 6000, p.id); assert.ok(Math.abs(q.x) < w.halfX && Math.abs(q.y) < w.halfY, `${p.id} is on the map`); let near = 0; for (let i = 0; i < c.n; i++) if (Math.hypot(c.x[i] / c.k - q.x, c.y[i] / c.k - q.y) < q.r) near++; assert.ok(near > c.n * 0.03, `${p.id}: ${near} of ${c.n} houses near`);
  }
  assert.deepEqual(townGlow({ n: 0, polys: new Int16Array(0) } as never).k, 0);
});
test('the new sky is in the shaders, and ?look=old leaves it out', async () => {
  const { SKY_GLSL } = await import('../src/render/real/skyglsl.ts'); assert.match(SKY_GLSL, /#define NEXTSKY/);
  // Asked once, when the file is read, so read it again under another address.
  const was = g.location; g.location = { search: '?look=old' }; try { const again = '../src/render/real/skyglsl.ts?old'; const former = (await import(again)) as { SKY_GLSL: string }; assert.doesNotMatch(former.SKY_GLSL, /#define NEXTSKY/); } finally { g.location = was; }
});
