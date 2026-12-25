// Unit tests for the Verlet marine rope & chain physics engine (dock ties, charging cable, anchor rode).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { boatById } from '../src/sim/boats.ts';
import { findBerths } from '../src/sim/berths.ts';
import { RopeSim, resolveCylinder, resolveHullBox, resolvePierBox } from '../src/sim/rope.ts';
import type { RopeCylinder, RopeHullBox, RopePierBox } from '../src/sim/rope.ts';
import { RopeWorldCollider } from '../src/sim/rope-collide.ts';
import { Moorings } from '../src/render/real/moor.ts';
import { loadWorld, makeSim } from './load.ts';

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

test('solid 3D pier collider drapes ropes over raised dock edge trim and blocks clipping through vertical pier walls', () => {
  // Pier runs along sim Y (world Z = -y) from y=-10..10 at x=0, half-width r=1.8 m, deck topY=2.2 m, wooden edge trim (+0.18 out, +0.21 tall).
  const pier: RopePierBox = { ax: 0, ay: -10, bx: 0, by: 10, r: 1.8, topY: 2.2, trimOut: 0.18, trimH: 0.21 };
  const rope = new RopeSim({ segments: 20, gravity: 9.81, bendStiffness: 0.22, airDrag: 2.0, iterations: 12, radius: 0.032 });
  // Cable runs from charging post on pier (x=0.4, y=3.0, z=0) up and over the wooden dock trim (x=1.68..1.98, y=2.41) down to boat socket (x=2.7, y=1.1, z=0)
  // while strong wind pushes it back toward the pier (-X).
  const collide = (pt: { x: number; y: number; z: number }, r: number) => resolvePierBox(pt, r, pier);
  rope.reset(0.4, 3.0, 0, 2.7, 1.1, 0, 4.5, 0.35, undefined, collide);
  for (let i = 0; i < 180; i++) rope.step(1 / 60, { wx: -12, wz: 0, t: i / 60, collide });

  for (let i = 1; i < rope.segments; i++) {
    const absX = Math.abs(rope.x[i]);
    const inTrimBand = absX >= pier.r - 0.12 && absX < pier.r + 0.18 + rope.radius - 0.015;
    const inDeckBand = absX < pier.r - 0.12;
    if (inTrimBand) {
      assert.ok(rope.y[i] >= pier.topY + 0.21 + rope.radius - 0.02, `particle ${i} clipped into dock edge trim at x=${rope.x[i].toFixed(3)}, y=${rope.y[i].toFixed(3)}`);
    } else if (inDeckBand) {
      assert.ok(rope.y[i] >= pier.topY + rope.radius - 0.02, `particle ${i} clipped into pier deck at x=${rope.x[i].toFixed(3)}, y=${rope.y[i].toFixed(3)}`);
    }
  }
});

test('solid cylinder and tapered hull colliders prevent lines from clipping through posts, pilings, and boat hull', () => {
  // 1. Vertical charging post / piling cylinder right in the wind path of a suspended line
  const post: RopeCylinder = { x: 2.0, z: 0.35, r: 0.28, bottomY: 0, topY: 3.5 };
  const line = new RopeSim({ segments: 18, gravity: 9.81, windScale: 0.65, airDrag: 1.8, iterations: 10, radius: 0.025 });
  const hitPost = (pt: { x: number; y: number; z: number }, r: number) => resolveCylinder(pt, r, post);
  line.reset(0, 2.0, 0, 4, 2.0, 0, 5.4, 0.4, undefined, hitPost);
  for (let i = 0; i < 180; i++) line.step(1 / 60, { wx: 0, wz: 14, t: i / 60, collide: hitPost });
  for (let i = 1; i < line.segments; i++) {
    if (line.y[i] >= post.bottomY && line.y[i] <= post.topY) {
      const dist = Math.hypot(line.x[i] - post.x, line.z[i] - post.z);
      assert.ok(dist >= post.r + line.radius - 0.015, `line particle ${i} clipped cylinder: dist=${dist.toFixed(3)}`);
    }
  }

  // 2. Boat hull box prevents an anchor chain or spring line pushed inward from slicing through the hull
  const hull: RopeHullBox = { x: 0, y: 0, sh: 0, ch: 1, baseY: 0, halfLen: 5.5, halfBeam: 1.7, bottomY: -1.0, topY: 1.0 };
  const chain = new RopeSim({ segments: 20, gravity: 9.81, submergedGravity: 8.0, windScale: 0.6, airDrag: 1.8, iterations: 10, radius: 0.03 });
  const hitHull = (pt: { x: number; y: number; z: number }, r: number) => resolveHullBox(pt, r, hull);
  // Line runs along the starboard side (x=1.85) with strong crosswind pushing left (-X) into the hull
  chain.reset(1.85, 0.6, -3.5, 1.85, 0.6, 3.5, 8.8, 0.3, undefined, hitHull);
  for (let i = 0; i < 160; i++) chain.step(1 / 60, { wx: -16, wz: 0, t: i / 60, collide: hitHull });
  for (let i = 1; i < chain.segments; i++) {
    if (chain.y[i] > hull.bottomY && chain.y[i] < hull.topY - 0.05 && Math.abs(chain.z[i]) < hull.halfLen) {
      const bowFrac = chain.z[i] < 0 ? Math.min(1, -chain.z[i] / hull.halfLen) : 0;
      const expectedLim = hull.halfBeam * (1 - 0.72 * bowFrac * bowFrac) + chain.radius;
      assert.ok(chain.x[i] >= expectedLim - 0.02, `particle ${i} clipped into boat hull at x=${chain.x[i].toFixed(3)}, expected >= ${expectedLim.toFixed(3)}`);
    }
  }
});

test('RopeWorldCollider integrates real Foghorn Bay pier, post, hull, and seabed collision cleanly', () => {
  const world = loadWorld('foghorn');
  const place = world.meta.places.find((p) => p.mode === 'dock')!;
  const spec = boatById('runabout');
  const berth = findBerths(world, place.x, place.y, 200, 1, spec)[0];
  assert.ok(berth);

  const collider = new RopeWorldCollider(world);
  collider.sync(berth.x, berth.y, berth.h, 0, spec, { x: berth.x - berth.ox * 3.55, z: -(berth.y - berth.oy * 3.55), deckY: 2.2 }, true);

  const dockLine = new RopeSim({ segments: 18, gravity: 9.81, submergedGravity: -1.4, windScale: 0.42, iterations: 8, radius: 0.021 });
  const boatX = berth.x + Math.cos(berth.h) * 1.25;
  const boatZ = -(berth.y - Math.sin(berth.h) * 1.25);
  const pierX = berth.x - berth.ox * 2.95;
  const pierZ = -(berth.y - berth.oy * 2.95);
  dockLine.reset(boatX, 1.0, boatZ, pierX, 2.3, pierZ, 4.5, 0.3, undefined, collider.resolve);
  for (let i = 0; i < 90; i++) dockLine.step(1 / 60, { wx: -10, wz: 6, t: i / 60, collide: collider.resolve });

  for (let i = 0; i < dockLine.count; i++) {
    assert.ok(Number.isFinite(dockLine.x[i]) && Number.isFinite(dockLine.y[i]) && Number.isFinite(dockLine.z[i]));
    assert.ok(dockLine.y[i] >= world.height(dockLine.x[i], -dockLine.z[i]) - 0.02, 'rope must stay above terrain/seabed');
  }
});

test('Moorings cleanly retracts all lines, charging cable, plug collar, coils, and pads on cast-off with zero leftovers', () => {
  const world = loadWorld('foghorn');
  const place = world.meta.places.find((p) => p.mode === 'dock')!;
  const sim = makeSim(world, { seed: 2, density: 0, boat: 'runabout' });
  const berth = findBerths(world, place.x, place.y, 200, 1, sim.spec)[0];
  sim.startAtBerth(berth);

  const boat = new THREE.Group();
  boat.position.set(sim.boat.x, 0, -sim.boat.y);
  boat.rotation.y = -sim.boat.h;
  boat.updateMatrixWorld(true);
  const pose = { x: sim.boat.x, y: sim.boat.y, h: sim.boat.h, z: 0, pitch: 0, roll: 0 };

  const moor = new Moorings(
    [[1.12, 1.02, -2.5], [1.34, 0.96, -0.2], [1.34, 0.92, -0.2], [1.22, 0.90, 3.8]],
    [0, 1.1, -4.6],
    world,
  );
  const priv = moor as unknown as {
    lines: { rope: { mesh: THREE.Mesh } }[];
    cable: { mesh: THREE.Mesh };
    plugCollar: THREE.Mesh;
    coils: THREE.InstancedMesh;
    pads: THREE.InstancedMesh;
  };

  // Moored & charging: lines, cable, plug collar, coils, and pads appear cleanly
  for (let i = 0; i < 120; i++) moor.update(sim, pose, boat, 1 / 60, world, true, () => 0);
  assert.equal(priv.lines.every((l) => l.rope.mesh.visible), true);
  assert.equal(priv.cable.mesh.visible, true);
  assert.equal(priv.plugCollar.visible, true);
  assert.equal(priv.pads.count, 4);
  // 4 pier coils + 3 unique boat cleats (cleats 1 & 2 share midship cleat) = 7 coils
  assert.equal(priv.coils.count, 7);

  // Cast off & pull away: plugCollar and coils clear immediately, lines/cable/pads clear within 0.5 s
  sim.castOff();
  moor.update(sim, pose, boat, 1 / 60, world, false, () => 0);
  assert.equal(priv.plugCollar.visible, false, 'plugCollar must hide immediately on cast-off');
  assert.equal(priv.coils.count, 0, 'coils must clear immediately on cast-off');

  for (let i = 0; i < 35; i++) moor.update(sim, pose, boat, 1 / 60, world, false, () => 0);
  assert.equal(priv.lines.some((l) => l.rope.mesh.visible), false, 'all dock lines must retract completely on cast-off');
  assert.equal(priv.cable.mesh.visible, false, 'charging cable must retract completely on cast-off');
  assert.equal(priv.pads.count, 0, 'pier horn cleats must hide once cast off');

  moor.dispose();
});
