// Berth occupancy enforcement, solid marina fleet boats, autopilot live re-berthing, and NPC docking/undocking lifecycle.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWorld, makeSim } from './load.ts';
import { berthOccupied, findBerths, findOpenBerths } from '../src/sim/berths.ts';
import { marinaFleetBoats, marinaFleetSlots, stations } from '../src/sim/stations.ts';
import type { Vessel } from '../src/sim/traffic.ts';

const world = loadWorld('foghorn');

const makeNpc = (id: number, x: number, y: number, h = 0, kind: Vessel['kind'] = 'powerboat'): Vessel => ({
  id,
  kind,
  x,
  y,
  h,
  spd: 0,
  vx: 0,
  vy: 0,
  len: 9,
  beam: 3,
  name: '',
  seg: 0,
  dir: 1,
  wait: 0,
  cruise: 6,
  off: 0,
  seen: false,
});

test('sim.resolve() and findOpenBerths() skip berths occupied by NPCs or parked marina fleet boats', () => {
  const sim = makeSim(world, { density: 0, seed: 7, wind: 0, tide: 0 });
  const nonMarina = stations(world).find((s) => !s.marina && s.berths.length >= 2)!;
  assert.ok(nonMarina, 'expected multi-berth non-marina dock');
  const [b0, b1] = nonMarina.berths;

  // Occupy b0 with a docked NPC powerboat -> resolve() must skip b0 and pick another open slip
  const npc = makeNpc(901, b0.x, b0.y, b0.h, 'powerboat');
  npc.berth = b0;
  npc.dockPhase = 'docked';
  npc.dockTimer = 120;
  sim.traffic.list.push(npc);

  assert.equal(sim.isBerthOccupied(b0), true);
  assert.equal(sim.isBerthOccupied(b1), false);

  const g = sim.resolve(b0.x, b0.y, nonMarina.name, 'dock');
  assert.ok(g && g.mode === 'dock');
  assert.ok(Math.hypot(g.berth.x - b0.x, g.berth.y - b0.y) > 8, 'must not pick occupied berth b0');

  // Approaching NPC reservation also marks a berth occupied before the hull even arrives
  const approver = makeNpc(902, b1.x + b1.ox * 40, b1.y + b1.oy * 40, b1.h, 'sailboat');
  sim.traffic.assignBerth(approver, b1);
  sim.traffic.list.push(approver);
  assert.equal(berthOccupied(b1, sim.berthBlockers(), sim.spec), true);

  // Marina showcase fleet slots are also marked occupied automatically
  const marina = stations(world).find((s) => s.marina && s.berths.length >= 2)!;
  const fleetSlots = marinaFleetSlots(world, marina);
  assert.ok(fleetSlots.length >= 1, 'marina has parked fleet slots');
  const occupiedSlot = marina.berths.find((b) => fleetSlots.some((fs) => Math.hypot(fs.x - b.x, fs.y - b.y) < 3));
  if (occupiedSlot) {
    assert.equal(sim.isBerthOccupied(occupiedSlot), true, 'berth holding a parked marina fleet boat must be occupied');
    const gFleet = sim.resolve(occupiedSlot.x, occupiedSlot.y, marina.name, 'dock');
    assert.ok(gFleet);
    if (gFleet.mode === 'dock') {
      assert.ok(Math.hypot(gFleet.berth.x - occupiedSlot.x, gFleet.berth.y - occupiedSlot.y) > 8);
    }
  }
});

test('manual tieSpot() and tieUp() refuse occupied berths (NPC and parked marina fleet) and abort mid-haul if occupied', () => {
  const sim = makeSim(world, { density: 0, seed: 8, wind: 0, tide: 0 });
  const st = stations(world).find((s) => !s.marina && s.berths.length >= 2)!;
  const b0 = st.berths[0];

  // Position player right alongside b0 ready to tie up
  sim.moored = null;
  Object.assign(sim.boat, { x: b0.x + b0.ox * 4, y: b0.y + b0.oy * 4, h: b0.h, vx: 0, vy: 0, r: 0 });
  assert.ok(sim.tieSpot(), 'open berth should be tieable');

  // Put an NPC boat in b0 -> tieSpot() must reject b0
  const blocker = makeNpc(903, b0.x, b0.y, b0.h, 'sailboat');
  sim.traffic.list.push(blocker);
  const spot = sim.tieSpot();
  assert.ok(!spot || Math.hypot(spot.x - b0.x, spot.y - b0.y) > 8, 'must not allow tying up onto occupied berth');

  // Remove blocker, start tying up, then drop blocker in mid-haul -> tying must abort cleanly
  sim.traffic.list.pop();
  assert.equal(sim.tieUp(), true);
  assert.ok(sim.tying);
  sim.traffic.list.push(blocker);
  sim.step();
  assert.equal(sim.tying, null, 'mid-haul tying must abort if berth becomes occupied');
  assert.equal(sim.moored, null);
});

test('parked marina fleet boats are physically solid in sim.contacts() (no ghost pass-through)', () => {
  const sim = makeSim(world, { density: 0, seed: 9, wind: 0, tide: 0 });
  const fleet = marinaFleetBoats(world, sim.spec.id);
  assert.ok(fleet.length >= 3, 'expected at least 3 non-active fleet boats moored at marinas');
  const target = fleet[0];

  // Drive player boat directly toward the parked marina fleet boat from 14 m abeam
  sim.moored = null;
  const sideX = Math.cos(target.h), sideY = -Math.sin(target.h);
  Object.assign(sim.boat, {
    x: target.x + sideX * 14,
    y: target.y + sideY * 14,
    h: Math.atan2(-sideX, -sideY),
    vx: -sideX * 4,
    vy: -sideY * 4,
    r: 0,
  });
  sim.manual.throttle = 0.6;
  for (let i = 0; i < 180 && sim.stats.collisions === 0; i++) sim.step();
  assert.ok(sim.stats.collisions >= 1, 'driving into a moored marina fleet boat must register a physical collision');
});

test('autopilot live-detects an occupied berth on arrival, switches to open slip or holds safely until free', () => {
  const sim = makeSim(world, { density: 0, seed: 10, wind: 0, tide: 0 });
  const st = stations(world).find((s) => !s.marina && s.berths.length >= 2)!;
  const [b0] = st.berths;

  // Stage player at b0's standoff ready to align & dock
  sim.moored = null;
  Object.assign(sim.boat, { x: b0.x + b0.ox * b0.off, y: b0.y + b0.oy * b0.off, h: b0.h, vx: 0, vy: 0, r: 0 });
  sim.setDestination({ mode: 'dock', name: st.name, berth: b0, x: b0.x, y: b0.y });
  assert.equal(sim.engage(), true);
  sim.ap.phase = 'align';

  // Block EVERY open berth within 260 m of b0 -> autopilot must hold outside ("Waiting for open berth") and NOT dock into b0!
  const allNear = findBerths(world, b0.x, b0.y, 260, 12, sim.spec);
  let nextId = 950;
  for (const b of allNear) {
    const v = makeNpc(nextId++, b.x, b.y, b.h, 'powerboat');
    v.berth = b;
    v.dockPhase = 'docked';
    v.dockTimer = 200;
    sim.traffic.list.push(v);
  }
  assert.equal(findOpenBerths(world, b0.x, b0.y, 260, 1, sim.berthBlockers(), sim.spec).length, 0);

  for (let i = 0; i < 150; i++) sim.step();
  assert.equal(sim.moored, null, 'must not moor while all berths are occupied');
  assert.equal(sim.ap.status, 'Waiting for open berth');
  assert.equal(sim.stats.collisions, 0);

  // Now free one alternate berth (not b0) -> autopilot should automatically re-berth to the newly open slip!
  const freed = sim.traffic.list.find((v) => v.berth && Math.hypot(v.berth.x - b0.x, v.berth.y - b0.y) > 8)!;
  assert.ok(freed, 'expected a secondary berth blocker to free');
  sim.traffic.list.splice(sim.traffic.list.indexOf(freed), 1);

  for (let i = 0; i < 30; i++) sim.step();
  assert.ok(sim.ap.goal?.mode === 'dock');
  assert.ok(
    Math.hypot(sim.ap.goal.berth.x - b0.x, sim.ap.goal.berth.y - b0.y) > 8,
    'autopilot should switch from occupied b0 to the newly opened alternate slip',
  );
  assert.ok(sim.events.some((e) => e.msg.includes('moving to open slip')));
});

test('NPC boats naturally seed docked berths and complete approach -> docked -> undock lifecycle without claiming player slip', () => {
  // 1. Live world with traffic density=1 seeds some NPC boats docked in secondary slips while keeping primary berths[0] open
  const live = makeSim(world, { density: 1, seed: 11, wind: 2, tide: 0 });
  const seededDocked = live.traffic.list.filter((v) => v.dockPhase === 'docked' && v.berth);
  assert.ok(seededDocked.length >= 1, 'expected at least one NPC boat naturally docked at startup');
  for (const v of seededDocked) {
    assert.ok(live.isBerthOccupied(v.berth!), 'seeded docked NPC must mark its berth occupied');
    assert.ok(
      Math.hypot(v.x - live.boat.x, v.y - live.boat.y) > 15,
      'seeded docked NPC must never spawn on top of the player starting berth',
    );
  }

  // 2. Deterministic approach -> docked -> undock cycle for an NPC powerboat
  const sim = makeSim(world, { density: 0, seed: 12, wind: 0, tide: 0 });
  const st = stations(world).find((s) => !s.marina && s.berths.length >= 2)!;
  const b = st.berths[1];
  const npc = makeNpc(999, b.x + b.ox * (b.off + 30), b.y + b.oy * (b.off + 30), Math.atan2(-b.ox, -b.oy), 'powerboat');
  sim.traffic.list.push(npc);
  sim.traffic.assignBerth(npc, b, 120);

  let reachedDocked = false;
  for (let i = 0; i < 60 * 30; i++) {
    sim.step();
    if (npc.dockPhase === 'docked') {
      reachedDocked = true;
      break;
    }
  }
  assert.equal(reachedDocked, true, 'NPC powerboat should cleanly reach docked phase');
  assert.ok(Math.hypot(npc.x - b.x, npc.y - b.y) < 1.2, 'docked NPC should lie flush in the berth');
  assert.equal(npc.spd, 0);
  assert.equal(sim.isBerthOccupied(b), true);

  // Trigger departure and verify clean undock back to open-water roaming
  npc.dockTimer = 0.05;
  let undocking = false;
  let departed = false;
  for (let i = 0; i < 40 * 30; i++) {
    sim.step();
    if (npc.dockPhase === 'undock') undocking = true;
    if (undocking && !npc.dockPhase && !npc.berth) {
      departed = true;
      break;
    }
  }
  assert.equal(undocking, true, 'NPC should enter undock phase after dwell timer expires');
  assert.equal(departed, true, 'NPC should complete undocking back to open water');
  assert.ok(Math.hypot(npc.x - b.x, npc.y - b.y) > 10, 'departed NPC should be clear of the pier');
  assert.equal(sim.isBerthOccupied(b), false, 'berth should become open again once NPC undocks');
});

test('approaching NPC cleanly aborts docking if player takes the berth first', () => {
  const sim = makeSim(world, { density: 0, seed: 13, wind: 0, tide: 0 });
  const st = stations(world).find((s) => !s.marina && s.berths.length >= 2)!;
  const b = st.berths[1];

  const npc = makeNpc(998, b.x + b.ox * 55, b.y + b.oy * 55, Math.atan2(-b.ox, -b.oy), 'sailboat');
  sim.traffic.list.push(npc);
  sim.traffic.assignBerth(npc, b, 90);

  // Player starts moored in that exact berth
  sim.startAtBerth(b);
  sim.step();
  assert.equal(npc.dockPhase, undefined, 'NPC must abort approach when player occupies the berth');
  assert.equal(npc.berth, undefined);
});
