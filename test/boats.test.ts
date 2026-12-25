// Multi-boat specs, distinct physics/battery/toughness behavior, planner reuse, and camera shore/vessel sight.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOATS, DEFAULT_BOAT, boatById } from '../src/sim/boats.ts';
import type { BoatId } from '../src/sim/boats.ts';
import { F_MAX, INERTIA, MASS, newBoat, stepBoat } from '../src/sim/physics.ts';
import type { Env } from '../src/sim/physics.ts';
import { BOAT } from '../src/sim/world.ts';
import { PACK } from '../src/sim/stations.ts';
import { Planner } from '../src/sim/planner.ts';
import { Eyes } from '../src/sim/cameras.ts';
import type { Kind, Vessel } from '../src/sim/traffic.ts';
import { loadWorld, makeSim } from './load.ts';

const world = loadWorld();
const CALM: Env = { cx: 0, cy: 0, wx: 0, wy: 0, t: 0, sea: 0 };

test('boat catalog exposes four distinct vessels and yacht matches legacy constants exactly', () => {
  assert.equal(BOATS.length, 4);
  assert.equal(DEFAULT_BOAT, 'yacht');
  const y = boatById('yacht');
  assert.equal(y.length, BOAT.length);
  assert.equal(y.beam, BOAT.beam);
  assert.equal(y.draft, BOAT.draft);
  assert.equal(y.mass, MASS);
  assert.equal(y.inertia, INERTIA);
  assert.equal(y.fMax, F_MAX);
  assert.equal(y.packKwh, PACK);
  assert.equal(y.seats, 6);
  assert.equal(boatById('unknown-boat' as BoatId).id, 'yacht');
  assert.equal(boatById(null).id, 'yacht');
});

test('stepBoat with yacht spec is bit-identical to default, while other boats feel distinct', () => {
  const bDef = newBoat(0, 0, 0), bYacht = newBoat(0, 0, 0);
  const env: Env = { cx: 0.4, cy: -0.2, wx: 5, wy: 2, t: 0, sea: 0.7 };
  for (let i = 0; i < 120; i++) {
    env.t = i / 30;
    stepBoat(bDef, { throttle: 0.85, rudder: 0.25, sway: 0, yaw: 0 }, env, 1 / 30);
    stepBoat(bYacht, { throttle: 0.85, rudder: 0.25, sway: 0, yaw: 0 }, env, 1 / 30, undefined, boatById('yacht'));
  }
  assert.equal(bYacht.x, bDef.x);
  assert.equal(bYacht.y, bDef.y);
  assert.equal(bYacht.h, bDef.h);
  assert.equal(bYacht.roll, bDef.roll);

  // Runabout accelerates faster and reaches a higher top speed than heavy launch.
  const bFast = newBoat(0, 0, 0), bHeavy = newBoat(0, 0, 0);
  for (let i = 0; i < 600; i++) {
    stepBoat(bFast, { throttle: 1, rudder: 0, sway: 0, yaw: 0 }, CALM, 1 / 30, undefined, boatById('runabout'));
    stepBoat(bHeavy, { throttle: 1, rudder: 0, sway: 0, yaw: 0 }, CALM, 1 / 30, undefined, boatById('launch'));
  }
  const vFast = Math.hypot(bFast.vx, bFast.vy), vHeavy = Math.hypot(bHeavy.vx, bHeavy.vy);
  assert.ok(vFast > vHeavy + 3, `expected runabout (${vFast.toFixed(1)} m/s) much faster than launch (${vHeavy.toFixed(1)} m/s)`);

  // Catamaran stays flatter in a hard high-speed turn than the monohull runabout.
  const bCat = newBoat(0, 0, 0), bMono = newBoat(0, 0, 0);
  let maxCatRoll = 0, maxMonoRoll = 0;
  for (let i = 0; i < 240; i++) {
    const r = i > 120 ? 0.8 : 0;
    stepBoat(bCat, { throttle: 0.9, rudder: r, sway: 0, yaw: 0 }, CALM, 1 / 30, undefined, boatById('catamaran'));
    stepBoat(bMono, { throttle: 0.9, rudder: r, sway: 0, yaw: 0 }, CALM, 1 / 30, undefined, boatById('runabout'));
    if (i > 120) {
      maxCatRoll = Math.max(maxCatRoll, Math.abs(bCat.roll));
      maxMonoRoll = Math.max(maxMonoRoll, Math.abs(bMono.roll));
    }
  }
  assert.ok(maxCatRoll < maxMonoRoll * 0.65, `expected catamaran roll (${maxCatRoll.toFixed(3)}) well below runabout (${maxMonoRoll.toFixed(3)})`);
});

test('Sim respects BoatSpec cruise speed caps and battery endurance', () => {
  const sYacht = makeSim(world, { seed: 3, density: 0, boat: 'yacht' });
  const sFast = makeSim(world, { seed: 3, density: 0, boat: 'runabout' });
  const sLaunch = makeSim(world, { seed: 3, density: 0, boat: 'launch' });

  sYacht.ap.profile = 'Hurry';
  sFast.ap.profile = 'Hurry';
  sLaunch.ap.profile = 'Hurry';
  assert.equal(sYacht.ap.cruiseKn, 27);
  assert.equal(sFast.ap.cruiseKn, 32);
  assert.equal(sLaunch.ap.cruiseKn, 19);

  sLaunch.setBoat('catamaran');
  assert.equal(sLaunch.spec.seats, 8);
  assert.equal(sLaunch.ap.cruiseKn, 23);

  // Longer-range launch consumes a smaller battery fraction per second at full throttle than runabout.
  assert.ok(boatById('launch').useRate < boatById('runabout').useRate);
  assert.ok(sFast.chargeFor(1852, 15) > makeSim(world, { seed: 3, density: 0, boat: 'launch' }).chargeFor(1852, 15));
});

test('Planner generation stamps handle consecutive queries cleanly and deterministically', () => {
  const p = new Planner(world);
  const a = world.meta.places.find((q) => q.mode === 'dock')!;
  const b = world.meta.places.find((q) => q.mode === 'dock' && q.n !== a.n)!;
  const r1 = p.plan(a.x, a.y, b.x, b.y);
  const r2 = p.plan(b.x, b.y, a.x, a.y);
  const r3 = p.plan(a.x, a.y, b.x, b.y);
  assert.ok(r1 && r1.length >= 4);
  assert.ok(r2 && r2.length >= 4);
  assert.deepEqual(r3, r1);
});

test('Cameras detect close shore/piers visually and classify different vessel silhouettes', () => {
  // Find a dock with a pier directly ahead of the berth or nearby shoreline.
  const place = world.meta.places.find((q) => q.mode === 'dock')!;
  const eyes = new Eyes();
  eyes.pictures = true;
  eyes.light = 1;
  // Face toward the dock from ~35 m offshore in water.
  let eyePos: { x: number; y: number; h: number } | null = null;
  for (let a = 0; a < Math.PI * 2 && !eyePos; a += 0.25) {
    const x = place.x + Math.sin(a) * 45, y = place.y + Math.cos(a) * 45;
    if (world.depth(x, y) > 3 && world.structDist(x, y, 80) < 65) {
      eyePos = { x, y, h: Math.atan2(place.x - x, place.y - y) };
    }
  }
  assert.ok(eyePos, 'found offshore vantage facing a pier');
  for (let i = 0; i < 20; i++) eyes.step(world, eyePos, [], 1 / 30);
  assert.ok(Number.isFinite(eyes.shoreAhead) && eyes.shoreAhead < 140, `expected visual shore/pier ahead, got ${eyes.shoreAhead}`);

  // Also test open water with a sailboat and a jetski ahead in picture mode.
  const open = (() => {
    for (let x = -9000; x < 9000; x += 250) {
      for (let y = -9000; y < 9000; y += 250) {
        if (world.clearance(x, y) > 200) return { x, y, h: 0 };
      }
    }
    throw new Error('no open water');
  })();
  const mk = (id: number, kind: Kind, dx: number, dy: number, len: number, beam: number, spd = 0): Vessel => ({
    id, kind, x: open.x + dx, y: open.y + dy, h: Math.PI / 2, spd, vx: spd, vy: 0, len, beam, name: '', seg: 0, dir: 1, wait: 0, cruise: spd, off: 0, seen: false,
  });
  const e2 = new Eyes();
  e2.pictures = true;
  e2.light = 1;
  const targets = [
    mk(1, 'sailboat', -25, 130, 12, 3.6, 3),
    mk(2, 'powerboat', 30, 110, 9.5, 3.0, 5),
  ];
  for (let i = 0; i < 40; i++) {
    for (const t of targets) t.x += t.vx / 30;
    e2.step(world, open, targets, 1 / 30);
  }
  assert.ok(e2.list.length >= 2, `expected both vessels tracked from pictures, got ${e2.list.length}`);
  assert.ok(e2.list.some((v) => v.kind === 'sailboat'), `expected sailboat classification, got ${e2.list.map((v) => v.kind).join(',')}`);
});
