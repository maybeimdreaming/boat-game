import test from 'node:test';
import assert from 'node:assert/strict';
import { Sharpness } from '../src/render/view.ts';

const run = (s: Sharpness, dt: number, n: number) => { for (let i = 0; i < n; i++) s.tick(dt); return s.scale; };
test('a fast phone works up to its full sharpness within half a minute', () => { const s = new Sharpness(2, 1.6); assert.equal(s.scale, 1.6); assert.equal(run(s, 1 / 60, 1800), 2); });
test('a slow one gives up sharpness instead of smoothness, and stops at a floor', () => { const s = new Sharpness(2.25, 1.6); let low = 9; for (let i = 0; i < 1500; i++) { s.tick(0.012 + 0.012 * s.scale * s.scale); low = Math.min(low, s.scale); } assert.ok(low < 1, String(low)); assert.ok(low >= 0.75); });
test('a screen that only shows 30 a second keeps its sharp picture', () => { const s = new Sharpness(2.25, 1.6); assert.ok(run(s, 1 / 30, 3000) >= 1.6); });
test('it never settles for a stuttering 50 a second', () => { const s = new Sharpness(2, 1.6, 1), slow = (k: number) => Math.max(1 / 60, 0.004 + 0.0062 * k * k); let late = 0; for (let i = 0; i < 3600; i++) { s.tick(slow(s.scale)); if (i > 600 && slow(s.scale) > 0.0182) late++; } assert.ok(slow(s.scale) <= 0.0182, String(s.scale)); assert.ok(late < 200, String(late)); });
test('after a try at more sharpness fails, it leaves the picture alone for minutes', () => { const s = new Sharpness(2, 1.6, 1); let ups = 0, was = s.scale; for (let i = 0; i < 7200; i++) { s.tick(s.scale > 1.7 ? 0.021 : 1 / 60); if (s.scale > was) ups++; was = s.scale; } assert.equal(ups, 1); });
test('a phone that folds open to twice the size starts within its new bounds', () => { const s = new Sharpness(2, 1.6, 1); s.bounds(1.3); assert.equal(s.scale, 1.3); s.bounds(2); assert.equal(s.scale, 1.3); });
test('extras go before sharpness does', () => { const s = new Sharpness(2, 1.6, 1.25), asked: boolean[] = []; s.relief = (last) => { asked.push(last); return asked.length === 1; }; run(s, 0.02, 95); assert.deepEqual(asked, [false]); assert.equal(s.scale, 1.6); });
test('a phone that can never hold 60 ends up at an even 30, and sharp', () => { const s = new Sharpness(2, 1.6, 1.25); let half = false, lean = false; s.relief = (last) => { if (!lean) return (lean = true); if (!last || half) return false; half = true; s.halve(); return true; }; for (let i = 0; i < 4000; i++) { const cost = 0.008 + 0.008 * s.scale * s.scale; s.tick(half ? Math.max(1 / 30, cost) : cost); } assert.ok(half); assert.ok(s.scale > 1.5, String(s.scale)); });
test('a phone averaging over 31ms/frame triggers relief and locks to 30 fps instead of raising cap', () => { const s = new Sharpness(2, 1.6, 1.25); let half = false, lean = false; s.relief = (last) => { if (!lean) return (lean = true); if (!last || half) return false; half = true; s.halve(); return true; }; for (let i = 0; i < 2000; i++) s.tick(half ? 1 / 30 : 0.034); assert.ok(half); assert.ok(s.scale >= 1.5, String(s.scale)); });
test('a phone starting at floor with startup grace still locks to 30 fps', () => { const s = new Sharpness(2, 1.25, 1.25); let half = false, lean = false, seen = 0; s.relief = (last) => { if (!lean) return (lean = true); if (!last || half || seen < 300) return false; half = true; s.halve(); return true; }; for (let i = 0; i < 1500; i++) { seen++; s.tick(half ? 1 / 30 : 0.033); } assert.ok(half); assert.ok(s.scale > 1.25, String(s.scale)); });
test('with the 0.85 mobile floor, a GPU-bound phone scales down below 1.25 to hold 60 fps', () => {
  const s = new Sharpness(2, 1.6, 0.85);
  let lean = false, half = false;
  s.relief = (last) => { if (!lean) return (lean = true); if (!last || half) return false; half = true; s.halve(); return true; };
  // Needs scale <= 0.95 to meet 16.7ms frame budget (0.008 + 0.010 * scale^2 <= 0.017)
  for (let i = 0; i < 2400; i++) s.tick(Math.max(1 / 60, 0.008 + 0.010 * s.scale * s.scale));
  assert.equal(half, false, 'should keep 60 fps by scaling below 1.25 rather than dropping to 30 fps');
  assert.ok(s.scale < 1.25 && s.scale >= 0.85, `expected scale in [0.85, 1.25), got ${s.scale}`);
});
