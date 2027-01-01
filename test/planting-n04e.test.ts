// Unit tests for N-04e: climate-specific planting palettes, species distribution, and boulevard avenue trees.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLIMATE_PLANTINGS,
  boulevardTreeGeometry,
  climateForPlace,
} from '../src/render/real/land-trees.ts';
import type { ClimateId } from '../src/render/real/land-trees.ts';
import { rng } from '../src/sim/traffic.ts';

test('N-04e: all four game places resolve to distinct climates with accurate warm/boulevard settings', () => {
  const foghorn = climateForPlace('foghorn', 'bay');
  const flamingo = climateForPlace('flamingo', 'tropic');
  const leaks = climateForPlace('great-leaks', 'bay');
  const empire = climateForPlace('empire-harbor', 'bay');

  const ids = new Set<ClimateId>([foghorn.id, flamingo.id, leaks.id, empire.id]);
  assert.equal(ids.size, 4, 'all four places must map to four distinct climates');

  assert.equal(foghorn.id, 'pacific');
  assert.equal(flamingo.id, 'tropical');
  assert.equal(leaks.id, 'freshwater');
  assert.equal(empire.id, 'estuary');

  // Only tropical/Flamingo should be warm and use palm boulevard trees.
  assert.equal(flamingo.warm, true);
  assert.equal(flamingo.boulevardKind, 'palm');

  for (const cool of [foghorn, leaks, empire]) {
    assert.equal(cool.warm, false, `${cool.id} must not be marked warm`);
    assert.notEqual(cool.boulevardKind, 'palm', `${cool.id} must never plant palm boulevard trees`);
  }
  assert.equal(empire.boulevardKind, 'broadleaf', 'Empire Harbor avenues must use broadleaf trees');
  assert.equal(foghorn.boulevardKind, 'cypress', 'Foghorn Bay avenues must use coastal cypress');
  assert.equal(leaks.boulevardKind, 'maple', 'Great Leaks avenues must use lakeside maples');

  // Fallback behavior when placeId is omitted or unknown.
  assert.equal(climateForPlace(undefined, 'tropic').id, 'tropical');
  assert.equal(climateForPlace(undefined, 'bay').id, 'pacific');
  assert.equal(climateForPlace(undefined, undefined).id, 'pacific');
  assert.equal(climateForPlace('unknown-atoll', 'tropic').id, 'tropical');
  assert.equal(climateForPlace('unknown-fjord', 'bay').id, 'pacific');
});

test('N-04e: every climate defines valid 4-species size/HSL tuples and undergrowth tints', () => {
  for (const c of Object.values(CLIMATE_PLANTINGS)) {
    assert.equal(c.sizes.length, 4, `${c.id} must define 4 species`);
    for (const [sp, spec] of c.sizes.entries()) {
      assert.equal(spec.length, 6, `${c.id} species ${sp} must have 6 numeric fields`);
      const [h0, h1, wide, hue, sat, lit] = spec;
      assert.ok(h0 > 0 && h1 > 0 && wide > 0, `${c.id} species ${sp} dimensions must be positive`);
      assert.ok(hue >= 0 && hue <= 1, `${c.id} species ${sp} hue out of range: ${hue}`);
      assert.ok(sat >= 0 && sat <= 1, `${c.id} species ${sp} saturation out of range: ${sat}`);
      assert.ok(lit > 0 && lit < 0.5, `${c.id} species ${sp} lightness out of foliage range: ${lit}`);
    }

    assert.equal(c.boulevardTint.length, 3);
    for (const ch of c.boulevardTint) assert.ok(Number.isFinite(ch) && ch > 0 && ch < 1);

    for (const key of ['fernA', 'fernB', 'bushA', 'bushB'] as const) {
      const rgb = c.undergrowthTint[key];
      assert.equal(rgb.length, 3, `${c.id}.undergrowthTint.${key} must be RGB`);
      for (const ch of rgb) assert.ok(Number.isFinite(ch) && ch > 0 && ch < 1);
    }
  }

  // Freshwater lakeside maples should carry warm early-autumn amber/russet hue (red-orange-gold < 0.16).
  assert.ok(
    CLIMATE_PLANTINGS.freshwater.sizes[2][3] < 0.16,
    'Great Leaks broadleaf maples should carry an early-autumn warm hue',
  );
  // Great Leaks boulevard tint should skew warm (red > green) for autumn-touched maples.
  const [mr, mg] = CLIMATE_PLANTINGS.freshwater.boulevardTint;
  assert.ok(mr > mg, 'Great Leaks boulevard maple tint should be warmer in red than green');
});

test('N-04e: pickSpecies returns valid 0..3 indices across all cover codes and produces climate diversity', () => {
  const covers = [0, 1, 2, 3, 4, 5, 6];
  const heights = [0.5, 1.2, 5, 15, 35, 80];
  const noises = [-1.8, -0.7, -0.1, 0.3, 0.8, 1.5];

  for (const c of Object.values(CLIMATE_PLANTINGS)) {
    const R = rng(42);
    const seen = new Set<number>();
    for (const cover of covers) {
      for (const h of heights) {
        for (const n of noises) {
          const sp = c.pickSpecies(cover, h, n, R);
          assert.ok(
            sp === 0 || sp === 1 || sp === 2 || sp === 3,
            `${c.id}.pickSpecies(${cover}, ${h}, ${n}) returned invalid species ${String(sp)}`,
          );
          seen.add(sp);
        }
      }
    }
    assert.equal(seen.size, 4, `${c.id} should populate all 4 species across varied terrain`);
  }

  // Ecological spot-checks:
  // Empire Harbor urban streets (cover=1) favor broadleaf/oak (2 or 0), never pines/redwoods.
  const rEmp = rng(7);
  for (let i = 0; i < 60; i++) {
    const sp = CLIMATE_PLANTINGS.estuary.pickSpecies(1, 10, (i % 5) - 2, rEmp);
    assert.ok(sp === 0 || sp === 2, `Empire Harbor urban street picked non-broadleaf species ${sp}`);
  }
  // Flamingo low tidal forest (cover=2, height=0.8) picks mangroves (3).
  const rTrop = rng(9);
  assert.equal(CLIMATE_PLANTINGS.tropical.pickSpecies(2, 0.8, 0, rTrop), 3);
});

test('N-04e: boulevardTreeGeometry builds valid leafyMaterial-compatible geometry for every climate and LOD', () => {
  for (const c of Object.values(CLIMATE_PLANTINGS)) {
    for (const low of [false, true]) {
      const g = boulevardTreeGeometry(c, low);
      const pos = g.attributes.position;
      const norm = g.attributes.normal;
      const uv = g.attributes.uv;
      const aL = g.attributes.aL;

      assert.ok(pos && pos.count >= 30 && pos.count % 3 === 0, `${c.id} low=${low} needs valid triangle positions`);
      assert.ok(norm && norm.count === pos.count, `${c.id} low=${low} needs matching normals`);
      assert.ok(uv && uv.count === pos.count, `${c.id} low=${low} needs matching UVs`);
      assert.ok(aL && aL.count === pos.count && aL.itemSize === 4, `${c.id} low=${low} needs vec4 aL for leafyMaterial`);

      let maxY = -Infinity;
      let leafVerts = 0;
      let barkVerts = 0;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), 'non-finite vertex position');
        if (y > maxY) maxY = y;
        if (aL.getX(i) > 0.5) leafVerts++;
        else barkVerts++;
      }
      assert.ok(maxY > 0.78 && maxY < 1.12, `${c.id} low=${low} unit height out of bounds: ${maxY}`);
      assert.ok(leafVerts > 0 && barkVerts > 0, `${c.id} low=${low} must contain both trunk bark and foliage cards`);
      assert.ok(
        g.boundingSphere && Number.isFinite(g.boundingSphere.radius) && g.boundingSphere.radius > 0.3,
        `${c.id} low=${low} must compute a valid bounding sphere`,
      );
      g.dispose();
    }
  }

  // Verify Empire Harbor broadleaf geometry uses leaf cards (not palm frond UVs u>=0.5 && v>=0.5).
  const emp = boulevardTreeGeometry(CLIMATE_PLANTINGS.estuary, false);
  const uv = emp.attributes.uv;
  const aL = emp.attributes.aL;
  let frondCards = 0;
  for (let i = 0; i < uv.count; i++) {
    if (aL.getX(i) > 0.5 && uv.getX(i) > 0.51 && uv.getY(i) > 0.51) frondCards++;
  }
  assert.equal(frondCards, 0, 'Empire Harbor avenue trees must not use palm frond cards');
  emp.dispose();
});
