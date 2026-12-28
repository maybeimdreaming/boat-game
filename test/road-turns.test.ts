import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PLACES } from '../src/places.ts';
import { Cars } from '../src/render/cars.ts';
import type { Meta, Road } from '../src/sim/world.ts';

for (const place of PLACES.filter(p => p.ready)) {
  test(`${place.id}: turn paths join their lanes without gaps or reversed tangents`, () => {
    const m: Meta = JSON.parse(readFileSync(new URL('../public/data/' + place.map, import.meta.url), 'utf8'));
    const cars = new Cars(m.roads ?? [], m.w * m.dx / 2, m.h * m.dy / 2);
    function joined(a: Float32Array, b: Float32Array) {
      const k = a.length - 3;
      for (let i = 0; i < 3; i++) assert.equal(a[k + i], b[i]);
      assert.ok((a[k] - a[k - 3]) * (b[3] - b[0]) + (a[k + 1] - a[k - 2]) * (b[4] - b[1]) > 0);
    }
    for (const lane of cars.lanes) {
      assert.ok(lane.edge || lane.out.length > 0);
      for (const turn of lane.out) {
        assert.equal(turn.a, lane);
        assert.equal(turn.b.from, lane.to);
        joined(lane.p, turn.p);
        joined(turn.p, turn.b.p);
        for (let i = 1; i < turn.s.length; i++) assert.ok(turn.s[i] > turn.s[i - 1]);
      }
    }
  });
}

test('a car travels its actual braking distance through turns and does not skip the end of a lane', () => {
  const roads: Road[] = [
    { n: 'West', half: 5, lanes: [-2, 2], p: [-140, 0, 0, 0], e: [0, 1] },
    { n: 'North', half: 5, lanes: [-2, 2], p: [0, 0, 0, 140], e: [1, 2] },
  ];
  const cars = new Cars(roads, 1000, 1000, 1);
  const dt = 1 / 30, open = () => true;
  cars.step(dt, 0, 0, open);
  const car = cars.list[0];
  let turns = 0;
  for (let i = 0; i < 1800; i++) {
    const { on, s, v } = car;
    cars.step(dt, 0, 0, open);
    const travelled = car.s - s + (on === car.on ? 0 : on.len);
    assert.ok(car.s >= 0 && car.s <= car.on.len);
    assert.ok(Math.abs(travelled - dt * (v + car.v) / 2) < 1e-6);
    if (on !== car.on && 'a' in car.on) turns++;
  }
  assert.ok(turns >= 3);
});
