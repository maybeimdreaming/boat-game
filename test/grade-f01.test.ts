// F-01d: the colour pass gives each place its own character without dyeing its shadows.
import assert from 'node:assert/strict';
import test from 'node:test';

import { GRADE_GLSL, GRADE_PRESETS, gradeFor, gradePixel } from '../src/render/real/grade.ts';

type RGB = [number, number, number];
const shown = (c: readonly number[]) => c.map((v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
const light = (c: readonly number[]) => c.map((v) => { const q = v / 255; return q <= 0.04045 ? q / 12.92 : ((q + 0.055) / 1.055) ** 2.4; }) as RGB;
const places = Object.keys(GRADE_PRESETS) as (keyof typeof GRADE_PRESETS)[];
const moods = places.flatMap((id) => [40, 5, 0, -12].flatMap((alt) => [[0, 0], [0.9, 0], [0.9, 1]].map(([murk, rain]) => ({ name: `${id} at ${alt} deg, murk ${murk}, rain ${rain}`, g: gradeFor(id, alt, murk, rain) }))));

test('F-01d: black stays black, and dark grey stays grey, in every place, hour and weather', () => {
  for (const { name, g } of moods) {
    for (const v of shown(gradePixel([0, 0, 0], g))) assert.ok(v < 0.5, `${name}: black came out ${v}`);
    for (const level of [6, 12, 25, 45]) { // added in linear light, the old tint put blue at 39 for a grey of 12
      const out = shown(gradePixel(light([level, level, level]), g)), gap = Math.max(...out) - Math.min(...out);
      assert.ok(gap <= 2 + level * 0.14, `${name}: grey ${level} came out ${out.map(Math.round)}`);
      assert.ok(Math.abs(out[1] - level) <= 3 + level * 0.15, `${name}: grey ${level} changed brightness to ${out.map(Math.round)}`);
    }
  }
});

test('F-01d: dark paint and timber keep their own colour', () => {
  for (const { name, g } of moods) {
    const red = shown(gradePixel(light([70, 22, 20]), g)), wood = shown(gradePixel(light([40, 28, 18]), g));
    assert.ok(red[0] > red[2] * 2, `${name}: red paint came out ${red.map(Math.round)}`);
    assert.ok(wood[0] > wood[1] && wood[1] > wood[2], `${name}: timber came out ${wood.map(Math.round)}`);
  }
});

test('F-01d: the four places still look different', () => {
  const grey = light([110, 110, 110]);
  for (const a of places) for (const b of places) if (a < b) {
    const p = shown(gradePixel(grey, gradeFor(a, 40, 0, 0))), q = shown(gradePixel(grey, gradeFor(b, 40, 0, 0)));
    assert.ok(Math.hypot(...p.map((v, i) => v - q[i])) > 1.5, `${a} and ${b}: ${p.map(Math.round)}, ${q.map(Math.round)}`);
  }
  assert.ok(!/\+\s*uGradeShade/.test(GRADE_GLSL), 'the shadow colour multiplies; added to linear light it turns everything dark navy');
});
