import assert from 'node:assert/strict';
import test from 'node:test';
import type { City } from '../src/sim/city.ts';
import { Walkers } from '../src/render/walkers.ts';

// A northbound pavement with a gentle grade. The right side is x = 5.75.
const street = {
  long: () => 110,
  walk: () => [5, 105],
  at: (_: number, s: number) => [0, s],
  width: () => 4,
  world: { height: (x: number, y: number) => 3 + x * 0.02 + y * 0.05 },
} as unknown as City;
const safe = { x: 0, y: 0, h: 0, len: 11, beam: 4, vx: 0, vy: 0, on: false };
function person(search: string) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { search } });
  try {
    const w = new Walkers(street, 1, 150);
    w.list.push({ x: 5.75, y: 40, z: 5.115, a: 0, look: 0.5, gait: 1, fright: 0, lane: 0, s: 40, dir: 1, side: 1, out: 1.75, v: 1.5 });
    return w;
  } finally {
    if (previous) Object.defineProperty(globalThis, 'location', previous);
    else Reflect.deleteProperty(globalThis, 'location');
  }
}

test('preview gait measures actual smoothed travel, default motion stays unchanged', () => {
  for (const query of ['', '?look=old', '?look=next']) {
    const w = person(query), p = w.list[0];
    w.step(0.05, 5, 40, safe);
    if (query === '?look=next') assert.ok(Math.abs(p.gait - 1 - (p.y - 40)) < 1e-8);
    else { assert.equal(p.gait, 1.075); assert.equal(p.pose, undefined); }
  }
});

test('preview turns on the pavement before walking back', () => {
  const w = person('?look=next'), p = w.list[0];
  p.s = p.y = 105;
  for (let i = 0; i < 13; i++) {
    const a = p.a;
    w.step(0.05, 5, 100, safe);
    assert.ok(Math.abs(p.a - a) <= 5.5 * 0.05 + 1e-8);
    assert.equal(p.y, 105);
    assert.equal(p.gait, 1);
  }
  assert.ok(Math.abs(Math.abs(p.a) - Math.PI) < 1e-8);
  for (let i = 0; i < 6; i++) w.step(0.05, 5, 100, safe);
  assert.ok(p.y < 105);
});

test('idle gestures hold still and yield immediately to an approaching boat', () => {
  const w = person('?look=next'), p = w.list[0];
  const kinds = new Set<number>();
  for (let i = 0; i < 3600; i++) {
    w.step(0.1, 5, 50, safe);
    if (p.pose! < 0) kinds.add(Math.floor(-p.pose!));
  }
  for (const kind of [1, 2, 3]) assert.ok(kinds.has(kind));
  p.motion = { kind: 3, duration: 4, remaining: 3, visits: 1 };
  for (let i = 0; i < 15; i++) w.step(0.1, 5, 50, safe);
  const last = p.gait;
  w.step(0.1, 5, 50, safe);
  assert.ok(Math.abs(p.gait - last) < 1e-6);
  const boat = { ...safe, on: true, x: p.x, y: p.y };
  w.step(0.1, 5, 50, boat);
  assert.ok(p.pose! > 0);
  assert.ok(Math.abs(p.x - boat.x) >= boat.beam / 2);
  assert.equal(p.z, street.world.height(p.x, p.y));
});
