import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { Person } from '../src/render/real/people.ts';
import { Riders } from '../src/render/real/riders.ts';
import { BOAT_SEATS } from '../src/render/real/yacht.ts';
import { BOATS, type BoatSpec } from '../src/sim/boats.ts';
import { SOCK_BOY } from '../src/sim/look.ts';
import { stepping, type Party, type Ride, type Rides } from '../src/sim/rides.ts';
import type { Sim } from '../src/sim/sim.ts';
import type { World } from '../src/sim/world.ts';

function trip(spec: BoatSpec, side: number) {
  const group = new THREE.Group(), seats = BOAT_SEATS[spec.id];
  const riders = new Riders({ group, seats, spec }, () => 1);
  const pose = { x: 0, y: 0, h: 0, z: 0, roll: 0, pitch: 0 };
  const berth = { ...pose, ox: -side, oy: 0 };
  const sim = { t: 0, boat: pose, moored: berth, ap: {} } as unknown as Sim;
  const parties = Array.from({ length: spec.seats }, (_, i) => ({
    people: [{ ...SOCK_BOY, height: i % 2 ? 0.93 : 1.05 }], from: berth, on: false, out: false,
  } as unknown as Party));
  const ride = { parties, t: 0, leg: 'board' } as Ride;
  function advance(seconds: number) {
    for (let i = 0; i < seconds * 10; i++) {
      sim.t += 0.1;
      ride.t += 0.1;
      riders.update({ ride } as Rides, sim, pose, {} as World);
    }
  }
  function checkSeats() {
    assert.equal(group.children.length, spec.seats);
    for (const [x, y, z, turn] of seats.slice(1)) {
      const rider = group.children.find((m) => Math.hypot(m.position.x - x, m.position.z - z) < 0.01);
      assert.ok(rider?.visible, `missing rider at ${x}, ${z}`);
      assert.ok(Math.abs(rider.position.y + 0.825 * rider.scale.y - y) < 0.01);
      assert.ok(Math.cos(rider.rotation.y - turn) > 0.999);
    }
  }
  return { group, seats, riders, ride, parties, advance, checkSeats };
}

for (const spec of BOATS) {
  test(spec.name + ' boards a full load from either side and clears the boat at the stop', () => {
    for (const side of [-1, 1]) {
      const { group, seats, riders, ride, parties, advance, checkSeats } = trip(spec, side);
      assert.equal(seats.length, spec.seats + 1);
      assert.equal(new Set(seats.map(([x, , z]) => [x, z].join())).size, seats.length);
      advance(1.2);
      assert.equal(Math.sign(group.children[0].position.x), side);
      advance(stepping(spec.seats) - 1.2);
      checkSeats();
      for (const p of parties) p.on = p.out = true;
      ride.leg = 'leave';
      ride.t = 0;
      advance(stepping(spec.seats));
      assert.equal(group.children.length, 0);
      assert.equal(riders.group.children.length, spec.seats);
      riders.dispose();
      assert.equal(riders.group.children.length, 0);
    }
  });
}

test('a restored Twinfin trip fills eight seats and a new passenger takes only the vacated seat', () => {
  const spec = BOATS.find((b) => b.id === 'catamaran')!;
  const { group, riders, ride, parties, advance, checkSeats } = trip(spec, 1);
  for (const p of parties) p.on = true;
  ride.leg = 'ride';
  advance(0.1);
  checkSeats();
  const staying = group.children.slice(1);
  parties[0].out = true;
  ride.leg = 'leave';
  advance(stepping(1));
  assert.deepEqual(group.children, staying);
  parties.push({ ...parties[0], on: false, out: false });
  ride.leg = 'board';
  ride.t = 0;
  advance(stepping(1));
  checkSeats();
  assert.deepEqual(group.children.slice(0, -1), staying);
  riders.dispose();
});

test('both heads and all styles of headwear animate with finite skinned geometry', () => {
  const person = new Person(SOCK_BOY);
  const styles = ['short', 'long', 'bun', 'curly', 'bald'] as const;
  for (const head of ['sock', 'person'] as const) {
    for (const [i, hat] of (['none', 'captain', 'beanie', 'sun', 'hood'] as const).entries()) {
      person.dress({ ...SOCK_BOY, head, hat, style: styles[i], glasses: i === 2, beard: i === 4 });
      for (const stance of ['walk', 'step', 'sit', 'steer'] as const) {
        person.stance = stance;
        person.stepPhase = 0.5;
        person.update(1, 1.25, 0.2, 0.08);
        person.mesh.updateMatrixWorld(true);
        person.mesh.computeBoundingBox();
        const bounds = person.mesh.boundingBox!;
        assert.ok(!bounds.isEmpty() && [...bounds.min, ...bounds.max].every(Number.isFinite), [head, hat, stance].join(' '));
      }
    }
  }
  person.dispose();
});

test('Deckster walks to the starboard rail and returns to the same seat on each hull', () => {
  for (const spec of BOATS) {
    const { group, ride, riders, parties, advance } = trip(spec, 1);
    parties.length = 1;
    parties[0].on = true;
    ride.leg = 'ride';
    advance(0.1);
    const mesh = group.children[0], seat = mesh.position.clone();
    ride.odd = { stage: 'dump' } as Ride['odd'];
    advance(5);
    assert.ok(mesh.position.x > 0 && mesh.position.x < spec.beam / 2);
    assert.ok(mesh.position.y > seat.y);
    assert.ok(Math.abs(mesh.rotation.y + Math.PI / 2) < 0.01);
    ride.odd = undefined;
    advance(0.2);
    assert.ok(mesh.position.distanceTo(seat) > 0.1);
    advance(5);
    assert.ok(mesh.position.distanceTo(seat) < 0.01);
    riders.dispose();
  }
});
