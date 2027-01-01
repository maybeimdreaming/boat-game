// Unit tests for N-04d (marsh and reeds: coastal red mangroves, reed & cattail clumps, tidal mudflats).
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  mangroveMaterial,
  mangroveShape,
  marshCells,
  mudMaterial,
  mudPatchShape,
  reedClumpShape,
  reedMaterial,
} from '../src/render/real/marsh.ts';
import { loadWorld } from './load.ts';

function triCount(g: THREE.BufferGeometry): number {
  return (g.index ? g.index.count : g.attributes.position.count) / 3;
}

test('N-04d: mangrove, reed clump, and mud patch geometries have valid vertex colors, finite bounds, and tight tri budgets', () => {
  const mangrove = mangroveShape();
  const reed = reedClumpShape();
  const mud = mudPatchShape();

  const mgTris = triCount(mangrove);
  const rdTris = triCount(reed);
  const mdTris = triCount(mud);

  assert.ok(mgTris >= 160 && mgTris <= 260, `expected ~220 tris for mangrove, got ${mgTris}`);
  assert.ok(rdTris >= 110 && rdTris <= 170, `expected ~140 tris for reed clump, got ${rdTris}`);
  assert.ok(mdTris >= 16 && mdTris <= 36, `expected ~24 tris for mud patch, got ${mdTris}`);

  for (const [name, g] of [
    ['mangrove', mangrove],
    ['reed', reed],
    ['mud', mud],
  ] as const) {
    const pos = g.attributes.position;
    const nor = g.attributes.normal;
    const col = g.attributes.color;
    assert.ok(pos && pos.count > 12, `${name} must have positions`);
    assert.ok(nor && nor.count === pos.count, `${name} must have normals`);
    assert.ok(col && col.count === pos.count, `${name} must have vertex colors`);
    assert.ok(
      g.boundingSphere && Number.isFinite(g.boundingSphere.radius) && g.boundingSphere.radius > 0.2,
      `${name} must have finite bounding sphere`,
    );
    for (let i = 0; i < pos.count; i++) {
      assert.ok(
        Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
        `${name} position ${i} must be finite`,
      );
      assert.ok(
        Number.isFinite(col.getX(i)) && Number.isFinite(col.getY(i)) && Number.isFinite(col.getZ(i)),
        `${name} color ${i} must be finite`,
      );
    }
  }

  // Mangrove must distinguish lower brown tannin roots (r > g) from upper green canopy (g > r)
  const mPos = mangrove.attributes.position;
  const mCol = mangrove.attributes.color;
  let rootVerts = 0;
  let leafVerts = 0;
  for (let i = 0; i < mPos.count; i++) {
    const y = mPos.getY(i);
    const r = mCol.getX(i);
    const g = mCol.getY(i);
    if (y < 0.45 && r > g) rootVerts++;
    if (y > 1.2 && g > r * 1.4) leafVerts++;
  }
  assert.ok(rootVerts > 20, `expected dark brown prop-root vertices near waterline, got ${rootVerts}`);
  assert.ok(leafVerts > 40, `expected glossy deep-green canopy vertices above roots, got ${leafVerts}`);

  // Reed clump must contain both olive/tan reed blades and dark-brown cattail seed heads (r > g * 1.4)
  const rPos = reed.attributes.position;
  const rCol = reed.attributes.color;
  let cattailVerts = 0;
  let bladeVerts = 0;
  for (let i = 0; i < rPos.count; i++) {
    const y = rPos.getY(i);
    const r = rCol.getX(i);
    const g = rCol.getY(i);
    if (y > 0.85 && r > g * 1.5 && r < 0.38) cattailVerts++;
    if (g >= r * 0.85) bladeVerts++;
  }
  assert.ok(cattailVerts > 24, `expected dark-brown cattail seed head vertices, got ${cattailVerts}`);
  assert.ok(bladeVerts > 80, `expected olive-to-tan reed blade vertices, got ${bladeVerts}`);

  mangrove.dispose();
  reed.dispose();
  mud.dispose();
});

test('N-04d: mangrove, reed, and mud materials route through air() with expected roughness and wind sway', () => {
  const mm = mangroveMaterial();
  const rm = reedMaterial();
  const md = mudMaterial();

  assert.equal(mm.vertexColors, true);
  assert.equal(rm.vertexColors, true);
  assert.equal(rm.side, THREE.DoubleSide);
  assert.equal(md.roughness, 0.24);
  assert.match(mm.customProgramCacheKey(), /marsh-mangrove/);
  assert.match(rm.customProgramCacheKey(), /marsh-reed/);
  assert.match(md.customProgramCacheKey(), /marsh-mud/);

  // Verify reedMaterial injects uT wind sway into its vertex shader
  const fakeShader = {
    uniforms: {} as Record<string, THREE.IUniform>,
    vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',
    fragmentShader: '#include <common>\n#include <fog_fragment>',
  };
  rm.onBeforeCompile(fakeShader as never, {} as never);
  assert.ok('uT' in fakeShader.uniforms, 'reedMaterial must bind uT uniform');
  assert.match(fakeShader.vertexShader, /uniform float uT;/);
  assert.match(fakeShader.vertexShader, /sway/);

  mm.dispose();
  rm.dispose();
  md.dispose();
});

test('N-04d: marshCells populates mangroves + mud on flamingo and reeds + mud on foghorn within shoreline bounds and pier clearance', () => {
  const flamingo = loadWorld('flamingo');
  const tropCells = marshCells(flamingo, () => true, 1.0);
  assert.ok(tropCells.length > 0, 'flamingo (tropic) should produce coastal marsh cells');

  let totalMangroves = 0;
  let totalTropMud = 0;
  for (const c of tropCells) {
    const out = c.make();
    assert.equal(out.mangroves.length % 16, 0);
    assert.equal(out.reeds.length, 0, 'tropical map should not emit temperate reeds');
    assert.equal(out.mud.length % 16, 0);

    const nm = out.mangroves.length / 16;
    const nd = out.mud.length / 16;
    assert.ok(nm <= 45, `mangrove cap <= 45 per cell violated: ${nm}`);
    assert.ok(nd <= 45, `mud cap <= 45 per cell violated: ${nd}`);
    totalMangroves += nm;
    totalTropMud += nd;

    for (const arr of [out.mangroves, out.mud]) {
      for (let i = 0; i < arr.length; i += 16) {
        const x = arr[i + 12];
        const yUp = arr[i + 13];
        const yWorld = -arr[i + 14];
        assert.ok(yUp >= -0.18 && yUp <= 0.55, `flamingo marsh elevation ${yUp} out of [-0.18, 0.55]`);
        assert.ok(
          flamingo.structDist(x, yWorld, 24) >= 18,
          `flamingo marsh instance too close to pier/structure: ${flamingo.structDist(x, yWorld, 24)}`,
        );
        assert.ok(
          flamingo.shelter(x, yWorld) < 0.55,
          `flamingo marsh instance not sheltered: ${flamingo.shelter(x, yWorld)}`,
        );
      }
    }
  }
  assert.ok(totalMangroves > 0, 'expected red mangroves along sheltered flamingo shores');
  assert.ok(totalTropMud > 0, 'expected tidal mudflat patches along sheltered flamingo shores');

  const foghorn = loadWorld('foghorn');
  const tempCells = marshCells(foghorn, () => true, 1.0);
  assert.ok(tempCells.length > 0, 'foghorn should produce coastal marsh cells');

  let totalReeds = 0;
  let totalTempMud = 0;
  for (const c of tempCells) {
    const out = c.make();
    assert.equal(out.mangroves.length, 0, 'temperate map should not emit tropical mangroves');
    assert.equal(out.reeds.length % 16, 0);
    assert.equal(out.mud.length % 16, 0);

    const nr = out.reeds.length / 16;
    const nd = out.mud.length / 16;
    assert.ok(nr <= 45, `reed cap <= 45 per cell violated: ${nr}`);
    assert.ok(nd <= 45, `mud cap <= 45 per cell violated: ${nd}`);
    totalReeds += nr;
    totalTempMud += nd;

    for (const arr of [out.reeds, out.mud]) {
      for (let i = 0; i < arr.length; i += 16) {
        const x = arr[i + 12];
        const yUp = arr[i + 13];
        const yWorld = -arr[i + 14];
        assert.ok(yUp >= -0.18 && yUp <= 0.55, `foghorn marsh elevation ${yUp} out of [-0.18, 0.55]`);
        assert.ok(
          foghorn.structDist(x, yWorld, 24) >= 18,
          `foghorn marsh instance too close to pier/structure: ${foghorn.structDist(x, yWorld, 24)}`,
        );
        assert.ok(
          foghorn.shelter(x, yWorld) < 0.55,
          `foghorn marsh instance not sheltered: ${foghorn.shelter(x, yWorld)}`,
        );
      }
    }
  }
  assert.ok(totalReeds > 0, 'expected reed & cattail clumps along sheltered foghorn coves');
  assert.ok(totalTempMud > 0, 'expected tidal mudflat patches along sheltered foghorn coves');
});
