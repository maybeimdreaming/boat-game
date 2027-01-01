// Unit tests for AAA shader upgrades: night skyscraper facades (facade-next.ts) and
// lush sun-dappled redwood forest floor (forest-floor.ts), plus exact injection anchor checks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  FACADE_NEXT_EMISSIVE_GLSL,
  FACADE_NEXT_WINDOW_GLSL,
  windowPanePattern,
} from '../src/render/real/facade-next.ts';
import { FOREST_FLOOR_GLSL, forestDapple } from '../src/render/real/forest-floor.ts';

const readSrc = (rel: string): string =>
  fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('facade-next: windowPanePattern produces mullions, Venetian blinds, vertical falloff, and varied architectural tones', () => {
  // Check bounded outputs across a grid of coordinates and seeds
  const paletteTints = new Set<string>();
  let sawMullionDip = false;
  let sawBlindBand = false;
  let sawVerticalDrop = false;

  for (let seed = 1; seed <= 40; seed++) {
    const centerHigh = windowPanePattern(0.32, 0.85, seed);
    const centerLow = windowPanePattern(0.32, 0.12, seed);
    const midMullion = windowPanePattern(0.5, 0.45, seed);
    const transom = windowPanePattern(0.32, 0.68, seed);

    for (const sample of [centerHigh, centerLow, midMullion, transom]) {
      assert.ok(sample.mullion >= 0 && sample.mullion <= 1);
      assert.ok(sample.blind >= 0 && sample.blind <= 1);
      assert.ok(sample.verticalFalloff >= 0 && sample.verticalFalloff <= 1);
      assert.ok(sample.intensity >= 0 && sample.intensity <= 1);
      for (const ch of sample.tint) {
        assert.ok(Number.isFinite(ch) && ch >= 0 && ch <= 1);
      }
      // Never pure stark flat white #FFF across the room palette
      assert.ok(
        !(sample.tint[0] > 0.99 && sample.tint[1] > 0.99 && sample.tint[2] > 0.99),
        `seed ${seed} produced flat pure white tint`,
      );
    }

    if (midMullion.mullion < 0.5 || transom.mullion < 0.5) sawMullionDip = true;
    if (centerHigh.blind < 0.7) sawBlindBand = true;
    if (centerHigh.verticalFalloff > centerLow.verticalFalloff + 0.12) sawVerticalDrop = true;

    paletteTints.add(centerLow.tint.map((c) => Math.round(c * 10)).join(','));
  }

  assert.ok(sawMullionDip, 'expected dark mullion/transom bar subdivisions inside window panes');
  assert.ok(sawBlindBand, 'expected Venetian blind horizontal band attenuation on upper panes');
  assert.ok(sawVerticalDrop, 'expected ceiling-to-sill vertical light falloff inside rooms');
  assert.ok(paletteTints.size >= 4, `expected diverse architectural color palette, got ${paletteTints.size}`);

  // Deterministic for identical inputs
  assert.deepEqual(windowPanePattern(0.37, 0.61, 13), windowPanePattern(0.37, 0.61, 13));
});

test('facade-next: GLSL snippets match exact facade.ts anchor lines, use valid scoped vars, and add zero samplers', () => {
  const facadeSrc = readSrc('src/render/real/facade.ts');

  const windowAnchor =
    'float tone = h1(c * 1.7 + floor(id * 770.0)); glow = mix(mix(vec3(1.0, 0.50, 0.17), vec3(1.0, 0.72, 0.42), tone), mix(vec3(1.0, 0.76, 0.46), vec3(0.80, 0.91, 1.0), step(0.72, k.z)), tall * 0.85) * (0.30 + 0.95 * tone) * (1.0 - 0.45 * abs(f.x - 0.5) * near);';
  const emissiveAnchor =
    'if (tall > 0.9 && roof < 0.5) totalEmissiveRadiance += smoothstep(3.5, 0.0, abs(H - vB.y - 3.0)) * uNight * step(0.80, fract(id * 41.0)) * mix(vec3(0.55, 0.75, 1.0), vec3(1.0, 0.72, 0.42), step(0.5, fract(id * 83.0))) * 1.2;';

  assert.equal(facadeSrc.split(windowAnchor).length - 1, 1, 'facade.ts must contain exact window anchor once');
  assert.equal(facadeSrc.split(emissiveAnchor).length - 1, 1, 'facade.ts must contain exact emissive anchor once');

  // Verify zero extra sampler declarations in both snippets
  assert.doesNotMatch(FACADE_NEXT_WINDOW_GLSL, /\buniform\s+sampler/);
  assert.doesNotMatch(FACADE_NEXT_EMISSIVE_GLSL, /\buniform\s+sampler/);

  // Verify key visual features are present in GLSL
  assert.match(FACADE_NEXT_WINDOW_GLSL, /fnMullion/);
  assert.match(FACADE_NEXT_WINDOW_GLSL, /fnBlind/);
  assert.match(FACADE_NEXT_WINDOW_GLSL, /fnTallLobby/);
  assert.match(FACADE_NEXT_EMISSIVE_GLSL, /exp\(-vB\.y \* 0\.045\)/);
  assert.match(FACADE_NEXT_EMISSIVE_GLSL, /totalEmissiveRadiance\s*\+=/);

const stripGlslComments = (src: string): string =>
  src.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

  // Verify emissive snippet code (excluding comments) never references variables scoped only to color_fragment's else block
  const emissiveCode = stripGlslComments(FACADE_NEXT_EMISSIVE_GLSL);
  for (const outOfScope of ['\\bf\\.[xy]', '\\bc\\.[xy]', '\\bfw\\b', '\\blo\\b', '\\bhi\\b', '\\bwall\\b', '\\bpiers\\b', '\\broomLight\\b']) {
    assert.doesNotMatch(
      emissiveCode,
      new RegExp(outOfScope),
      `FACADE_NEXT_EMISSIVE_GLSL must not reference out-of-scope variable ${outOfScope}`,
    );
  }
  // Verify window snippet code does not depend on low=false-only roomLight
  assert.doesNotMatch(stripGlslComments(FACADE_NEXT_WINDOW_GLSL), /\broomLight\b/);

  // Balanced braces in both snippets
  for (const [name, src] of [
    ['FACADE_NEXT_WINDOW_GLSL', FACADE_NEXT_WINDOW_GLSL],
    ['FACADE_NEXT_EMISSIVE_GLSL', FACADE_NEXT_EMISSIVE_GLSL],
  ] as const) {
    const opens = (src.match(/\{/g) ?? []).length;
    const closes = (src.match(/\}/g) ?? []).length;
    assert.equal(opens, closes, `${name} must have balanced braces`);
  }
});

test('forest-floor: forestDapple returns 0 at night and creates sunlit pools vs cool shade by day', () => {
  // Zero sun dapple at night or below horizon
  for (const alt of [-0.4, -0.05, 0, 0.03]) {
    assert.equal(forestDapple(12, 34, alt), 0, `expected 0 dapple at sunAlt=${alt}`);
  }

  // Sample a 20x20 grid at afternoon sun altitude: should contain both sunlit pools and shaded patches
  let minVal = 1;
  let maxVal = 0;
  let sunlitCount = 0;
  let shadedCount = 0;
  for (let gx = 0; gx < 20; gx++) {
    for (let gy = 0; gy < 20; gy++) {
      const d = forestDapple(gx * 3.1, gy * 3.1, 0.42);
      assert.ok(Number.isFinite(d) && d >= 0 && d <= 1);
      if (d < minVal) minVal = d;
      if (d > maxVal) maxVal = d;
      if (d > 0.6) sunlitCount++;
      if (d < 0.2) shadedCount++;
    }
  }
  assert.ok(maxVal > 0.75, `expected bright sunlit pools, max=${maxVal}`);
  assert.ok(minVal < 0.15, `expected deep canopy shade, min=${minVal}`);
  assert.ok(sunlitCount > 15, `expected substantial sunlit pools, got ${sunlitCount}`);
  assert.ok(shadedCount > 40, `expected substantial forest shade, got ${shadedCount}`);

  // Low dawn/dusk sun has softer dapple than full afternoon sun at the same bright clearing
  let brightX = 0;
  let brightY = 0;
  let best = 0;
  for (let i = 0; i < 60; i++) {
    const x = i * 2.7;
    const y = i * 1.9;
    const d = forestDapple(x, y, 0.5);
    if (d > best) {
      best = d;
      brightX = x;
      brightY = y;
    }
  }
  assert.ok(forestDapple(brightX, brightY, 0.5) > forestDapple(brightX, brightY, 0.08));
});

test('forest-floor: GLSL snippet matches exact earth.ts anchor line, reuses uNoise with 0 extra samplers', () => {
  const earthSrc = readSrc('src/render/real/earth.ts');
  const earthAnchor = 'col *= mix(vec3(1.0), vec3(0.42, 0.45, 0.42), gWet); diffuseColor.rgb = max(col, 0.0);';

  // Appears twice in earth.ts: once in EARTH_BODY and once as the .replace() target when fresh = next()
  assert.equal(earthSrc.split(earthAnchor).length - 1, 2, 'earth.ts must contain exact wet-darkening anchor');

  // Zero extra sampler declarations; reuses uNoise + earth.ts working variables
  assert.doesNotMatch(FOREST_FLOOR_GLSL, /\buniform\s+sampler/);
  assert.match(FOREST_FLOOR_GLSL, /wood > 0\.15 && gd < 220\.0/);
  assert.match(FOREST_FLOOR_GLSL, /texture2D\(uNoise,/);
  assert.match(FOREST_FLOOR_GLSL, /ffMoss/);
  assert.match(FOREST_FLOOR_GLSL, /ffNeedle/);
  assert.match(FOREST_FLOOR_GLSL, /ffHumus/);
  assert.match(FOREST_FLOOR_GLSL, /ffTwig/);
  assert.match(FOREST_FLOOR_GLSL, /eBump\s*\+=/);
  assert.match(FOREST_FLOOR_GLSL, /eRough\s*=/);
  assert.match(FOREST_FLOOR_GLSL, /uSun/);
  assert.match(FOREST_FLOOR_GLSL, /uSunC/);

  const opens = (FOREST_FLOOR_GLSL.match(/\{/g) ?? []).length;
  const closes = (FOREST_FLOOR_GLSL.match(/\}/g) ?? []).length;
  assert.equal(opens, closes, 'FOREST_FLOOR_GLSL must have balanced braces');
});
