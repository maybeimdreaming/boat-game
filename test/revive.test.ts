import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Clouds } from '../src/render/real/clouds.ts';
import { Ripples } from '../src/render/real/ripples.ts';
import { SunMaps } from '../src/render/real/sunmaps.ts';
import { watchPicture } from '../src/ui/revive.ts';

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
function page(away = false) {
  const log: string[] = [], canvas = new EventTarget(), see = { away }, p = watchPicture(canvas as HTMLCanvasElement, { away: () => see.away, hold: () => { log.push('hold'); return () => log.push('go'); }, tell: (w) => log.push(w === null ? 'back' : w ? 'waiting' : 'gone') }, 20);
  const say = (what: string) => { const e = new Event(what, { cancelable: true }); canvas.dispatchEvent(e); return e; }; return { log, p, say, see };
}

test('the world waits while the picture is gone, and goes on when it is back', async () => {
  const { log, p, say } = page(); assert.equal(p.dark, false);
  assert.equal(say('webglcontextlost').defaultPrevented, true, 'or the browser never gives it back'); assert.equal(p.dark, true); assert.deepEqual(log, ['hold', 'waiting']);
  say('webglcontextrestored'); assert.equal(p.dark, false); assert.deepEqual(log, ['hold', 'waiting', 'back', 'go']); await wait(40); assert.equal(log.length, 4, 'nothing more is said once it is back');
});

test('a picture that never comes back is owned up to, and one that comes late still counts', async () => {
  const { log, p, say } = page(); say('webglcontextlost'); say('webglcontextlost'); await wait(40); assert.deepEqual(log, ['hold', 'waiting', 'gone']); assert.equal(p.dark, true);
  say('webglcontextrestored'); assert.deepEqual(log.slice(3), ['back', 'go']);
});

test('nothing is said to have gone wrong while nobody is looking', async () => {
  const { log, say, see } = page(true); say('webglcontextlost'); await wait(50); assert.deepEqual(log, ['hold', 'waiting']); see.away = false; await wait(50); assert.deepEqual(log, ['hold', 'waiting', 'gone']); say('webglcontextrestored');
});

test('clouds that lived only on the graphics card are all drawn again after it was emptied', () => {
  let n = 0, to: unknown = null; const r = { getRenderTarget: () => to, setRenderTarget: (t: unknown) => { to = t; }, render: () => { n++; } } as unknown as THREE.WebGLRenderer;
  const U: Record<string, THREE.IUniform> = { uNoise: { value: null }, uT: { value: 0 }, uMurk: { value: 0 }, uKey: { value: new THREE.Vector3(0, 1, 0) }, uSkyA: { value: null }, uSkyB: { value: null }, uSkyK: { value: 0 } };
  const c = new Clouds(r, U, true); assert.equal(n, 48, 'the noise they are cut from'); c.update(r, 0, 0, true); n = 0; c.update(r, 0, 0, false); assert.equal(n, 1);
  n = 0; c.renew(r); assert.equal(n, 48); n = 0; c.update(r, 0, 0, false); assert.equal(n, 32, 'the whole sky in the first picture, not a piece of it');
});

test('long shadows are drawn again too', () => {
  let n = 0; const r = { getRenderTarget: () => null, setRenderTarget() {}, clear() {}, shadowMap: { autoUpdate: false }, render: () => n++ } as unknown as THREE.WebGLRenderer, eye = new THREE.PerspectiveCamera(), sun = new THREE.Vector3(0.6, 0.6, 0.5).normalize(), m = new SunMaps(), go = (all = false) => { n = 0; m.update(r, eye, sun, () => [], () => [], all); return n; };
  go(true); assert.equal(go(), 0); m.renew(); assert.equal(go(true), 2);
});

test('ripples come back even while the clock stands still', () => {
  let n = 0; const r = { getRenderTarget: () => null, setRenderTarget() {}, render: () => n++ } as unknown as THREE.WebGLRenderer, q = new Ripples(256, 36, 4); q.update(r, 5); q.update(r, 5); assert.equal(n, 1); q.renew(); q.update(r, 5); assert.equal(n, 2);
});
