// Unit tests for the Verlet marine rope & chain physics engine (dock ties, charging cable, anchor rode).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RopeSim } from '../src/sim/rope.ts';

test('slack dock line settles into a smooth downward catenary and pulls taut as endpoints separate', () => {
  const rope = new RopeSim({ segments: 16, gravity: 9.81, airDrag: 2.2, iterations: 8, radius: 0.02 });
  rope.setEndpoints(0, 2, 0, 4, 2, 0, 5.2, true);
  for (let i = 0; i < 180; i++) rope.step(1 / 60);

  // Midpoint must hang substantially below the 2 m endpoints, while pins stay locked.
  const mid = Math.floor(rope.segments / 2);
  assert.equal(rope.x[0], 0);
  assert.equal(rope.y[0], 2);
  assert.equal(rope.x[rope.segments], 4);
  assert.equal(rope.y[rope.segments], 2);
  const slackY = rope.y[mid];
  assert.ok(slackY < 1.25, `expected slack rope midpoint below 1.25 m, got ${slackY.toFixed(3)}`);
  assert.ok(rope.tension < 0.05, `slack rope should have ~0 tension, got ${rope.tension.toFixed(3)}`);
  assert.ok(Math.abs(rope.arcLength - 5.2) < 0.25, `arcLength ${rope.arcLength.toFixed(2)} should stay near 5.2 m`);

  // Pull endpoints nearly to full length (5.18 m of 5.20 m) -> rope straightens cleanly and tension rises.
  rope.setEndpoints(0, 2, 0, 5.18, 2, 0, 5.2, true);
  for (let i = 0; i < 90; i++) rope.step(1 / 60);
  assert.ok(rope.y[mid] > 1.68 && rope.y[mid] > slackY + 0.45, `taut rope midpoint should lift cleanly from ${slackY.toFixed(3)} to >1.68 m, got ${rope.y[mid].toFixed(3)}`);
  assert.ok(rope.tension > 0.7, `taut rope tension should be high, got ${rope.tension.toFixed(3)}`);
});

test('crosswind bows suspended dock line laterally in the wind direction', () => {
  const rope = new RopeSim({ segments: 16, gravity: 9.81, windScale: 0.5, airDrag: 2.0, iterations: 8 });
  rope.setEndpoints(0, 2.5, 0, 5, 2.5, 0, 6.2, true);
  for (let i = 0; i < 150; i++) rope.step(1 / 60, { wx: 0, wz: 14, t: i / 60 });

  const mid = Math.floor(rope.segments / 2);
  assert.ok(rope.z[mid] > 0.25, `expected strong +Z crosswind to bow rope in +Z, got z=${rope.z[mid].toFixed(3)}`);
});

test('buoyant dock line floats on the waterline while heavy steel anchor chain sinks to seabed', () => {
  // Floating polypropylene dock line dips to water and stays near waterline.
  const line = new RopeSim({ segments: 16, gravity: 9.81, submergedGravity: -1.6, waterDrag: 8, iterations: 8, radius: 0.02 });
  line.setEndpoints(0, 0.5, 0, 4, 0.5, 0, 6.5, true);
  for (let i = 0; i < 180; i++) line.step(1 / 60, { waterY: () => 0 });
  const minLineY = Math.min(...line.y);
  assert.ok(minLineY > -0.45, `floating dock line should cradle near waterline, minY=${minLineY.toFixed(3)}`);

  // Heavy anchor chain drops to seabed floor (-6 m) and rests cleanly on it without clipping below.
  const depth = 6;
  const chain = new RopeSim({ segments: 24, gravity: 9.81, submergedGravity: 8.4, waterDrag: 9.5, iterations: 10, radius: 0.03 });
  chain.setEndpoints(0, 1.4, 0, 5, -depth + 0.03, 0, 14, true, () => -depth);
  for (let i = 0; i < 240; i++) chain.step(1 / 60, { waterY: () => 0, floorY: () => -depth, cx: 0, cz: 1.5 });

  let minY = Infinity;
  let onBottom = 0;
  for (let i = 1; i < chain.segments; i++) {
    minY = Math.min(minY, chain.y[i]);
    if (chain.y[i] <= -depth + 0.25) onBottom++;
  }
  assert.ok(minY >= -depth + 0.025, `chain must not clip below seabed, minY=${minY.toFixed(3)}`);
  assert.ok(onBottom >= 4, `slack steel anchor chain should lie along seabed, got ${onBottom} bottom particles`);
});

test('thick charging cable respects pier deck collision and bending stiffness', () => {
  const deckY = 1.6;
  const floorY = (x: number) => (x < 1.8 ? deckY : -10);
  const cable = new RopeSim({ segments: 20, gravity: 9.81, bendStiffness: 0.28, airDrag: 2.2, iterations: 8, radius: 0.032 });
  cable.setEndpoints(0, deckY + 0.85, 0, 3.6, 1.15, 0, 5.4, true, floorY);
  for (let i = 0; i < 180; i++) cable.step(1 / 60, { floorY });

  for (let i = 1; i < cable.segments; i++) {
    if (cable.x[i] < 1.75) {
      assert.ok(cable.y[i] >= deckY + 0.03, `cable over pier must rest on deck, got y=${cable.y[i].toFixed(3)} at x=${cable.x[i].toFixed(2)}`);
    }
  }
});

test('sample() walks smoothly along arc length and teleporting endpoints resets cleanly without NaNs', () => {
  const rope = new RopeSim({ segments: 12, gravity: 9.81, iterations: 6 });
  rope.setEndpoints(0, 2, 0, 4, 2, 0, 5, true);
  for (let i = 0; i < 60; i++) rope.step(1 / 60);

  const pos = { x: 0, y: 0, z: 0 };
  const tan = { x: 0, y: 0, z: 0 };
  rope.sample(0, pos, tan);
  assert.ok(Math.hypot(pos.x, pos.y - 2, pos.z) < 1e-5);
  assert.ok(Math.abs(Math.hypot(tan.x, tan.y, tan.z) - 1) < 1e-4);

  rope.sample(rope.arcLength * 0.5, pos, tan);
  assert.ok(pos.x > 1.5 && pos.x < 2.5 && pos.y < 1.9);

  // Sudden 500 m teleport should reset gracefully without exploding velocities or NaNs.
  rope.setEndpoints(500, 2, -300, 504, 2, -300, 5, true);
  rope.step(1 / 60);
  for (let i = 0; i < rope.count; i++) {
    assert.ok(Number.isFinite(rope.x[i]) && Number.isFinite(rope.y[i]) && Number.isFinite(rope.z[i]));
    assert.ok(Math.abs(rope.x[i] - 502) < 6);
  }
});
