// Unit tests for C-05b: city transit buses and urban box delivery trucks.
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { drawing, LEVELS } from '../src/render/level.ts';
import { lookFrom } from '../src/render/real/inview.ts';
import {
  HEAVY_PART,
  HEAVY_SPECS,
  HeavyFleet,
  busGeometry,
  heavyEnabled,
  heavyLivery,
  heavyMaterial,
  isHeavyVehicle,
  truckGeometry,
} from '../src/render/real/trucks3d.ts';

function findLook(want: 'bus' | 'truck' | null, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < 100000 && out.length < count; i++) {
    const look = (i + 0.5) / 100000;
    if (isHeavyVehicle(look) === want) out.push(look);
  }
  assert.equal(out.length, count, `expected ${count} samples for ${String(want)}`);
  return out;
}

test('C-05b: isHeavyVehicle deterministically assigns ~6% buses, ~7% trucks, and ~87% regular cars', () => {
  const N = 10000;
  let buses = 0;
  let trucks = 0;
  let regular = 0;
  for (let i = 0; i < N; i++) {
    const look = (i + 0.37) / N;
    const kind = isHeavyVehicle(look);
    assert.equal(isHeavyVehicle(look), kind, 'classification must be deterministic');
    if (kind === 'bus') buses++;
    else if (kind === 'truck') trucks++;
    else regular++;
  }
  const busShare = buses / N;
  const truckShare = trucks / N;
  const regShare = regular / N;
  assert.ok(busShare > 0.055 && busShare < 0.065, `bus share ${busShare.toFixed(4)} outside ~6%`);
  assert.ok(truckShare > 0.065 && truckShare < 0.075, `truck share ${truckShare.toFixed(4)} outside ~7%`);
  assert.ok(regShare > 0.86 && regShare < 0.88, `regular share ${regShare.toFixed(4)} outside ~87%`);

  assert.equal(isHeavyVehicle(Number.NaN), null);
  assert.equal(isHeavyVehicle(Number.POSITIVE_INFINITY), null);
});

test('C-05b: busGeometry and truckGeometry match dimensions, attributes, part IDs, and tri budgets', () => {
  const expectedParts = [
    HEAVY_PART.body,
    HEAVY_PART.trim,
    HEAVY_PART.glass,
    HEAVY_PART.wheel,
    HEAVY_PART.headlight,
    HEAVY_PART.taillight,
    HEAVY_PART.amber,
    HEAVY_PART.markerRed,
  ];

  for (const kind of ['bus', 'truck'] as const) {
    const spec = HEAVY_SPECS[kind];
    const make = kind === 'bus' ? busGeometry : truckGeometry;
    const tris: number[] = [];

    for (const detail of [0, 1] as const) {
      const g = make(detail);
      assert.ok(g.attributes.position, `${kind} d=${detail} missing position`);
      assert.ok(g.attributes.normal, `${kind} d=${detail} missing normal`);
      assert.ok(g.attributes.color, `${kind} d=${detail} missing vertex color`);
      assert.ok(g.attributes.aPart, `${kind} d=${detail} missing aPart`);

      const count = g.attributes.position.count;
      const triCount = g.index ? g.index.count / 3 : count / 3;
      tris.push(triCount);
      assert.ok(triCount > 100 && triCount < 3500, `${kind} d=${detail} triCount=${triCount} out of budget`);

      g.computeBoundingBox();
      const bb = g.boundingBox!;
      const size = new THREE.Vector3();
      bb.getSize(size);

      // Ground at y = 0, front at +Z, width along X
      assert.ok(Math.abs(bb.min.y) < 0.02, `${kind} d=${detail} tyres must rest at y=0, got ${bb.min.y}`);
      assert.ok(Math.abs(size.z - spec.length) < 0.25, `${kind} d=${detail} length=${size.z.toFixed(2)} vs ${spec.length}`);
      assert.ok(size.x >= spec.width - 0.05 && size.x <= spec.width + 0.35, `${kind} d=${detail} width=${size.x.toFixed(2)} vs ${spec.width}`);
      assert.ok(Math.abs(size.y - spec.height) < 0.12, `${kind} d=${detail} height=${size.y.toFixed(2)} vs ${spec.height}`);

      // Verify every part category exists and headlights face +Z while taillights face -Z
      const seen = new Set<number>();
      let headZSum = 0;
      let headN = 0;
      let tailZSum = 0;
      let tailN = 0;
      const partAttr = g.attributes.aPart;
      const posAttr = g.attributes.position;
      for (let i = 0; i < count; i++) {
        const p = Math.round(partAttr.getX(i));
        seen.add(p);
        if (p === HEAVY_PART.headlight) {
          headZSum += posAttr.getZ(i);
          headN++;
        } else if (p === HEAVY_PART.taillight) {
          tailZSum += posAttr.getZ(i);
          tailN++;
        }
      }
      for (const req of expectedParts) {
        assert.ok(seen.has(req), `${kind} d=${detail} missing aPart=${req}`);
      }
      assert.ok(headN > 0 && headZSum / headN > spec.length * 0.4, `${kind} headlights must be at front (+Z)`);
      assert.ok(tailN > 0 && tailZSum / tailN < -spec.length * 0.4, `${kind} taillights must be at rear (-Z)`);

      g.dispose();
    }
    assert.ok(tris[0] < tris[1], `${kind} detail=0 (${tris[0]}) should have fewer triangles than detail=1 (${tris[1]})`);
  }
});

test('C-05b: heavyMaterial patches air() standard shader with livery tint and uNight emissives', (t) => {
  const prevLevel = drawing.level;
  t.after(() => { drawing.level = prevLevel; });
  drawing.level = 'full';

  for (const kind of ['bus', 'truck'] as const) {
    const mat = heavyMaterial(kind);
    assert.equal(mat.vertexColors, true);
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, THREE.IUniform> };
    mat.onBeforeCompile(shader as never, {} as THREE.WebGLRenderer);

    assert.match(shader.vertexShader, /attribute float aPart/);
    assert.match(shader.vertexShader, /instanceColor/);
    assert.match(shader.fragmentShader, /vLivery/);
    assert.match(shader.fragmentShader, /uNight/);
    assert.match(shader.fragmentShader, /totalEmissiveRadiance/);
    assert.ok('uNight' in shader.uniforms, `${kind} shader must receive shared U.uNight uniform`);
    mat.dispose();
  }
});

test('C-05b: HeavyFleet is strictly gated behind next() && !light() and uses 2 draw calls', (t) => {
  const prevLevel = drawing.level;
  t.after(() => {
    drawing.level = prevLevel;
    Reflect.deleteProperty(globalThis, 'location');
  });

  for (const level of LEVELS) {
    for (const search of ['', '?look=old', '?look=next']) {
      drawing.level = level;
      Object.assign(globalThis, { location: { search } });
      const want = search === '?look=next' && level !== 'light';
      assert.equal(heavyEnabled(), want);

      const fleet = new HeavyFleet(32);
      assert.equal(fleet.enabled, want);
      assert.equal(fleet.meshes.length, want ? 2 : 0);
      assert.equal(fleet.group.children.length, want ? 2 : 0);

      // When disabled, add() must always return false so Fleet handles everything
      if (!want) {
        const busLook = findLook('bus', 1)[0];
        const m = new THREE.Matrix4().setPosition(0, 0, -20);
        fleet.start(0, 0);
        assert.equal(fleet.add(m.elements, 0, busLook, 8), false);
        fleet.finish();
        assert.equal(fleet.shown, 0);
      }
      fleet.dispose();
    }
  }
});

test('C-05b: HeavyFleet lifecycle, maxEach cap, regional liveries, and frustum culling', (t) => {
  const prevLevel = drawing.level;
  t.after(() => {
    drawing.level = prevLevel;
    Reflect.deleteProperty(globalThis, 'location');
    lookFrom();
  });

  drawing.level = 'full';
  Object.assign(globalThis, { location: { search: '?look=next' } });
  lookFrom();

  const fleet = new HeavyFleet(32, 'empire');
  const busLooks = findLook('bus', 40);
  const truckLooks = findLook('truck', 40);
  const carLooks = findLook(null, 10);

  // Regular cars are passed through (return false), heavy vehicles are claimed (return true) and capped at 32 each
  fleet.start(0, 0);
  const mat = new THREE.Matrix4();
  for (let i = 0; i < carLooks.length; i++) {
    mat.makeTranslation(i * 5, 0, -30);
    assert.equal(fleet.add(mat.elements, 0, carLooks[i], 10), false);
  }
  for (let i = 0; i < busLooks.length; i++) {
    mat.makeTranslation(i * 4, 0, -40);
    assert.equal(fleet.add(mat.elements, 0, busLooks[i], 8), true);
  }
  for (let i = 0; i < truckLooks.length; i++) {
    mat.makeTranslation(i * 4, 0, -55);
    assert.equal(fleet.add(mat.elements, 0, truckLooks[i], 9), true);
  }
  fleet.finish();

  assert.equal(fleet.busCount, 32, 'bus instances must cap at maxEach=32');
  assert.equal(fleet.truckCount, 32, 'truck instances must cap at maxEach=32');
  assert.equal(fleet.shown, 64);
  for (const m of fleet.meshes) assert.equal(m.visible, true);

  // Frustum culling: look north (-Z); vehicles behind (+Z -> y = -40) must be culled
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 200);
  cam.position.set(0, 2, 0);
  cam.lookAt(0, 2, -20);
  cam.updateMatrixWorld();
  lookFrom(cam);

  fleet.start(0, 0);
  const spots: [number, number, number][] = [
    [0, 40, busLooks[0]],     // in front
    [0, -40, busLooks[1]],    // behind camera -> culled
    [15, 50, truckLooks[0]],  // in front
    [-10, -45, truckLooks[1]], // behind camera -> culled
  ];
  for (const [x, y, look] of spots) {
    mat.makeTranslation(x, 0, -y);
    assert.equal(fleet.add(mat.elements, 0, look, 7), true);
  }
  fleet.finish();
  assert.equal(fleet.busCount, 1);
  assert.equal(fleet.truckCount, 1);
  assert.equal(fleet.shown, 2);

  // Empty frame hides both meshes
  fleet.start(0, 0);
  fleet.finish();
  assert.equal(fleet.shown, 0);
  for (const m of fleet.meshes) assert.equal(m.visible, false);

  // Distinct regional bus liveries
  const empireHex = heavyLivery('bus', busLooks[0], 'empire');
  const flamingoHex = heavyLivery('bus', busLooks[0], 'flamingo');
  const foghornHex = heavyLivery('bus', busLooks[0], 'foghorn');
  assert.notEqual(empireHex, flamingoHex);
  assert.notEqual(empireHex, foghornHex);
  assert.notEqual(flamingoHex, foghornHex);

  // Dispose is clean and idempotent
  fleet.dispose();
  assert.equal(fleet.meshes.length, 0);
  assert.equal(fleet.group.children.length, 0);
  fleet.dispose();
});
