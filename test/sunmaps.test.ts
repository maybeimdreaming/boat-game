import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { drawing } from '../src/render/level.ts';
import { air } from '../src/render/real/air.ts';
import { CLOSE, REACH as DEEP, SunMaps, sunMaps, uSunMaps } from '../src/render/real/sunmaps.ts';

const g = globalThis as { location?: unknown };
function shader() { const m = air(new THREE.MeshStandardMaterial(), 'plain'), s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(s as never, null as never); return { key: m.customProgramCacheKey(), on: s.fragmentShader.includes('#define SUNMAPS') }; }

test('long shadows show only on Full, and not with look=old', () => {
  const was = drawing.level, loc = g.location; try {
    drawing.level = 'full'; g.location = { search: '?look=old' }; assert.equal(sunMaps(), false); assert.deepEqual(shader(), { key: 'air-plain', on: false });
    g.location = { search: '' }; assert.equal(sunMaps(), true); assert.equal(shader().on, true); assert.notEqual(shader().key, 'air-plain');
    for (const l of ['balanced', 'light'] as const) { drawing.level = l; assert.equal(sunMaps(), false); }
  } finally { drawing.level = was; g.location = loc; }
});

test('both layers are drawn at once to start with, then one at a time and only when something has moved', () => {
  const drawn: number[] = [], r = { getRenderTarget: () => null, setRenderTarget() {}, clear() {}, shadowMap: { autoUpdate: false }, render: (_: unknown, c: THREE.OrthographicCamera) => drawn.push(c.right) }, eye = new THREE.PerspectiveCamera(), sun = new THREE.Vector3(0.6, 0.6, 0.5).normalize(), m = new SunMaps(), go = (all = false) => { drawn.length = 0; m.update(r as never, eye, sun, () => [], () => [], all); return [...drawn]; };
  eye.position.set(1000, 5, -2000); eye.updateMatrixWorld(); assert.deepEqual(go(true), [42, 175]); assert.deepEqual(go(), []); assert.equal(uSunMaps.uSunOn.value, 1);
  // A point in the middle of what a layer covers lands in the middle of its picture.
  const p = new THREE.Vector3(1000, 4, -2026).applyMatrix4(uSunMaps.uSunM.value[0]); assert.ok(Math.abs(p.x - 0.5) < 0.01 && Math.abs(p.y - 0.5) < 0.01 && p.z > 0 && p.z < 1);
  // And one straight towards the sun from it lands in the same place, nearer the light.
  const q = new THREE.Vector3(1000, 4, -2026).addScaledVector(sun, 60).applyMatrix4(uSunMaps.uSunM.value[0]); assert.ok(Math.abs(q.x - p.x) < 1e-3 && Math.abs(q.y - p.y) < 1e-3 && q.z < p.z);
  eye.position.x += 40; eye.updateMatrixWorld(); assert.deepEqual(go(), [42]); assert.deepEqual(go(), [175]);
  sun.set(0.9, 0.01, 0.4).normalize(); go(); assert.equal(uSunMaps.uSunOn.value, 0); uSunMaps.uSunOn.value = 0;
});

test('only what stands close by throws a sharp shadow: the shade of far towers has the soft edge of the shade map', () => {
  const was = drawing.level, loc = g.location; try { drawing.level = 'full'; g.location = { search: '' }; const m = air(new THREE.MeshStandardMaterial(), 'plain'), s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(s as never, null as never);
    assert.ok(CLOSE > 40 && CLOSE < 120); assert.ok(s.fragmentShader.includes(`* ${(CLOSE / DEEP).toFixed(5)};`)); assert.match(s.fragmentShader, /m\.x \* mix\(1\.0, s\.x, away\) \+ \(1\.0 - m\.z\) \* s\.x/);
  } finally { drawing.level = was; g.location = loc; }
});
