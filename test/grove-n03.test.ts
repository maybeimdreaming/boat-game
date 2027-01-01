// Unit tests for N-03a (The redwood grove, mapped/located) and N-03b (The redwood grove, dressed).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { placeInfo } from '../src/places.ts';
import { drawing } from '../src/render/level.ts';
import type { Level } from '../src/render/level.ts';
import { U } from '../src/render/real/atmosphere.ts';
import {
  GROVE_CULL_DIST,
  RedwoodGrove,
  fernRingMaterial,
  mossyMoundMaterial,
  mossyMoundShape,
  nurseLogMaterial,
  nurseLogShape,
  pickRedwoodGroves,
  sunShaftMaterial,
  sunShaftShape,
  sunShaftStrength,
  swordFernClusterShape,
} from '../src/render/real/grove.ts';
import type { GroveStand } from '../src/render/real/grove.ts';
import { unpackCity } from '../src/render/real/land.ts';
import { sunAt } from '../src/sim/sun.ts';
import { rng } from '../src/sim/traffic.ts';
import type { World } from '../src/sim/world.ts';
import { loadWorld } from './load.ts';

/** Builds tree stands for a real map using Land's cell layout so tests exercise real Foghorn Bay stands. */
function buildRealStands(w: World): GroveStand[] {
  const here = placeInfo(w.meta.id);
  const raw = fs.readFileSync(new URL(`../public/data/${here.city}`, import.meta.url));
  const c = unpackCity(new Uint8Array(raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw));
  const CELL = 1000;
  const nx = Math.ceil((2 * w.halfX) / CELL);
  const key = (x: number, y: number) => Math.floor((y + w.halfY) / CELL) * nx + Math.floor((x + w.halfX) / CELL);
  const sx = (2 * w.halfX) / c.cw;
  const sy = (2 * w.halfY) / c.ch;
  const R = rng(5);
  const byCell = new Map<number, number[]>();

  for (let r = 0; r < c.ch; r++) {
    for (let q = 0; q < c.cw; q++) {
      const v = c.cover[r * c.cw + q];
      if (v === 0) continue;
      const want = v === 2 ? 2.4 : v === 6 ? 1.8 : v === 5 ? 0.5 : v === 3 ? 0.22 : v === 1 ? 0.24 : 0;
      for (let t = want; t > 0; t--) {
        if (R() > t) break;
        const x = (q + R()) * sx - w.halfX;
        const y = w.halfY - (r + R()) * sy;
        const z = w.height(x, y);
        if (z < 1.9) continue;
        const k = key(x, y);
        let list = byCell.get(k);
        if (!list) {
          list = [];
          byCell.set(k, list);
        }
        list.push(x, y, z, 14 + R() * 18);
      }
    }
  }

  const dummyGeo = new THREE.BufferGeometry();
  const dummyMat = new THREE.MeshBasicMaterial();
  const stands: GroveStand[] = [];
  for (const [k, pts] of byCell) {
    const n = pts.length / 4;
    const im = new THREE.InstancedMesh(dummyGeo, dummyMat, n);
    const M = im.instanceMatrix.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      const h = pts[i * 4 + 3];
      M[o] = h * 0.95;
      M[o + 5] = h;
      M[o + 10] = h * 0.95;
      M[o + 12] = pts[i * 4];
      M[o + 13] = pts[i * 4 + 2] - 0.3;
      M[o + 14] = -pts[i * 4 + 1];
      M[o + 15] = 1;
    }
    stands.push({
      x: ((k % nx) + 0.5) * CELL - w.halfX,
      y: (Math.floor(k / nx) + 0.5) * CELL - w.halfY,
      r: CELL * 0.72,
      at: im,
    });
  }
  return stands;
}

function disposeStands(stands: GroveStand[]) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  for (const s of stands) {
    geos.add(s.at.geometry);
    mats.add(s.at.material as THREE.Material);
    s.at.dispose();
  }
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}

function withLook<T>(search: string, level: Level, fn: () => T): T {
  const g = globalThis as unknown as Record<string, unknown>;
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

test('N-03a: pickRedwoodGroves locates up to 3 dense coastal stands on Foghorn Bay including the forest view stand', () => {
  const foghorn = loadWorld('foghorn');
  const stands = buildRealStands(foghorn);
  try {
    const groves = pickRedwoodGroves(foghorn, stands);
    assert.ok(groves.length >= 1 && groves.length <= 3, `expected 1..3 groves, got ${groves.length}`);

    // Every grove lies on dry coastal hills with valid radius and strong separation
    for (let i = 0; i < groves.length; i++) {
      const g = groves[i];
      assert.ok(Number.isFinite(g.x) && Number.isFinite(g.y) && Number.isFinite(g.z));
      assert.ok(g.z >= 1.5, `grove ${i} elevation should be dry land, got ${g.z}`);
      assert.ok(g.r >= 60, `grove ${i} radius should cover cathedral stand, got ${g.r}`);
      for (let j = i + 1; j < groves.length; j++) {
        const sep = Math.hypot(g.x - groves[j].x, g.y - groves[j].y);
        assert.ok(sep >= 500, `groves ${i} and ${j} too close: ${sep.toFixed(1)} m`);
      }
    }

    // Grove 0 must match the exact densest stand picked by tools/look/look.mjs (`find: 'forest'`)
    const densest = stands.slice().sort((a, b) => b.at.count - a.at.count)[0];
    const M = densest.at.instanceMatrix.array as Float32Array;
    let hi = 0;
    let refX = 0;
    let refY = 0;
    for (let k = 0; k < densest.at.count; k += 29) {
      const cx = M[k * 16 + 12] + 5;
      const cy = -M[k * 16 + 14];
      let n = 0;
      let close = 0;
      for (let i = 0; i < densest.at.count; i++) {
        const d = Math.hypot(M[i * 16 + 12] - cx, -M[i * 16 + 14] - cy);
        if (d < 60) n++;
        if (d < 3.5) close++;
      }
      if (n > hi && !close) {
        hi = n;
        refX = cx;
        refY = cy;
      }
    }
    assert.ok(
      Math.hypot(groves[0].x - refX, groves[0].y - refY) < 1e-3,
      `primary grove (${groves[0].x.toFixed(1)}, ${groves[0].y.toFixed(1)}) must match forest reference spot (${refX.toFixed(1)}, ${refY.toFixed(1)})`,
    );

    // Non-Foghorn maps (e.g., flamingo) always return []
    const flamingo = loadWorld('flamingo');
    assert.deepEqual(pickRedwoodGroves(flamingo, stands), []);
    assert.deepEqual(pickRedwoodGroves(foghorn, []), []);
  } finally {
    disposeStands(stands);
  }
});

test('N-03b: RedwoodGrove dresses Foghorn Bay groves, culls at 240 m, aligns sun shafts, and disposes cleanly', () => {
  const foghorn = loadWorld('foghorn');
  const stands = buildRealStands(foghorn);
  const prevSun = U.uSun.value.clone();
  try {
    withLook('?look=next', 'full', () => {
      const grove = new RedwoodGrove(foghorn, stands);
      assert.ok(grove.spots.length >= 1 && grove.spots.length <= 3);
      assert.equal(grove.group.children.length, grove.spots.length);

      // Each grove has 4 InstancedMeshes: nurse logs, sword-fern rings, mossy mounds, sun shafts
      const primaryCluster = grove.group.children[0] as THREE.Group;
      assert.equal(primaryCluster.visible, false, 'culled by default until update() sees camera within 240 m');
      assert.equal(primaryCluster.children.length, 4, 'expected 4 instanced layers per grove');

      const [logs, ferns, mounds, shafts] = primaryCluster.children as THREE.InstancedMesh[];
      assert.ok(logs.count >= 10 && logs.count <= 18, `expected ~18 nurse logs, got ${logs.count}`);
      assert.ok(ferns.count >= 50 && ferns.count <= 74, `expected ~70+ fern rings, got ${ferns.count}`);
      assert.ok(mounds.count >= 16 && mounds.count <= 26, `expected ~24+ mossy mounds, got ${mounds.count}`);
      assert.equal(shafts.count, 14, `expected 14 volumetric sun shafts on full, got ${shafts.count}`);

      // Verify volumetric sun-shaft material & render state
      assert.equal(shafts.renderOrder, 55);
      const sm = shafts.material as THREE.ShaderMaterial;
      assert.equal(sm.blending, THREE.AdditiveBlending);
      assert.equal(sm.depthWrite, false);
      assert.equal(sm.transparent, true);
      assert.ok(sm.uniforms.uSun && sm.uniforms.uSunC && sm.uniforms.uNight && sm.uniforms.uMurk);

      // Every placed log rests solidly on dry land within the grove
      const lM = logs.instanceMatrix.array as Float32Array;
      for (let i = 0; i < logs.count; i++) {
        const lx = lM[i * 16 + 12];
        const ly = -lM[i * 16 + 14];
        const lz = lM[i * 16 + 13];
        const ground = foghorn.height(lx, ly);
        assert.ok(ground >= 1.8, `log ${i} must rest on dry land, got z=${ground}`);
        assert.ok(Math.abs(lz - ground) < 1.2, `log ${i} height ${lz} should sit near ground ${ground}`);
      }

      // Distance culling: visible inside 240 m, hidden out on the water (> 240 m)
      const spot0 = grove.spots[0];
      grove.update(spot0.x + GROVE_CULL_DIST + 40, spot0.y);
      assert.equal(primaryCluster.visible, false, 'culled outside 240 m');

      const dirRef = grove.shaftDir.value;
      const [e8, u8, n8] = sunAt(8);
      U.uSun.value.set(e8, u8, -n8).normalize();
      grove.update(spot0.x + 15, spot0.y - 10);
      assert.equal(primaryCluster.visible, true, 'visible inside 240 m');
      if (grove.group.children.length > 1) {
        assert.equal(grove.group.children[1].visible, false, 'distant grove stays culled');
      }
      assert.equal(grove.shaftDir.value, dirRef, 'update() reuses shaftDir Vector3 (zero allocations)');
      assert.ok(
        grove.shaftDir.value.dot(U.uSun.value) > 0.99,
        'sun shaft axis aligns with U.uSun direction',
      );

      // Re-cull when moving away
      grove.update(spot0.x + GROVE_CULL_DIST + 10, spot0.y);
      assert.equal(primaryCluster.visible, false);

      grove.dispose();
      assert.equal(grove.group.children.length, 0);
    });
  } finally {
    U.uSun.value.copy(prevSun);
    disposeStands(stands);
  }
});

test('N-03b: RedwoodGrove stays empty on non-Foghorn maps, on Light level, and without ?look=next', () => {
  const foghorn = loadWorld('foghorn');
  const flamingo = loadWorld('flamingo');
  const stands = buildRealStands(foghorn);
  try {
    withLook('?look=next', 'full', () => {
      const g = new RedwoodGrove(flamingo, stands);
      assert.equal(g.spots.length, 0);
      assert.equal(g.group.children.length, 0);
      g.update(0, 0);
      g.dispose();
    });

    withLook('', 'full', () => {
      const g = new RedwoodGrove(foghorn, stands);
      assert.equal(g.spots.length, 0);
      assert.equal(g.group.children.length, 0);
      g.dispose();
    });

    withLook('?look=next', 'light', () => {
      const g = new RedwoodGrove(foghorn, stands);
      assert.equal(g.spots.length, 0);
      assert.equal(g.group.children.length, 0);
      g.dispose();
    });
  } finally {
    disposeStands(stands);
  }
});

test('N-03b: sunShaftStrength peaks during golden low sun (including hour = 8) and vanishes at noon and night', () => {
  const morning8 = sunAt(8)[1];
  const early7 = sunAt(7)[1];
  const noon = sunAt(12.2)[1];
  const midnight = sunAt(0)[1];

  assert.ok(sunShaftStrength(morning8, 0, 0) > 0.85, `hour=8 sunY=${morning8.toFixed(3)} should have strong shafts`);
  assert.ok(sunShaftStrength(early7, 0, 0) > 0.95, `hour=7 sunY=${early7.toFixed(3)} should have full shafts`);
  assert.equal(sunShaftStrength(noon, 0, 0), 0, 'shafts vanish at noon');
  assert.equal(sunShaftStrength(midnight, 1, 0), 0, 'shafts vanish at night');
  assert.ok(sunShaftStrength(morning8, 0, 1) < sunShaftStrength(morning8, 0, 0) * 0.3, 'heavy murk dims shafts');
});

test('N-03b: grove geometries and materials build cleanly with vertex colors and dispose without errors', () => {
  const geos = [nurseLogShape(), swordFernClusterShape(), mossyMoundShape(), sunShaftShape()];
  for (const g of geos) {
    assert.ok(g.attributes.position.count >= 4);
    assert.ok(g.boundingSphere && Number.isFinite(g.boundingSphere.radius));
  }
  assert.ok(geos[0].attributes.color, 'nurse log carries bark-to-moss vertex colors');
  assert.ok(geos[1].attributes.color, 'sword fern cluster carries woodland-to-tip vertex colors');
  assert.ok(geos[2].attributes.color, 'mossy mound carries stone-to-moss vertex colors');

  const mats = [
    nurseLogMaterial(),
    fernRingMaterial(),
    mossyMoundMaterial(),
    sunShaftMaterial({ value: new THREE.Vector3(0.8, 0.4, 0.2).normalize() }),
  ];
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
});
