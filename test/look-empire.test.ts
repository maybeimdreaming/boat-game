// Empire Harbor's Midtown street props (C-04a): traffic signal mast arms, glowing vertical blade signs,
// green cast-iron subway entrance kiosks, and sidewalk planters, bollards & steam-vent pipes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { EMPIRE_PLACE, EMPIRE_REACH, EmpireStreets, hasEmpireStreets } from '../src/render/real/look-empire.ts';
import { SQUARE } from '../src/render/real/square.ts';
import { City, unpackStreets } from '../src/sim/city.ts';
import { loadWorld } from './load.ts';

const open = (f: string) =>
  new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`../public/data/empire-harbor-${f}.bin`, import.meta.url))));
const world = loadWorld('empire-harbor');
const city = new City(world, unpackStreets(open('streets')), unpackCity(open('city')));

const g = globalThis as { location?: unknown };
function withEnv<T>(search: string, level: Level, fn: () => T): T {
  const prevLoc = g.location;
  const prevLevel = drawing.level;
  g.location = { search };
  drawing.level = level;
  try {
    return fn();
  } finally {
    g.location = prevLoc;
    drawing.level = prevLevel;
  }
}

test('EmpireStreets activates only on empire-harbor with ?look=next and not on Light', () => {
  assert.equal(withEnv('?look=next', 'full', () => hasEmpireStreets(EMPIRE_PLACE)), true);
  assert.equal(withEnv('?look=next', 'balanced', () => hasEmpireStreets(EMPIRE_PLACE)), true);
  assert.equal(withEnv('?look=next', 'light', () => hasEmpireStreets(EMPIRE_PLACE)), false);
  assert.equal(withEnv('', 'full', () => hasEmpireStreets(EMPIRE_PLACE)), false);
  assert.equal(withEnv('?look=old', 'full', () => hasEmpireStreets(EMPIRE_PLACE)), false);
  assert.equal(withEnv('?look=next', 'full', () => hasEmpireStreets('flamingo')), false);

  const off = withEnv('', 'full', () => new EmpireStreets(world, city, false));
  assert.equal(off.active, false);
  assert.equal(off.group.children.length, 0);
  off.update(2085, 3110);
  assert.equal(off.triangles(), 0);
  off.dispose();

  const onLight = withEnv('?look=next', 'light', () => new EmpireStreets(world, city, true));
  assert.equal(onLight.active, false);
  assert.equal(onLight.group.children.length, 0);
  onLight.dispose();
});

test('EmpireStreets places 4 batched InstancedMeshes cleanly across Midtown avenues without blocking traffic', () => {
  withEnv('?look=next', 'full', () => {
    const es = new EmpireStreets(world, city, false);
    assert.equal(es.active, true);
    assert.equal(es.reach, EMPIRE_REACH.full);
    assert.equal(es.group.children.length, 4);
    for (const child of es.group.children) {
      assert.ok(child instanceof THREE.InstancedMesh, 'each batched prop layer must be an InstancedMesh');
    }

    // Check both the night-street Midtown avenue camera and the Midtown showpiece square
    for (const [label, cx, cy] of [
      ['night-street avenue', 2085, 3110],
      ['Midtown square', SQUARE.x, SQUARE.y],
    ] as const) {
      es.update(cx, cy, true);
      const { signals, blades, subways, sidewalk } = es.counts;
      assert.ok(signals >= 8, `${label}: expected >= 8 traffic signals, got ${signals}`);
      assert.ok(blades >= 20, `${label}: expected >= 20 neon blade signs, got ${blades}`);
      assert.ok(subways >= 2, `${label}: expected >= 2 subway kiosks, got ${subways}`);
      assert.ok(sidewalk >= 15, `${label}: expected >= 15 sidewalk planters/bollards/pipes, got ${sidewalk}`);

      const tris = es.triangles();
      assert.ok(tris > 0 && tris <= 14_000, `${label}: visible tris ${tris} must be <= 14,000`);

      // Verify every single placed instance is finite, within cull reach, and off traffic lanes
      const [sigMesh, bladeMesh, subMesh, sideMesh] = es.group.children as THREE.InstancedMesh[];

      for (const [name, mesh] of [['signal', sigMesh], ['subway', subMesh], ['sidewalk', sideMesh]] as const) {
        const arr = mesh.instanceMatrix.array as Float32Array;
        for (let i = 0; i < mesh.count; i++) {
          const o = i * 16;
          const px = arr[o + 12], pz = arr[o + 13], py = -arr[o + 14];
          assert.ok(Number.isFinite(px + py + pz), `${name} #${i} has non-finite position`);
          assert.ok(Math.hypot(px - cx, py - cy) <= es.reach + 0.01, `${name} #${i} outside reach`);
          assert.ok(world.height(px, py) > 0.8, `${name} #${i} must stand on dry land`);
          const edge = city.kerbs.edge(px, py);
          assert.ok(edge >= 0.35, `${name} #${i} at (${px.toFixed(1)}, ${py.toFixed(1)}) encroaches on road (edge=${edge.toFixed(2)})`);
          assert.ok(!city.housed(px, py, 0.25), `${name} #${i} clips inside a building`);
        }
      }

      // Blade signs must hang elevated over sidewalks (never obstructing pedestrians or traffic lanes)
      const bArr = bladeMesh.instanceMatrix.array as Float32Array;
      for (let i = 0; i < bladeMesh.count; i++) {
        const o = i * 16;
        const wx = bArr[o + 12], wy = -bArr[o + 14], wz = bArr[o + 13];
        // Local +z column is (m[8], m[9], m[10]) => sim dir (m[8], -m[10])
        const ox = bArr[o + 8], oy = -bArr[o + 10];
        const tipX = wx + ox * 1.32, tipY = wy + oy * 1.32;
        const gnd = world.height(tipX, tipY);
        assert.ok(wz - gnd >= 4.0 && wz - gnd <= 11.5, `blade #${i} height above ground ${(wz - gnd).toFixed(2)} m`);
        assert.ok(city.kerbs.edge(tipX, tipY) >= 0.10, `blade #${i} overhangs traffic lane`);
      }

      console.log(`# ${label} (full): signals=${signals}, blades=${blades}, subways=${subways}, sidewalk=${sidewalk}, tris=${tris}`);
    }

    // Moving far out over open harbor water culls everything to 0
    es.update(0, 0, true);
    assert.deepEqual(es.counts, { signals: 0, blades: 0, subways: 0, sidewalk: 0 });
    assert.equal(es.triangles(), 0);

    // Clean disposal
    es.dispose();
    assert.equal(es.group.children.length, 0);
    assert.equal(es.triangles(), 0);
  });
});

test('Balanced mode culls at 260 m, stays lean, and all 4 materials compile cleanly through air()', () => {
  withEnv('?look=next', 'balanced', () => {
    const es = new EmpireStreets(world, city, true);
    assert.equal(es.reach, EMPIRE_REACH.low);
    es.update(2085, 3110, true);
    const tris = es.triangles();
    assert.ok(tris > 0 && tris <= 6_000, `Balanced tris ${tris} should stay <= 6,000`);
    console.log(`# night-street (balanced): ${JSON.stringify(es.counts)}, tris=${tris}`);

    // Compile-hook check: every material goes through air() and patches uNight & emissive cleanly
    for (const child of es.group.children) {
      const m = (child as THREE.InstancedMesh).material as THREE.MeshStandardMaterial;
      const shader = {
        uniforms: {} as Record<string, unknown>,
        vertexShader: THREE.ShaderLib.standard.vertexShader,
        fragmentShader: THREE.ShaderLib.standard.fragmentShader,
      };
      m.onBeforeCompile(shader as never, null as never);
      assert.ok(shader.fragmentShader.includes('air(gl_FragColor.rgb, vWp)'), 'material must apply air() haze');
      assert.ok(shader.fragmentShader.includes('uNight'), 'material must respond to uNight');
      assert.ok(shader.uniforms.uNight, 'uNight uniform must be bound');
    }

    es.dispose();
  });
});
