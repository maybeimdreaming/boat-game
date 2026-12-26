// GFX-04: castaway vessel look & waving skipper, exact stern-to-bow tow bridle math,
// Harbor Express deck parcel crates across all 4 boats, and Cabin Lounge cruise tip bonus.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BOATS } from '../src/sim/boats.ts';
import { Gigs } from '../src/sim/gigs.ts';
import { Rides } from '../src/sim/rides.ts';
import { Garage } from '../src/sim/upgrades.ts';
import { Bags, BAG_STOW, PARCEL_STOW } from '../src/render/bags.ts';
import { CASTAWAY_ID, realVessel } from '../src/render/real/vessels.ts';
import { STERN_TOW, towBowPoint, towLength } from '../src/render/view.ts';
import { RopeSim } from '../src/sim/rope.ts';
import { TOWLINE } from '../src/sim/sim.ts';
import { loadWorld, makeSim } from './load.ts';

test('towBowPoint lands on the towed vessel bow bridle when heading & length are provided', () => {
  // Heading 0 = north (+y), length = 9 -> bow offset = 9 * 0.46 = 4.14 m north.
  const [bx, by] = towBowPoint({ x: 100, y: 200, hooked: true, heading: 0, length: 9 });
  assert.ok(Math.abs(bx - 100) < 1e-6);
  assert.ok(Math.abs(by - (200 + 4.14)) < 1e-6);

  // Heading PI/2 = east (+x).
  const [ex, ey] = towBowPoint({ x: 50, y: -20, hooked: true, heading: Math.PI / 2, length: 9 });
  assert.ok(Math.abs(ex - (50 + 4.14)) < 1e-6);
  assert.ok(Math.abs(ey - -20) < 1e-6);

  // Fallback without heading/length returns world centre.
  assert.deepEqual(towBowPoint({ x: 12, y: 34, hooked: true }), [12, 34]);
});

test('the tow line hangs slack while she waits and stays out of the water under way', () => {
  assert.ok(towLength(26, TOWLINE - 4) > 26.9, 'slack at rest');
  const rope = new RopeSim({ segments: 20, gravity: 9.81, submergedGravity: -1.6, airDrag: 1.8, waterDrag: 8, windScale: 0.36, currentScale: 0.65, bendStiffness: 0.05, iterations: 9, radius: 0.036 });
  const span = 32, long = towLength(span, TOWLINE + 8), at = (n: number) => (-8 * n) / 60;
  rope.reset(0, 1.4, 0, 0, 1.3, span, long, 1.5);
  for (let n = 0; n < 480; n++) {
    rope.setEndpoints(0, 1.4, at(n), 0, 1.3, at(n) + span, long);
    rope.step(1 / 60, { t: n / 60, wx: 5, wz: 3, waterY: () => 0 });
    if (n > 240) for (let i = 1; i < 20; i++) assert.ok(rope.y[i] > 0.2, `dips to ${rope.y[i].toFixed(2)} m`);
  }
});

test('STERN_TOW and PARCEL_STOW cover every playable boat cleanly within hull bounds', () => {
  for (const spec of BOATS) {
    const [sx, sy, sz] = STERN_TOW[spec.id];
    assert.equal(sx, 0, `${spec.id} stern tow on centerline`);
    assert.ok(sy > 0.8 && sy < 2.2, `${spec.id} stern tow height reasonable`);
    assert.ok(sz > spec.length * 0.38 && sz <= spec.length * 0.5, `${spec.id} stern tow at transom`);

    const [px, pz] = PARCEL_STOW[spec.id];
    const stow = BAG_STOW[spec.id];
    assert.ok(Math.abs(px) < spec.beam * 0.25, `${spec.id} parcel centered in cockpit`);
    assert.ok(pz > -spec.length * 0.2 && pz < spec.length * 0.35, `${spec.id} parcel clear of transom & helm`);
    assert.ok(stow.sole > 0.4 && stow.sole < 1.8, `${spec.id} valid deck sole`);
  }
});

test('castaway vessel (id 900001) builds custom disabled craft with animated waving arm', () => {
  const g = realVessel('powerboat', 9, 3, CASTAWAY_ID);
  assert.ok(g.userData.waveArm instanceof THREE.Object3D, 'castaway has animated waving arm');
  // Ordinary powerboat does not have a waving castaway arm.
  const normal = realVessel('powerboat', 9, 3, 42);
  assert.equal(normal.userData.waveArm, undefined);
});

test('Bags shows Harbor Express parcel crates only while parcel is aboard and disposes cleanly', () => {
  const world = loadWorld('foghorn');
  const sim = makeSim(world, { seed: 4, boat: 'runabout' });
  const boatObj = new THREE.Group();
  const bagMat = new THREE.MeshBasicMaterial();
  const bags = new Bags(bagMat, boatObj, 'runabout');

  // Hidden with no active ride.
  const rides = new Rides(() => 0.25, sim.spec.seats);
  rides.gigs = new Gigs(() => 0.25, null, 'parcel');
  rides.on = true;
  rides.rest = 0;
  bags.update(rides, 0, () => 0);
  assert.equal(bags.parcel.visible, false);

  // Still hidden while offer is pending or before loading completes (`parties[0].on === false`).
  rides.step(sim, 1, 1);
  assert.equal(rides.ride?.gig?.kind, 'parcel');
  rides.accept(sim);
  bags.update(rides, 1, () => 0);
  assert.equal(bags.parcel.visible, false);

  // Visible once loaded aboard (`parties[0].on === true` and not delivered).
  rides.ride!.parties[0].on = true;
  rides.ride!.leg = 'ride';
  bags.update(rides, 2, () => 0);
  assert.equal(bags.parcel.visible, true);

  // Hidden again once delivered (`out === true`) or cancelled.
  rides.ride!.parties[0].out = true;
  bags.update(rides, 3, () => 0);
  assert.equal(bags.parcel.visible, false);

  bags.dispose();
  bagMat.dispose();
  assert.equal(boatObj.children.length, 0);
});

test('Cabin Lounge upgrade boosts Scenic/Sunset Cruise tips', () => {
  const world = loadWorld('foghorn');
  const runCruiseTip = (loungeLv: number) => {
    const sim = makeSim(world, { seed: 2, boat: 'yacht' });
    const g = new Garage();
    g.levels.lounge = loungeLv;
    sim.garage = g;
    const rides = new Rides(() => 0.2, sim.spec.seats);
    rides.gigs = new Gigs(() => 0.2, null, 'cruise');
    rides.on = true;
    rides.rest = 0;
    rides.step(sim, 1, 1);
    rides.accept(sim);
    const r = rides.ride!;
    r.leg = 'ride';
    r.parties[0].on = true;
    r.gig!.stage = 'back';
    const home = r.gig!.home;
    sim.moored = { x: home.x, y: home.y, h: 0, ox: 1, oy: 0, off: 0 };
    const ev = rides.step(sim, 0.1, 0.1);
    assert.equal(ev, 'paid');
    return rides.last!.tip;
  };
  const baseTip = runCruiseTip(0);
  const mk2Tip = runCruiseTip(2);
  assert.ok(baseTip > 0, 'cruise pays a tip');
  assert.ok(mk2Tip > baseTip, `Lounge Mk II tip (${mk2Tip}) beats base (${baseTip})`);
});
