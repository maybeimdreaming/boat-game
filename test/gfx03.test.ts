// Unit tests for GFX-03: animated helm throttle levers, volumetric lighthouse beams & jumping dolphins,
// and live Verlet tow hawser + distress flare hooks in Reality View & Simple View.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BOATS } from '../src/sim/boats.ts';
import { Sim } from '../src/sim/sim.ts';
import { CoastalLife, DOLPHIN_CULL_DIST, LIGHTHOUSE_BEAM_DIST, pickDolphinHabitats } from '../src/render/real/wildlife.ts';
import { Moorings } from '../src/render/real/moor.ts';
import { SimpleMoorings } from '../src/render/simple-extras.ts';
import { loadWorld } from './load.ts';

function withFakeDom<T>(fn: () => T): T {
  const prevDoc = globalThis.document;
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'round',
    lineJoin: 'round',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect() {},
    clearRect() {},
    strokeRect() {},
    fillText() {},
    measureText: (s: string) => ({ width: s.length * 8 }),
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    roundRect() {},
    fill() {},
    stroke() {},
    save() {},
    restore() {},
    clip() {},
    translate() {},
    rotate() {},
    scale() {},
    setLineDash() {},
    bezierCurveTo() {},
    setTransform() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {},
  };
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => fakeCtx }),
  };
  try {
    return fn();
  } finally {
    (globalThis as unknown as { document: unknown }).document = prevDoc;
  }
}

test('CoastalLife sweeps lighthouse Fresnel beams at night/fog and culls at distance', () => {
  const world = loadWorld('foghorn');
  const life = new CoastalLife(world);
  assert.ok(life.beams.length > 0, 'Foghorn Bay should have at least one lighthouse beam');
  const first = life.beams[0];

  // Clear daytime: beams stay off
  life.update(0, 0.016, first.x, first.y, 0, 0, () => 0);
  assert.equal(first.pivot.visible, false, 'lighthouse beam should be hidden in clear daylight');

  // Nighttime within range: visible and rotating cleanly with clock
  life.update(1.0, 0.016, first.x + 120, first.y, 0.85, 0, () => 0);
  assert.equal(first.pivot.visible, true, 'lighthouse beam should be visible at night');
  const rot1 = first.pivot.rotation.y;
  life.update(3.5, 0.016, first.x + 120, first.y, 0.85, 0, () => 0);
  const rot2 = first.pivot.rotation.y;
  assert.ok(Math.abs(rot2 - rot1) > 0.5, `beam should rotate with clock, delta=${(rot2 - rot1).toFixed(3)}`);

  // Daytime heavy fog: beam pierces fog
  life.update(4.0, 0.016, first.x + 120, first.y, 0, 0.85, () => 0);
  assert.equal(first.pivot.visible, true, 'lighthouse beam should turn on in dense fog');

  // Far away beyond LIGHTHOUSE_BEAM_DIST: culled
  life.update(5.0, 0.016, first.x + LIGHTHOUSE_BEAM_DIST + 500, first.y, 1.0, 0.5, () => 0);
  assert.equal(first.pivot.visible, false, 'distant lighthouse beam should be culled');

  life.dispose();
  assert.equal(life.beams.length, 0);
  assert.equal(life.group.children.length, 0);
});

test('pickDolphinHabitats selects safe open water and leaps trigger splashes only when unpaused', () => {
  const world = loadWorld('foghorn');
  const habitats = pickDolphinHabitats(world, 6);
  assert.ok(habitats.length >= 2, `expected >= 2 dolphin pods, got ${habitats.length}`);
  for (const h of habitats) {
    assert.ok(world.inside(h.x, h.y), 'pod must be inside world');
    assert.ok(world.depth(h.x, h.y) >= 5.5, `pod depth too shallow: ${world.depth(h.x, h.y)}`);
    assert.ok(world.clearance(h.x, h.y) >= 60, `pod clearance too tight: ${world.clearance(h.x, h.y)}`);
  }

  const life = new CoastalLife(world);
  assert.equal(life.pods.length, habitats.length);
  const pod = life.pods[0];

  // While paused (dt === 0), zero splashes may fire even when stepping clock across leap cycles
  let pausedSplashes = 0;
  for (let i = 0; i < 60; i++) {
    life.update(i * 0.2, 0, pod.cx, pod.cy, 0, 0, () => 0.25, () => {
      pausedSplashes++;
    });
  }
  assert.equal(pausedSplashes, 0, 'paused update (dt=0) must not spawn dolphin splashes');

  // Live simulation near pod: splashes fire on breach and reentry
  let liveSplashes = 0;
  for (let i = 0; i < 120; i++) {
    life.update(i * 0.1, 0.1, pod.cx + 40, pod.cy, 0, 0, () => 0.25, () => {
      liveSplashes++;
    });
  }
  assert.ok(liveSplashes >= 4, `expected breach/reentry splashes near pod, got ${liveSplashes}`);

  // Far away: culled and no splashes
  let farSplashes = 0;
  life.update(20, 0.1, pod.cx + DOLPHIN_CULL_DIST + 400, pod.cy, 0, 0, () => 0, () => {
    farSplashes++;
  });
  assert.equal(farSplashes, 0);
  life.dispose();
});

test('Yacht animates twin helm throttles and steering wheel across all four boats', async () => {
  const { Yacht } = await import('../src/render/real/yacht.ts');
  const accent = new THREE.Color(0x2f7bff);
  withFakeDom(() => {
    for (const spec of BOATS) {
      const y = new Yacht(spec.id);
      const priv = y as unknown as { throttles: THREE.Mesh; wheel: THREE.Mesh };
      assert.ok(priv.throttles, `${spec.id} must build a throttles mesh`);
      assert.ok(priv.wheel, `${spec.id} must build a wheel mesh`);

      // Full ahead throttle pitches levers forward (negative X rotation)
      for (let i = 0; i < 60; i++) y.update(i / 60, 1 / 60, 0, accent, 0.5, 1.0);
      const aheadRot = priv.throttles.rotation.x;
      assert.ok(aheadRot < -0.5, `${spec.id} full ahead should pitch throttles forward (<-0.5), got ${aheadRot.toFixed(3)}`);
      assert.ok(priv.wheel.rotation.z < -0.6, `${spec.id} starboard helm should turn wheel`);

      // Full astern pitches levers aft (positive X rotation)
      for (let i = 0; i < 90; i++) y.update(1 + i / 60, 1 / 60, 0, accent, -0.5, -0.6);
      const asternRot = priv.throttles.rotation.x;
      assert.ok(asternRot > 0.3, `${spec.id} reverse should pitch throttles aft (>0.3), got ${asternRot.toFixed(3)}`);

      // Neutral returns levers near 0
      for (let i = 0; i < 90; i++) y.update(2.5 + i / 60, 1 / 60, 0, accent, 0, 0);
      assert.ok(Math.abs(priv.throttles.rotation.x) < 0.05, `${spec.id} neutral should return levers near 0`);

      y.dispose();
    }
  });
});

test('Moorings and SimpleMoorings support live Verlet towline and distress flare hooks', () => {
  const world = loadWorld('foghorn');
  const sim = new Sim(world, { boat: 'runabout', plan: () => null });
  const boat = new THREE.Group();
  boat.position.set(sim.boat.x, 0, -sim.boat.y);
  boat.updateMatrixWorld(true);
  const pose = { x: sim.boat.x, y: sim.boat.y, h: sim.boat.h, z: 0, pitch: 0, roll: 0 };

  const moor = new Moorings(
    [[1.1, 1.0, -2.5], [1.3, 0.96, -0.2], [1.3, 0.92, 1.8], [1.2, 0.90, 3.8]],
    [0, 1.1, -4.6],
    world,
  );
  const simpleMoor = new SimpleMoorings('runabout');
  const mPriv = moor as unknown as { towRope: { mesh: THREE.Mesh }; flareMesh: THREE.Mesh };
  const sPriv = simpleMoor as unknown as { towLine: THREE.Line; flareDot: THREE.Mesh; flareRing: THREE.Mesh };

  // Initially inactive
  moor.update(sim, pose, boat, 1 / 60, world, false, () => 0);
  simpleMoor.update(sim, pose, boat, 1 / 60, world, () => 0);
  assert.equal(mPriv.towRope.mesh.visible, false);
  assert.equal(mPriv.flareMesh.visible, false);
  assert.equal(sPriv.towLine.visible, false);
  assert.equal(sPriv.flareDot.visible, false);

  // Unhooked target with distress flare active
  const target = { x: sim.boat.x + 28, y: sim.boat.y - 18, hooked: false, flare: true };
  moor.setTowTarget(target);
  simpleMoor.setTowTarget(target);
  moor.update(sim, pose, boat, 1 / 60, world, false, () => 0.1);
  simpleMoor.update(sim, pose, boat, 1 / 60, world, () => 0.1);
  assert.equal(mPriv.towRope.mesh.visible, false);
  assert.equal(mPriv.flareMesh.visible, true);
  assert.equal(sPriv.towLine.visible, false);
  assert.equal(sPriv.flareDot.visible, true);
  assert.equal(sPriv.flareRing.visible, true);

  // Hooked target: Verlet towline renders in both views with finite coordinates
  const hooked = { x: sim.boat.x + 24, y: sim.boat.y - 14, hooked: true, flare: false };
  moor.setTowTarget(hooked);
  simpleMoor.setTowTarget(hooked);
  for (let i = 0; i < 30; i++) {
    moor.update(sim, pose, boat, 1 / 60, world, false, () => 0.1);
    simpleMoor.update(sim, pose, boat, 1 / 60, world, () => 0.1);
  }
  assert.equal(mPriv.towRope.mesh.visible, true);
  assert.equal(mPriv.flareMesh.visible, false);
  assert.equal(sPriv.towLine.visible, true);
  assert.equal(sPriv.flareDot.visible, false);

  const mPos = mPriv.towRope.mesh.geometry.attributes.position.array as Float32Array;
  const sPos = sPriv.towLine.geometry.attributes.position.array as Float32Array;
  for (let i = 0; i < mPos.length; i++) assert.ok(Number.isFinite(mPos[i]), 'Reality towRope vertex must be finite');
  for (let i = 0; i < sPos.length; i++) assert.ok(Number.isFinite(sPos[i]), 'Simple towLine vertex must be finite');

  // Clear tow target hides everything cleanly
  moor.setTowTarget(null);
  simpleMoor.setTowTarget(null);
  assert.equal(mPriv.towRope.mesh.visible, false);
  assert.equal(mPriv.flareMesh.visible, false);
  assert.equal(sPriv.towLine.visible, false);
  assert.equal(sPriv.flareDot.visible, false);
  assert.equal(sPriv.flareRing.visible, false);

  moor.dispose();
  simpleMoor.dispose();
});
