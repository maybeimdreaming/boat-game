// The shade that cars throw in lamplight: which of them count, and where the shaders ask.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { drawing } from '../src/render/level.ts';
import { BOXES, CAR_SHADE, carsBy, uCars } from '../src/render/real/carshade.ts';
import type { Near } from '../src/render/real/carshade.ts';
import { CARS } from '../src/render/real/cars3d.ts';
import { StreetFinish } from '../src/render/real/wetstreet.ts';
import { streetMaterial } from '../src/render/real/city.ts';
import { Fleet } from '../src/render/real/fleet.ts';

const g = globalThis as { location?: unknown };
const as = <V>(level: typeof drawing.level, look: string, go: () => V): V => { const was = drawing.level, loc = g.location; drawing.level = level; g.location = { search: look }; try { return go(); } finally { drawing.level = was; g.location = loc; } };
const code = (m: THREE.Material) => { const s = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} as Record<string, THREE.IUniform> }; m.onBeforeCompile(s as never, {} as THREE.WebGLRenderer); return s; };

test('streets hold each lamp against the cars on Full, and nowhere else', () => {
  const s = as('full', '', () => code(streetMaterial(new StreetFinish()))); assert.match(s.fragmentShader, /\* pastCars\(vWp, to, d, axis\.w\);/); assert.equal(s.uniforms.uCarN, uCars.uCarN); assert.ok(!s.fragmentShader.includes('PAST;'));
  for (const [a, b] of ['{}', '()', '[]']) assert.equal(s.fragmentShader.split(a).length, s.fragmentShader.split(b).length, a + b);
  for (const [level, look] of [['balanced', ''], ['light', ''], ['full', '?look=old']] as const) { const o = as(level, look, () => code(streetMaterial(null))).fragmentShader; assert.ok(!/pastCars|PAST/.test(o), level + look); }
});
test('the boxes are as big as the cars', () => {
  CARS.forEach((c, i) => { const [end, half, body, back, front, roof] = BOXES[i]; assert.equal(end, c.end); assert.equal(half, c.half); assert.ok(body > 0.7 && body < 1.2 && roof > body + 0.3 && roof < 2.2); assert.ok(back > -end && front < end && front - back > 1.2, String([back, front])); });
});
test('the nearest cars are handed over, and the furthest of them fades out', () => {
  const car = (x: number): Near[number] => [x, 0, 1, 0, 1, 1], n = () => uCars.uCarN.value, B = uCars.uCarB.value;
  carsBy(0, 0, undefined, [car(5), car(CAR_SHADE + 1)], [car(-3)]); assert.equal(n(), 2); assert.equal(uCars.uCarA.value[0].x, -3); assert.equal(B[0].z, 1);
  carsBy(0, 0, Array.from({ length: 40 }, (_, i) => car(i))); assert.equal(n(), B.length); assert.ok(B[n() - 1].z < 0.35 && B[n() - 1].z > 0); assert.equal(uCars.uCarA.value[3].x, 3);
  carsBy(0, 0); assert.equal(n(), 0);
});
test('a fleet knows the cars about it on Full, also those behind you', () => {
  const m = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(4, 2, -6).elements, near = (level: 'full' | 'balanced') => as(level, '', () => { const f = new Fleet(4, 0, false); f.start(0, 0); f.add(m, 0, 0.3, 0, 0, -1); f.add([...m.slice(0, 12), 400, 2, 0, 1], 0, 0.3, 0, 0, -1); const l = f.near.map((q) => q.map((v) => Math.round(v * 100) / 100 + 0)); f.start(0, 0); assert.equal(f.near.length, 0); return l; });
  assert.deepEqual(near('full'), [[4, -6, 2, 1, 0, 1]]); assert.deepEqual(near('balanced'), []);
});
