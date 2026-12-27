// Normal speed: how quickly the world goes by, and what must stay as it was when it does.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOATS } from '../src/sim/boats.ts';
import { PACE, ROOM_PACE, ease, paceAt, wait } from '../src/sim/pace.ts';
import { stations } from '../src/sim/stations.ts';
import { loadWorld, makeSim, runLeg } from './load.ts';

const world = loadWorld();

test('open water goes by fastest, docks slower, and the change between them is gradual', () => {
  const b = stations(world)[0].berths[0];
  assert.equal(paceAt(world, b.x, b.y), PACE.dock);
  assert.equal(paceAt(world, b.x, b.y, true), PACE.land);
  let open = 0; for (let x = -12_000; x < 12_000; x += 60) {
    const p = paceAt(world, x, b.y), q = paceAt(world, x + 10, b.y); open = Math.max(open, p);
    assert.ok(p >= PACE.dock && p <= PACE.open); assert.ok(Math.abs(p - q) < 0.25, 'boats side by side share a pace');
  }
  assert.equal(open, PACE.open);
  let v: number = PACE.open; for (let i = 0; i < 300; i++) v = ease(v, PACE.dock, 1 / 60);
  assert.ok(Math.abs(v - PACE.dock) < 0.01);
  assert.ok(wait(600) > 100 && wait(600) < 160 && wait(30) === 30 / PACE.dock);
});

test('a short trip takes a couple of minutes of play and is sailed as safely as before', () => {
  const sim = makeSim(world, { seed: 3, boat: 'runabout' }), step = sim.step.bind(sim);
  sim.step = () => { sim.pace = paceAt(world, sim.boat.x, sim.boat.y); step(); };
  const leg = runLeg(sim, 'Argyle Pier');
  assert.ok(leg.ok, leg.note); assert.equal(leg.collisions + leg.groundings, 0);
  assert.ok(leg.km > 4 && sim.swell < 180 && sim.swell > 60, `${leg.km} km took ${sim.swell.toFixed(0)} s of play`);
});

test('by hand no boat spins faster than the eye can follow, and each still comes round', () => {
  for (const { id } of BOATS) {
    const sim = makeSim(world, { boat: id, seed: 2, wind: 0, density: 0 }), b = sim.boat; sim.moored = null; sim.harm = 0; let c = 0, at = [0, 0];
    for (let x = -12_000; x < 12_000; x += 600) for (let y = -12_000; y < 12_000; y += 600) if (world.clearance(x, y) > c) { c = world.clearance(x, y); at = [x, y]; }
    b.x = at[0]; b.y = at[1]; sim.pace = PACE.open; sim.manual.throttle = 1; for (let i = 0; i < 450; i++) sim.step();
    sim.manual.rudder = 1; let most = 0, turned = 0; for (let i = 0; i < 1200; i++) { sim.step(); most = Math.max(most, Math.abs(b.r) * sim.pace); turned += b.r / 30; }
    assert.ok(most < 1.5, `${id} turned at ${most.toFixed(2)} rad/s`); assert.ok(Math.abs(turned) > 2 * Math.PI, `${id} came round`);
  }
});

test('true to life, the waves keep the same time as everything else', () => {
  const sim = makeSim(world); for (let i = 0; i < 90; i++) sim.step(); assert.equal(sim.swell, sim.t);
  sim.pace = 5; const t = sim.t, s = sim.swell; for (let i = 0; i < 90; i++) sim.step(); assert.ok(Math.abs((sim.t - t) / (sim.swell - s) - 5) < 1e-6);
});

test('in a room with other players there is one pace for everybody', () => {
  assert.ok(ROOM_PACE >= PACE.dock && ROOM_PACE <= PACE.open);
  assert.equal(wait(100, false, true), 100 / ROOM_PACE); assert.equal(wait(100, true, true), 100 / ROOM_PACE);
});
