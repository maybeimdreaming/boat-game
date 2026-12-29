import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import * as beams from '../src/render/real/beams.ts';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { running } from '../src/render/real/finish.ts';

const { uBeams: U, BEAM } = beams, at = (x: number, y = 0, dx = 0, dy = 1) => ({ x, y, h: 2, dx, dy, dh: 0, look: 0.3 }), sorts = () => Array.from({ length: U.uBeamN.value }, (_, i) => Math.floor(U.uBeamB.value[i * 4 + 3]));
const on = (level: Level, f: () => void) => { const was = drawing.level; drawing.level = level; try { f(); } finally { drawing.level = was as Level; } };

test('a car lights the road ahead of it and glows red behind, and by day nothing does', () => on('full', () => {
  beams.start(0, 0, true); beams.car(at(3, 5), 1, 1e9); beams.finish(); assert.equal(U.uBeamN.value, 2); const i = sorts().indexOf(BEAM.head), k = 1 - i, A = U.uBeamA.value, B = U.uBeamB.value;
  assert.ok(-A[i * 4 + 2] > 7 && -A[k * 4 + 2] < 3, 'one lamp before the car and one behind it'); assert.ok(B[i * 4 + 2] < -0.99 && B[k * 4 + 2] > 0.99, 'each points away from the car'); assert.ok(A[i * 4 + 1] > 2.5 && A[i * 4 + 1] < 3.3, 'at the height of its lamps'); assert.equal(A[i * 4 + 3], beams.THROW);
  beams.start(0, 0, false); beams.car(at(3, 5), 1, 1e9); beams.finish(); assert.equal(U.uBeamN.value, 0);
}));
test('light stops at the car ahead, and brakes shine brighter', () => on('full', () => {
  const tail = (brake: number) => { beams.start(0, 0, true); beams.car(at(0, 0), brake, 9); beams.finish(); const s = sorts(); assert.ok(U.uBeamA.value[s.indexOf(BEAM.head) * 4 + 3] < 12); return U.uBeamB.value[s.indexOf(BEAM.tail) * 4 + 3] % 1; }; assert.ok(tail(1) > 2 * tail(0));
  beams.start(0, 0, true); beams.car(at(0, 0), 0, 0.5); beams.finish(); assert.deepEqual(sorts(), [BEAM.tail]);
}));
test('there are never more than the shader has room for, the nearest come first and the last are faint', () => { for (const level of ['balanced', 'full'] as const) on(level, () => {
  const { most, far } = beams.beamsAt(); beams.start(0, 0, true); for (let i = 0; i < 90; i++) beams.car(at(((i * 37) % 90) * 2, 0), 1, 1e9); beams.finish(); const n = U.uBeamN.value, A = U.uBeamA.value, B = U.uBeamB.value; assert.ok(n <= most && n > most - 6, `${n} of ${most}`);
  assert.ok(A[0] < 6 && Math.abs(A[(n - 1) * 4]) < far); assert.ok(B[(n - 1) * 4 + 3] % 1 < 0.35, 'the last one fades in'); assert.ok(beams.beamsHead().includes(`uBeamA[${most}]`));
}); });
test('running lights of a boat shine where they show: red to port, green to starboard', () => on('full', () => {
  const g = new THREE.Group(); g.position.set(10, 0, -20); g.rotation.y = -Math.PI / 2; beams.start(0, 0, true); beams.boat(g, running(1.5, 1, -2, [0, 3, 0], [0, 1, 4], 0.75)); beams.finish(); const s = sorts(), A = U.uBeamA.value, B = U.uBeamB.value; assert.equal(s.length, 4); // she heads east
  const p = s.indexOf(BEAM.port), q = s.indexOf(BEAM.starboard); assert.ok(-A[p * 4 + 2] > 21 && -A[q * 4 + 2] < 19, 'port is on the north side'); assert.ok(-B[p * 4 + 2] > 0.7 && -B[q * 4 + 2] < -0.7); assert.ok(B[p * 4] > 0.4 && B[q * 4] > 0.4, 'and both ahead');
}));
