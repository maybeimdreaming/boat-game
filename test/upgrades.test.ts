// ECON-01: Marinas, tiered upgrades, boatyard cosmetics, and career fleet progression.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOATS, boatById } from '../src/sim/boats.ts';
import { leak, sound } from '../src/sim/damage.ts';
import { newBoat, stepBoat } from '../src/sim/physics.ts';
import type { Env } from '../src/sim/physics.ts';
import { Purse, nearestMarina, stations, towTo } from '../src/sim/stations.ts';
import { Subscription } from '../src/sim/subscription.ts';
import { BOAT_PRICES, Garage, STARTER_BOAT, UPGRADES, tunedSpec } from '../src/sim/upgrades.ts';
import { loadWorld, makeSim } from './load.ts';

const world = loadWorld();
const CALM: Env = { cx: 0, cy: 0, wx: 0, wy: 0, t: 0, sea: 0 };

test('every map has a few marinas, spread so that none of its docks is hopelessly far from one', () => {
  for (const id of ['foghorn', 'flamingo', 'great-leaks', 'empire-harbor']) {
    const w = loadWorld(id);
    const list = stations(w);
    const marinas = list.filter((s) => s.marina);
    assert.ok(marinas.length >= 2 && marinas.length <= 7 && marinas.length < list.length / 2, `${id}: ${marinas.length} marinas of ${list.length} docks`);
    for (const s of list) { const t = towTo(w, s.x, s.y)!; assert.ok(t.nmi < 9.6 && t.fee < 200, `${id}: ${s.name} is ${t.nmi.toFixed(1)} nmi, ${t.fee} from ${t.to.name}`); }
    const near = nearestMarina(w, 0, 0);
    assert.ok(near && near.marina, `${id}: nearestMarina returns a full-service marina`);
  }
});

test('Garage persistence round-trips upgrades, owned fleet, and boatyard cosmetics', () => {
  const g = new Garage();
  assert.equal(STARTER_BOAT, 'runabout');
  assert.equal(g.canUseBoat('runabout'), true);
  assert.equal(g.canUseBoat('yacht'), false);
  assert.equal(g.canUseBoat('yacht', true), true); // free-play / money-off mode

  assert.equal(g.install('battery'), true);
  assert.equal(g.install('battery'), true);
  assert.equal(g.install('gyro'), true);
  assert.equal(g.install('gyro'), false); // 1-tier upgrade already maxed
  g.setHomePort('Ore Point');
  g.grantBoat('catamaran', 'Quill Marina');
  g.cosmetics = { name: 'S.S. Sockster', port: '', hullColor: 0x1e4d3a, accentColor: 0x22c58b, ensign: 'sock' };

  const g2 = new Garage(g.save());
  assert.equal(g2.level('battery'), 2);
  assert.equal(g2.level('gyro'), 1);
  assert.equal(g2.canUseBoat('catamaran'), true);
  assert.equal(g2.canUseBoat('launch'), false);
  assert.equal(g2.cosmetics.name, 'S.S. Sockster');
  assert.equal(g2.portFor('runabout'), 'ORE POINT');
  assert.equal(g2.portFor('catamaran'), 'QUILL MARINA');
  assert.equal(g2.cosmeticsFor('runabout').port, 'ORE POINT');
  assert.equal(g2.cosmeticsFor('catamaran').port, 'QUILL MARINA');
  assert.equal(g2.nameFor(boatById('catamaran')).port, 'QUILL MARINA');
  assert.equal(g2.cosmetics.hullColor, 0x1e4d3a);
  assert.equal(g2.cosmetics.accentColor, 0x22c58b);
  assert.equal(g2.cosmetics.ensign, 'sock');

  // Stock yacht returns the exact same reference when no performance upgrades are installed.
  const fresh = new Garage();
  assert.strictEqual(tunedSpec(boatById('yacht'), fresh.levels), boatById('yacht'));
  assert.ok(UPGRADES.length === 10);
  assert.equal(BOAT_PRICES.runabout, 0);
  assert.ok(BOAT_PRICES.yacht > 0 && BOAT_PRICES.launch > BOAT_PRICES.yacht && BOAT_PRICES.catamaran > BOAT_PRICES.launch);
});

test('Battery, Motors, Hull/Bilge, Gyro, Solar, Prop Guard, and FSD Lifetime upgrades materially affect simulation', () => {
  const g = new Garage();
  const stock = makeSim(world, { seed: 5, density: 0, boat: 'yacht' });
  const up = makeSim(world, { seed: 5, density: 0, boat: 'yacht' });
  up.setGarage(g);

  // Battery Mk III extends range (+75% pack, lower chargeFor fraction)
  const baseNeed = up.chargeFor(5000, 18);
  g.install('battery'); g.install('battery'); g.install('battery');
  up.refreshSpec();
  assert.equal(up.spec.packKwh, Math.round(240 * 1.75));
  assert.ok(up.chargeFor(5000, 18) < baseNeed * 0.62, 'Battery Mk III cuts battery fraction needed per trip');

  // Motors Mk II raises top speed (+4 kn) and actual steady-state speed in stepBoat
  g.install('motors'); g.install('motors');
  up.refreshSpec();
  assert.equal(up.spec.topKn, 31);
  const bStock = newBoat(0, 0, 0), bUp = newBoat(0, 0, 0);
  for (let i = 0; i < 450; i++) {
    stepBoat(bStock, { throttle: 1, rudder: 0, sway: 0, yaw: 0 }, CALM, 1 / 30, undefined, stock.spec);
    stepBoat(bUp, { throttle: 1, rudder: 0, sway: 0, yaw: 0 }, CALM, 1 / 30, undefined, up.spec);
  }
  assert.ok(Math.hypot(bUp.vx, bUp.vy) > Math.hypot(bStock.vx, bStock.vy) + 1.4, 'Motors Mk II increases real top speed');

  // Active Gyro Stabilizer cuts wave roll significantly
  g.install('gyro');
  const rough: Env = { cx: 0, cy: 0, wx: 8, wy: 0, t: 0, sea: 1.35 };
  const bNoGyro = newBoat(0, 0, 0), bGyro = newBoat(0, 0, 0);
  let maxNo = 0, maxYes = 0;
  for (let i = 0; i < 300; i++) {
    rough.t = i / 30;
    stepBoat(bNoGyro, { throttle: 0.4, rudder: 0, sway: 0, yaw: 0 }, rough, 1 / 30, undefined, boatById('yacht'));
    stepBoat(bGyro, { throttle: 0.4, rudder: 0, sway: 0, yaw: 0 }, rough, 1 / 30, { fx: 0, fy: 0, n: 0, gyro: g.gyroScale() }, boatById('yacht'));
    maxNo = Math.max(maxNo, Math.abs(bNoGyro.roll));
    maxYes = Math.max(maxYes, Math.abs(bGyro.roll));
  }
  assert.ok(maxYes < maxNo * 0.72, `expected gyro roll (${maxYes.toFixed(3)}) well below stock (${maxNo.toFixed(3)})`);

  // Hull Armor & Bilge Pumps boosts pump rate (negative leak clears water faster)
  g.install('hull'); g.install('hull');
  up.refreshSpec();
  assert.ok(up.spec.toughness > stock.spec.toughness * 1.6);
  const breached = { ...sound(), bow: 0.55 };
  assert.ok(leak(breached, true, g.pumpMult()) < leak(breached, true, 1) - 0.005);

  // Solar Canopy charges battery in daylight while drifting
  g.install('solar'); g.install('solar');
  up.moored = null;
  up.charge = 0.5;
  up.eyes.light = 1;
  for (let i = 0; i < 180; i++) up.step(); // 6s idle in full sun
  assert.ok(up.charge > 0.5, `expected solar canopy to trickle charge in sun, got ${up.charge}`);

  // Prop Guard cuts fouling duration & keeps more power
  assert.equal(g.foulClear().sec, 25);
  g.install('propguard');
  assert.equal(g.foulClear().sec, 4);
  assert.ok(g.foulClear().keep >= 0.75);

  // FSD Lifetime License waives daily subscription cost
  g.install('fsd');
  const sub = new Subscription(), purse = new Purse();
  sub.left = 0;
  sub.free = g.hasLifetimeFsd();
  purse.cash = 100;
  sub.step(up, purse, 1);
  assert.equal(purse.cash, 100);
  assert.equal(up.selfDriving, true);
});

test('Full-service marinas supercharge at 2x speed, and only they do repairs', () => {
  const list = stations(world);
  const marina = list.find((s) => s.marina)!;
  const local = list.find((s) => !s.marina)!;
  assert.ok(marina && local);

  const sM = makeSim(world, { seed: 2, density: 0 }), pM = new Purse();
  const sL = makeSim(world, { seed: 2, density: 0 }), pL = new Purse();
  pM.cash = pL.cash = 5000;
  sM.startAtBerth(marina.berths[0]);
  sL.startAtBerth(local.berths[0]);
  sM.charge = sL.charge = 0.2;
  sM.body = { ...sound(), hull: 0.5 };
  sL.body = { ...sound(), hull: 0.5 };
  pM.step(sM); pL.step(sL);
  pM.repairing = pL.repairing = true;

  for (let i = 0; i < 30 * 40; i++) {
    sM.step(); pM.step(sM);
    sL.step(); pL.step(sL);
  }
  assert.equal(sM.shore.marina, true);
  assert.equal(sL.shore.marina, false);
  assert.ok(sM.charge > sL.charge + 0.06, `marina charge ${sM.charge.toFixed(3)} should outpace local ${sL.charge.toFixed(3)}`);
  assert.ok(sM.body.hull > 0.6, `the marina mends her, ${sM.body.hull.toFixed(3)}`);
  assert.equal(sL.body.hull, 0.5, 'a local pier leaves her as she is');
  assert.equal(pL.repairing, false, 'and takes no money for it');

  // Verify every boat in catalog has valid cosmetics colors and names.
  const g = new Garage();
  for (const b of BOATS) {
    const c = g.colorsFor(b), n = g.nameFor(b);
    assert.ok(c.hull > 0 && c.accent > 0 && n.title.length > 0 && n.port.length > 0);
  }
});
